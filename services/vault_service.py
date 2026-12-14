from typing import Any, Optional
from sqlalchemy import asc, delete, desc, func, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload
from models.entities import (
    Genre,
    Movie,
    MovieCredit,
    MovieGenre,
    MovieTag,
    Person,
    PersonalMovieData,
    Tag,
)
from services.categorization_service import categorization_service
from services.tmdb_service import tmdb_service


class VaultNotFoundError(Exception):
    def __init__(self, message: str):
        self.message = message
        super().__init__(message)


class VaultService:
    async def _load_movie_entity(self, db: AsyncSession, movie_id: int) -> Optional[Movie]:
        stmt = (
            select(Movie)
            .where(Movie.id == movie_id)
            .options(
                selectinload(Movie.genres).selectinload(MovieGenre.genre),
                selectinload(Movie.tags).selectinload(MovieTag.tag),
                selectinload(Movie.credits).selectinload(MovieCredit.person),
                selectinload(Movie.personal_data),
                selectinload(Movie.watchlist_entry),
            )
        )
        return (await db.execute(stmt)).scalar_one_or_none()

    def _serialize_movie(self, movie: Movie, include_credits: bool = False) -> dict[str, Any]:
        primary_genre: Optional[str] = None
        genres_list: list[dict[str, Any]] = []

        for mg in movie.genres:
            if mg.is_primary:
                primary_genre = mg.genre.name
            genres_list.append(
                {
                    "id": mg.genre.id,
                    "tmdb_genre_id": mg.genre.tmdb_genre_id,
                    "name": mg.genre.name,
                    "is_primary": mg.is_primary,
                }
            )

        if not primary_genre and genres_list:
            primary_genre = genres_list[0]["name"]

        tags_list = [
            {
                "id": mt.tag.id,
                "name": mt.tag.name,
                "category": mt.tag.category,
                "assigned_by": mt.assigned_by,
            }
            for mt in movie.tags
        ]

        personal = movie.personal_data
        result: dict[str, Any] = {
            "id": movie.id,
            "tmdb_id": movie.tmdb_id,
            "title": movie.title,
            "original_title": movie.original_title,
            "overview": movie.overview,
            "release_date": movie.release_date,
            "runtime": movie.runtime,
            "original_language": movie.original_language,
            "poster_path": movie.poster_path,
            "poster_url": tmdb_service.build_image_url(movie.poster_path, size="w342"),
            "backdrop_path": movie.backdrop_path,
            "backdrop_url": tmdb_service.build_image_url(movie.backdrop_path, size="w780"),
            "popularity": movie.popularity,
            "vote_average": movie.vote_average,
            "vote_count": movie.vote_count,
            "primary_genre": primary_genre,
            "genres": genres_list,
            "tags": tags_list,
            "in_watchlist": movie.watchlist_entry is not None,
            "personal_data": {
                "watched_status": personal.watched_status if personal else "Not watched",
                "personal_rating": personal.personal_rating if personal else None,
                "personal_notes": personal.personal_notes if personal else None,
            },
            "created_at": movie.created_at,
            "updated_at": movie.updated_at,
        }

        if include_credits:
            result["credits"] = [
                {
                    "tmdb_person_id": mc.person.tmdb_person_id,
                    "name": mc.person.name,
                    "role": mc.role,
                    "character_name": mc.character_name,
                    "profile_path": mc.person.profile_path,
                }
                for mc in movie.credits
            ]

        return result

    async def save_movie_by_tmdb_id(self, db: AsyncSession, tmdb_id: int) -> tuple[dict[str, Any], bool]:
        """
        Save a verified TMDB movie into SQLite with automatic genre & AI sub-tag assignment.
        Returns (serialized_movie, created_new).
        """
        existing = (await db.execute(select(Movie).where(Movie.tmdb_id == tmdb_id))).scalar_one_or_none()
        if existing:
            loaded = await self._load_movie_entity(db, existing.id)
            return self._serialize_movie(loaded, include_credits=True), False

        details = await tmdb_service.get_movie_details(tmdb_id)

        movie = Movie(
            tmdb_id=details["tmdb_id"],
            title=details["title"],
            original_title=details.get("original_title"),
            overview=details.get("overview"),
            release_date=details.get("release_date"),
            runtime=details.get("runtime"),
            original_language=details.get("original_language"),
            poster_path=details.get("poster_path"),
            backdrop_path=details.get("backdrop_path"),
            popularity=details.get("popularity"),
            vote_average=details.get("vote_average"),
            vote_count=details.get("vote_count"),
        )
        db.add(movie)
        await db.flush()

        # Assign official genres and mark primary genre (FR-059)
        tmdb_genres = details.get("genres", [])
        primary_tmdb_genre_id = categorization_service.choose_primary_tmdb_genre_id(tmdb_genres)

        for g in tmdb_genres:
            genre_obj = (
                await db.execute(select(Genre).where(Genre.tmdb_genre_id == g["id"]))
            ).scalar_one_or_none()
            if not genre_obj:
                genre_obj = Genre(tmdb_genre_id=g["id"], name=g["name"])
                db.add(genre_obj)
                await db.flush()

            db.add(
                MovieGenre(
                    movie_id=movie.id,
                    genre_id=genre_obj.id,
                    is_primary=(g["id"] == primary_tmdb_genre_id),
                )
            )

        # Save cast & crew (FR-033)
        seen_credits: set[tuple[int, str]] = set()
        for member in details.get("cast", []) + details.get("crew", []):
            key = (member["tmdb_person_id"], member["role"])
            if key in seen_credits:
                continue
            seen_credits.add(key)

            person = (
                await db.execute(
                    select(Person).where(Person.tmdb_person_id == member["tmdb_person_id"])
                )
            ).scalar_one_or_none()
            if not person:
                person = Person(
                    tmdb_person_id=member["tmdb_person_id"],
                    name=member["name"],
                    profile_path=member.get("profile_path"),
                )
                db.add(person)
                await db.flush()

            db.add(
                MovieCredit(
                    movie_id=movie.id,
                    person_id=person.id,
                    role=member["role"],
                    character_name=member.get("character_name"),
                )
            )

        # Generate & validate AI sub-tags (FR-060, FR-061, FR-062)
        genre_names = [g["name"] for g in tmdb_genres]
        tags = await categorization_service.generate_and_validate_tags(
            db=db,
            title=movie.title,
            overview=movie.overview,
            genre_names=genre_names,
            keywords=details.get("keywords", []),
        )
        for tag in tags:
            db.add(MovieTag(movie_id=movie.id, tag_id=tag.id, assigned_by="AI"))

        # Initialize personal metadata row
        db.add(PersonalMovieData(movie_id=movie.id, watched_status="Not watched"))

        await db.commit()
        loaded = await self._load_movie_entity(db, movie.id)
        return self._serialize_movie(loaded, include_credits=True), True

    async def list_movies(
        self,
        db: AsyncSession,
        query: Optional[str] = None,
        genre_id: Optional[int] = None,
        tag_id: Optional[int] = None,
        min_rating: Optional[float] = None,
        year_from: Optional[int] = None,
        year_to: Optional[int] = None,
        sort_by: str = "created_at",
        sort_order: str = "desc",
    ) -> list[dict[str, Any]]:
        """Query, filter, and sort the local SQLite movie vault offline (FR-049 to FR-058)."""
        stmt = select(Movie).options(
            selectinload(Movie.genres).selectinload(MovieGenre.genre),
            selectinload(Movie.tags).selectinload(MovieTag.tag),
            selectinload(Movie.personal_data),
            selectinload(Movie.watchlist_entry),
        )

        if query:
            stmt = stmt.where(Movie.title.ilike(f"%{query.strip()}%"))
        if genre_id:
            stmt = stmt.join(MovieGenre).where(MovieGenre.genre_id == genre_id)
        if tag_id:
            stmt = stmt.join(MovieTag).where(MovieTag.tag_id == tag_id)
        if min_rating is not None:
            stmt = stmt.where(Movie.vote_average >= min_rating)
        if year_from:
            stmt = stmt.where(Movie.release_date >= f"{year_from}-01-01")
        if year_to:
            stmt = stmt.where(Movie.release_date <= f"{year_to}-12-31")

        sort_columns = {
            "title": Movie.title,
            "release_date": Movie.release_date,
            "vote_average": Movie.vote_average,
            "runtime": Movie.runtime,
            "created_at": Movie.created_at,
            "updated_at": Movie.updated_at,
        }
        col = sort_columns.get(sort_by, Movie.created_at)
        stmt = stmt.order_by(asc(col) if sort_order.lower() == "asc" else desc(col))

        movies = (await db.execute(stmt)).scalars().unique().all()
        return [self._serialize_movie(m, include_credits=False) for m in movies]

    async def get_movie(self, db: AsyncSession, movie_id: int) -> dict[str, Any]:
        movie = await self._load_movie_entity(db, movie_id)
        if not movie:
            raise VaultNotFoundError(f"Movie with local id {movie_id} not found in vault.")
        return self._serialize_movie(movie, include_credits=True)

    async def update_personal_data(
        self,
        db: AsyncSession,
        movie_id: int,
        watched_status: Optional[str] = None,
        personal_rating: Optional[float] = None,
        personal_notes: Optional[str] = None,
    ) -> dict[str, Any]:
        movie = await self._load_movie_entity(db, movie_id)
        if not movie:
            raise VaultNotFoundError(f"Movie with local id {movie_id} not found in vault.")

        if not movie.personal_data:
            movie.personal_data = PersonalMovieData(movie_id=movie.id)
            db.add(movie.personal_data)

        if watched_status is not None:
            movie.personal_data.watched_status = watched_status
        if personal_rating is not None:
            movie.personal_data.personal_rating = personal_rating
        if personal_notes is not None:
            movie.personal_data.personal_notes = personal_notes

        await db.commit()
        refreshed = await self._load_movie_entity(db, movie_id)
        return self._serialize_movie(refreshed, include_credits=True)

    async def recategorize_movie(self, db: AsyncSession, movie_id: int) -> dict[str, Any]:
        """Re-run AI sub-tag categorization while keeping user-assigned tags (FR-068)."""
        movie = await self._load_movie_entity(db, movie_id)
        if not movie:
            raise VaultNotFoundError(f"Movie with local id {movie_id} not found in vault.")

        # Remove previous AI tags, preserve user tags
        for mt in list(movie.tags):
            if mt.assigned_by == "AI":
                await db.delete(mt)
        await db.flush()

        existing_user_tag_ids = {mt.tag_id for mt in movie.tags if mt.assigned_by == "user"}
        genre_names = [mg.genre.name for mg in movie.genres]

        new_tags = await categorization_service.generate_and_validate_tags(
            db=db,
            title=movie.title,
            overview=movie.overview,
            genre_names=genre_names,
            keywords=[],
        )
        for tag in new_tags:
            if tag.id not in existing_user_tag_ids:
                db.add(MovieTag(movie_id=movie.id, tag_id=tag.id, assigned_by="AI"))

        await db.commit()
        refreshed = await self._load_movie_entity(db, movie_id)
        return self._serialize_movie(refreshed, include_credits=True)

    async def delete_movie(self, db: AsyncSession, movie_id: int) -> None:
        movie = (await db.execute(select(Movie).where(Movie.id == movie_id))).scalar_one_or_none()
        if not movie:
            raise VaultNotFoundError(f"Movie with local id {movie_id} not found in vault.")
        await db.delete(movie)
        await db.commit()
    async def get_facets(self, db: AsyncSession) -> dict[str, Any]:
        """Return live counts for Vault sidebar facets (genres, AI vs. user sub-tags, watched status)."""
        genres = await self.list_genres(db)
        tags = await self.list_tags(db)

        status_rows = (
            await db.execute(
                select(PersonalMovieData.watched_status, func.count(PersonalMovieData.id)).group_by(
                    PersonalMovieData.watched_status
                )
            )
        ).all()
        status_counts = {status or "Not watched": count for status, count in status_rows}
        total_movies = (await db.execute(select(func.count(Movie.id)))).scalar() or 0

        return {
            "total_movies": total_movies,
            "genres": genres,
            "tags": tags,
            "status_counts": {
                "Watched": status_counts.get("Watched", 0),
                "Watching": status_counts.get("Watching", 0),
                "Not watched": status_counts.get("Not watched", 0),
            },
        }

    async def update_movie_tags(
        self,
        db: AsyncSession,
        movie_id: int,
        add_tags: list[str],
        remove_tag_ids: list[int],
    ) -> dict[str, Any]:
        """Add custom user tags (filled pills) or remove existing tags from a saved movie."""
        movie = await self._load_movie_entity(db, movie_id)
        if not movie:
            raise VaultNotFoundError(f"Movie with local id {movie_id} not found in vault.")

        if remove_tag_ids:
            await db.execute(
                delete(MovieTag).where(
                    MovieTag.movie_id == movie_id,
                    MovieTag.tag_id.in_(remove_tag_ids),
                )
            )
            await db.flush()

        existing_tag_ids = {mt.tag_id for mt in movie.tags if mt.tag_id not in set(remove_tag_ids)}
        for raw_name in add_tags:
            norm = categorization_service.normalize_tag_name(raw_name)
            if not norm or len(norm) > 60:
                continue
            tag_obj = (
                await db.execute(select(Tag).where(func.lower(Tag.name) == norm.lower()))
            ).scalar_one_or_none()
            if not tag_obj:
                tag_obj = Tag(name=norm, category="Custom", created_by="user")
                db.add(tag_obj)
                await db.flush()

            if tag_obj.id not in existing_tag_ids:
                db.add(MovieTag(movie_id=movie.id, tag_id=tag_obj.id, assigned_by="user"))
                existing_tag_ids.add(tag_obj.id)

        await db.commit()
        refreshed = await self._load_movie_entity(db, movie_id)
        return self._serialize_movie(refreshed, include_credits=True)

    async def refresh_movie_metadata(self, db: AsyncSession, movie_id: int) -> dict[str, Any]:
        """Re-fetch fresh TMDB metadata for an existing saved movie while preserving user notes/tags."""
        movie = await self._load_movie_entity(db, movie_id)
        if not movie:
            raise VaultNotFoundError(f"Movie with local id {movie_id} not found in vault.")

        details = await tmdb_service.get_movie_details(movie.tmdb_id)
        movie.title = details["title"]
        movie.original_title = details.get("original_title")
        movie.overview = details.get("overview")
        movie.release_date = details.get("release_date")
        movie.runtime = details.get("runtime")
        movie.original_language = details.get("original_language")
        movie.poster_path = details.get("poster_path")
        movie.backdrop_path = details.get("backdrop_path")
        movie.popularity = details.get("popularity")
        movie.vote_average = details.get("vote_average")
        movie.vote_count = details.get("vote_count")

        await db.commit()
        refreshed = await self._load_movie_entity(db, movie_id)
        return self._serialize_movie(refreshed, include_credits=True)

    async def list_genres(self, db: AsyncSession) -> list[dict[str, Any]]:
        stmt = (
            select(Genre.id, Genre.tmdb_genre_id, Genre.name, func.count(MovieGenre.movie_id).label("movie_count"))
            .outerjoin(MovieGenre, Genre.id == MovieGenre.genre_id)
            .group_by(Genre.id)
            .order_by(Genre.name.asc())
        )
        rows = (await db.execute(stmt)).all()
        return [
            {
                "id": r.id,
                "tmdb_genre_id": r.tmdb_genre_id,
                "name": r.name,
                "movie_count": r.movie_count,
            }
            for r in rows
        ]

    async def list_tags(self, db: AsyncSession) -> list[dict[str, Any]]:
        stmt = (
            select(Tag.id, Tag.name, Tag.category, Tag.created_by, func.count(MovieTag.movie_id).label("movie_count"))
            .outerjoin(MovieTag, Tag.id == MovieTag.tag_id)
            .group_by(Tag.id)
            .order_by(desc("movie_count"), Tag.name.asc())
        )
        rows = (await db.execute(stmt)).all()
        return [
            {
                "id": r.id,
                "name": r.name,
                "category": r.category,
                "created_by": r.created_by,
                "movie_count": r.movie_count,
            }
            for r in rows
        ]


vault_service = VaultService()