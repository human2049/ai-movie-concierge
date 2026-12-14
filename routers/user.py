import csv
import io
from pathlib import Path
from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import FileResponse, Response
from google import genai
from sqlalchemy import delete, desc, func, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload
from config import settings
from database import get_db
from models.entities import (
    Genre,
    Movie,
    MovieGenre,
    MovieTag,
    PersonalMovieData,
    Review,
    ReviewSummary,
    Tag,
    UserPreference,
    Watchlist,
)
from schemas.api_schemas import (
    CollectionStatisticsOut,
    MovieReviewsResponse,
    PreferenceItem,
    UpdateApiKeysRequest,
    UpdatePreferencesRequest,
    WatchlistAddRequest,
    WatchlistItemOut,
)
from services.review_service import review_service
from services.tmdb_service import tmdb_service
from services.vault_service import VaultNotFoundError, vault_service

router = APIRouter(prefix="/api", tags=["Reviews, Watchlist, Settings & User Data"])


# --- Review Endpoints ---


@router.get("/movies/{movie_id}/reviews", response_model=MovieReviewsResponse)
async def get_movie_reviews(movie_id: int, db: AsyncSession = Depends(get_db)):
    return await review_service.fetch_and_cache_reviews(db, movie_id, force_refresh=False)


@router.post("/movies/{movie_id}/reviews/refresh", response_model=MovieReviewsResponse)
async def refresh_movie_reviews(movie_id: int, db: AsyncSession = Depends(get_db)):
    return await review_service.fetch_and_cache_reviews(db, movie_id, force_refresh=True)


@router.post("/movies/{movie_id}/reviews/summarize", response_model=MovieReviewsResponse)
async def summarize_movie_reviews(movie_id: int, db: AsyncSession = Depends(get_db)):
    return await review_service.regenerate_summary_only(db, movie_id)


# --- Watchlist Endpoints ---


@router.get("/watchlist", response_model=list[WatchlistItemOut])
async def get_watchlist(db: AsyncSession = Depends(get_db)):
    stmt = (
        select(Watchlist)
        .options(
            selectinload(Watchlist.movie).selectinload(Movie.genres).selectinload(MovieGenre.genre),
            selectinload(Watchlist.movie).selectinload(Movie.tags).selectinload(MovieTag.tag),
            selectinload(Watchlist.movie).selectinload(Movie.personal_data),
            selectinload(Watchlist.movie).selectinload(Movie.watchlist_entry),
        )
        .order_by(desc(Watchlist.priority), desc(Watchlist.added_at))
    )
    entries = (await db.execute(stmt)).scalars().all()
    return [
        {
            "watchlist_id": entry.id,
            "priority": entry.priority,
            "added_at": entry.added_at,
            "movie": vault_service._serialize_movie(entry.movie, include_credits=False),
        }
        for entry in entries
    ]


@router.post("/watchlist")
async def add_to_watchlist(payload: WatchlistAddRequest, db: AsyncSession = Depends(get_db)):
    local_movie_id = payload.movie_id

    if local_movie_id is None and payload.tmdb_id is not None:
        saved_movie, _ = await vault_service.save_movie_by_tmdb_id(db, payload.tmdb_id)
        local_movie_id = saved_movie["id"]

    if local_movie_id is None:
        raise HTTPException(status_code=400, detail="Provide either movie_id or tmdb_id.")

    movie = (await db.execute(select(Movie).where(Movie.id == local_movie_id))).scalar_one_or_none()
    if not movie:
        raise VaultNotFoundError(f"Movie with local id {local_movie_id} not found in vault.")

    existing = (
        await db.execute(select(Watchlist).where(Watchlist.movie_id == local_movie_id))
    ).scalar_one_or_none()
    if existing:
        existing.priority = payload.priority
        await db.commit()
        return {
            "added": False,
            "message": "Movie already in watchlist (priority updated).",
            "movie_id": local_movie_id,
        }

    db.add(Watchlist(movie_id=local_movie_id, priority=payload.priority))
    await db.commit()
    return {"added": True, "message": f"Added '{movie.title}' to watchlist.", "movie_id": local_movie_id}


