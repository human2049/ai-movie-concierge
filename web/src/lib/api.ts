export interface HealthStatus {
  status: string;
  gemini: { connected: boolean; model: string };
  tmdb: { connected: boolean };
}

export interface CollectionStats {
  total_movies: number;
  watchlist_count: number;
  watched_breakdown: Record<string, number>;
  movies_by_genre: { genre: string; count: number }[];
  top_tags: { tag: string; count: number }[];
  average_personal_rating: number | null;
}

export interface VaultMovieSummary {
  id: number;
  tmdb_id: number;
  title: string;
  release_date: string | null;
  overview: string | null;
  poster_url: string | null;
  backdrop_url: string | null;
  vote_average: number | null;
  primary_genre: string | null;
  genres: { id: number; tmdb_genre_id: number; name: string; is_primary: boolean }[];
  tags: { id: number; name: string; category: string | null; assigned_by: string }[];
  in_watchlist: boolean;
  personal_data: {
    watched_status: string;
    personal_rating: number | null;
    personal_notes: string | null;
  };
}

export async function apiFetch<T>(url: string, options?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    headers: { "Content-Type": "application/json", ...(options?.headers || {}) },
    ...options,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.detail || `Request failed (${res.status})`);
  }
  return data as T;
}

export interface DiscoveredMovieCard {
  tmdb_id: number;
  title: string;
  release_date: string | null;
  overview: string | null;
  poster_url: string | null;
  vote_average: number | null;
  genres: string[];
  match_reason: string;
  confidence?: string | null;
  match_score?: number | null;
  matched_clues?: string[];
  unconfirmed_clues?: string[];
  in_vault: boolean;
  local_movie_id: number | null;
}

export interface ConversationSummary {
  id: number;
  title: string;
  created_at: string;
}

export interface ConversationMessage {
  id: number;
  role: "user" | "assistant" | string;
  content: string;
  created_at: string;
}

export interface ConversationDetail {
  id: number;
  title: string;
  created_at: string;
  messages: ConversationMessage[];
}

export interface IdentifyResponse {
  extracted_clues: string[];
  narrowing_question: string;
  answer_options: string[];
  candidates: DiscoveredMovieCard[];
}

export interface DiscoverResponse {
  movies: DiscoveredMovieCard[];
}

export interface CastMember {
  name: string;
  character?: string | null;
}

export interface VaultMovieDetail extends VaultMovieSummary {
  runtime?: number | null;
  tagline?: string | null;
  original_title?: string | null;
  popularity?: number | null;
  vote_count?: number | null;
  watchlist_priority?: number | null;
  credits?: {
    directors?: string[];
    cast?: CastMember[];
  };
  personal_data: {
    watched_status: string;
    personal_rating: number | null;
    personal_notes: string | null;
    watched_date?: string | null;
  };
}

export interface ReviewItem {
  id?: number;
  author: string;
  rating: number | null;
  content: string;
  created_at?: string | null;
}

export interface ReviewSummaryData {
  sentiment_label?: string | null;
  pros?: string[];
  cons?: string[];
  summary_text?: string | null;
  generated_at?: string | null;
}

export interface MovieReviewsResponse {
  movie_id: number;
  reviews: ReviewItem[];
  summary?: ReviewSummaryData | null;
}

export interface WatchlistItem {
  watchlist_id: number;
  priority: number;
  added_at: string;
  movie: VaultMovieSummary;
}