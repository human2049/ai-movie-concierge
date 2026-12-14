import { useEffect, useState } from "react";
import { Download, RefreshCw, Shield, Trash2 } from "lucide-react";
import { useToast } from "../../components/ui/Toast";
import { apiFetch, type HealthStatus } from "../../lib/api";
import { type ThemeMode, useTheme } from "../../lib/theme";
export function SettingsPage() {
  const { mode, updateTheme } = useTheme();
  const { showToast } = useToast();
  const [health, setHealth] = useState<HealthStatus | null>(null);
  const [geminiKey, setGeminiKey] = useState("");
  const [tmdbToken, setTmdbToken] = useState("");
  const [model, setModel] = useState("gemini-3.5-flash-lite");
  const [testing, setTesting] = useState<string | null>(null);

  const loadHealth = () => {
    apiFetch<HealthStatus>("/api/health")
      .then((h) => {
        setHealth(h);
        if (h.gemini.model) setModel(h.gemini.model);
      })
      .catch(() => {});
  };

  useEffect(() => {
    loadHealth();
  }, []);

  const handleSaveKeys = async () => {
    try {
      await apiFetch("/api/settings/keys", {
        method: "PUT",
        body: JSON.stringify({
          gemini_api_key: geminiKey || null,
          tmdb_read_token: tmdbToken || null,
          gemini_model: model,
        }),
      });
      setGeminiKey("");
      setTmdbToken("");
      showToast("Settings saved locally.");
      loadHealth();
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Save failed");
    }
  };

  const handleTest = async (provider: "gemini" | "tmdb") => {
    setTesting(provider);
    try {
      const res = await apiFetch<{ message: string }>(`/api/settings/test/${provider}`, {
        method: "POST",
      });
      showToast(res.message);
      loadHealth();
    } catch (err) {
      showToast(err instanceof Error ? err.message : `${provider} check failed`);
    } finally {
      setTesting(null);
    }
  };

  const handleClearCache = async () => {
    await apiFetch("/api/settings/clear-cache", { method: "POST" });
    showToast("Cached reviews cleared. Your saved vault films remain intact.");
  };

  const handleClearConversations = async () => {
    if (!window.confirm("Delete all saved chat conversations?")) return;
    await apiFetch("/api/chat", { method: "DELETE" });
    showToast("All conversations deleted.");
  };

  return (
    <div style={{ maxWidth: 740, display: "flex", flexDirection: "column", gap: 20 }}>
      {/* Connections */}
      <section className="surface-card" style={{ display: "flex", flexDirection: "column", gap: 14 }}>
        <div className="type-heading">Connections</div>
        <p className="type-small" style={{ color: "var(--text-muted)" }}>
          API credentials are write-only and stored locally on this machine—never returned to the browser.
        </p>

        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <label className="type-label" htmlFor="gemini-key">
            Gemini API Key ({health?.gemini.connected ? "Configured" : "Not configured"})
          </label>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <input
              id="gemini-key"
              type="password"
              className="input"
              style={{ flex: 1, minWidth: 220 }}
              placeholder="•••••••••••••••••••••••• (enter new key to update)"
              value={geminiKey}
              onChange={(e) => setGeminiKey(e.target.value)}
            />
            <button
              type="button"
              className="btn"
              disabled={testing === "gemini"}
              onClick={() => handleTest("gemini")}
            >
              <RefreshCw size={14} strokeWidth={1.6} />
              <span>{testing === "gemini" ? "Testing..." : "Test Gemini"}</span>
            </button>
          </div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <label className="type-label" htmlFor="tmdb-token">
            TMDB Read Access Token ({health?.tmdb.connected ? "Connected" : "Unreachable"})
          </label>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <input
              id="tmdb-token"
              type="password"
              className="input"
              style={{ flex: 1, minWidth: 220 }}
              placeholder="•••••••••••••••••••••••• (enter new token to update)"
              value={tmdbToken}
              onChange={(e) => setTmdbToken(e.target.value)}
            />
            <button
              type="button"
              className="btn"
              disabled={testing === "tmdb"}
              onClick={() => handleTest("tmdb")}
            >
              <RefreshCw size={14} strokeWidth={1.6} />
              <span>{testing === "tmdb" ? "Testing..." : "Test TMDB"}</span>
            </button>
          </div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          <label className="type-label" htmlFor="gemini-model">Gemini Model</label>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <select
              id="gemini-model"
              className="select"
              value={model}
              onChange={(e) => setModel(e.target.value)}
            >
              <option value="gemini-3.5-flash-lite">gemini-3.5-flash-lite (Fast &amp; Default)</option>
              <option value="gemini-2.5-pro">gemini-2.5-pro (Deep Reasoning)</option>
            </select>
            <button type="button" className="btn btn-primary" onClick={handleSaveKeys}>
              Save Credentials &amp; Model
            </button>
          </div>
        </div>
      </section>

      {/* Appearance */}
      <section className="surface-card" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        <div className="type-heading">Appearance</div>
        <div style={{ display: "flex", gap: 8 }}>
          {(["light", "dark", "system"] as ThemeMode[]).map((opt) => (
            <button
              key={opt}
              type="button"
              className={`btn${mode === opt ? " btn-primary" : ""}`}
              onClick={() => updateTheme(opt)}
            >
              {opt.charAt(0).toUpperCase() + opt.slice(1)}
            </button>
          ))}
        </div>
      </section>

      {/* Data & Backup */}
      <section className="surface-card" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        <div className="type-heading">Data &amp; Backup</div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <a href="/api/backup" className="btn">
            <Download size={14} strokeWidth={1.6} />
            <span>Download SQLite Backup (.db)</span>
          </a>
          <a href="/api/export?format=json" download="cinemind-vault.json" className="btn">
            <Download size={14} strokeWidth={1.6} />
            <span>Export JSON</span>
          </a>
          <a href="/api/export?format=csv" className="btn">
            <Download size={14} strokeWidth={1.6} />
            <span>Export CSV</span>
          </a>
          <button type="button" className="btn" onClick={handleClearCache}>
            <Trash2 size={14} strokeWidth={1.6} />
            <span>Clear Review Cache</span>
          </button>
        </div>
      </section>

      {/* Privacy & Attribution */}
      <section className="surface-card" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <Shield size={18} strokeWidth={1.6} />
          <span className="type-heading">Privacy &amp; Attribution</span>
        </div>
        <p className="type-small" style={{ color: "var(--text-muted)" }}>
          Your saved film vault, personal ratings, notes, and watch history stay inside local SQLite on your machine. Only chat prompts, clues, and review excerpts are sent to Gemini, and movie lookups are sent to TMDB.
        </p>
        <div>
          <button type="button" className="btn" onClick={handleClearConversations}>
            <Trash2 size={14} strokeWidth={1.6} />
            <span>Delete All Conversations</span>
          </button>
        </div>
        <p className="type-small" style={{ color: "var(--text-muted)", marginTop: 8 }}>
          This product uses the TMDB API but is not endorsed or certified by TMDB.
        </p>
      </section>
    </div>
  );
}