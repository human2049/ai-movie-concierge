from typing import Any,Optional
from pydantic import BaseModel


class GenreItem(BaseModel):
    id: int
    name: str


class CreditItem(BaseModel):
    tmdb_person_id: int
    name: str
    role: str
    character_name: Optional[str] = None
    profile_path: Optional[str] = None


class TMDBMovieSummary(BaseModel):
    tmdb_id: int
    title: str
    original_title: Optional[str] = None
    overview: Optional[str] = None
    release_date: Optional[str] = None
    original_language: Optional[str] = None
    poster_path: Optional[str] = None
    poster_url: Optional[str] = None
    genre_ids: list[int] = []
    popularity: Optional[float] = None
    vote_average: Optional[float] = None
    vote_count: Optional[int] = None


class TMDBMovieDetail(BaseModel):
    tmdb_id: int
    title: str
    original_title: Optional[str] = None
    overview: Optional[str] = None
    release_date: Optional[str] = None
    runtime: Optional[int] = None
    original_language: Optional[str] = None
    poster_path: Optional[str] = None
    poster_url: Optional[str] = None
    backdrop_path: Optional[str] = None
    backdrop_url: Optional[str] = None
    genres: list[GenreItem] = []
    production_companies: list[str] = []
    production_countries: list[str] = []
    spoken_languages: list[str] = []
    popularity: Optional[float] = None
    vote_average: Optional[float] = None
    vote_count: Optional[int] = None
    cast: list[CreditItem] = []
    crew: list[CreditItem] = []
    keywords: list[str] = []

class SaveMovieRequest(BaseModel):
    tmdb_id: int


class UpdatePersonalMovieRequest(BaseModel):
    watched_status: Optional[str] = None
    personal_rating: Optional[float] = None
    personal_notes: Optional[str] = None


class VaultGenreOut(BaseModel):
    id: int
    tmdb_genre_id: int
    name: str
    is_primary: bool


class VaultTagOut(BaseModel):
    id: int
    name: str
    category: Optional[str] = None
    assigned_by: str


class PersonalDataOut(BaseModel):
    watched_status: str
    personal_rating: Optional[float] = None
    personal_notes: Optional[str] = None


class VaultMovieOut(BaseModel):
    id: int
    tmdb_id: int
    title: str
    original_title: Optional[str] = None
    overview: Optional[str] = None
    release_date: Optional[str] = None
    runtime: Optional[int] = None
    original_language: Optional[str] = None
    poster_path: Optional[str] = None
    poster_url: Optional[str] = None
    backdrop_path: Optional[str] = None
    backdrop_url: Optional[str] = None
    popularity: Optional[float] = None
    vote_average: Optional[float] = None
    vote_count: Optional[int] = None
    primary_genre: Optional[str] = None
    genres: list[VaultGenreOut] = []
    tags: list[VaultTagOut] = []
    in_watchlist: bool = False
    personal_data: PersonalDataOut
    credits: Optional[list[CreditItem]] = None
    created_at: str
    updated_at: str


class SaveMovieResponse(BaseModel):
    created: bool
    message: str
    movie: VaultMovieOut


class GenreSummaryOut(BaseModel):
    id: int
    tmdb_genre_id: int
    name: str
    movie_count: int


class TagSummaryOut(BaseModel):
    id: int
    name: str
    category: Optional[str] = None
    created_by: str
    movie_count: int

class ChatRequest(BaseModel):
    message: str
    conversation_id: Optional[int] = None


class DiscoveredMovieCard(BaseModel):
    tmdb_id: int
    title: str
    release_date: Optional[str] = None
    overview: Optional[str] = None
    poster_url: Optional[str] = None
    vote_average: Optional[float] = None
    genres: list[str] = []
    match_reason: str
    confidence: Optional[str] = None
    match_score: Optional[int] = None        
    matched_clues: list[str] = []            
    unconfirmed_clues: list[str] = []        
    in_vault: bool = False
    local_movie_id: Optional[int] = None


class ChatResponse(BaseModel):
    conversation_id: int
    intent: str
    reply: str
    understood_chips: list[str] = []         
    follow_up_chips: list[str] = []          
    movies: list[DiscoveredMovieCard] = []


class ConversationSummaryOut(BaseModel):
    id: int
    title: str
    created_at: str


class MessageOut(BaseModel):
    id: int
    role: str
    content: str
    created_at: str


class ConversationDetailOut(BaseModel):
    id: int
    title: str
    created_at: str
    messages: list[MessageOut] = []

class ReviewItemOut(BaseModel):
    id: int
    source_name: str
    reviewer_name: Optional[str] = None
    review_title: Optional[str] = None
    review_url: Optional[str] = None
    review_date: Optional[str] = None
    rating: Optional[float] = None
    review_text: Optional[str] = None
    review_type: str


class ReviewSummaryOut(BaseModel):
    summary: str
    positive_points: Optional[str] = None
    negative_points: Optional[str] = None
    source_count: int
    generated_at: str


class MovieReviewsResponse(BaseModel):
    movie_id: int
    tmdb_id: int
    title: str
    message: Optional[str] = None
    summary: Optional[ReviewSummaryOut] = None
    reviews: list[ReviewItemOut] = []


class WatchlistAddRequest(BaseModel):
    movie_id: Optional[int] = None
    tmdb_id: Optional[int] = None
    priority: int = 0


class WatchlistItemOut(BaseModel):
    watchlist_id: int
    priority: int
    added_at: str
    movie: VaultMovieOut


class PreferenceItem(BaseModel):
    preference_type: str
    preference_value: str
    preference_weight: float = 1.0


class UpdatePreferencesRequest(BaseModel):
    preferences: list[PreferenceItem]


class CollectionStatisticsOut(BaseModel):
    total_movies: int
    watchlist_count: int
    watched_breakdown: dict[str, int]
    movies_by_genre: list[dict[str, Any]]
    top_tags: list[dict[str, Any]]
    average_personal_rating: Optional[float] = None

class UpdateMovieTagsRequest(BaseModel):
    add_tags: list[str] = []
    remove_tag_ids: list[int] = []


class IdentifyRequest(BaseModel):
    clues_text: str
    existing_clues: list[str] = []
    rejected_tmdb_ids: list[int] = []


class IdentifyResponse(BaseModel):
    extracted_clues: list[str] = []
    narrowing_question: str
    answer_options: list[str] = []
    candidates: list[DiscoveredMovieCard] = []


class DiscoverRequest(BaseModel):
    mood: Optional[str] = None
    genres: list[str] = []
    exclude_genres: list[str] = []
    hidden_gems: bool = False
    similar_to: Optional[str] = None


class DiscoverResponse(BaseModel):
    movies: list[DiscoveredMovieCard] = []


class UpdateApiKeysRequest(BaseModel):
    gemini_api_key: Optional[str] = None
    tmdb_read_token: Optional[str] = None
    gemini_model: Optional[str] = None