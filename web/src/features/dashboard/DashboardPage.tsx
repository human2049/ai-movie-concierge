import React, { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowUp } from "lucide-react";
import { apiFetch, type CollectionStats, type VaultMovieSummary } from "../../lib/api";

const STARTER_PROMPTS = [
  "Underrated mystery films",
  "A man wakes up with no memory",
  "Similar to Interstellar",
];

const BAR_OPACITIES = [1, 0.78, 0.6, 0.44, 0.3];

export function DashboardPage() {
  const [prompt, setPrompt] = useState("");
  const [stats, setStats] = useState<CollectionStats | null>(null);
  const [recentMovies, setRecentMovies] = useState<VaultMovieSummary[]>([]);
  const navigate = useNavigate();

  useEffect(() => {
    apiFetch<CollectionStats>("/api/statistics").then(setStats).catch(() => {});
    apiFetch<VaultMovieSummary[]>("/api/movies?sort_by=created_at&sort_order=desc")
      .then((rows) => setRecentMovies(rows.slice(0, 5)))
      .catch(() => {});
  }, []);

  const launchConcierge = (text: string) => {
    const trimmed = text.trim();
    if (!trimmed) return;
    navigate(`/concierge?q=${encodeURIComponent(trimmed)}`);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    launchConcierge(prompt);
  };

  const hasFilms = (stats?.total_movies ?? 0) > 0;
  const watchedCount = stats?.watched_breakdown?.Watched ?? 0;
  const topTag = stats?.top_tags?.[0]?.tag ?? "—";
  const topGenres = (stats?.movies_by_genre ?? []).slice(0, 5);
  const maxGenreCount = topGenres[0]?.count || 1;

  return (
    <div style={{ maxWidth: 980, margin: "0 auto", display: "flex", flexDirection: "column", gap: 24 }}>
      {/* Display Prompt Composer */}
      <section style={{ display: "flex", flexDirection: "column", gap: 14, paddingTop: 8 }}>
        <h1 className="type-display">What are you in the mood for?</h1>

        <form
          onSubmit={handleSubmit}
          style={{
            display: "flex",
            alignItems: "center",
            gap: 8,
            padding: "6px 6px 6px 18px",
            borderRadius: 999,
            border: "1px solid var(--control)",
            background: "var(--surface)",
          }}
        >
          <input
            type="text"
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder="Describe a mood, a plot half-remembered, or a film you loved..."
            aria-label="Ask Concierge"
            style={{
              flex: 1,
              border: "none",
              background: "transparent",
              color: "var(--text)",
              fontSize: 14,
              outline: "none",
            }}
          />
          <button
            type="submit"
            className="btn btn-primary"
            aria-label="Send prompt to Concierge"
            style={{ width: 36, height: 36, padding: 0 }}
          >
            <ArrowUp size={17} strokeWidth={1.8} />
          </button>
        </form>

        <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
          {STARTER_PROMPTS.map((item) => (
            <button
              key={item}
              type="button"
              className="btn btn-sm"
              onClick={() => launchConcierge(item)}
            >
              {item}
            </button>
          ))}
        </div>
      </section>

      {/* Populated Vault Overview (Hidden for brand-new empty vault per Section 3.1) */}
      {hasFilms && stats && (
        <>
          {/* Four Clickable Stat Tiles */}
          <section
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))",
              gap: 12,
            }}
          >
            <Link to="/vault" className="surface-card" style={{ textDecoration: "none", color: "inherit" }}>
              <div className="type-display tabular">{stats.total_movies}</div>
              <div className="type-small" style={{ color: "var(--text-muted)", marginTop: 4 }}>
                Films saved
              </div>
            </Link>

            <Link
              to="/vault?status=Watched"
              className="surface-card"
              style={{ textDecoration: "none", color: "inherit" }}
            >
              <div className="type-display tabular">{watchedCount}</div>
              <div className="type-small" style={{ color: "var(--text-muted)", marginTop: 4 }}>
                Watched
              </div>
            </Link>

            <Link
              to="/vault?sort=rating"
              className="surface-card"
              style={{ textDecoration: "none", color: "inherit" }}
            >
              <div className="type-display tabular">
                {stats.average_personal_rating !== null ? stats.average_personal_rating.toFixed(1) : "—"}
              </div>
              <div className="type-small" style={{ color: "var(--text-muted)", marginTop: 4 }}>
                Your avg rating
              </div>
            </Link>

            <Link
              to={topTag !== "—" ? `/vault?tag=${encodeURIComponent(topTag)}` : "/vault"}
              className="surface-card"
              style={{ textDecoration: "none", color: "inherit" }}
            >
              <div
                className="type-heading"
                style={{
                  height: 38,
                  display: "flex",
                  alignItems: "center",
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                  whiteSpace: "nowrap",
                }}
              >
                {topTag}
              </div>
              <div className="type-small" style={{ color: "var(--text-muted)", marginTop: 4 }}>
                Top sub-tag
              </div>
            </Link>
          </section>

          {/* Recently Discovered + Monochrome Genre Bar Chart */}
          <section
            style={{
              display: "grid",
              gridTemplateColumns: "minmax(0, 1.65fr) minmax(260px, 1fr)",
              gap: 20,
              alignItems: "start",
            }}
          >
            <div>
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  marginBottom: 12,
                }}
              >
                <span className="type-label">Recently discovered</span>
                <Link
                  to="/vault"
                  className="type-small"
                  style={{ color: "var(--text-muted)", textDecoration: "none" }}
                >
                  View all
                </Link>
              </div>

              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fill, minmax(112px, 1fr))",
                  gap: 12,
                }}
              >
                {recentMovies.map((m) => (
                  <Link
                    key={m.id}
                    to={`/vault/${m.id}`}
                    style={{ textDecoration: "none", color: "inherit" }}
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
                            padding: 8,
                            textAlign: "center",
                            color: "var(--text-muted)",
                          }}
                        >
                          {m.title}
                        </div>
                      )}
                    </div>
                    <div
                      className="type-small"
                      style={{
                        fontWeight: 600,
                        marginTop: 6,
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                        whiteSpace: "nowrap",
                      }}
                    >
                      {m.title}
                    </div>
                    <div className="type-small tabular" style={{ color: "var(--text-muted)" }}>
                      {m.release_date ? m.release_date.slice(0, 4) : ""}
                    </div>
                  </Link>
                ))}
              </div>
            </div>

            {/* Monochrome 5-Step Genre Bar Chart */}
            <div className="surface-card">
              <div className="type-label" style={{ marginBottom: 14 }}>
                By genre
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                {topGenres.map((item, idx) => {
                  const pct = Math.max(8, Math.round((item.count / maxGenreCount) * 100));
                  return (
                    <div
                      key={item.genre}
                      style={{
                        display: "grid",
                        gridTemplateColumns: "88px 1fr 28px",
                        alignItems: "center",
                        gap: 10,
                      }}
                    >
                      <span
                        className="type-small"
                        style={{
                          color: "var(--text-muted)",
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          whiteSpace: "nowrap",
                        }}
                      >
                        {item.genre}
                      </span>
                      <div
                        style={{
                          height: 6,
                          borderRadius: 999,
                          background: "var(--surface-2)",
                          overflow: "hidden",
                        }}
                      >
                        <div
                          style={{
                            width: `${pct}%`,
                            height: "100%",
                            borderRadius: 999,
                            background: "var(--accent)",
                            opacity: BAR_OPACITIES[idx] ?? 0.3,
                          }}
                        />
                      </div>
                      <span
                        className="type-small tabular"
                        style={{ textAlign: "right", fontWeight: 500 }}
                      >
                        {item.count}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          </section>
        </>
      )}
    </div>
  );
}