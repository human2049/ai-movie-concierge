import asyncio
import json
from typing import Any, AsyncGenerator, Literal, Optional
from google import genai
from google.genai import types
from pydantic import BaseModel, Field
from sqlalchemy import desc, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload
from config import settings
from models.entities import Conversation, Genre, Message, Movie, PersonalMovieData
from services.tmdb_service import TMDBServiceError, tmdb_service
from services.vault_service import vault_service


class AIServiceError(Exception):
    """Raised when Gemini AI processing fails or API key is missing."""

    def __init__(self, message: str, status_code: int = 503):
        self.message = message
        self.status_code = status_code
        super().__init__(message)


class RecommendationFilters(BaseModel):
    genres: list[str] = Field(default_factory=list)
    exclude_genres: list[str] = Field(default_factory=list)
    year_from: Optional[int] = None
    year_to: Optional[int] = None
    min_rating: Optional[float] = None
    max_runtime: Optional[int] = None
    person_name: Optional[str] = None
    exclude_watched: bool = False
    hidden_gems: bool = False
    sort_by: str = "popularity.desc"


class CandidateGuess(BaseModel):
    title: str
    year: Optional[int] = None
    match_reason: str
    confidence: str = "High"
    match_score: int = Field(default=4, ge=1, le=5)
    matched_clues: list[str] = Field(default_factory=list)
    unconfirmed_clues: list[str] = Field(default_factory=list)


class ChatAnalysis(BaseModel):
    intent: Literal["recommend", "identify", "vault_search", "clarify", "general"]
    assistant_message: str
    understood_chips: list[str] = Field(
        default_factory=list,
        description="Short 1-3 word chips summarizing extracted criteria (e.g., 'Thriller', 'Psychological', 'Before 2012').",
    )
    follow_up_chips: list[str] = Field(
        default_factory=list,
        description="2 to 3 short follow-up refinement suggestions (e.g., 'Only films under 2 hours', 'Hidden gems instead').",
    )
    filters: Optional[RecommendationFilters] = None
    candidate_guesses: list[CandidateGuess] = Field(default_factory=list)
    vault_query: Optional[str] = None


class IdentifyAnalysis(BaseModel):
    extracted_clues: list[str] = Field(
        default_factory=list,
        description="Short normalized clue chips extracted from the user's description (e.g., 'Plot · repeating day', 'Genre · comedy', 'Era · 1990s').",
    )
    narrowing_question: str = Field(
        description="One concise follow-up question to distinguish between the top candidates."
    )
    answer_options: list[str] = Field(
        default_factory=list,
        description="2 to 4 short clickable answer chips for the narrowing question (always include 'Not sure').",
    )
    candidates: list[CandidateGuess] = Field(
        default_factory=list,
        description="Up to 5 real candidate movies ranked by match strength, with matched and unconfirmed clues.",
    )


MOOD_MAP: dict[str, dict[str, Any]] = {
    "Happy": {"genres": ["Comedy", "Animation", "Adventure"], "min_rating": 7.0, "prompt": "Uplifting, joyful, feel-good movies"},
    "Sad": {"genres": ["Drama", "Romance"], "min_rating": 7.4, "prompt": "Deeply emotional, poignant dramas"},
    "Excited": {"genres": ["Action", "Adventure", "Science Fiction"], "min_rating": 7.0, "prompt": "High-energy, thrilling action adventures"},
    "Curious": {"genres": ["Documentary", "Mystery", "Science Fiction"], "min_rating": 7.3, "prompt": "Fascinating, mind-expanding mysteries and documentaries"},
    "Relaxed": {"genres": ["Comedy", "Animation", "Fantasy"], "min_rating": 6.8, "prompt": "Easygoing, comforting, low-stress movies"},
    "Scared": {"genres": ["Horror", "Thriller"], "min_rating": 6.8, "prompt": "Tense, atmospheric horror and suspense thrillers"},
    "Thoughtful": {"genres": ["Science Fiction", "Drama", "Mystery"], "min_rating": 7.5, "prompt": "Philosophical, thought-provoking cinema"},
    "Nostalgic": {"genres": ["Adventure", "Drama", "Comedy"], "year_to": 2005, "min_rating": 7.2, "prompt": "Classic, nostalgic films from before 2005"},
}


def format_sse(event: str, data: dict[str, Any]) -> str:
    return f"event: {event}\ndata: {json.dumps(data)}\n\n"