@router.delete("/watchlist/{movie_id}")
async def remove_from_watchlist(movie_id: int, db: AsyncSession = Depends(get_db)):
    entry = (
        await db.execute(select(Watchlist).where(Watchlist.movie_id == movie_id))
    ).scalar_one_or_none()
    if not entry:
        raise HTTPException(status_code=404, detail="Movie is not in the watchlist.")
    await db.delete(entry)
    await db.commit()
    return {"removed": True, "movie_id": movie_id}


# --- Preferences & Collection Statistics ---


@router.get("/preferences", response_model=list[PreferenceItem])
async def get_preferences(db: AsyncSession = Depends(get_db)):
    rows = (await db.execute(select(UserPreference))).scalars().all()
    return [
        {
            "preference_type": r.preference_type,
            "preference_value": r.preference_value,
            "preference_weight": r.preference_weight,
        }
        for r in rows
    ]


@router.put("/preferences", response_model=list[PreferenceItem])
async def update_preferences(payload: UpdatePreferencesRequest, db: AsyncSession = Depends(get_db)):
    await db.execute(delete(UserPreference))
    for pref in payload.preferences:
        db.add(
            UserPreference(
                preference_type=pref.preference_type,
                preference_value=pref.preference_value,
                preference_weight=pref.preference_weight,
            )
        )
    await db.commit()
    return payload.preferences


@router.get("/statistics", response_model=CollectionStatisticsOut)
async def get_collection_statistics(db: AsyncSession = Depends(get_db)):
    total_movies = (await db.execute(select(func.count(Movie.id)))).scalar() or 0
    watchlist_count = (await db.execute(select(func.count(Watchlist.id)))).scalar() or 0

    status_rows = (
        await db.execute(
            select(PersonalMovieData.watched_status, func.count(PersonalMovieData.id)).group_by(
                PersonalMovieData.watched_status
            )
        )
    ).all()
    watched_breakdown = {status or "Not watched": count for status, count in status_rows}

    genre_rows = (
        await db.execute(
            select(Genre.name, func.count(MovieGenre.movie_id).label("count"))
            .join(MovieGenre, Genre.id == MovieGenre.genre_id)
            .group_by(Genre.id)
            .order_by(desc("count"))
        )
    ).all()
    movies_by_genre = [{"genre": name, "count": count} for name, count in genre_rows]

    tag_rows = (
        await db.execute(
            select(Tag.name, func.count(MovieTag.movie_id).label("count"))
            .join(MovieTag, Tag.id == MovieTag.tag_id)
            .group_by(Tag.id)
            .order_by(desc("count"))
            .limit(10)
        )
    ).all()
    top_tags = [{"tag": name, "count": count} for name, count in tag_rows]

    avg_personal = (
        await db.execute(
            select(func.avg(PersonalMovieData.personal_rating)).where(
                PersonalMovieData.personal_rating.is_not(None)
            )
        )
    ).scalar()

    return {
        "total_movies": total_movies,
        "watchlist_count": watchlist_count,
        "watched_breakdown": watched_breakdown,
        "movies_by_genre": movies_by_genre,
        "top_tags": top_tags,
        "average_personal_rating": round(float(avg_personal), 2) if avg_personal is not None else None,
    }


# --- Health, Settings, Export & Backup ---


@router.get("/health")
async def get_system_health():
    tmdb_ok = False
    try:
        genres = await tmdb_service.get_official_genres()
        tmdb_ok = len(genres) > 0
    except Exception:
        tmdb_ok = False

    gemini_configured = bool(settings.GEMINI_API_KEY and len(settings.GEMINI_API_KEY) > 10)
    return {
        "status": "ok",
        "gemini": {
            "connected": gemini_configured,
            "model": settings.GEMINI_MODEL,
        },
        "tmdb": {
            "connected": tmdb_ok,
        },
    }


