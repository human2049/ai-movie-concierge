import re
from typing import Optional
from google import genai
from google.genai import types
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from config import settings
from models.entities import Genre, Tag
from services.tmdb_service import tmdb_service


# Starter sub-tag taxonomy from SRS Section 3.8
STARTER_TAGS: list[tuple[str, str]] = [
    ("Time Travel", "Science Fiction"),
    ("Space Exploration", "Science Fiction"),
    ("Artificial Intelligence", "Science Fiction"),
    ("Dystopian", "Science Fiction"),
    ("Parallel Universe", "Science Fiction"),
    ("Cyberpunk", "Science Fiction"),
    ("Post-Apocalyptic", "Science Fiction"),
    ("Psychological Thriller", "Thriller"),
    ("Crime Thriller", "Thriller"),
    ("Suspense", "Thriller"),
    ("Conspiracy", "Thriller"),
    ("Mind-Bending", "Thriller"),
    ("Supernatural", "Horror"),
    ("Psychological Horror", "Horror"),
    ("Slasher", "Horror"),
    ("Found Footage", "Horror"),
    ("Coming of Age", "Drama"),
    ("Family Drama", "Drama"),
    ("Historical Drama", "Drama"),
    ("Social Issues", "Drama"),
    ("Biographical", "Drama"),
    ("Romantic Comedy", "Romance"),
    ("Tragic Romance", "Romance"),
    ("Forbidden Love", "Romance"),
    ("Martial Arts", "Action"),
    ("Espionage", "Action"),
    ("Survival", "Action"),
    ("Superhero", "Action"),
    ("Heist", "Action"),
    ("Revenge", "Action"),
    ("Detective", "Mystery"),
    ("Whodunit", "Mystery"),
    ("Serial Killer", "Mystery"),
    ("Investigation", "Mystery"),
    ("High Fantasy", "Fantasy"),
    ("Dark Fantasy", "Fantasy"),
    ("Mythology", "Fantasy"),
    ("Magical Realism", "Fantasy"),
]

# Synonym map to prevent duplicate tag variations (FR-062)
TAG_ALIASES: dict[str, str] = {
    "time-travel": "Time Travel",
    "time traveling": "Time Travel",
    "time loop": "Time Travel",
    "ai": "Artificial Intelligence",
    "a.i.": "Artificial Intelligence",
    "dystopia": "Dystopian",
    "dystopian future": "Dystopian",
    "multiverse": "Parallel Universe",
    "alternate reality": "Parallel Universe",
    "mind bending": "Mind-Bending",
    "psychological": "Psychological Thriller",
    "coming-of-age": "Coming of Age",
    "rom-com": "Romantic Comedy",
    "rom com": "Romantic Comedy",
    "post apocalyptic": "Post-Apocalyptic",
    "sci-fi": "Science Fiction",
}


class TagGenerationOutput(BaseModel):
    tags: list[str] = Field(
        description="3 to 6 standardized sub-tags describing the movie's core themes and storytelling style."
    )


class CategorizationService:
    def normalize_tag_name(self, raw_tag: str) -> str:
        """Standardize tag formatting and collapse known synonyms."""
        cleaned = re.sub(r"\s+", " ", raw_tag.strip())
        lower = cleaned.lower()
        if lower in TAG_ALIASES:
            return TAG_ALIASES[lower]
        hyphen_key = lower.replace("-", " ")
        if hyphen_key in TAG_ALIASES:
            return TAG_ALIASES[hyphen_key]
        return cleaned.title()

    def choose_primary_tmdb_genre_id(self, tmdb_genres: list[dict]) -> Optional[int]:
        """Select the primary genre using settings.GENRE_PRIORITY (FR-059)."""
        if not tmdb_genres:
            return None
        by_name = {g["name"]: g["id"] for g in tmdb_genres}
        for preferred_name in settings.GENRE_PRIORITY:
            if preferred_name in by_name:
                return by_name[preferred_name]
        return tmdb_genres[0]["id"]

    async def seed_genres_and_tags(self, db: AsyncSession) -> None:
        """Populate official TMDB genres and starter sub-tags if missing."""
        existing_tags = (await db.execute(select(Tag.name))).scalars().all()
        existing_tag_set = {t.lower() for t in existing_tags}

        for tag_name, category in STARTER_TAGS:
            if tag_name.lower() not in existing_tag_set:
                db.add(Tag(name=tag_name, category=category, created_by="system"))

        existing_genres = (await db.execute(select(Genre.tmdb_genre_id))).scalars().all()
        if not existing_genres:
            try:
                official_genres = await tmdb_service.get_official_genres()
                for g in official_genres:
                    db.add(Genre(tmdb_genre_id=g["id"], name=g["name"]))
            except Exception:
                # App can still start offline; genres will be created on demand when movies are saved
                pass

        await db.commit()

    async def generate_and_validate_tags(
        self,
        db: AsyncSession,
        title: str,
        overview: Optional[str],
        genre_names: list[str],
        keywords: list[str],
    ) -> list[Tag]:
        """Use Gemini to assign 3-6 standardized sub-tags, with keyword fallback if offline."""
        all_existing_tags = (await db.execute(select(Tag))).scalars().all()
        taxonomy_names = [t.name for t in all_existing_tags]

        suggested_names: list[str] = []

        if settings.GEMINI_API_KEY:
            prompt = (
                "Analyze this movie and assign 3 to 6 granular thematic sub-tags.\n"
                "Prefer selecting from the Existing Taxonomy list whenever a tag fits. "
                "Only introduce a new short 1-3 word Title Case tag if an important theme is missing.\n\n"
                f"Existing Taxonomy: {', '.join(taxonomy_names)}\n\n"
                f"Movie Title: {title}\n"
                f"Official Genres: {', '.join(genre_names) or 'Unknown'}\n"
                f"TMDB Keywords: {', '.join(keywords[:15]) or 'None'}\n"
                f"Synopsis: {overview or 'No synopsis available.'}"
            )
            try:
                client = genai.Client(api_key=settings.GEMINI_API_KEY)
                response = await client.aio.models.generate_content(
                    model=settings.GEMINI_MODEL,
                    contents=prompt,
                    config=types.GenerateContentConfig(
                        response_mime_type="application/json",
                        response_schema=TagGenerationOutput,
                        temperature=0.2,
                    ),
                )
                if response.text:
                    parsed = TagGenerationOutput.model_validate_json(response.text)
                    suggested_names = parsed.tags[:6]
            except Exception:
                suggested_names = []

        # Fallback if Gemini is unavailable or returned nothing: match against TMDB keywords
        if not suggested_names and keywords:
            suggested_names = [kw for kw in keywords[:4]]

        # Normalize, deduplicate, and upsert into the tags table
        tag_lookup = {t.name.lower(): t for t in all_existing_tags}
        resolved_tags: list[Tag] = []
        seen_ids: set[int] = set()

        for raw in suggested_names:
            norm_name = self.normalize_tag_name(raw)
            if not norm_name or len(norm_name) > 60:
                continue
            key = norm_name.lower()
            tag_obj = tag_lookup.get(key)
            if not tag_obj:
                tag_obj = Tag(
                    name=norm_name,
                    category=genre_names[0] if genre_names else "General",
                    created_by="AI",
                )
                db.add(tag_obj)
                await db.flush()
                tag_lookup[key] = tag_obj

            if tag_obj.id not in seen_ids:
                seen_ids.add(tag_obj.id)
                resolved_tags.append(tag_obj)

        return resolved_tags


categorization_service = CategorizationService()