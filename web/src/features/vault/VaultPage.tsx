import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Bookmark, Film, LayoutGrid, List, Search, Star, X } from "lucide-react";
import { ProvenanceChip } from "../../components/ui/Provenance";
import { apiFetch, type VaultMovieSummary } from "../../lib/api";

const STATUS_OPTIONS = ["All", "Watched", "Watching", "Not watched", "Dropped"];

export function VaultPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [movies, setMovies] = useState<VaultMovieSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [viewMode, setViewMode] = useState<"grid" | "list">("grid");

  const [query, setQuery] = useState(() => searchParams.get("query") || "");
  const [statusFilter, setStatusFilter] = useState(() => searchParams.get("status") || "All");
  const [genreFilter, setGenreFilter] = useState(() => searchParams.get("genre") || "All");
  const [tagFilter, setTagFilter] = useState(() => searchParams.get("tag") || "");
  const [sortBy, setSortBy] = useState(() => {
    const s = searchParams.get("sort");
    return s === "rating" ? "personal_rating" : "created_at";
  });

  useEffect(() => {
    setLoading(true);
    const params = new URLSearchParams();
    if (query.trim()) params.set("query", query.trim());
    if (statusFilter !== "All") params.set("watched_status", statusFilter);
    if (genreFilter !== "All") params.set("genre", genreFilter);
    if (tagFilter.trim()) params.set("tag", tagFilter.trim());
    params.set("sort_by", sortBy);
    params.set("sort_order", sortBy === "title" ? "asc" : "desc");

    apiFetch<VaultMovieSummary[]>(`/api/movies?${params.toString()}`)
      .then(setMovies)
      .catch(() => setMovies([]))
      .finally(() => setLoading(false));
  }, [query, statusFilter, genreFilter, tagFilter, sortBy]);

  const availableGenres = useMemo(() => {
    const set = new Set<string>();
    movies.forEach((m) => {
      if (m.primary_genre) set.add(m.primary_genre);
      m.genres?.forEach((g) => set.add(g.name));
    });
    return ["All", ...Array.from(set).sort()];
  }, [movies]);

  const clearFilters = () => {
    setQuery("");
    setStatusFilter("All");
    setGenreFilter("All");
    setTagFilter("");
    setSortBy("created_at");
    setSearchParams({}, { replace: true });
  };

  const hasActiveFilter =
    Boolean(query.trim()) ||
    statusFilter !== "All" ||
    genreFilter !== "All" ||
    Boolean(tagFilter.trim());

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
      {/* Search, Sort & View Controls */}
      <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
        <div
          style={{
            flex: 1,
            minWidth: 220,
            display: "flex",
            alignItems: "center",
            gap: 8,
            height: 36,
            padding: "0 14px",
            borderRadius: 999,
            border: "1px solid var(--control)",
            background: "var(--surface)",
          }}
        >
          <Search size={15} strokeWidth={1.6} color="var(--text-muted)" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search saved titles, notes, or overviews..."
            style={{
              flex: 1,
              border: "none",
              background: "transparent",
              color: "var(--text)",
              fontSize: 13.5,
              outline: "none",
            }}
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery("")}
              aria-label="Clear search"
              style={{ background: "none", border: "none", color: "var(--text-muted)", cursor: "pointer" }}
            >
              <X size={14} />
            </button>
          )}
        </div>

        <select
          className="select"
          value={genreFilter}
          onChange={(e) => setGenreFilter(e.target.value)}
          aria-label="Filter by genre"
        >
          {availableGenres.map((g) => (
            <option key={g} value={g}>
              {g === "All" ? "All genres" : g}
            </option>
          ))}
        </select>

        <select
          className="select"
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value)}
          aria-label="Sort vault"
        >
          <option value="created_at">Recently saved</option>
          <option value="personal_rating">Your rating</option>
          <option value="vote_average">TMDB rating</option>
          <option value="release_date">Release date</option>
          <option value="title">Title (A–Z)</option>
        </select>

        <div
          role="group"
          aria-label="Layout mode"
          style={{
            display: "inline-flex",
            padding: 3,
            borderRadius: 999,
            border: "1px solid var(--border)",
            background: "var(--surface)",
          }}
        >
          <button
            type="button"
            className={`theme-opt${viewMode === "grid" ? " active" : ""}`}
            style={{ width: 32 }}
            onClick={() => setViewMode("grid")}
            title="Poster grid"
            aria-label="Poster grid"
          >
            <LayoutGrid size={15} strokeWidth={1.6} />
          </button>
          <button
            type="button"
            className={`theme-opt${viewMode === "list" ? " active" : ""}`}
            style={{ width: 32 }}
            onClick={() => setViewMode("list")}
            title="Compact list"
            aria-label="Compact list"
          >
            <List size={15} strokeWidth={1.6} />
          </button>
        </div>
      </div>

      {/* Watched Status Pills & Active Tag Chip */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
          {STATUS_OPTIONS.map((st) => (
            <button
              key={st}
              type="button"
              className={`btn btn-sm${statusFilter === st ? " btn-primary" : ""}`}
              onClick={() => setStatusFilter(st)}
            >
              {st}
            </button>
          ))}

          {tagFilter && (
            <ProvenanceChip
              kind="yours"
              label={`Tag: ${tagFilter}`}
              onRemove={() => {
                setTagFilter("");
                setSearchParams({}, { replace: true });
              }}
            />
          )}

          {hasActiveFilter && (
            <button type="button" className="btn btn-sm" onClick={clearFilters}>
              Reset filters
            </button>
          )}
        </div>

        <span className="type-small tabular" style={{ color: "var(--text-muted)" }}>
          {loading ? "Loading vault..." : `${movies.length} ${movies.length === 1 ? "film" : "films"}`}
        </span>
      </div>

      {/* Empty State */}
      {!loading && movies.length === 0 && (
        <div className="surface-card" style={{ padding: 24, maxWidth: 560 }}>
          <div className="type-heading">
            {hasActiveFilter ? "No saved films match those filters" : "Your vault is empty"}
          </div>
          <p style={{ color: "var(--text-muted)", marginTop: 6 }}>
            {hasActiveFilter
              ? "Try clearing your search or status filter to view your full collection."
              : "Ask Concierge for recommendations, identify a half-remembered movie, or browse Discover to save your first film."}
          </p>
          <div style={{ display: "flex", gap: 8, marginTop: 14 }}>
            {hasActiveFilter ? (
              <button type="button" className="btn btn-primary btn-sm" onClick={clearFilters}>
                Show all saved films
              </button>
            ) : (
              <>
                <Link to="/concierge" className="btn btn-primary btn-sm">
                  Open Concierge
                </Link>
                <Link to="/discover" className="btn btn-sm">
                  Browse Discover
                </Link>
              </>
            )}
          </div>
        </div>
      )}

      {/* Poster Grid View */}
      {!loading && movies.length > 0 && viewMode === "grid" && (
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fill, minmax(156px, 1fr))",
            gap: 16,
          }}
        >
          {movies.map((m) => {
            const year = m.release_date ? m.release_date.slice(0, 4) : "";
            const personalRating = m.personal_data?.personal_rating;
            return (
              <Link
                key={m.id}
                to={`/vault/${m.id}`}
                style={{ textDecoration: "none", color: "inherit", display: "flex", flexDirection: "column", gap: 6 }}
              >
                <div className="poster-frame">
                  {m.poster_url ? (
                    <img src={m.poster_url} alt={m.title} loading="lazy" />
                  ) : (
                    <div
                      className="type-small"
                      style={{
                        height: "100%",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        padding: 10,
                        textAlign: "center",
                        color: "var(--text-muted)",
                      }}
                    >
                      <Film size={20} strokeWidth={1.5} />
                    </div>
                  )}

                  {m.in_watchlist && (
                    <span
                      title="In Watchlist"
                      style={{
                        position: "absolute",
                        top: 8,
                        right: 8,
                        width: 24,
                        height: 24,
                        borderRadius: "50%",
                        background: "var(--accent)",
                        color: "var(--on-accent)",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                      }}
                    >
                      <Bookmark size={12} strokeWidth={2} />
                    </span>
                  )}
                </div>

                <div>
                  <div
                    className="type-title"
                    style={{
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                      whiteSpace: "nowrap",
                    }}
                  >
                    {m.title}
                  </div>

                  <div
                    className="type-small tabular"
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      color: "var(--text-muted)",
                      marginTop: 2,
                    }}
                  >
                    <span>
                      {year}
                      {m.primary_genre ? ` · ${m.primary_genre}` : ""}
                    </span>
                    <span style={{ display: "inline-flex", alignItems: "center", gap: 3, fontWeight: 600, color: "var(--text)" }}>
                      <Star size={12} strokeWidth={1.6} />
                      {personalRating !== null && personalRating !== undefined
                        ? `${personalRating}/10`
                        : m.vote_average
                          ? m.vote_average.toFixed(1)
                          : "—"}
                    </span>
                  </div>
                </div>
              </Link>
            );
          })}
        </div>
      )}

      {/* Compact List View */}
      {!loading && movies.length > 0 && viewMode === "list" && (
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {movies.map((m) => (
            <Link
              key={m.id}
              to={`/vault/${m.id}`}
              className="surface-card"
              style={{
                textDecoration: "none",
                color: "inherit",
                display: "grid",
                gridTemplateColumns: "44px 1fr auto",
                gap: 14,
                alignItems: "center",
                padding: "10px 14px",
              }}
            >
              <div className="poster-frame" style={{ width: 44 }}>
                {m.poster_url && <img src={m.poster_url} alt={m.title} loading="lazy" />}
              </div>

              <div style={{ minWidth: 0 }}>
                <div style={{ display: "flex", alignItems: "baseline", gap: 8, flexWrap: "wrap" }}>
                  <span className="type-title">{m.title}</span>
                  <span className="type-small tabular" style={{ color: "var(--text-muted)" }}>
                    {m.release_date?.slice(0, 4) || ""} · {m.primary_genre || "Film"}
                  </span>
                </div>
                {m.tags && m.tags.length > 0 && (
                  <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 4 }}>
                    {m.tags.slice(0, 4).map((t) => (
                      <span key={t.id} className="type-small" style={{ color: "var(--text-muted)" }}>
                        #{t.name}
                      </span>
                    ))}
                  </div>
                )}
              </div>

              <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                <span className="type-small" style={{ color: "var(--text-muted)" }}>
                  {m.personal_data?.watched_status || "Not watched"}
                </span>
                <span className="type-small tabular" style={{ fontWeight: 600 }}>
                  {m.personal_data?.personal_rating !== null && m.personal_data?.personal_rating !== undefined
                    ? `You: ${m.personal_data.personal_rating}/10`
                    : m.vote_average
                      ? `TMDB ${m.vote_average.toFixed(1)}`
                      : "NR"}
                </span>
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}