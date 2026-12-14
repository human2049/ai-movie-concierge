from typing import Any, Optional
import httpx
from config import settings
from services.image_cache_service import image_cache_service


class TMDBServiceError(Exception):
    """Raised when TMDB API communication or authentication fails."""

    def __init__(self, message: str, status_code: int = 502):
        self.message = message
        self.status_code = status_code
        super().__init__(message)


class TMDBService:
    def __init__(self) -> None:
        self.base_url = settings.TMDB_BASE_URL
        self.image_base_url = settings.TMDB_IMAGE_BASE_URL

    def _get_headers(self) -> dict[str, str]:
        if not settings.TMDB_READ_TOKEN:
            raise TMDBServiceError(
                "TMDB_READ_TOKEN is missing. Add it to your .env file.",
                status_code=500,
            )
        return {
            "Authorization": f"Bearer {settings.TMDB_READ_TOKEN}",
            "Accept": "application/json",
        }

    def build_image_url(self, path: Optional[str], size: str = "w342") -> Optional[str]:
        return image_cache_service.build_local_url(path, size=size)

    async def _request(self, endpoint: str, params: Optional[dict[str, Any]] = None) -> dict[str, Any]:
        url = f"{self.base_url}{endpoint}"
        try:
            async with httpx.AsyncClient(timeout=15.0) as client:
                response = await client.get(url, headers=self._get_headers(), params=params)
                response.raise_for_status()
                return response.json()
        except TMDBServiceError:
            raise
        except httpx.HTTPStatusError as exc:
            status = exc.response.status_code
            if status == 401:
                raise TMDBServiceError("Invalid TMDB API credentials.", status_code=401) from exc
            if status == 404:
                raise TMDBServiceError("Movie or resource not found on TMDB.", status_code=404) from exc
            if status == 429:
                raise TMDBServiceError("TMDB API rate limit exceeded. Try again shortly.", status_code=429) from exc
            raise TMDBServiceError(f"TMDB API error ({status}).", status_code=502) from exc
        except httpx.RequestError as exc:
            raise TMDBServiceError("Unable to reach TMDB API. Check your internet connection.", status_code=503) from exc

    async def get_official_genres(self) -> list[dict[str, Any]]:
        """Fetch TMDB's official movie genre list."""
        data = await self._request("/genre/movie/list", params={"language": "en-US"})
        return data.get("genres", [])

    async def search_movies(
        self,
        query: str,
        year: Optional[int] = None,
        page: int = 1,
    ) -> list[dict[str, Any]]:
        """Search TMDB movies by title (FR-031)."""
        params: dict[str, Any] = {
            "query": query,
            "include_adult": False,
            "language": "en-US",
            "page": page,
        }
        if year:
            params["primary_release_year"] = year

        data = await self._request("/search/movie", params=params)
        return [self._normalize_summary(item) for item in data.get("results", [])]

    async def discover_movies(
        self,
        genre_ids: Optional[list[int]] = None,
        min_rating: Optional[float] = None,
        year_from: Optional[int] = None,
        year_to: Optional[int] = None,
        max_runtime: Optional[int] = None,
        language: Optional[str] = None,
        with_people: Optional[list[int]] = None,
        sort_by: str = "popularity.desc",
        page: int = 1,
    ) -> list[dict[str, Any]]:
        """Discover TMDB movies using structured filters."""
        params: dict[str, Any] = {
            "include_adult": False,
            "language": "en-US",
            "sort_by": sort_by,
            "vote_count.gte": 50,
            "page": page,
        }
        if genre_ids:
            params["with_genres"] = ",".join(str(g) for g in genre_ids)
        if min_rating is not None:
            params["vote_average.gte"] = min_rating
        if year_from:
            params["primary_release_date.gte"] = f"{year_from}-01-01"
        if year_to:
            params["primary_release_date.lte"] = f"{year_to}-12-31"
        if max_runtime:
            params["with_runtime.lte"] = max_runtime
        if language:
            params["with_original_language"] = language
        if with_people:
            params["with_people"] = ",".join(str(p) for p in with_people)

        data = await self._request("/discover/movie", params=params)
        return [self._normalize_summary(item) for item in data.get("results", [])]

    async def get_movie_details(self, tmdb_id: int) -> dict[str, Any]:
        """Fetch full verified metadata, cast, crew, and keywords for a TMDB movie ID (FR-032, FR-033)."""
        data = await self._request(
            f"/movie/{tmdb_id}",
            params={
                "language": "en-US",
                "append_to_response": "credits,keywords",
            },
        )

        credits = data.get("credits", {})
        cast = [
            {
                "tmdb_person_id": member["id"],
                "name": member["name"],
                "role": "Actor",
                "character_name": member.get("character"),
                "profile_path": member.get("profile_path"),
            }
            for member in credits.get("cast", [])[:12]
        ]

        important_jobs = {"Director", "Writer", "Screenplay", "Producer"}
        crew = [
            {
                "tmdb_person_id": member["id"],
                "name": member["name"],
                "role": member["job"],
                "character_name": None,
                "profile_path": member.get("profile_path"),
            }
            for member in credits.get("crew", [])
            if member.get("job") in important_jobs
        ][:10]

        keywords = [kw["name"] for kw in data.get("keywords", {}).get("keywords", [])]

        return {
            "tmdb_id": data["id"],
            "title": data.get("title", ""),
            "original_title": data.get("original_title"),
            "overview": data.get("overview"),
            "release_date": data.get("release_date"),
            "runtime": data.get("runtime"),
            "original_language": data.get("original_language"),
           "poster_path": data.get("poster_path"),
            "poster_url": self.build_image_url(data.get("poster_path"), size="w342"),
            "backdrop_path": data.get("backdrop_path"),
            "backdrop_url": self.build_image_url(data.get("backdrop_path"), size="w780"),
            "genres": data.get("genres", []),
            "production_companies": [c["name"] for c in data.get("production_companies", [])],
            "production_countries": [c["name"] for c in data.get("production_countries", [])],
            "spoken_languages": [lang["english_name"] for lang in data.get("spoken_languages", [])],
            "popularity": data.get("popularity"),
            "vote_average": data.get("vote_average"),
            "vote_count": data.get("vote_count"),
            "cast": cast,
            "crew": crew,
            "keywords": keywords,
        }

    async def search_person(self, name: str) -> list[dict[str, Any]]:
        """Search TMDB for actors or directors by name."""
        data = await self._request("/search/person", params={"query": name, "language": "en-US"})
        return [
            {
                "tmdb_person_id": p["id"],
                "name": p["name"],
                "known_for_department": p.get("known_for_department"),
            }
            for p in data.get("results", [])[:5]
        ]

    async def get_movie_reviews(self, tmdb_id: int) -> list[dict[str, Any]]:
        """Fetch user reviews from TMDB for a movie."""
        data = await self._request(f"/movie/{tmdb_id}/reviews", params={"language": "en-US", "page": 1})
        return [
            {
                "source_name": "TMDB",
                "reviewer_name": r.get("author"),
                "review_title": f"Review by {r.get('author', 'TMDB User')}",
                "review_url": r.get("url"),
                "review_date": r.get("created_at"),
                "rating": r.get("author_details", {}).get("rating"),
                "review_text": r.get("content"),
                "review_type": "audience",
            }
            for r in data.get("results", [])
        ]

    def _normalize_summary(self, item: dict[str, Any]) -> dict[str, Any]:
        return {
            "tmdb_id": item["id"],
            "title": item.get("title", ""),
            "original_title": item.get("original_title"),
            "overview": item.get("overview"),
            "release_date": item.get("release_date"),
            "original_language": item.get("original_language"),
            "poster_path": item.get("poster_path"),
            "poster_url": self.build_image_url(item.get("poster_path")),
            "genre_ids": item.get("genre_ids", []),
            "popularity": item.get("popularity"),
            "vote_average": item.get("vote_average"),
            "vote_count": item.get("vote_count"),
        }


tmdb_service = TMDBService()