class AIService:
    def _get_client(self) -> genai.Client:
        if not settings.GEMINI_API_KEY:
            raise AIServiceError(
                "GEMINI_API_KEY is missing. Add it in Settings or your .env file.",
                status_code=500,
            )
        return genai.Client(api_key=settings.GEMINI_API_KEY)

    async def _generate_structured(self, prompt: str, system_instruction: str, schema: Any, temperature: float = 0.3) -> Any:
        client = self._get_client()
        response = None
        for attempt in range(2):
            try:
                response = await client.aio.models.generate_content(
                    model=settings.GEMINI_MODEL,
                    contents=prompt,
                    config=types.GenerateContentConfig(
                        system_instruction=system_instruction,
                        response_mime_type="application/json",
                        response_schema=schema,
                        temperature=temperature,
                    ),
                )
                break
            except Exception as exc:
                if "503" in str(exc) and attempt == 0:
                    await asyncio.sleep(2)
                    continue
                raise AIServiceError(f"Gemini request failed: {exc}") from exc

        if not response or not response.text:
            raise AIServiceError("Gemini returned an empty response.")
        return schema.model_validate_json(response.text)

    async def _get_vault_lookup(self, db: AsyncSession) -> tuple[dict[int, int], set[int]]:
        stmt = select(Movie.id, Movie.tmdb_id, PersonalMovieData.watched_status).outerjoin(
            PersonalMovieData, Movie.id == PersonalMovieData.movie_id
        )
        rows = (await db.execute(stmt)).all()
        saved_map: dict[int, int] = {}
        watched_ids: set[int] = set()
        for local_id, tmdb_id, status in rows:
            saved_map[tmdb_id] = local_id
            if status == "Watched":
                watched_ids.add(tmdb_id)
        return saved_map, watched_ids

    async def _get_genre_maps(self, db: AsyncSession) -> tuple[dict[str, int], dict[int, str]]:
        genres = (await db.execute(select(Genre))).scalars().all()
        name_to_id = {g.name.lower(): g.tmdb_genre_id for g in genres}
        id_to_name = {g.tmdb_genre_id: g.name for g in genres}
        return name_to_id, id_to_name

    async def _verify_candidate_guesses(
        self,
        guesses: list[CandidateGuess],
        saved_map: dict[int, int],
        watched_ids: set[int],
        id_to_genre: dict[int, str],
        exclude_watched: bool = False,
        exclude_genre_ids: Optional[set[int]] = None,
    ) -> list[dict[str, Any]]:
        verified: list[dict[str, Any]] = []
        seen_tmdb_ids: set[int] = set()
        exclude_genre_ids = exclude_genre_ids or set()

        for guess in guesses[:6]:
            try:
                results = await tmdb_service.search_movies(query=guess.title, year=guess.year)
                if not results and guess.year:
                    results = await tmdb_service.search_movies(query=guess.title)
            except TMDBServiceError:
                continue

            if not results:
                continue

            top = results[0]
            tmdb_id = top["tmdb_id"]
            if tmdb_id in seen_tmdb_ids:
                continue
            if exclude_watched and tmdb_id in watched_ids:
                continue
            if exclude_genre_ids and any(gid in exclude_genre_ids for gid in top.get("genre_ids", [])):
                continue

            seen_tmdb_ids.add(tmdb_id)
            genre_names = [id_to_genre[gid] for gid in top.get("genre_ids", []) if gid in id_to_genre]
            verified.append(
                {
                    "tmdb_id": tmdb_id,
                    "title": top["title"],
                    "release_date": top.get("release_date"),
                    "overview": top.get("overview"),
                    "poster_url": top.get("poster_url"),
                    "vote_average": top.get("vote_average"),
                    "genres": genre_names,
                    "match_reason": guess.match_reason,
                    "confidence": guess.confidence,
                    "match_score": guess.match_score,
                    "matched_clues": guess.matched_clues,
                    "unconfirmed_clues": guess.unconfirmed_clues,
                    "in_vault": tmdb_id in saved_map,
                    "local_movie_id": saved_map.get(tmdb_id),
                }
            )
        return verified

    async def _run_recommendation_search(
        self,
        db: AsyncSession,
        filters: RecommendationFilters,
        candidate_guesses: list[CandidateGuess],
    ) -> list[dict[str, Any]]:
        saved_map, watched_ids = await self._get_vault_lookup(db)
        name_to_genre_id, id_to_genre = await self._get_genre_maps(db)

        exclude_genre_ids = {
            name_to_genre_id[g.lower()]
            for g in filters.exclude_genres
            if g.lower() in name_to_genre_id
        }

        cards = await self._verify_candidate_guesses(
            guesses=candidate_guesses,
            saved_map=saved_map,
            watched_ids=watched_ids,
            id_to_genre=id_to_genre,
            exclude_watched=filters.exclude_watched,
            exclude_genre_ids=exclude_genre_ids,
        )
        seen_ids = {c["tmdb_id"] for c in cards}

        genre_ids = [
            name_to_genre_id[g.lower()]
            for g in filters.genres
            if g.lower() in name_to_genre_id
        ]

        person_ids: Optional[list[int]] = None
        if filters.person_name:
            try:
                people = await tmdb_service.search_person(filters.person_name)
                if people:
                    person_ids = [people[0]["tmdb_person_id"]]
            except TMDBServiceError:
                pass

        min_rating = filters.min_rating
        sort_by = filters.sort_by
        if filters.hidden_gems:
            min_rating = max(min_rating or 7.3, 7.3)
            sort_by = "vote_average.desc"

        try:
            discovered = await tmdb_service.discover_movies(
                genre_ids=genre_ids or None,
                min_rating=min_rating,
                year_from=filters.year_from,
                year_to=filters.year_to,
                max_runtime=filters.max_runtime,
                with_people=person_ids,
                sort_by=sort_by,
            )
        except TMDBServiceError:
            discovered = []

        for item in discovered:
            if len(cards) >= 6:
                break
            tmdb_id = item["tmdb_id"]
            if tmdb_id in seen_ids:
                continue
            if filters.hidden_gems and (item.get("popularity") or 0) > 45:
                continue
            if filters.exclude_watched and tmdb_id in watched_ids:
                continue
            if exclude_genre_ids and any(gid in exclude_genre_ids for gid in item.get("genre_ids", [])):
                continue

            seen_ids.add(tmdb_id)
            genre_names = [id_to_genre[gid] for gid in item.get("genre_ids", []) if gid in id_to_genre]
            reason_parts = []
            if genre_names:
                reason_parts.append(f"Matches {', '.join(genre_names[:2])}")
            if filters.hidden_gems:
                reason_parts.append("lesser-known high-rated pick")
            if filters.person_name:
                reason_parts.append(f"features {filters.person_name}")
            if item.get("vote_average"):
                reason_parts.append(f"rated {item['vote_average']:.1f}/10 on TMDB")

            cards.append(
                {
                    "tmdb_id": tmdb_id,
                    "title": item["title"],
                    "release_date": item.get("release_date"),
                    "overview": item.get("overview"),
                    "poster_url": item.get("poster_url"),
                    "vote_average": item.get("vote_average"),
                    "genres": genre_names,
                    "match_reason": ". ".join(reason_parts) + "." if reason_parts else "Matches your discovery filters.",
                    "confidence": None,
                    "match_score": None,
                    "matched_clues": [],
                    "unconfirmed_clues": [],
                    "in_vault": tmdb_id in saved_map,
                    "local_movie_id": saved_map.get(tmdb_id),
                }
            )

        return cards[:6]

    async def process_chat(
        self,
        db: AsyncSession,
        user_message: str,
        conversation_id: Optional[int] = None,
    ) -> dict[str, Any]:
        conversation: Optional[Conversation] = None
        if conversation_id:
            stmt = (
                select(Conversation)
                .where(Conversation.id == conversation_id)
                .options(selectinload(Conversation.messages))
            )
            conversation = (await db.execute(stmt)).scalar_one_or_none()

        if not conversation:
            conversation = Conversation(title=user_message.strip()[:50] or "Movie Chat")
            db.add(conversation)
            await db.flush()
            history_messages: list[Message] = []
        else:
            history_messages = sorted(conversation.messages, key=lambda m: m.id)[-10:]

        db.add(Message(conversation_id=conversation.id, role="user", content=user_message))
        await db.flush()

        history_block = "\n".join(f"{m.role.upper()}: {m.content}" for m in history_messages) or "None"
        system_instruction = (
            "You are Concierge, an expert AI Movie Concierge. Analyze the user's message with conversation history.\n"
            "Rules:\n"
            "1. Populate 'understood_chips' with 2-5 concise criteria chips (e.g., 'Thriller', 'Psychological', 'Before 2012').\n"
            "2. Populate 'follow_up_chips' with 2-3 helpful follow-up options (e.g., 'Only films under 2 hours', 'Hidden gems instead', 'Exclude what I watched').\n"
            "3. For 'recommend', populate 'filters' and 4-5 real 'candidate_guesses' with grounded 'match_reason'.\n"
            "4. For 'identify', propose 3-5 real candidate titles with 'confidence' ('High', 'Medium', 'Low') and 'match_score' (1-5).\n"
            "5. If the request is overly vague, set intent='clarify' and ask 1-2 short narrowing questions.\n"
            "6. If searching saved movies, set intent='vault_search' and extract 'vault_query'."
        )
        prompt = f"Recent Conversation History:\n{history_block}\n\nCurrent User Message: {user_message}"

        try:
            analysis = await self._generate_structured(prompt, system_instruction, ChatAnalysis)
        except Exception:
            await db.rollback()
            raise

        movies_out: list[dict[str, Any]] = []
        reply_text = analysis.assistant_message

        if analysis.intent == "recommend":
            movies_out = await self._run_recommendation_search(
                db, analysis.filters or RecommendationFilters(), analysis.candidate_guesses
            )
        elif analysis.intent == "identify":
            saved_map, watched_ids = await self._get_vault_lookup(db)
            _, id_to_genre = await self._get_genre_maps(db)
            movies_out = await self._verify_candidate_guesses(
                guesses=analysis.candidate_guesses,
                saved_map=saved_map,
                watched_ids=watched_ids,
                id_to_genre=id_to_genre,
            )
        elif analysis.intent == "vault_search":
            local_hits = await vault_service.list_movies(db=db, query=analysis.vault_query)
            movies_out = [
                {
                    "tmdb_id": m["tmdb_id"],
                    "title": m["title"],
                    "release_date": m.get("release_date"),
                    "overview": m.get("overview"),
                    "poster_url": m.get("poster_url"),
                    "vote_average": m.get("vote_average"),
                    "genres": [g["name"] for g in m.get("genres", [])],
                    "match_reason": "Found in your local SQLite Vault.",
                    "confidence": None,
                    "match_score": None,
                    "matched_clues": [],
                    "unconfirmed_clues": [],
                    "in_vault": True,
                    "local_movie_id": m["id"],
                }
                for m in local_hits[:6]
            ]

        db.add(Message(conversation_id=conversation.id, role="assistant", content=reply_text))
        await db.commit()

        return {
            "conversation_id": conversation.id,
            "intent": analysis.intent,
            "reply": reply_text,
            "understood_chips": analysis.understood_chips,
            "follow_up_chips": analysis.follow_up_chips,
            "movies": movies_out,
        }

    async def stream_chat(
        self,
        db: AsyncSession,
        user_message: str,
        conversation_id: Optional[int] = None,
    ) -> AsyncGenerator[str, None]:
        """Stream status updates, 'Understood as' chips, prose, and verified TMDB cards over SSE."""
        yield format_sse("status", {"step": "interpreting", "label": "Understanding your request..."})
        try:
            result = await self.process_chat(db=db, user_message=user_message, conversation_id=conversation_id)
        except AIServiceError as exc:
            yield format_sse(
                "error",
                {"code": "AI_ERROR", "message": exc.message, "retryable": True, "source": "gemini"},
            )
            return
        except TMDBServiceError as exc:
            yield format_sse(
                "error",
                {"code": "TMDB_ERROR", "message": exc.message, "retryable": True, "source": "tmdb"},
            )
            return

        if result.get("understood_chips"):
            yield format_sse(
                "criteria",
                {
                    "chips": [
                        {"key": f"chip_{i}", "label": chip, "value": chip}
                        for i, chip in enumerate(result["understood_chips"])
                    ]
                },
            )

        yield format_sse(
            "status",
            {
                "step": "verifying",
                "label": f"Verified {len(result['movies'])} title(s) on TMDB" if result["movies"] else "Writing response...",
            },
        )

        # Stream assistant prose smoothly in small chunks
        words = result["reply"].split(" ")
        for idx in range(0, len(words), 4):
            chunk = " ".join(words[idx : idx + 4]) + (" " if idx + 4 < len(words) else "")
            yield format_sse("text_delta", {"text": chunk})
            await asyncio.sleep(0.02)

        if result["movies"]:
            yield format_sse("movie_cards", {"movies": result["movies"]})

        if result.get("follow_up_chips"):
            yield format_sse("follow_ups", {"chips": result["follow_up_chips"]})

        yield format_sse(
            "done",
            {
                "conversation_id": result["conversation_id"],
                "intent": result["intent"],
                "total_verified": len(result["movies"]),
            },
        )

    async def identify_from_clues(
        self,
        db: AsyncSession,
        clues_text: str,
        existing_clues: list[str],
        rejected_tmdb_ids: list[int],
    ) -> dict[str, Any]:
        """Dedicated structured workflow for the two-pane Identify screen."""
        system_instruction = (
            "You help users identify a forgotten movie from partial plot, scene, setting, or character clues.\n"
            "Rules:\n"
            "1. Extract concise clue chips in 'extracted_clues' (e.g., 'Plot · repeating day', 'Genre · comedy', 'Era · 1990s').\n"
            "2. Propose up to 5 real movies in 'candidates', ordered from strongest to weakest match.\n"
            "3. For each candidate, assign 'match_score' (1 to 5), list 'matched_clues' (clues that fit), and list "
            "'unconfirmed_clues' (details from the user's prompt that are uncertain or differ).\n"
            "4. Ask one short 'narrowing_question' with 2-4 clickable 'answer_options' (always include 'Not sure').\n"
            "5. Never invent fake titles."
        )
        prompt = (
            f"Existing Clue Chips: {', '.join(existing_clues) or 'None'}\n"
            f"User Clue Input: {clues_text}"
        )
        analysis = await self._generate_structured(prompt, system_instruction, IdentifyAnalysis, temperature=0.25)

        saved_map, watched_ids = await self._get_vault_lookup(db)
        _, id_to_genre = await self._get_genre_maps(db)
        verified = await self._verify_candidate_guesses(
            guesses=analysis.candidates,
            saved_map=saved_map,
            watched_ids=watched_ids,
            id_to_genre=id_to_genre,
        )
        rejected_set = set(rejected_tmdb_ids)
        filtered_candidates = [c for c in verified if c["tmdb_id"] not in rejected_set]

        return {
            "extracted_clues": analysis.extracted_clues,
            "narrowing_question": analysis.narrowing_question,
            "answer_options": analysis.answer_options or ["Yes", "No", "Not sure"],
            "candidates": filtered_candidates,
        }

    async def discover_by_filters(
        self,
        db: AsyncSession,
        mood: Optional[str] = None,
        genres: Optional[list[str]] = None,
        exclude_genres: Optional[list[str]] = None,
        hidden_gems: bool = False,
        similar_to: Optional[str] = None,
    ) -> dict[str, Any]:
        """Structured discovery for the Discover screen (8 mood tiles, multi-genre, hidden gems, similar)."""
        filters = RecommendationFilters(
            genres=list(genres or []),
            exclude_genres=list(exclude_genres or []),
            hidden_gems=hidden_gems,
        )
        guesses: list[CandidateGuess] = []

        if mood and mood in MOOD_MAP:
            preset = MOOD_MAP[mood]
            if not filters.genres:
                filters.genres = list(preset["genres"])
            filters.min_rating = preset.get("min_rating")
            filters.year_to = preset.get("year_to")

        if similar_to:
            prompt = f"Suggest 5 real movies closely similar in tone, pacing, and themes to '{similar_to}'."
            sys_msg = "Return 5 real movie recommendations in candidate_guesses with grounded match_reason."
            analysis = await self._generate_structured(prompt, sys_msg, ChatAnalysis, temperature=0.3)
            guesses = analysis.candidate_guesses

        movies = await self._run_recommendation_search(db, filters, guesses)
        return {"movies": movies}

    async def list_conversations(self, db: AsyncSession) -> list[dict[str, Any]]:
        stmt = select(Conversation).order_by(desc(Conversation.id))
        rows = (await db.execute(stmt)).scalars().all()
        return [{"id": c.id, "title": c.title, "created_at": c.created_at} for c in rows]

    async def get_conversation(self, db: AsyncSession, conversation_id: int) -> Optional[dict[str, Any]]:
        stmt = (
            select(Conversation)
            .where(Conversation.id == conversation_id)
            .options(selectinload(Conversation.messages))
        )
        conv = (await db.execute(stmt)).scalar_one_or_none()
        if not conv:
            return None
        ordered_msgs = sorted(conv.messages, key=lambda m: m.id)
        return {
            "id": conv.id,
            "title": conv.title,
            "created_at": conv.created_at,
            "messages": [
                {"id": m.id, "role": m.role, "content": m.content, "created_at": m.created_at}
                for m in ordered_msgs
            ],
        }

    async def delete_conversation(self, db: AsyncSession, conversation_id: int) -> bool:
        conv = (
            await db.execute(select(Conversation).where(Conversation.id == conversation_id))
        ).scalar_one_or_none()
        if not conv:
            return False
        await db.delete(conv)
        await db.commit()
        return True


ai_service = AIService()