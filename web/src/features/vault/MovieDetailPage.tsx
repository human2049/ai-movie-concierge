import { type FormEvent, useCallback, useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, Bookmark, Plus, RefreshCw, Sparkles, Star, Trash2 } from "lucide-react";
import { AiContainer, ProvenanceChip } from "../../components/ui/Provenance";
import { useToast } from "../../components/ui/Toast";
import {
  apiFetch,
  type CastMember,
  type MovieReviewsResponse,
  type VaultMovieDetail,
} from "../../lib/api";

const WATCHED_STATES = ["Not watched", "Watching", "Watched", "Dropped"];

export function MovieDetailPage() {
  const { id } = useParams();
  const movieId = Number(id);
  const navigate = useNavigate();
  const { showToast } = useToast();

  const [movie, setMovie] = useState<VaultMovieDetail | null>(null);
  const [reviewsData, setReviewsData] = useState<MovieReviewsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [notesDraft, setNotesDraft] = useState("");
  const [newTagInput, setNewTagInput] = useState("");
  const [savingRecord, setSavingRecord] = useState(false);
  const [reviewBusy, setReviewBusy] = useState<string | null>(null);
  const [priority, setPriority] = useState(2);

  const loadMovie = useCallback(() => {
    if (!movieId) return;
    setLoading(true);
    apiFetch<VaultMovieDetail>(`/api/movies/${movieId}`)
      .then((data) => {
        setMovie(data);
        setNotesDraft(data.personal_data?.personal_notes || "");
        if (typeof data.watchlist_priority === "number") {
          setPriority(data.watchlist_priority);
        }
      })
      .catch(() => setMovie(null))
      .finally(() => setLoading(false));
  }, [movieId]);

  const loadReviews = useCallback(() => {
    if (!movieId) return;
    apiFetch<MovieReviewsResponse>(`/api/movies/${movieId}/reviews`)
      .then(setReviewsData)
      .catch(() => {});
  }, [movieId]);

  useEffect(() => {
    loadMovie();
    loadReviews();
  }, [loadMovie, loadReviews]);

  const handlePatchPersonal = async (patch: {
    watched_status?: string;
    personal_rating?: number | null;
    personal_notes?: string;
  }) => {
    if (!movie) return;
    setSavingRecord(true);
    try {
      const updated = await apiFetch<VaultMovieDetail>(`/api/movies/${movie.id}`, {
        method: "PUT",
        body: JSON.stringify(patch),
      });
      setMovie(updated);
      showToast("Personal record updated");
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Failed to update record");
    } finally {
      setSavingRecord(false);
    }
  };

  const handleToggleWatchlist = async () => {
    if (!movie) return;
    try {
      if (movie.in_watchlist) {
        await apiFetch(`/api/watchlist/${movie.id}`, { method: "DELETE" });
        setMovie({ ...movie, in_watchlist: false });
        showToast("Removed from watchlist");
      } else {
        await apiFetch("/api/watchlist", {
          method: "POST",
          body: JSON.stringify({ movie_id: movie.id, priority }),
        });
        setMovie({ ...movie, in_watchlist: true, watchlist_priority: priority });
        showToast("Added to watchlist");
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Watchlist update failed");
    }
  };

  const handlePriorityChange = async (nextPriority: number) => {
    setPriority(nextPriority);
    if (!movie || !movie.in_watchlist) return;
    try {
      await apiFetch("/api/watchlist", {
        method: "POST",
        body: JSON.stringify({ movie_id: movie.id, priority: nextPriority }),
      });
      setMovie({ ...movie, watchlist_priority: nextPriority });
      showToast("Watchlist priority updated");
    } catch {
      // Ignore transient error
    }
  };

  const handleAddTag = async (e: FormEvent) => {
    e.preventDefault();
    const cleaned = newTagInput.trim();
    if (!cleaned || !movie) return;

    const existingNames = (movie.tags || []).map((t) => t.name);
    if (existingNames.some((n) => n.toLowerCase() === cleaned.toLowerCase())) {
      setNewTagInput("");
      return;
    }

    try {
      const updated = await apiFetch<VaultMovieDetail>(`/api/movies/${movie.id}/tags`, {
        method: "PUT",
        body: JSON.stringify({ add_tags: [cleaned], remove_tag_ids: [] }),
      });
      setMovie(updated);
      setNewTagInput("");
      showToast(`Added tag "${cleaned}"`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Could not add tag");
    }
  };

  const handleRemoveTag = async (tagId: number, tagName: string) => {
    if (!movie) return;
    try {
      const updated = await apiFetch<VaultMovieDetail>(`/api/movies/${movie.id}/tags`, {
        method: "PUT",
        body: JSON.stringify({ add_tags: [], remove_tag_ids: [tagId] }),
      });
      setMovie(updated);
      showToast(`Removed tag "${tagName}"`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Could not remove tag");
    }
  };

  const handleReviewAction = async (mode: "refresh" | "summarize") => {
    if (!movie) return;
    setReviewBusy(mode);
    try {
      const res = await apiFetch<MovieReviewsResponse>(
        `/api/movies/${movie.id}/reviews/${mode}`,
        { method: "POST" }
      );
      setReviewsData(res);
      showToast(mode === "refresh" ? "Refreshed TMDB reviews" : "Regenerated AI consensus");
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Review action failed");
    } finally {
      setReviewBusy(null);
    }
  };

  const handleDeleteMovie = async () => {
    if (!movie) return;
    if (!window.confirm(`Remove "${movie.title}" from your vault?`)) return;
    try {
      await apiFetch(`/api/movies/${movie.id}`, { method: "DELETE" });
      showToast(`Removed "${movie.title}" from vault`);
      navigate("/vault");
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Could not delete movie");
    }
  };

  if (loading) {
    return <p className="type-small" style={{ color: "var(--text-muted)" }}>Loading film record...</p>;
  }

  if (!movie) {
    return (
      <div className="surface-card" style={{ maxWidth: 520 }}>
        <div className="type-heading">Film not found in vault</div>
        <Link to="/vault" className="btn btn-sm" style={{ marginTop: 12 }}>
          Back to Vault
        </Link>
      </div>
    );
  }

  const year = movie.release_date ? movie.release_date.slice(0, 4) : "N/A";
  const rawCredits = movie.credits as unknown;
  const directors: string[] = Array.isArray(rawCredits)
    ? rawCredits
        .filter((c: { role?: string }) => c.role === "Director")
        .map((c: { name: string }) => c.name)
    : movie.credits?.directors || [];
  const cast: CastMember[] = Array.isArray(rawCredits)
    ? rawCredits
        .filter((c: { role?: string }) => c.role === "Actor")
        .slice(0, 6)
    : (movie.credits?.cast || []).slice(0, 6);

  const summary = reviewsData?.summary as
    | (NonNullable<MovieReviewsResponse["summary"]> & {
        summary?: string;
        positive_points?: string;
        negative_points?: string;
      })
    | null
    | undefined;
  const summaryText = summary?.summary_text || summary?.summary;
  const reviews = reviewsData?.reviews || [];

  return (
    <div style={{ maxWidth: 960, margin: "0 auto", display: "flex", flexDirection: "column", gap: 22 }}>
      {/* Back Bar */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <Link to="/vault" className="btn btn-sm">
          <ArrowLeft size={14} strokeWidth={1.6} />
          <span>Vault</span>
        </Link>
        <button type="button" className="btn btn-sm" onClick={handleDeleteMovie}>
          <Trash2 size={14} strokeWidth={1.6} />
          <span>Remove from vault</span>
        </button>
      </div>

      {/* Verified TMDB Header */}
      <section
        className="surface-card"
        style={{
          display: "grid",
          gridTemplateColumns: "140px 1fr",
          gap: 20,
          alignItems: "start",
        }}
      >
        <div className="poster-frame" style={{ width: 140 }}>
          {movie.poster_url ? (
            <img src={movie.poster_url} alt={movie.title} />
          ) : (
            <div
              className="type-small"
              style={{
                height: "100%",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                color: "var(--text-muted)",
              }}
            >
              No poster
            </div>
          )}
        </div>

        <div style={{ minWidth: 0, display: "flex", flexDirection: "column", gap: 10 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12, flexWrap: "wrap" }}>
            <div>
              <h1 className="type-display" style={{ fontSize: 28, lineHeight: "34px" }}>
                {movie.title}
              </h1>
              <div className="type-small tabular" style={{ color: "var(--text-muted)", marginTop: 4 }}>
                {year}
                {movie.runtime ? ` · ${movie.runtime} min` : ""}
                {directors.length > 0 ? ` · Directed by ${directors.join(", ")}` : ""}
              </div>
            </div>

            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <span
                className="prov-chip prov-verified tabular"
                style={{ fontWeight: 600 }}
              >
                <Star size={13} strokeWidth={1.6} />
                <span>TMDB {movie.vote_average ? movie.vote_average.toFixed(1) : "NR"}</span>
              </span>
            </div>
          </div>

          {movie.tagline && (
            <p className="type-small" style={{ fontStyle: "italic", color: "var(--text-muted)" }}>
              “{movie.tagline}”
            </p>
          )}

          <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
            {(movie.genres || []).map((g) => (
              <ProvenanceChip key={g.id} kind="verified" label={g.name} />
            ))}
          </div>

          {movie.overview && <p>{movie.overview}</p>}

          {cast.length > 0 && (
            <div className="type-small" style={{ color: "var(--text-muted)" }}>
              <strong style={{ color: "var(--text)" }}>Cast: </strong>
              {cast.map((c) => (c.character ? `${c.name} (${c.character})` : c.name)).join(" · ")}
            </div>
          )}
        </div>
      </section>

      {/* Personal Record (Provenance: Yours) */}
      <section className="surface-card" style={{ display: "flex", flexDirection: "column", gap: 16 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
          <span className="type-heading">Your Record</span>
          <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
            <button
              type="button"
              className={`btn btn-sm${movie.in_watchlist ? " btn-primary" : ""}`}
              onClick={handleToggleWatchlist}
            >
              <Bookmark size={14} strokeWidth={1.6} />
              <span>{movie.in_watchlist ? "In Watchlist" : "Add to Watchlist"}</span>
            </button>

            {movie.in_watchlist && (
              <select
                className="select"
                style={{ height: 28, fontSize: 12.5, padding: "0 10px" }}
                value={priority}
                onChange={(e) => handlePriorityChange(Number(e.target.value))}
                aria-label="Watchlist priority"
              >
                <option value={3}>High priority</option>
                <option value={2}>Medium priority</option>
                <option value={1}>Normal priority</option>
              </select>
            )}
          </div>
        </div>

        {/* Watched Status Pills */}
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          <span className="type-label">Status</span>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
            {WATCHED_STATES.map((st) => (
              <button
                key={st}
                type="button"
                disabled={savingRecord}
                className={`btn btn-sm${movie.personal_data?.watched_status === st ? " btn-primary" : ""}`}
                onClick={() => handlePatchPersonal({ watched_status: st })}
              >
                {st}
              </button>
            ))}
          </div>
        </div>

        {/* Personal Rating 1-10 */}
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          <span className="type-label">Your rating (1–10)</span>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 5, alignItems: "center" }}>
            {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((num) => {
              const active = movie.personal_data?.personal_rating === num;
              return (
                <button
                  key={num}
                  type="button"
                  disabled={savingRecord}
                  className={`btn btn-sm tabular${active ? " btn-primary" : ""}`}
                  style={{ width: 32, padding: 0 }}
                  onClick={() => handlePatchPersonal({ personal_rating: num })}
                >
                  {num}
                </button>
              );
            })}
            {movie.personal_data?.personal_rating !== null && (
              <button
                type="button"
                className="btn btn-sm"
                disabled={savingRecord}
                onClick={() => handlePatchPersonal({ personal_rating: null })}
              >
                Clear
              </button>
            )}
          </div>
        </div>

        {/* Sub-genre & Mood Tags (Provenance: Yours vs AI) */}
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          <span className="type-label">Tags</span>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6, alignItems: "center" }}>
            {(movie.tags || []).map((t) => (
              <ProvenanceChip
                key={t.id}
                kind={t.assigned_by !== "user" ? "ai" : "yours"}
                label={t.name}
                onRemove={() => handleRemoveTag(t.id, t.name)}
              />
            ))}

            <form onSubmit={handleAddTag} style={{ display: "inline-flex", gap: 6 }}>
              <input
                type="text"
                className="input"
                style={{ height: 28, fontSize: 12.5, padding: "0 10px", width: 160 }}
                placeholder="Add custom tag..."
                value={newTagInput}
                onChange={(e) => setNewTagInput(e.target.value)}
              />
              <button type="submit" className="btn btn-sm" disabled={!newTagInput.trim()}>
                <Plus size={13} strokeWidth={1.8} />
                <span>Add</span>
              </button>
            </form>
          </div>
        </div>

        {/* Personal Notes */}
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          <label className="type-label" htmlFor="personal-notes">
            Private notes
          </label>
          <textarea
            id="personal-notes"
            rows={3}
            value={notesDraft}
            onChange={(e) => setNotesDraft(e.target.value)}
            placeholder="Write your thoughts, favorite scenes, or who recommended it..."
            style={{
              width: "100%",
              padding: 12,
              borderRadius: 12,
              border: "1px solid var(--control)",
              background: "var(--bg)",
              color: "var(--text)",
              fontFamily: "inherit",
              fontSize: 13.5,
              resize: "vertical",
            }}
          />
          <div>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              disabled={savingRecord}
              onClick={() => handlePatchPersonal({ personal_notes: notesDraft })}
            >
              Save notes
            </button>
          </div>
        </div>
      </section>

      {/* Audience Reviews & AI Consensus */}
      <section className="surface-card" style={{ display: "flex", flexDirection: "column", gap: 14 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <span className="type-heading">Audience Consensus &amp; Reviews</span>
            <span className="type-small tabular" style={{ color: "var(--text-muted)" }}>
              ({reviews.length})
            </span>
          </div>

          <div style={{ display: "flex", gap: 8 }}>
            <button
              type="button"
              className="btn btn-sm"
              disabled={reviewBusy !== null}
              onClick={() => handleReviewAction("summarize")}
            >
              <Sparkles size={13} strokeWidth={1.6} />
              <span>{reviewBusy === "summarize" ? "Summarizing..." : "Regenerate summary"}</span>
            </button>
            <button
              type="button"
              className="btn btn-sm"
              disabled={reviewBusy !== null}
              onClick={() => handleReviewAction("refresh")}
            >
              <RefreshCw size={13} strokeWidth={1.6} />
              <span>{reviewBusy === "refresh" ? "Fetching..." : "Refresh TMDB"}</span>
            </button>
          </div>
        </div>

        {/* AI Summary inside Dashed Container */}
        {summary && (summaryText || (summary.pros && summary.pros.length > 0) || summary.positive_points) && (
          <AiContainer
            title={`AI Consensus · Gemini${summary.sentiment_label ? ` (${summary.sentiment_label})` : ""}`}
          >
            {summaryText && <p style={{ marginBottom: 8 }}>{summaryText}</p>}

            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
                gap: 12,
              }}
            >
              {summary.pros && summary.pros.length > 0 ? (
                <div>
                  <div style={{ fontWeight: 600, color: "var(--text)", marginBottom: 4 }}>
                    What viewers praise
                  </div>
                  <ul style={{ paddingLeft: 16 }}>
                    {summary.pros.map((p, idx) => (
                      <li key={idx}>{p}</li>
                    ))}
                  </ul>
                </div>
              ) : summary.positive_points ? (
                <div>
                  <div style={{ fontWeight: 600, color: "var(--text)", marginBottom: 4 }}>
                    What viewers praise
                  </div>
                  <p>{summary.positive_points}</p>
                </div>
              ) : null}

              {summary.cons && summary.cons.length > 0 ? (
                <div>
                  <div style={{ fontWeight: 600, color: "var(--text)", marginBottom: 4 }}>
                    Common caveats
                  </div>
                  <ul style={{ paddingLeft: 16 }}>
                    {summary.cons.map((c, idx) => (
                      <li key={idx}>{c}</li>
                    ))}
                  </ul>
                </div>
              ) : summary.negative_points ? (
                <div>
                  <div style={{ fontWeight: 600, color: "var(--text)", marginBottom: 4 }}>
                    Common caveats
                  </div>
                  <p>{summary.negative_points}</p>
                </div>
              ) : null}
            </div>
          </AiContainer>
        )}

        {/* Quoted External TMDB Reviews */}
        {reviews.length === 0 ? (
          <p className="type-small" style={{ color: "var(--text-muted)" }}>
            No TMDB audience reviews cached yet. Click “Refresh TMDB” to fetch external reviews.
          </p>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            {reviews.slice(0, 6).map((rev, idx) => {
              const rawRev = rev as typeof rev & {
                reviewer_name?: string;
                review_text?: string;
              };
              const authorName = rawRev.author || rawRev.reviewer_name || "TMDB Reviewer";
              const reviewBody = rawRev.content || rawRev.review_text || "";

              return (
                <div key={rev.id ?? idx} className="quote-box">
                  <div
                    className="type-small tabular"
                    style={{ display: "flex", gap: 8, color: "var(--text-muted)", marginBottom: 4 }}
                  >
                    <strong style={{ color: "var(--text)" }}>{authorName}</strong>
                    {rev.rating !== null && <span>· {rev.rating}/10</span>}
                  </div>
                  <p
                    style={{
                      color: "var(--text-muted)",
                      display: "-webkit-box",
                      WebkitLineClamp: 4,
                      WebkitBoxOrient: "vertical",
                      overflow: "hidden",
                    }}
                  >
                    {reviewBody}
                  </p>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}