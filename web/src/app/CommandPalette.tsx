import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Compass, Film, LayoutGrid, MessageSquare, Moon, ScanSearch, Settings, Sun } from "lucide-react";
import { apiFetch, type VaultMovieSummary } from "../lib/api";
import type { ThemeMode } from "../lib/theme";
interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  onSelectTheme: (mode: ThemeMode) => void;
}

export function CommandPalette({ open, onClose, onSelectTheme }: CommandPaletteProps) {
  const [query, setQuery] = useState("");
  const [vaultMatches, setVaultMatches] = useState<VaultMovieSummary[]>([]);
  const navigate = useNavigate();

  useEffect(() => {
    if (!open) {
      setQuery("");
      setVaultMatches([]);
      return;
    }
    const q = query.trim();
    if (!q) {
      setVaultMatches([]);
      return;
    }
    const timer = window.setTimeout(() => {
      apiFetch<VaultMovieSummary[]>(`/api/movies?query=${encodeURIComponent(q)}`)
        .then((rows) => setVaultMatches(rows.slice(0, 5)))
        .catch(() => setVaultMatches([]));
    }, 120);
    return () => window.clearTimeout(timer);
  }, [query, open]);

  if (!open) return null;

  const go = (path: string) => {
    navigate(path);
    onClose();
  };

  const askConcierge = () => {
    const q = query.trim();
    if (!q) return;
    navigate(`/concierge?q=${encodeURIComponent(q)}`);
    onClose();
  };

  return (
    <div className="overlay-backdrop" onClick={onClose}>
      <div className="palette-box" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Command palette">
        <div style={{ padding: 12, borderBottom: "1px solid var(--border)" }}>
          <input
            autoFocus
            className="input"
            style={{ width: "100%" }}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape") onClose();
              if (e.key === "Enter" && query.trim() && vaultMatches.length === 0) askConcierge();
            }}
            placeholder="Search your vault, jump to a screen, switch theme, or ask Concierge..."
          />
        </div>

        <div style={{ padding: 8, maxHeight: 360, overflowY: "auto", display: "flex", flexDirection: "column", gap: 4 }}>
          {query.trim() && (
            <button type="button" className="nav-item" style={{ border: "none", width: "100%" }} onClick={askConcierge}>
              <span className="nav-item-left">
                <MessageSquare size={15} strokeWidth={1.6} />
                <span>Ask Concierge: “{query.trim()}”</span>
              </span>
              <span className="type-small" style={{ color: "var(--text-muted)" }}>Enter</span>
            </button>
          )}

          {vaultMatches.map((m) => (
            <button
              key={m.id}
              type="button"
              className="nav-item"
              style={{ border: "none", width: "100%" }}
              onClick={() => go(`/vault/${m.id}`)}
            >
              <span className="nav-item-left">
                <Film size={15} strokeWidth={1.6} />
                <span>{m.title}</span>
              </span>
              <span className="type-small tabular" style={{ color: "var(--text-muted)" }}>
                {m.release_date?.slice(0, 4) || ""} · Vault
              </span>
            </button>
          ))}

          <div className="type-label" style={{ padding: "8px 10px 4px" }}>Navigation</div>
          <button type="button" className="nav-item" style={{ border: "none", width: "100%" }} onClick={() => go("/")}>
            <span className="nav-item-left"><LayoutGrid size={15} strokeWidth={1.6} /><span>Dashboard</span></span>
          </button>
          <button type="button" className="nav-item" style={{ border: "none", width: "100%" }} onClick={() => go("/concierge")}>
            <span className="nav-item-left"><MessageSquare size={15} strokeWidth={1.6} /><span>Concierge</span></span>
          </button>
          <button type="button" className="nav-item" style={{ border: "none", width: "100%" }} onClick={() => go("/identify")}>
            <span className="nav-item-left"><ScanSearch size={15} strokeWidth={1.6} /><span>Identify</span></span>
          </button>
          <button type="button" className="nav-item" style={{ border: "none", width: "100%" }} onClick={() => go("/discover")}>
            <span className="nav-item-left"><Compass size={15} strokeWidth={1.6} /><span>Discover</span></span>
          </button>
          <button type="button" className="nav-item" style={{ border: "none", width: "100%" }} onClick={() => go("/vault")}>
            <span className="nav-item-left"><Film size={15} strokeWidth={1.6} /><span>Vault</span></span>
          </button>
          <button type="button" className="nav-item" style={{ border: "none", width: "100%" }} onClick={() => go("/settings")}>
            <span className="nav-item-left"><Settings size={15} strokeWidth={1.6} /><span>Settings</span></span>
          </button>

          <div className="type-label" style={{ padding: "8px 10px 4px" }}>Theme</div>
          <button
            type="button"
            className="nav-item"
            style={{ border: "none", width: "100%" }}
            onClick={() => { onSelectTheme("light"); onClose(); }}
          >
            <span className="nav-item-left"><Sun size={15} strokeWidth={1.6} /><span>Theme: Light</span></span>
          </button>
          <button
            type="button"
            className="nav-item"
            style={{ border: "none", width: "100%" }}
            onClick={() => { onSelectTheme("dark"); onClose(); }}
          >
            <span className="nav-item-left"><Moon size={15} strokeWidth={1.6} /><span>Theme: Dark</span></span>
          </button>
        </div>
      </div>
    </div>
  );
}