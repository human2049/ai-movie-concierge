import os
from dotenv import load_dotenv

load_dotenv()


class Settings:
    GEMINI_API_KEY: str = os.getenv("GEMINI_API_KEY", "")
    TMDB_READ_TOKEN: str = os.getenv("TMDB_READ_TOKEN", "")
    DATABASE_URL: str = os.getenv("DATABASE_URL", "sqlite+aiosqlite:///./movies.db")

    GEMINI_MODEL: str = os.getenv("GEMINI_MODEL", "gemini-3.5-flash-lite")
    TMDB_BASE_URL: str = "https://api.themoviedb.org/3"
    TMDB_IMAGE_BASE_URL: str = "https://image.tmdb.org/t/p/w500"

    # Priority order used to pick one primary genre when TMDB returns multiple genres
    GENRE_PRIORITY: list[str] = [
        "Science Fiction",
        "Mystery",
        "Thriller",
        "Horror",
        "Fantasy",
        "Action",
        "Adventure",
        "Crime",
        "Drama",
        "Romance",
        "Comedy",
        "Animation",
        "Documentary",
        "War",
        "Western",
    ]


settings = Settings()