@router.post("/settings/test/{provider}")
async def test_provider_connection(provider: str):
    if provider == "tmdb":
        genres = await tmdb_service.get_official_genres()
        return {"ok": True, "provider": "tmdb", "message": f"Connected to TMDB ({len(genres)} genres loaded)."}
    if provider == "gemini":
        if not settings.GEMINI_API_KEY:
            raise HTTPException(status_code=400, detail="GEMINI_API_KEY is not configured.")
        try:
            client = genai.Client(api_key=settings.GEMINI_API_KEY)
            resp = await client.aio.models.generate_content(
                model=settings.GEMINI_MODEL,
                contents="Reply with OK.",
            )
            return {"ok": bool(resp.text), "provider": "gemini", "message": f"Connected to {settings.GEMINI_MODEL}."}
        except Exception as exc:
            raise HTTPException(status_code=502, detail=f"Gemini connection failed: {exc}") from exc
    raise HTTPException(status_code=400, detail="Unknown provider. Use 'tmdb' or 'gemini'.")


@router.put("/settings/keys")
async def update_settings_keys(payload: UpdateApiKeysRequest):
    """Write-only update of API keys/model in memory and .env (NFR-010)."""
    env_path = Path(".env")
    lines = env_path.read_text(encoding="utf-8").splitlines() if env_path.exists() else []
    env_map: dict[str, str] = {}
    for line in lines:
        if "=" in line and not line.strip().startswith("#"):
            k, v = line.split("=", 1)
            env_map[k.strip()] = v.strip()

    if payload.gemini_api_key:
        settings.GEMINI_API_KEY = payload.gemini_api_key.strip()
        env_map["GEMINI_API_KEY"] = settings.GEMINI_API_KEY
    if payload.tmdb_read_token:
        settings.TMDB_READ_TOKEN = payload.tmdb_read_token.strip()
        env_map["TMDB_READ_TOKEN"] = settings.TMDB_READ_TOKEN
    if payload.gemini_model:
        settings.GEMINI_MODEL = payload.gemini_model.strip()
        env_map["GEMINI_MODEL"] = settings.GEMINI_MODEL

    env_path.write_text("\n".join(f"{k}={v}" for k, v in env_map.items()) + "\n", encoding="utf-8")
    return {"saved": True, "gemini_model": settings.GEMINI_MODEL}


@router.post("/settings/clear-cache")
async def clear_review_cache(db: AsyncSession = Depends(get_db)):
    await db.execute(delete(Review))
    await db.execute(delete(ReviewSummary))
    await db.commit()
    return {"cleared": True}


@router.get("/export")
async def export_vault(
    format: str = Query("json", pattern="^(json|csv)$"),
    db: AsyncSession = Depends(get_db),
):
    movies = await vault_service.list_movies(db=db, sort_by="title", sort_order="asc")
    if format == "csv":
        buf = io.StringIO()
        writer = csv.writer(buf)
        writer.writerow([
            "id",
            "tmdb_id",
            "title",
            "release_date",
            "primary_genre",
            "tmdb_rating",
            "watched_status",
            "personal_rating",
            "tags",
        ])
        for m in movies:
            writer.writerow([
                m["id"],
                m["tmdb_id"],
                m["title"],
                m.get("release_date") or "",
                m.get("primary_genre") or "",
                m.get("vote_average") or "",
                m["personal_data"]["watched_status"],
                m["personal_data"].get("personal_rating") or "",
                "; ".join(t["name"] for t in m.get("tags", [])),
            ])
        return Response(
            content=buf.getvalue(),
            media_type="text/csv",
            headers={"Content-Disposition": 'attachment; filename="cinemind-vault.csv"'},
        )
    return {"total_exported": len(movies), "movies": movies}


@router.get("/backup")
async def download_sqlite_backup():
    db_file = Path("movies.db")
    if not db_file.exists():
        raise HTTPException(status_code=404, detail="movies.db not found.")
    return FileResponse(
        path=db_file,
        media_type="application/octet-stream",
        filename="cinemind-backup.db",
    )