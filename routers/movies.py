from typing import Optional
from fastapi import APIRouter, Depends, Query
from sqlalchemy.ext.asyncio import AsyncSession
from database import get_db
from schemas.api_schemas import (
    GenreSummaryOut,
    SaveMovieRequest,
    SaveMovieResponse,
    TagSummaryOut,
    UpdatePersonalMovieRequest,
    VaultMovieOut,
)
from services.vault_service import vault_service
from schemas.api_schemas import UpdateMovieTagsRequest

router = APIRouter(prefix="/api", tags=["Movie Vault & Categories"])


@router.post("/movies", response_model=SaveMovieResponse)
async def save_movie(payload: SaveMovieRequest, db: AsyncSession = Depends(get_db)):
    movie, created = await vault_service.save_movie_by_tmdb_id(db, payload.tmdb_id)
    msg = (
        f"Saved '{movie['title']}' to your vault and auto-assigned genres & sub-tags."
        if created
        else f"'{movie['title']}' is already in your vault (duplicate prevented)."
    )
    return {"created": created, "message": msg, "movie": movie}


@router.get("/movies", response_model=list[VaultMovieOut])
async def get_vault_movies(
    query: Optional[str] = Query(None, description="Search local titles"),
    genre_id: Optional[int] = Query(None, description="Filter by local genre ID"),
    tag_id: Optional[int] = Query(None, description="Filter by sub-tag ID"),
    min_rating: Optional[float] = Query(None, description="Minimum TMDB rating"),
    year_from: Optional[int] = Query(None, description="Release year from (YYYY)"),
    year_to: Optional[int] = Query(None, description="Release year to (YYYY)"),
    sort_by: str = Query("created_at", description="title, release_date, vote_average, runtime, created_at"),
    sort_order: str = Query("desc", description="asc or desc"),
    db: AsyncSession = Depends(get_db),
):
    return await vault_service.list_movies(
        db=db,
        query=query,
        genre_id=genre_id,
        tag_id=tag_id,
        min_rating=min_rating,
        year_from=year_from,
        year_to=year_to,
        sort_by=sort_by,
        sort_order=sort_order,
    )


@router.get("/movies/{movie_id}", response_model=VaultMovieOut)
async def get_vault_movie_detail(movie_id: int, db: AsyncSession = Depends(get_db)):
    return await vault_service.get_movie(db, movie_id)


@router.put("/movies/{movie_id}", response_model=VaultMovieOut)
async def update_vault_movie(
    movie_id: int,
    payload: UpdatePersonalMovieRequest,
    db: AsyncSession = Depends(get_db),
):
    return await vault_service.update_personal_data(
        db=db,
        movie_id=movie_id,
        watched_status=payload.watched_status,
        personal_rating=payload.personal_rating,
        personal_notes=payload.personal_notes,
    )


@router.post("/movies/{movie_id}/categorize", response_model=VaultMovieOut)
async def recategorize_vault_movie(movie_id: int, db: AsyncSession = Depends(get_db)):
    return await vault_service.recategorize_movie(db, movie_id)


@router.delete("/movies/{movie_id}")
async def delete_vault_movie(movie_id: int, db: AsyncSession = Depends(get_db)):
    await vault_service.delete_movie(db, movie_id)
    return {"deleted": True, "movie_id": movie_id}


@router.get("/genres", response_model=list[GenreSummaryOut])
async def get_genres(db: AsyncSession = Depends(get_db)):
    return await vault_service.list_genres(db)


@router.get("/genres/{genre_id}/movies", response_model=list[VaultMovieOut])
async def get_movies_by_genre(genre_id: int, db: AsyncSession = Depends(get_db)):
    return await vault_service.list_movies(db=db, genre_id=genre_id)


@router.get("/tags", response_model=list[TagSummaryOut])
async def get_tags(db: AsyncSession = Depends(get_db)):
    return await vault_service.list_tags(db)


@router.get("/tags/{tag_id}/movies", response_model=list[VaultMovieOut])
async def get_movies_by_tag(tag_id: int, db: AsyncSession = Depends(get_db)):
    return await vault_service.list_movies(db=db, tag_id=tag_id)

@router.get("/facets")
async def get_vault_facets(db: AsyncSession = Depends(get_db)):
    return await vault_service.get_facets(db)


@router.put("/movies/{movie_id}/tags", response_model=VaultMovieOut)
async def update_movie_tags(
    movie_id: int,
    payload: UpdateMovieTagsRequest,
    db: AsyncSession = Depends(get_db),
):
    return await vault_service.update_movie_tags(
        db=db,
        movie_id=movie_id,
        add_tags=payload.add_tags,
        remove_tag_ids=payload.remove_tag_ids,
    )


@router.post("/movies/{movie_id}/refresh", response_model=VaultMovieOut)
async def refresh_movie_metadata(movie_id: int, db: AsyncSession = Depends(get_db)):
    return await vault_service.refresh_movie_metadata(db, movie_id)