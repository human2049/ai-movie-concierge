from datetime import datetime, timezone
from typing import Optional
from sqlalchemy import Boolean, Float, ForeignKey, Index, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship
from database import Base


def utc_now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


# 1. movies
class Movie(Base):
    __tablename__ = "movies"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    tmdb_id: Mapped[int] = mapped_column(Integer, unique=True, nullable=False, index=True)
    title: Mapped[str] = mapped_column(String(255), nullable=False, index=True)
    original_title: Mapped[Optional[str]] = mapped_column(String(255))
    overview: Mapped[Optional[str]] = mapped_column(Text)
    release_date: Mapped[Optional[str]] = mapped_column(String(20), index=True)
    runtime: Mapped[Optional[int]] = mapped_column(Integer)
    original_language: Mapped[Optional[str]] = mapped_column(String(20))
    poster_path: Mapped[Optional[str]] = mapped_column(String(255))
    backdrop_path: Mapped[Optional[str]] = mapped_column(String(255))
    popularity: Mapped[Optional[float]] = mapped_column(Float)
    vote_average: Mapped[Optional[float]] = mapped_column(Float)
    vote_count: Mapped[Optional[int]] = mapped_column(Integer)
    created_at: Mapped[str] = mapped_column(String(40), default=utc_now_iso)
    updated_at: Mapped[str] = mapped_column(String(40), default=utc_now_iso, onupdate=utc_now_iso)

    genres: Mapped[list["MovieGenre"]] = relationship(back_populates="movie", cascade="all, delete-orphan")
    tags: Mapped[list["MovieTag"]] = relationship(back_populates="movie", cascade="all, delete-orphan")
    credits: Mapped[list["MovieCredit"]] = relationship(back_populates="movie", cascade="all, delete-orphan")
    reviews: Mapped[list["Review"]] = relationship(back_populates="movie", cascade="all, delete-orphan")
    review_summary: Mapped[Optional["ReviewSummary"]] = relationship(
        back_populates="movie", uselist=False, cascade="all, delete-orphan"
    )
    watchlist_entry: Mapped[Optional["Watchlist"]] = relationship(
        back_populates="movie", uselist=False, cascade="all, delete-orphan"
    )
    personal_data: Mapped[Optional["PersonalMovieData"]] = relationship(
        back_populates="movie", uselist=False, cascade="all, delete-orphan"
    )


# 2. genres
class Genre(Base):
    __tablename__ = "genres"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    tmdb_genre_id: Mapped[int] = mapped_column(Integer, unique=True, nullable=False, index=True)
    name: Mapped[str] = mapped_column(String(100), unique=True, nullable=False, index=True)

    movies: Mapped[list["MovieGenre"]] = relationship(back_populates="genre", cascade="all, delete-orphan")


# 3. movie_genres
class MovieGenre(Base):
    __tablename__ = "movie_genres"

    movie_id: Mapped[int] = mapped_column(ForeignKey("movies.id", ondelete="CASCADE"), primary_key=True)
    genre_id: Mapped[int] = mapped_column(ForeignKey("genres.id", ondelete="CASCADE"), primary_key=True)
    is_primary: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)

    movie: Mapped["Movie"] = relationship(back_populates="genres")
    genre: Mapped["Genre"] = relationship(back_populates="movies")


# 4. tags
class Tag(Base):
    __tablename__ = "tags"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    name: Mapped[str] = mapped_column(String(100), unique=True, nullable=False, index=True)
    description: Mapped[Optional[str]] = mapped_column(Text)
    category: Mapped[Optional[str]] = mapped_column(String(100))
    created_by: Mapped[str] = mapped_column(String(20), default="system")

    movies: Mapped[list["MovieTag"]] = relationship(back_populates="tag", cascade="all, delete-orphan")


# 5. movie_tags
class MovieTag(Base):
    __tablename__ = "movie_tags"

    movie_id: Mapped[int] = mapped_column(ForeignKey("movies.id", ondelete="CASCADE"), primary_key=True)
    tag_id: Mapped[int] = mapped_column(ForeignKey("tags.id", ondelete="CASCADE"), primary_key=True)
    confidence: Mapped[Optional[float]] = mapped_column(Float)
    assigned_by: Mapped[str] = mapped_column(String(20), default="AI")
    created_at: Mapped[str] = mapped_column(String(40), default=utc_now_iso)

    movie: Mapped["Movie"] = relationship(back_populates="tags")
    tag: Mapped["Tag"] = relationship(back_populates="movies")


# 6. people
class Person(Base):
    __tablename__ = "people"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    tmdb_person_id: Mapped[int] = mapped_column(Integer, unique=True, nullable=False, index=True)
    name: Mapped[str] = mapped_column(String(255), nullable=False, index=True)
    profile_path: Mapped[Optional[str]] = mapped_column(String(255))

    credits: Mapped[list["MovieCredit"]] = relationship(back_populates="person", cascade="all, delete-orphan")


