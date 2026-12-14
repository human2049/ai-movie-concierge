import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Check, Plus, Star } from "lucide-react";
import { apiFetch, type DiscoveredMovieCard, type VaultMovieSummary } from "../../lib/api";
import { AiContainer } from "../ui/Provenance";
import { useToast } from "../ui/Toast";

interface MovieRowProps {
  movie: DiscoveredMovieCard;
  onSavedChange?: (tmdbId: number, inVault: boolean, localId: number | null) => void;
}

export function MovieRow({ movie, onSavedChange }: MovieRowProps) {
  const [saved, setSaved] = useState(movie.in_vault);
  const [localId, setLocalId] = useState<number | null>(movie.local_movie_id);
  const [busy, setBusy] = useState(false);
  const navigate = useNavigate();
  const { showToast } = useToast();

  const year = movie.release_date ? movie.release_date.slice(0, 4) : "N/A";
  const primaryGenre = movie.genres?.[0] || "Film";

  const handleOptimisticSave = async () => {
    if (saved || busy) return;
    setSaved(true);
    setBusy(true);

    try {
      const res = await apiFetch<{ movie: VaultMovieSummary; created: boolean; message: string }>(
        "/api/movies",
        {
          method: "POST",
          body: JSON.stringify({ tmdb_id: movie.tmdb_id }),
        }
      );
      const newLocalId = res.movie.id;
      setLocalId(newLocalId);
      onSavedChange?.(movie.tmdb_id, true, newLocalId);

      showToast("Saved to your vault", async () => {
        try {
          await apiFetch(`/api/movies/${newLocalId}`, { method: "DELETE" });
          setSaved(false);
          setLocalId(null);
          onSavedChange?.(movie.tmdb_id, false, null);
        } catch {
          // Ignore rollback error if already removed
        }
      });
    } catch (err) {
      setSaved(false);
      showToast(err instanceof Error ? err.message : "Could not save film");
    } finally {
      setBusy(false);
    }
  };

  const handleOpenDetails = async () => {
    if (localId) {
      navigate(`/vault/${localId}`);
      return;
    }
    setBusy(true);
    try {
      const res = await apiFetch<{ movie: VaultMovieSummary }>("/api/movies", {
        method: "POST",
        body: JSON.stringify({ tmdb_id: movie.tmdb_id }),
      });
      setSaved(true);
      setLocalId(res.movie.id);
      onSavedChange?.(movie.tmdb_id, true, res.movie.id);
      navigate(`/vault/${res.movie.id}`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Could not open movie details");
    } finally {
      setBusy(false);
    }
  };

  return (
    <article
      className="surface-card"
      style={{
        display: "grid",
        gridTemplateColumns: "72px 1fr auto",
        gap: 14,
        alignItems: "start",
      }}
    >
      <div className="poster-frame" style={{ width: 72 }}>
        {movie.poster_url ? (
          <img src={movie.poster_url} alt={movie.title} loading="lazy" />
        ) : (
          <div
            className="type-small"
            style={{
              height: "100%",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              padding: 6,
              textAlign: "center",
              color: "var(--text-muted)",
            }}
          >
            No poster
          </div>
        )}
      </div>

      <div style={{ minWidth: 0, display: "flex", flexDirection: "column", gap: 6 }}>
        <div style={{ display: "flex", alignItems: "baseline", gap: 8, flexWrap: "wrap" }}>
          <h3 className="type-title">{movie.title}</h3>
          <span className="type-small tabular" style={{ color: "var(--text-muted)" }}>
            {year} · {primaryGenre}
          </span>
        </div>

        {movie.overview && (
          <p
            style={{
              color: "var(--text-muted)",
              overflow: "hidden",
              textOverflow: "ellipsis",
              whiteSpace: "nowrap",
            }}
          >
            {movie.overview}
          </p>
        )}

        <AiContainer>
          <strong style={{ color: "var(--text)", fontWeight: 600 }}>Why it matches </strong>
          <span>{movie.match_reason}</span>
        </AiContainer>
      </div>

      <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 8 }}>
        <div
          className="tabular"
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 4,
            fontWeight: 600,
            fontSize: 13.5,
          }}
        >
          <Star size={14} strokeWidth={1.6} />
          <span>{movie.vote_average ? movie.vote_average.toFixed(1) : "NR"}</span>
        </div>

        <button
          type="button"
          className={saved ? "btn btn-sm" : "btn btn-primary btn-sm"}
          disabled={saved || busy}
          onClick={handleOptimisticSave}
        >
          {saved ? <Check size={14} strokeWidth={1.8} /> : <Plus size={14} strokeWidth={1.8} />}
          <span>{saved ? "Saved" : "Save"}</span>
        </button>

        <button type="button" className="btn btn-sm" disabled={busy} onClick={handleOpenDetails}>
          Details
        </button>
      </div>
    </article>
  );
}