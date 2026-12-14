from contextlib import asynccontextmanager
from pathlib import Path
from typing import Optional
from fastapi import FastAPI, HTTPException, Query
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from database import AsyncSessionLocal, init_db
from routers.chat import router as chat_router
from routers.movies import router as movies_router
from routers.user import router as user_router
from schemas.api_schemas import TMDBMovieDetail, TMDBMovieSummary
from services.ai_service import AIServiceError
from services.categorization_service import categorization_service
from services.image_cache_service import image_cache_service
from services.tmdb_service import TMDBServiceError, tmdb_service
from services.vault_service import VaultNotFoundError


@asynccontextmanager
async def lifespan(app: FastAPI):
    await init_db()
    async with AsyncSessionLocal() as db:
        await categorization_service.seed_genres_and_tags(db)
    yield


app = FastAPI(
    title="Concierge — AI Movie Concierge & Film Vault",
    version="1.0.0",
    lifespan=lifespan,
)

app.include_router(movies_router)
app.include_router(chat_router)
app.include_router(user_router)


@app.exception_handler(TMDBServiceError)
async def tmdb_exception_handler(request, exc: TMDBServiceError):
    return JSONResponse(status_code=exc.status_code, content={"detail": exc.message})


@app.exception_handler(AIServiceError)
async def ai_exception_handler(request, exc: AIServiceError):
    return JSONResponse(status_code=exc.status_code, content={"detail": exc.message})


@app.exception_handler(VaultNotFoundError)
async def vault_not_found_handler(request, exc: VaultNotFoundError):
    return JSONResponse(status_code=404, content={"detail": exc.message})


@app.get("/api/images/{size}/{file_path:path}", include_in_schema=False)
async def get_cached_image(size: str, file_path: str):
    cached = await image_cache_service.get_or_fetch_image(size=size, file_path=file_path)
    if not cached:
        raise HTTPException(status_code=404, detail="Image not found.")
    media_type = "image/png" if cached.suffix.lower() == ".png" else "image/jpeg"
    return FileResponse(cached, media_type=media_type)


@app.get("/api/tmdb/search", response_model=list[TMDBMovieSummary])
async def search_tmdb(
    query: str = Query(..., min_length=1, description="Movie title to search"),
    year: Optional[int] = Query(None, description="Optional release year filter"),
):
    return await tmdb_service.search_movies(query=query, year=year)


@app.get("/api/tmdb/movie/{tmdb_id}", response_model=TMDBMovieDetail)
async def get_tmdb_movie(tmdb_id: int):
    if tmdb_id <= 0:
        raise HTTPException(status_code=400, detail="tmdb_id must be a positive integer.")
    return await tmdb_service.get_movie_details(tmdb_id=tmdb_id)


# Serve compiled React frontend (web/dist) when built
WEB_DIST = Path("web/dist")


@app.get("/assets/{file_path:path}", include_in_schema=False)
async def serve_web_assets(file_path: str):
    assets_root = (WEB_DIST / "assets").resolve()
    asset_file = (assets_root / file_path).resolve()
    if assets_root in asset_file.parents and asset_file.is_file():
        return FileResponse(asset_file)
    raise HTTPException(status_code=404, detail="Asset not found")


@app.get("/{full_path:path}", include_in_schema=False)
async def serve_spa(full_path: str):
    if full_path.startswith(("api/", "assets/")) or full_path in {"docs", "openapi.json", "redoc"}:
        raise HTTPException(status_code=404, detail="Not found")
    index_file = WEB_DIST / "index.html"
    if index_file.exists():
        return FileResponse(index_file)
    return {
        "app": "Concierge — AI Movie Concierge & Film Vault",
        "backend": "ready",
        "next_step": "Build the React frontend in web/ (Step 7B)",
        "docs": "http://127.0.0.1:8000/docs",
    }