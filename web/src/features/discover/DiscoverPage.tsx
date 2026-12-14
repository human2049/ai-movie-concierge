import { useEffect, useState } from "react";
import { Compass, Sparkles, X } from "lucide-react";
import { MovieRow } from "../../components/movie/MovieRow";
import { ProvenanceChip } from "../../components/ui/Provenance";
import { apiFetch, type DiscoveredMovieCard, type DiscoverResponse } from "../../lib/api";

const MOOD_TILES = [
  { name: "Happy", hint: "Joyful & uplifting" },
  { name: "Sad", hint: "Deeply emotional" },
  { name: "Excited", hint: "High-energy thrills" },
  { name: "Curious", hint: "Mind-expanding" },
  { name: "Relaxed", hint: "Warm & easygoing" },
  { name: "Scared", hint: "Tense & atmospheric" },
  { name: "Thoughtful", hint: "Philosophical cinema" },
  { name: "Nostalgic", hint: "Pre-2005 classics" },
];

const GENRE_PILLS = [
  "Action",
  "Adventure",
  "Animation",
  "Comedy",
  "Crime",
  "Documentary",
  "Drama",
  "Fantasy",
  "Horror",
  "Mystery",
  "Romance",
  "Science Fiction",
];

export function DiscoverPage() {
  const [selectedMood, setSelectedMood] = useState<string | null>("Thoughtful");
  const [includedGenres, setIncludedGenres] = useState<string[]>([]);
  const [excludedGenres, setExcludedGenres] = useState<string[]>([]);
  const [excludeMode, setExcludeMode] = useState(false);
  const [hiddenGems, setHiddenGems] = useState(false);
  const [similarInput, setSimilarInput] = useState("");
  const [similarTitle, setSimilarTitle] = useState<string | null>(null);
  const [movies, setMovies] = useState<DiscoveredMovieCard[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);

    apiFetch<DiscoverResponse>("/api/discover", {
      method: "POST",
      body: JSON.stringify({
        mood: selectedMood,
        genres: includedGenres,
        exclude_genres: excludedGenres,
        hidden_gems: hiddenGems,
        similar_to: similarTitle,
      }),
    })
      .then((res) => {
        if (active) setMovies(res.movies || []);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : "Discovery unavailable");
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [selectedMood, includedGenres, excludedGenres, hiddenGems, similarTitle]);

  const toggleGenre = (genre: string, forceExclude = false) => {
    const shouldExclude = forceExclude || excludeMode;

    if (shouldExclude) {
      setIncludedGenres((prev) => prev.filter((g) => g !== genre));
      setExcludedGenres((prev) =>
        prev.includes(genre) ? prev.filter((g) => g !== genre) : [...prev, genre]
      );
      return;
    }

    if (excludedGenres.includes(genre)) {
      setExcludedGenres((prev) => prev.filter((g) => g !== genre));
      return;
    }

    setIncludedGenres((prev) =>
      prev.includes(genre) ? prev.filter((g) => g !== genre) : [...prev, genre]
    );
  };

  const handleSimilarSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const val = similarInput.trim();
    setSimilarTitle(val || null);
  };

  const handleReset = () => {
    setSelectedMood(null);
    setIncludedGenres([]);
    setExcludedGenres([]);
    setHiddenGems(false);
    setSimilarInput("");
    setSimilarTitle(null);
  };

  return (
    <div style={{ maxWidth: 960, margin: "0 auto", display: "flex", flexDirection: "column", gap: 22 }}>
      {/* 8 Typographic Mood Tiles (2-row grid per Section 3.4) */}
      <section style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <span className="type-label">Browse by mood</span>
          {(selectedMood || includedGenres.length > 0 || excludedGenres.length > 0 || hiddenGems || similarTitle) && (
            <button type="button" className="btn btn-sm" onClick={handleReset}>
              Clear all
            </button>
          )}
        </div>

        <div className="mood-grid">
          {MOOD_TILES.map((tile) => {
            const active = selectedMood === tile.name;
            return (
              <button
                key={tile.name}
                type="button"
                onClick={() => setSelectedMood(active ? null : tile.name)}
                style={{
                  textAlign: "left",
                  padding: "14px 16px",
                  borderRadius: 14,
                  border: active ? "1px solid var(--accent)" : "1px solid var(--border)",
                  background: active ? "var(--accent)" : "var(--surface)",
                  color: active ? "var(--on-accent)" : "var(--text)",
                  cursor: "pointer",
                  display: "flex",
                  flexDirection: "column",
                  gap: 2,
                }}
              >
                <span className="type-title">{tile.name}</span>
                <span
                  className="type-small"
                  style={{ color: active ? "var(--on-accent)" : "var(--text-muted)", opacity: active ? 0.85 : 1 }}
                >
                  {tile.hint}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* 12 Genre Pills (Include / Exclude Mode) + Hidden Gems + Similar To */}
      <section className="surface-card" style={{ display: "flex", flexDirection: "column", gap: 14 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
          <span className="type-label">Genres (right-click or toggle exclude mode to omit)</span>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button
              type="button"
              className={`btn btn-sm${excludeMode ? " btn-primary" : ""}`}
              onClick={() => setExcludeMode((v) => !v)}
            >
              {excludeMode ? "Mode: Exclude genres" : "Mode: Include genres"}
            </button>
            <button
              type="button"
              className={`btn btn-sm${hiddenGems ? " btn-primary" : ""}`}
              onClick={() => setHiddenGems((v) => !v)}
            >
              <Sparkles size={13} strokeWidth={1.6} />
              <span>Hidden gems {hiddenGems ? "ON" : "OFF"}</span>
            </button>
          </div>
        </div>

        <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
          {GENRE_PILLS.map((genre) => {
            const isIncluded = includedGenres.includes(genre);
            const isExcluded = excludedGenres.includes(genre);

            return (
              <button
                key={genre}
                type="button"
                onClick={() => toggleGenre(genre, false)}
                onContextMenu={(e) => {
                  e.preventDefault();
                  toggleGenre(genre, true);
                }}
                className="btn btn-sm"
                style={{
                  background: isIncluded ? "var(--accent)" : "var(--surface)",
                  color: isIncluded ? "var(--on-accent)" : "var(--text)",
                  borderColor: isIncluded ? "var(--accent)" : "var(--control)",
                  borderStyle: isExcluded ? "dashed" : "solid",
                  textDecoration: isExcluded ? "line-through" : "none",
                }}
              >
                {isExcluded && <X size={12} strokeWidth={1.8} />}
                <span>{genre}</span>
              </button>
            );
          })}
        </div>

        {/* Optional "Similar to" lookup */}
        <form onSubmit={handleSimilarSubmit} style={{ display: "flex", gap: 8, flexWrap: "wrap", paddingTop: 4 }}>
          <input
            type="text"
            className="input"
            style={{ flex: 1, minWidth: 220 }}
            placeholder="Find films similar to... (e.g. Arrival, Blade Runner 2049)"
            value={similarInput}
            onChange={(e) => setSimilarInput(e.target.value)}
          />
          <button type="submit" className="btn">
            <Compass size={14} strokeWidth={1.6} />
            <span>Match style</span>
          </button>
          {similarTitle && (
            <ProvenanceChip
              kind="yours"
              label={`Similar to: ${similarTitle}`}
              onRemove={() => {
                setSimilarTitle(null);
                setSimilarInput("");
              }}
            />
          )}
        </form>
      </section>

      {/* Verified TMDB Results */}
      <section style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <ProvenanceChip kind="verified" label="Verified · TMDB" />
          <span className="type-small tabular" style={{ color: "var(--text-muted)" }}>
            {loading ? "Discovering verified titles..." : `${movies.length} verified titles`}
          </span>
        </div>

        {error && (
          <div className="ai-box">{error}</div>
        )}

        {!loading && !error && movies.length === 0 && (
          <div className="surface-card" style={{ padding: 20 }}>
            <div className="type-heading">No titles matched that exact combination</div>
            <p style={{ color: "var(--text-muted)", marginTop: 6 }}>
              Try removing an excluded genre or switching off Hidden gems to broaden the catalog.
            </p>
          </div>
        )}

        {movies.map((m) => (
          <MovieRow key={m.tmdb_id} movie={m} />
        ))}
      </section>
    </div>
  );
}