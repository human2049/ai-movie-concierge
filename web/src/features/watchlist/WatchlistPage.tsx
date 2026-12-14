import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Check, Star, Trash2 } from "lucide-react";
import { useToast } from "../../components/ui/Toast";
import { apiFetch, type WatchlistItem } from "../../lib/api";

export function WatchlistPage() {
  const [items, setItems] = useState<WatchlistItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [priorityFilter, setPriorityFilter] = useState<number | "all">("all");
  const { showToast } = useToast();

  const loadWatchlist = useCallback(() => {
    setLoading(true);
    apiFetch<WatchlistItem[]>("/api/watchlist")
      .then(setItems)
      .catch(() => setItems([]))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    loadWatchlist();
  }, [loadWatchlist]);

  const handlePriorityChange = async (item: WatchlistItem, nextPriority: number) => {
    setItems((prev) =>
      prev.map((row) =>
        row.watchlist_id === item.watchlist_id ? { ...row, priority: nextPriority } : row
      )
    );
    try {
      await apiFetch("/api/watchlist", {
        method: "POST",
        body: JSON.stringify({ movie_id: item.movie.id, priority: nextPriority }),
      });
      loadWatchlist();
    } catch {
      loadWatchlist();
    }
  };

  const handleMarkWatched = async (item: WatchlistItem) => {
    const movieId = item.movie.id;
    const prevPriority = item.priority;

    setItems((prev) => prev.filter((row) => row.watchlist_id !== item.watchlist_id));

    try {
      await apiFetch(`/api/movies/${movieId}`, {
        method: "PUT",
        body: JSON.stringify({ watched_status: "Watched" }),
      });
      await apiFetch(`/api/watchlist/${movieId}`, { method: "DELETE" });

      showToast(`Marked "${item.movie.title}" as Watched`, async () => {
        await apiFetch(`/api/movies/${movieId}`, {
          method: "PUT",
          body: JSON.stringify({ watched_status: "Not watched" }),
        });
        await apiFetch("/api/watchlist", {
          method: "POST",
          body: JSON.stringify({ movie_id: movieId, priority: prevPriority }),
        });
        loadWatchlist();
      });
    } catch (err) {
      loadWatchlist();
      showToast(err instanceof Error ? err.message : "Action failed");
    }
  };

  const handleRemove = async (item: WatchlistItem) => {
    const movieId = item.movie.id;
    const prevPriority = item.priority;

    setItems((prev) => prev.filter((row) => row.watchlist_id !== item.watchlist_id));

    try {
      await apiFetch(`/api/watchlist/${movieId}`, { method: "DELETE" });
      showToast(`Removed "${item.movie.title}" from watchlist`, async () => {
        await apiFetch("/api/watchlist", {
          method: "POST",
          body: JSON.stringify({ movie_id: movieId, priority: prevPriority }),
        });
        loadWatchlist();
      });
    } catch (err) {
      loadWatchlist();
      showToast(err instanceof Error ? err.message : "Could not remove from watchlist");
    }
  };

  const filtered =
    priorityFilter === "all"
      ? items
      : items.filter((i) => i.priority === priorityFilter);

  return (
    <div style={{ maxWidth: 880, margin: "0 auto", display: "flex", flexDirection: "column", gap: 18 }}>
      {/* Priority Filter Tabs */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
          {[
            { value: "all" as const, label: "All queued" },
            { value: 3, label: "High priority" },
            { value: 2, label: "Medium" },
            { value: 1, label: "Normal" },
          ].map((tab) => (
            <button
              key={String(tab.value)}
              type="button"
              className={`btn btn-sm${priorityFilter === tab.value ? " btn-primary" : ""}`}
              onClick={() => setPriorityFilter(tab.value)}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <span className="type-small tabular" style={{ color: "var(--text-muted)" }}>
          {loading ? "Loading..." : `${filtered.length} queued`}
        </span>
      </div>

      {/* Empty State */}
      {!loading && filtered.length === 0 && (
        <div className="surface-card" style={{ padding: 24, maxWidth: 540 }}>
          <div className="type-heading">Nothing queued here</div>
          <p style={{ color: "var(--text-muted)", marginTop: 6 }}>
            Add saved films from any Movie Detail page in your Vault, or discover something new to queue up next.
          </p>
          <div style={{ display: "flex", gap: 8, marginTop: 14 }}>
            <Link to="/vault" className="btn btn-primary btn-sm">
              Open Vault
            </Link>
            <Link to="/discover" className="btn btn-sm">
              Browse Discover
            </Link>
          </div>
        </div>
      )}

      {/* Watchlist Rows */}
      <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        {filtered.map((item) => {
          const m = item.movie;
          const year = m.release_date ? m.release_date.slice(0, 4) : "";
          return (
            <article
              key={item.watchlist_id}
              className="surface-card"
              style={{
                display: "grid",
                gridTemplateColumns: "56px 1fr auto",
                gap: 14,
                alignItems: "center",
              }}
            >
              <Link to={`/vault/${m.id}`} className="poster-frame" style={{ width: 56 }}>
                {m.poster_url && <img src={m.poster_url} alt={m.title} loading="lazy" />}
              </Link>

              <div style={{ minWidth: 0 }}>
                <div style={{ display: "flex", alignItems: "baseline", gap: 8, flexWrap: "wrap" }}>
                  <Link
                    to={`/vault/${m.id}`}
                    className="type-title"
                    style={{ textDecoration: "none", color: "inherit" }}
                  >
                    {m.title}
                  </Link>
                  <span className="type-small tabular" style={{ color: "var(--text-muted)" }}>
                    {year}
                    {m.primary_genre ? ` · ${m.primary_genre}` : ""}
                  </span>
                  {m.vote_average !== null && (
                    <span
                      className="type-small tabular"
                      style={{ display: "inline-flex", alignItems: "center", gap: 3, fontWeight: 600 }}
                    >
                      <Star size={12} strokeWidth={1.6} />
                      {m.vote_average.toFixed(1)}
                    </span>
                  )}
                </div>

                {m.overview && (
                  <p
                    className="type-small"
                    style={{
                      color: "var(--text-muted)",
                      marginTop: 4,
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                      whiteSpace: "nowrap",
                    }}
                  >
                    {m.overview}
                  </p>
                )}
              </div>

              <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", justifyContent: "flex-end" }}>
                <select
                  className="select"
                  style={{ height: 28, fontSize: 12.5, padding: "0 10px" }}
                  value={item.priority}
                  onChange={(e) => handlePriorityChange(item, Number(e.target.value))}
                  aria-label="Priority"
                >
                  <option value={3}>High</option>
                  <option value={2}>Medium</option>
                  <option value={1}>Normal</option>
                </select>

                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={() => handleMarkWatched(item)}
                >
                  <Check size={14} strokeWidth={1.8} />
                  <span>Watched</span>
                </button>

                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => handleRemove(item)}
                  aria-label={`Remove ${m.title} from watchlist`}
                >
                  <Trash2 size={14} strokeWidth={1.6} />
                </button>
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
}