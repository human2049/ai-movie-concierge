import asyncio
from typing import Any, Optional
from google import genai
from google.genai import types
from pydantic import BaseModel, Field
from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload
from config import settings
from models.entities import Movie, Review, ReviewSummary, utc_now_iso
from services.ai_service import AIServiceError
from services.tmdb_service import tmdb_service
from services.vault_service import VaultNotFoundError


class ReviewSummaryOutput(BaseModel):
    summary: str = Field(
        description="Balanced 2-3 sentence overview covering overall reception, performances, and direction."
    )
    positive_points: str = Field(
        description="Concise summary of common positive opinions from the provided reviews."
    )
    negative_points: str = Field(
        description="Concise summary of common criticisms or drawbacks from the provided reviews."
    )


class ReviewService:
    async def _load_movie_with_reviews(self, db: AsyncSession, movie_id: int) -> Movie:
        stmt = (
            select(Movie)
            .where(Movie.id == movie_id)
            .options(
                selectinload(Movie.reviews),
                selectinload(Movie.review_summary),
            )
        )
        movie = (await db.execute(stmt)).scalar_one_or_none()
        if not movie:
            raise VaultNotFoundError(f"Movie with local id {movie_id} not found in vault.")
        return movie

    def _serialize_reviews_response(self, movie: Movie, message: Optional[str] = None) -> dict[str, Any]:
        reviews_out = [
            {
                "id": r.id,
                "source_name": r.source_name,
                "reviewer_name": r.reviewer_name,
                "review_title": r.review_title,
                "review_url": r.review_url,
                "review_date": r.review_date,
                "rating": r.rating,
                "review_text": r.review_text,
                "review_type": r.review_type,
            }
            for r in movie.reviews
        ]

        summary_out = None
        if movie.review_summary:
            summary_out = {
                "summary": movie.review_summary.summary,
                "positive_points": movie.review_summary.positive_points,
                "negative_points": movie.review_summary.negative_points,
                "source_count": movie.review_summary.source_count,
                "generated_at": movie.review_summary.generated_at,
            }

        return {
            "movie_id": movie.id,
            "tmdb_id": movie.tmdb_id,
            "title": movie.title,
            "message": message,
            "summary": summary_out,
            "reviews": reviews_out,
        }

    async def fetch_and_cache_reviews(
        self,
        db: AsyncSession,
        movie_id: int,
        force_refresh: bool = False,
    ) -> dict[str, Any]:
        """Retrieve reviews from TMDB (or SQLite cache) and generate an AI summary (FR-039 to FR-046)."""
        movie = await self._load_movie_with_reviews(db, movie_id)

        # Return cached reviews/summary if already stored and not forcing a refresh
        if not force_refresh and (movie.reviews or movie.review_summary):
            return self._serialize_reviews_response(
                movie,
                message="Loaded cached reviews from local SQLite database.",
            )

        # Fetch fresh permitted reviews from TMDB
        raw_reviews = await tmdb_service.get_movie_reviews(movie.tmdb_id)

        await db.execute(delete(Review).where(Review.movie_id == movie.id))
        await db.execute(delete(ReviewSummary).where(ReviewSummary.movie_id == movie.id))
        await db.flush()

        if not raw_reviews:
            await db.commit()
            refreshed = await self._load_movie_with_reviews(db, movie_id)
            return self._serialize_reviews_response(
                refreshed,
                message="No external reviews are currently available on TMDB for this movie.",
            )

        for item in raw_reviews[:10]:
            db.add(
                Review(
                    movie_id=movie.id,
                    source_name=item["source_name"],
                    reviewer_name=item.get("reviewer_name"),
                    review_title=item.get("review_title"),
                    review_url=item.get("review_url"),
                    review_date=item.get("review_date"),
                    rating=item.get("rating"),
                    review_text=item.get("review_text"),
                    review_type=item.get("review_type", "audience"),
                )
            )
        await db.flush()

        # Summarize strictly from retrieved review excerpts
        await self._generate_summary_from_reviews(db, movie.id, movie.title, raw_reviews[:10])
        await db.commit()

        refreshed = await self._load_movie_with_reviews(db, movie_id)
        return self._serialize_reviews_response(
            refreshed,
            message=f"Retrieved and summarized {len(refreshed.reviews)} verified review(s).",
        )

    async def regenerate_summary_only(self, db: AsyncSession, movie_id: int) -> dict[str, Any]:
        """Re-run Gemini summarization on already-cached reviews without re-querying TMDB."""
        movie = await self._load_movie_with_reviews(db, movie_id)
        if not movie.reviews:
            return await self.fetch_and_cache_reviews(db, movie_id, force_refresh=True)

        await db.execute(delete(ReviewSummary).where(ReviewSummary.movie_id == movie.id))
        await db.flush()

        review_dicts = [
            {
                "reviewer_name": r.reviewer_name,
                "rating": r.rating,
                "review_text": r.review_text,
            }
            for r in movie.reviews
        ]
        await self._generate_summary_from_reviews(db, movie.id, movie.title, review_dicts)
        await db.commit()

        refreshed = await self._load_movie_with_reviews(db, movie_id)
        return self._serialize_reviews_response(
            refreshed,
            message="Regenerated review summary from cached reviews.",
        )

    async def _generate_summary_from_reviews(
        self,
        db: AsyncSession,
        movie_id: int,
        title: str,
        reviews: list[dict[str, Any]],
    ) -> None:
        if not settings.GEMINI_API_KEY:
            return

        excerpts = []
        for idx, r in enumerate(reviews[:8], start=1):
            author = r.get("reviewer_name") or "Reviewer"
            rating_str = f" (Rating: {r['rating']}/10)" if r.get("rating") is not None else ""
            text = (r.get("review_text") or "")[:900]
            excerpts.append(f"Review {idx} by {author}{rating_str}:\n{text}")

        prompt = (
            f"Summarize the following audience reviews for the movie '{title}'.\n"
            "Rules:\n"
            "- Rely ONLY on the provided review texts below. Do NOT invent quotes, critics, or statistics.\n"
            "- Represent both positive and negative viewpoints fairly.\n"
            "- Mention if the sample size is small.\n\n"
            + "\n\n".join(excerpts)
        )

        client = genai.Client(api_key=settings.GEMINI_API_KEY)
        response = None
        for attempt in range(2):
            try:
                response = await client.aio.models.generate_content(
                    model=settings.GEMINI_MODEL,
                    contents=prompt,
                    config=types.GenerateContentConfig(
                        response_mime_type="application/json",
                        response_schema=ReviewSummaryOutput,
                        temperature=0.2,
                    ),
                )
                break
            except Exception as exc:
                if "503" in str(exc) and attempt == 0:
                    await asyncio.sleep(2)
                    continue
                raise AIServiceError(f"Review summarization failed: {exc}") from exc

        if response and response.text:
            parsed = ReviewSummaryOutput.model_validate_json(response.text)
            db.add(
                ReviewSummary(
                    movie_id=movie_id,
                    summary=parsed.summary,
                    positive_points=parsed.positive_points,
                    negative_points=parsed.negative_points,
                    source_count=len(reviews),
                    generated_at=utc_now_iso(),
                )
            )


review_service = ReviewService()