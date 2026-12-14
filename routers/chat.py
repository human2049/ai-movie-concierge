from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import StreamingResponse
from sqlalchemy import delete
from sqlalchemy.ext.asyncio import AsyncSession
from database import get_db
from models.entities import Conversation
from schemas.api_schemas import (
    ChatRequest,
    ChatResponse,
    ConversationDetailOut,
    ConversationSummaryOut,
    DiscoverRequest,
    DiscoverResponse,
    IdentifyRequest,
    IdentifyResponse,
)
from services.ai_service import ai_service

router = APIRouter(prefix="/api", tags=["AI Concierge, Identify & Discover"])


@router.post("/chat", response_model=ChatResponse)
async def chat_with_concierge(payload: ChatRequest, db: AsyncSession = Depends(get_db)):
    if not payload.message.strip():
        raise HTTPException(status_code=400, detail="Message cannot be empty.")
    return await ai_service.process_chat(
        db=db,
        user_message=payload.message,
        conversation_id=payload.conversation_id,
    )


@router.post("/chat/stream")
async def stream_chat_with_concierge(payload: ChatRequest, db: AsyncSession = Depends(get_db)):
    if not payload.message.strip():
        raise HTTPException(status_code=400, detail="Message cannot be empty.")
    return StreamingResponse(
        ai_service.stream_chat(
            db=db,
            user_message=payload.message,
            conversation_id=payload.conversation_id,
        ),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "X-Accel-Buffering": "no",
        },
    )


@router.post("/identify", response_model=IdentifyResponse)
async def identify_forgotten_movie(payload: IdentifyRequest, db: AsyncSession = Depends(get_db)):
    if not payload.clues_text.strip() and not payload.existing_clues:
        raise HTTPException(status_code=400, detail="Provide at least one clue.")
    return await ai_service.identify_from_clues(
        db=db,
        clues_text=payload.clues_text,
        existing_clues=payload.existing_clues,
        rejected_tmdb_ids=payload.rejected_tmdb_ids,
    )


@router.post("/discover", response_model=DiscoverResponse)
async def discover_movies(payload: DiscoverRequest, db: AsyncSession = Depends(get_db)):
    return await ai_service.discover_by_filters(
        db=db,
        mood=payload.mood,
        genres=payload.genres,
        exclude_genres=payload.exclude_genres,
        hidden_gems=payload.hidden_gems,
        similar_to=payload.similar_to,
    )


@router.get("/chat/history", response_model=list[ConversationSummaryOut])
async def get_chat_history(db: AsyncSession = Depends(get_db)):
    return await ai_service.list_conversations(db)


@router.get("/chat/{conversation_id}", response_model=ConversationDetailOut)
async def get_conversation_detail(conversation_id: int, db: AsyncSession = Depends(get_db)):
    conv = await ai_service.get_conversation(db, conversation_id)
    if not conv:
        raise HTTPException(status_code=404, detail="Conversation not found.")
    return conv


@router.delete("/chat/{conversation_id}")
async def delete_conversation(conversation_id: int, db: AsyncSession = Depends(get_db)):
    deleted = await ai_service.delete_conversation(db, conversation_id)
    if not deleted:
        raise HTTPException(status_code=404, detail="Conversation not found.")
    return {"deleted": True, "conversation_id": conversation_id}


@router.delete("/chat")
async def delete_all_conversations(db: AsyncSession = Depends(get_db)):
    await db.execute(delete(Conversation))
    await db.commit()
    return {"deleted_all": True}