# 7. movie_credits
class MovieCredit(Base):
    __tablename__ = "movie_credits"

    movie_id: Mapped[int] = mapped_column(ForeignKey("movies.id", ondelete="CASCADE"), primary_key=True)
    person_id: Mapped[int] = mapped_column(ForeignKey("people.id", ondelete="CASCADE"), primary_key=True)
    role: Mapped[str] = mapped_column(String(50), primary_key=True)
    character_name: Mapped[Optional[str]] = mapped_column(String(255))

    movie: Mapped["Movie"] = relationship(back_populates="credits")
    person: Mapped["Person"] = relationship(back_populates="credits")


# 8. reviews
class Review(Base):
    __tablename__ = "reviews"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    movie_id: Mapped[int] = mapped_column(ForeignKey("movies.id", ondelete="CASCADE"), nullable=False, index=True)
    source_name: Mapped[str] = mapped_column(String(100), nullable=False)
    reviewer_name: Mapped[Optional[str]] = mapped_column(String(255))
    review_title: Mapped[Optional[str]] = mapped_column(String(255))
    review_url: Mapped[Optional[str]] = mapped_column(String(500))
    review_date: Mapped[Optional[str]] = mapped_column(String(40))
    rating: Mapped[Optional[float]] = mapped_column(Float)
    review_text: Mapped[Optional[str]] = mapped_column(Text)
    review_type: Mapped[str] = mapped_column(String(20), default="audience")

    movie: Mapped["Movie"] = relationship(back_populates="reviews")


# 9. review_summaries
class ReviewSummary(Base):
    __tablename__ = "review_summaries"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    movie_id: Mapped[int] = mapped_column(
        ForeignKey("movies.id", ondelete="CASCADE"), unique=True, nullable=False
    )
    summary: Mapped[str] = mapped_column(Text, nullable=False)
    positive_points: Mapped[Optional[str]] = mapped_column(Text)
    negative_points: Mapped[Optional[str]] = mapped_column(Text)
    source_count: Mapped[int] = mapped_column(Integer, default=0)
    generated_at: Mapped[str] = mapped_column(String(40), default=utc_now_iso)

    movie: Mapped["Movie"] = relationship(back_populates="review_summary")


# 10. user_preferences
class UserPreference(Base):
    __tablename__ = "user_preferences"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    preference_type: Mapped[str] = mapped_column(String(50), nullable=False, index=True)
    preference_value: Mapped[str] = mapped_column(String(255), nullable=False)
    preference_weight: Mapped[float] = mapped_column(Float, default=1.0)


# 11. watchlist
class Watchlist(Base):
    __tablename__ = "watchlist"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    movie_id: Mapped[int] = mapped_column(
        ForeignKey("movies.id", ondelete="CASCADE"), unique=True, nullable=False
    )
    added_at: Mapped[str] = mapped_column(String(40), default=utc_now_iso)
    priority: Mapped[int] = mapped_column(Integer, default=0)

    movie: Mapped["Movie"] = relationship(back_populates="watchlist_entry")


# 12. personal_movie_data
class PersonalMovieData(Base):
    __tablename__ = "personal_movie_data"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    movie_id: Mapped[int] = mapped_column(
        ForeignKey("movies.id", ondelete="CASCADE"), unique=True, nullable=False
    )
    watched_status: Mapped[str] = mapped_column(String(30), default="Not watched")
    personal_rating: Mapped[Optional[float]] = mapped_column(Float)
    personal_notes: Mapped[Optional[str]] = mapped_column(Text)
    updated_at: Mapped[str] = mapped_column(String(40), default=utc_now_iso, onupdate=utc_now_iso)

    movie: Mapped["Movie"] = relationship(back_populates="personal_data")


# 13. conversations
class Conversation(Base):
    __tablename__ = "conversations"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    title: Mapped[str] = mapped_column(String(255), default="New Conversation")
    created_at: Mapped[str] = mapped_column(String(40), default=utc_now_iso)

    messages: Mapped[list["Message"]] = relationship(back_populates="conversation", cascade="all, delete-orphan")


# 14. messages
class Message(Base):
    __tablename__ = "messages"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    conversation_id: Mapped[int] = mapped_column(
        ForeignKey("conversations.id", ondelete="CASCADE"), nullable=False, index=True
    )
    role: Mapped[str] = mapped_column(String(20), nullable=False)
    content: Mapped[str] = mapped_column(Text, nullable=False)
    created_at: Mapped[str] = mapped_column(String(40), default=utc_now_iso)

    conversation: Mapped["Conversation"] = relationship(back_populates="messages")


Index("ix_movies_title_release", Movie.title, Movie.release_date)