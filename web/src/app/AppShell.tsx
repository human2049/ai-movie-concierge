import React, { useEffect, useState } from "react";
import { NavLink, useLocation } from "react-router-dom";
import {
  Bookmark,
  Compass,
  Film,
  LayoutGrid,
  MessageSquare,
  Monitor,
  Moon,
  ScanSearch,
  Settings,
  Sun,
} from "lucide-react";
import { apiFetch, type CollectionStats, type HealthStatus } from "../lib/api";
import { useTheme } from "../lib/theme";
import { CommandPalette } from "./CommandPalette";

interface AppShellProps {
  children: React.ReactNode;
}

export function AppShell({ children }: AppShellProps) {
  const { mode, updateTheme } = useTheme();
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [health, setHealth] = useState<HealthStatus | null>(null);
  const [stats, setStats] = useState<CollectionStats | null>(null);
  const location = useLocation();

  const refreshShellMeta = () => {
    apiFetch<HealthStatus>("/api/health").then(setHealth).catch(() => setHealth(null));
    apiFetch<CollectionStats>("/api/statistics").then(setStats).catch(() => setStats(null));
  };

  useEffect(() => {
    refreshShellMeta();
  }, [location.pathname]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen((prev) => !prev);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const navLinks = [
    { to: "/", label: "Dashboard", icon: LayoutGrid, end: true },
    { to: "/concierge", label: "Concierge", icon: MessageSquare },
    { to: "/identify", label: "Identify", icon: ScanSearch },
    { to: "/discover", label: "Discover", icon: Compass },
    { to: "/vault", label: "Vault", icon: Film, count: stats?.total_movies },
    { to: "/watchlist", label: "Watchlist", icon: Bookmark, count: stats?.watchlist_count },
    { to: "/settings", label: "Settings", icon: Settings },
  ];

  const pageTitle = (() => {
    const p = location.pathname;
    if (p === "/") return "Dashboard";
    if (p.startsWith("/concierge")) return "Concierge";
    if (p.startsWith("/identify")) return "Identify a forgotten movie";
    if (p.startsWith("/discover")) return "Discover";
    if (p.startsWith("/vault/")) return "Movie detail";
    if (p.startsWith("/vault")) return "Vault";
    if (p.startsWith("/watchlist")) return "Watchlist";
    if (p.startsWith("/settings")) return "Settings";
    return "Concierge";
  })();

  return (
    <div className="app-shell">
      <aside className="nav-rail" aria-label="Primary navigation">
        <div>
          <div className="brand-block">
            <div className="brand-wordmark">CONCIERGE</div>
            <div className="brand-sub">AI film vault</div>
          </div>

          <nav className="nav-list">
            {navLinks.map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  className={({ isActive }) => `nav-item${isActive ? " active" : ""}`}
                  title={item.label}
                >
                  <span className="nav-item-left">
                    <Icon size={17} strokeWidth={1.6} />
                    <span className="nav-label">{item.label}</span>
                  </span>
                  {typeof item.count === "number" && (
                    <span className="nav-count">{item.count}</span>
                  )}
                </NavLink>
              );
            })}
          </nav>
        </div>

        <div className="rail-footer">
          <span className="type-label theme-label" style={{ paddingLeft: 4 }}>Theme</span>
          <div className="theme-pill" role="group" aria-label="Theme switcher">
            <button
              type="button"
              className={`theme-opt${mode === "light" ? " active" : ""}`}
              onClick={() => updateTheme("light")}
              title="Light theme"
              aria-label="Light theme"
            >
              <Sun size={14} strokeWidth={1.6} />
            </button>
            <button
              type="button"
              className={`theme-opt${mode === "dark" ? " active" : ""}`}
              onClick={() => updateTheme("dark")}
              title="Dark theme"
              aria-label="Dark theme"
            >
              <Moon size={14} strokeWidth={1.6} />
            </button>
            <button
              type="button"
              className={`theme-opt${mode === "system" ? " active" : ""}`}
              onClick={() => updateTheme("system")}
              title="System theme"
              aria-label="System theme"
            >
              <Monitor size={14} strokeWidth={1.6} />
            </button>
          </div>

          <div className="status-dots" title="Live connection status">
            <span className="status-item">
              <span className={`dot${health?.gemini.connected ? "" : " offline"}`} />
              <span>Gemini</span>
            </span>
            <span className="status-item">
              <span className={`dot${health?.tmdb.connected ? "" : " offline"}`} />
              <span>TMDB</span>
            </span>
          </div>
        </div>
      </aside>

      <div className="main-area">
        <header className="top-bar">
          <span className="type-title">{pageTitle}</span>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => setPaletteOpen(true)}
            aria-label="Open command palette"
          >
            <span>Search or command</span>
            <span className="type-small tabular" style={{ color: "var(--text-muted)" }}>Ctrl K</span>
          </button>
        </header>

        <main id="main-content" className="page-container">
          {children}
        </main>
      </div>

      {/* Mobile Bottom Tab Bar (< 700px) */}
      <nav className="mobile-bar" aria-label="Mobile navigation">
        <NavLink to="/" end className={({ isActive }) => `mobile-tab${isActive ? " active" : ""}`}>
          <LayoutGrid size={18} strokeWidth={1.6} />
          <span>Home</span>
        </NavLink>
        <NavLink to="/concierge" className={({ isActive }) => `mobile-tab${isActive ? " active" : ""}`}>
          <MessageSquare size={18} strokeWidth={1.6} />
          <span>Concierge</span>
        </NavLink>
        <NavLink to="/identify" className={({ isActive }) => `mobile-tab${isActive ? " active" : ""}`}>
          <ScanSearch size={18} strokeWidth={1.6} />
          <span>Identify</span>
        </NavLink>
        <NavLink to="/vault" className={({ isActive }) => `mobile-tab${isActive ? " active" : ""}`}>
          <Film size={18} strokeWidth={1.6} />
          <span>Vault</span>
        </NavLink>
        <NavLink to="/settings" className={({ isActive }) => `mobile-tab${isActive ? " active" : ""}`}>
          <Settings size={18} strokeWidth={1.6} />
          <span>More</span>
        </NavLink>
      </nav>

      <CommandPalette
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        onSelectTheme={updateTheme}
      />
    </div>
  );
}