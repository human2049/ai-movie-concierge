import React, { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import { ArrowUp, History, Plus, Sparkles, Trash2 } from "lucide-react";
import { MovieRow } from "../../components/movie/MovieRow";
import { ProvenanceChip } from "../../components/ui/Provenance";
import {
  apiFetch,
  type ConversationDetail,
  type ConversationSummary,
  type DiscoveredMovieCard,
} from "../../lib/api";
import { type CriteriaChipItem, streamChatRequest } from "../../lib/sse";

interface ThreadTurn {
  id: string;
  role: "user" | "assistant";
  text: string;
  criteria?: CriteriaChipItem[];
  movies?: DiscoveredMovieCard[];
  error?: string;
}

const DEFAULT_FOLLOW_UPS = [
  "Only films under 2 hours",
  "Hidden gems instead",
  "Exclude what I've watched",
];

export function ConciergePage() {
  const { id: routeConvId } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();

  const [conversationId, setConversationId] = useState<number | null>(
    routeConvId ? Number(routeConvId) : null
  );
  const [turns, setTurns] = useState<ThreadTurn[]>([]);
  const [input, setInput] = useState("");
  const [streaming, setStreaming] = useState(false);
  const [statusLine, setStatusLine] = useState<string | null>(null);
  const [followUps, setFollowUps] = useState<string[]>(DEFAULT_FOLLOW_UPS);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [historyList, setHistoryList] = useState<ConversationSummary[]>([]);
  const [addingFilterFor, setAddingFilterFor] = useState<string | null>(null);
  const [newFilterText, setNewFilterText] = useState("");

  const lastUserPromptRef = useRef<string>("");
  const consumedQueryRef = useRef<string | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  const loadHistory = useCallback(() => {
    apiFetch<ConversationSummary[]>("/api/chat/history")
      .then(setHistoryList)
      .catch(() => {});
  }, []);

  useEffect(() => {
    loadHistory();
  }, [loadHistory]);

  // Load existing conversation when navigating to /concierge/:id
  useEffect(() => {
    if (!routeConvId) return;
    const numericId = Number(routeConvId);
    if (!numericId || numericId === conversationId) return;

    apiFetch<ConversationDetail>(`/api/chat/${numericId}`)
      .then((detail) => {
        setConversationId(detail.id);
        setTurns(
          detail.messages.map((m) => ({
            id: `db-${m.id}`,
            role: m.role === "user" ? "user" : "assistant",
            text: m.content,
          }))
        );
      })
      .catch(() => {});
  }, [routeConvId, conversationId]);

  const sendMessage = useCallback(
    async (rawText: string, overrideConvId?: number | null) => {
      const text = rawText.trim();
      if (!text || streaming) return;

      lastUserPromptRef.current = text;
      setInput("");
      setStreaming(true);
      setStatusLine("Understanding your request...");

      const userTurnId = `u-${Date.now()}`;
      const assistantTurnId = `a-${Date.now() + 1}`;

      setTurns((prev) => [
        ...prev,
        { id: userTurnId, role: "user", text },
        { id: assistantTurnId, role: "assistant", text: "" },
      ]);

      const activeConvId = overrideConvId !== undefined ? overrideConvId : conversationId;

      try {
        await streamChatRequest(
          { message: text, conversation_id: activeConvId },
          {
            onStatus: (s) => setStatusLine(s.label),
            onCriteria: (c) => {
              setTurns((prev) =>
                prev.map((t) => (t.id === assistantTurnId ? { ...t, criteria: c.chips } : t))
              );
            },
            onTextDelta: (d) => {
              setTurns((prev) =>
                prev.map((t) =>
                  t.id === assistantTurnId ? { ...t, text: t.text + d.text } : t
                )
              );
            },
            onMovieCards: (m) => {
              setTurns((prev) =>
                prev.map((t) => (t.id === assistantTurnId ? { ...t, movies: m.movies } : t))
              );
            },
            onFollowUps: (f) => {
              if (f.chips.length > 0) setFollowUps(f.chips);
            },
            onDone: (done) => {
              setConversationId(done.conversation_id);
              loadHistory();
              if (!routeConvId && done.conversation_id) {
                navigate(`/concierge/${done.conversation_id}`, { replace: true });
              }
            },
            onError: (err) => {
              setTurns((prev) =>
                prev.map((t) =>
                  t.id === assistantTurnId
                    ? { ...t, error: err.message, text: t.text || err.message }
                    : t
                )
              );
            },
          }
        );
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Concierge request failed.";
        setTurns((prev) =>
          prev.map((t) => (t.id === assistantTurnId ? { ...t, error: msg, text: msg } : t))
        );
      } finally {
        setStreaming(false);
        setStatusLine(null);
      }
    },
    [conversationId, loadHistory, navigate, routeConvId, streaming]
  );

  // Auto-run prompt passed via ?q=... from Dashboard or Command Palette
  useEffect(() => {
    const q = searchParams.get("q");
    if (q && consumedQueryRef.current !== q) {
      consumedQueryRef.current = q;
      setSearchParams({}, { replace: true });
      setConversationId(null);
      setTurns([]);
      sendMessage(q, null);
    }
  }, [searchParams, sendMessage, setSearchParams]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [turns, statusLine]);

  const handleRemoveCriterion = (turnId: string, removedChip: CriteriaChipItem) => {
    setTurns((prev) =>
      prev.map((t) =>
        t.id === turnId
          ? { ...t, criteria: (t.criteria || []).filter((c) => c.key !== removedChip.key) }
          : t
      )
    );
    sendMessage(`Remove the "${removedChip.label}" constraint from my previous request.`);
  };

  const handleAddCriterionSubmit = (e: React.FormEvent, turnId: string) => {
    e.preventDefault();
    const extra = newFilterText.trim();
    if (!extra) return;
    setAddingFilterFor(null);
    setNewFilterText("");
    setTurns((prev) =>
      prev.map((t) =>
        t.id === turnId
          ? {
              ...t,
              criteria: [
                ...(t.criteria || []),
                { key: `custom-${Date.now()}`, label: extra, value: extra },
              ],
            }
          : t
      )
    );
    sendMessage(`Refine my previous request with this filter: ${extra}`);
  };

  const handleNewChat = () => {
    setConversationId(null);
    setTurns([]);
    setFollowUps(DEFAULT_FOLLOW_UPS);
    setHistoryOpen(false);
    navigate("/concierge");
  };

  const handleDeleteConv = async (e: React.MouseEvent, id: number) => {
    e.stopPropagation();
    await apiFetch(`/api/chat/${id}`, { method: "DELETE" });
    if (conversationId === id) handleNewChat();
    loadHistory();
  };

  return (
    <div style={{ maxWidth: 760, margin: "0 auto", display: "flex", flexDirection: "column", gap: 18 }}>
      {/* Top Thread Controls */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
        <span className="type-small" style={{ color: "var(--text-muted)" }}>
          {conversationId ? "Conversation saved locally" : "New conversation"}
        </span>
        <div style={{ display: "flex", gap: 8 }}>
          <button type="button" className="btn btn-sm" onClick={() => setHistoryOpen((v) => !v)}>
            <History size={14} strokeWidth={1.6} />
            <span>History ({historyList.length})</span>
          </button>
          <button type="button" className="btn btn-sm" onClick={handleNewChat}>
            <Plus size={14} strokeWidth={1.6} />
            <span>New chat</span>
          </button>
        </div>
      </div>

      {/* Collapsible Conversation History Drawer */}
      {historyOpen && (
        <div className="surface-card" style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          <div className="type-label" style={{ marginBottom: 4 }}>Saved conversations</div>
          {historyList.length === 0 ? (
            <p className="type-small" style={{ color: "var(--text-muted)" }}>No saved conversations yet.</p>
          ) : (
            historyList.map((item) => (
              <div
                key={item.id}
                onClick={() => {
                  setHistoryOpen(false);
                  navigate(`/concierge/${item.id}`);
                }}
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  padding: "6px 10px",
                  borderRadius: 8,
                  cursor: "pointer",
                  background: item.id === conversationId ? "var(--surface-2)" : "transparent",
                }}
              >
                <span className="type-small" style={{ fontWeight: item.id === conversationId ? 600 : 400 }}>
                  {item.title}
                </span>
                <button
                  type="button"
                  onClick={(e) => handleDeleteConv(e, item.id)}
                  aria-label="Delete conversation"
                  style={{ background: "none", border: "none", color: "var(--text-muted)", cursor: "pointer" }}
                >
                  <Trash2 size={14} strokeWidth={1.6} />
                </button>
              </div>
            ))
          )}
        </div>
      )}

      {/* Empty Welcome Prompt */}
      {turns.length === 0 && (
        <div className="surface-card" style={{ padding: 20 }}>
          <div className="type-heading">Ask Concierge</div>
          <p style={{ color: "var(--text-muted)", marginTop: 6 }}>
            Describe a mood, ask for films like something you loved, or refine constraints across turns. Every title is checked against TMDB before appearing.
          </p>
        </div>
      )}

      {/* Conversation Thread */}
      <div
        aria-live="polite"
        style={{ display: "flex", flexDirection: "column", gap: 22 }}
      >
        {turns.map((turn) =>
          turn.role === "user" ? (
            <div key={turn.id} style={{ display: "flex", justifyContent: "flex-end" }}>
              <div
                style={{
                  maxWidth: "80%",
                  padding: "12px 16px",
                  borderRadius: "18px 18px 4px 18px",
                  background: "var(--accent)",
                  color: "var(--on-accent)",
                }}
              >
                {turn.text}
              </div>
            </div>
          ) : (
            <div key={turn.id} style={{ display: "flex", gap: 12, alignItems: "flex-start" }}>
              <div
                aria-hidden="true"
                style={{
                  width: 28,
                  height: 28,
                  borderRadius: "50%",
                  border: "1px solid var(--control)",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  flexShrink: 0,
                  marginTop: 2,
                }}
              >
                <Sparkles size={14} strokeWidth={1.6} />
              </div>

              <div style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: 12 }}>
                {/* Editable "Understood as" Criteria Chips */}
                {turn.criteria && turn.criteria.length > 0 && (
                  <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                    <span className="type-label">Understood as</span>
                    <div style={{ display: "flex", flexWrap: "wrap", gap: 6, alignItems: "center" }}>
                      {turn.criteria.map((chip) => (
                        <ProvenanceChip
                          key={chip.key}
                          kind="yours"
                          label={chip.label}
                          onRemove={() => handleRemoveCriterion(turn.id, chip)}
                        />
                      ))}
                      {addingFilterFor === turn.id ? (
                        <form
                          onSubmit={(e) => handleAddCriterionSubmit(e, turn.id)}
                          style={{ display: "inline-flex", gap: 4 }}
                        >
                          <input
                            autoFocus
                            className="input"
                            style={{ height: 26, fontSize: 12.5, padding: "0 10px", width: 150 }}
                            placeholder="e.g. Before 2010"
                            value={newFilterText}
                            onChange={(e) => setNewFilterText(e.target.value)}
                            onBlur={() => setAddingFilterFor(null)}
                          />
                        </form>
                      ) : (
                        <button
                          type="button"
                          className="btn btn-sm"
                          style={{ height: 26, fontSize: 12.5 }}
                          onClick={() => setAddingFilterFor(turn.id)}
                        >
                          + add filter
                        </button>
                      )}
                    </div>
                  </div>
                )}

                {/* Assistant Plain Prose (no bubble per Section 3.2) */}
                {turn.error ? (
                  <div className="ai-box" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
                    <span>{turn.error}</span>
                    {lastUserPromptRef.current && (
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={() => sendMessage(lastUserPromptRef.current)}
                      >
                        Retry
                      </button>
                    )}
                  </div>
                ) : (
                  turn.text && <p style={{ whiteSpace: "pre-wrap" }}>{turn.text}</p>
                )}

                {/* Verified TMDB Strip + Movie Rows */}
                {turn.movies && turn.movies.length > 0 && (
                  <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                      <ProvenanceChip kind="verified" label="Verified · TMDB" />
                      <span className="type-small tabular" style={{ color: "var(--text-muted)" }}>
                        {turn.movies.length} of {turn.movies.length} titles confirmed
                      </span>
                    </div>

                    {turn.movies.map((m) => (
                      <MovieRow key={m.tmdb_id} movie={m} />
                    ))}
                  </div>
                )}
              </div>
            </div>
          )
        )}

        {/* Staged Streaming Status Line */}
        {statusLine && (
          <div className="type-small" style={{ color: "var(--text-muted)", paddingLeft: 40 }}>
            {statusLine}
          </div>
        )}
        <div ref={bottomRef} />
      </div>

      {/* Quick Follow-Up Pills & Composer */}
      <div style={{ display: "flex", flexDirection: "column", gap: 10, paddingTop: 6 }}>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
          {followUps.map((chip) => (
            <button
              key={chip}
              type="button"
              className="btn btn-sm"
              disabled={streaming}
              onClick={() => sendMessage(chip)}
            >
              {chip}
            </button>
          ))}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            sendMessage(input);
          }}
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
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Ask for a mood, a plot fragment, or a film like..."
            disabled={streaming}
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
            disabled={streaming || !input.trim()}
            aria-label="Send message"
            style={{ width: 36, height: 36, padding: 0 }}
          >
            <ArrowUp size={17} strokeWidth={1.8} />
          </button>
        </form>
      </div>
    </div>
  );
}