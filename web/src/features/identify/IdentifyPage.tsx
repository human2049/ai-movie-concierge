import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowUp, Check, RotateCcw, Sparkles, Star, X } from "lucide-react";
import { ProvenanceChip } from "../../components/ui/Provenance";
import { useToast } from "../../components/ui/Toast";
import {
  apiFetch,
  type DiscoveredMovieCard,
  type IdentifyResponse,
  type VaultMovieSummary,
} from "../../lib/api";

function MatchMeter({ score }: { score: number }) {
  const clamped = Math.max(1, Math.min(5, score || 3));
  const label =
    clamped >= 4 ? "Strong match" : clamped === 3 ? "Plausible match" : "Partial match";

  return (
    <div
      style={{ display: "inline-flex", alignItems: "center", gap: 8 }}
      aria-label={`${label}, ${clamped} of 5`}
    >
      <div style={{ display: "inline-flex", gap: 3 }}>
        {[1, 2, 3, 4, 5].map((step) => (
          <span
            key={step}
            style={{
              width: 14,
              height: 4,
              borderRadius: 999,
              background: step <= clamped ? "var(--accent)" : "var(--surface-2)",
              border: step <= clamped ? "none" : "1px solid var(--border)",
            }}
          />
        ))}
      </div>
      <span className="type-small" style={{ fontWeight: 600 }}>
        {label}
      </span>
    </div>
  );
}

export function IdentifyPage() {
  const [clueInput, setClueInput] = useState("");
  const [initialStatement, setInitialStatement] = useState<string | null>(null);
  const [clues, setClues] = useState<string[]>([]);
  const [rejectedIds, setRejectedIds] = useState<number[]>([]);
  const [candidates, setCandidates] = useState<DiscoveredMovieCard[]>([]);
  const [expandedTmdbId, setExpandedTmdbId] = useState<number | null>(null);
  const [question, setQuestion] = useState<string | null>(null);
  const [answerOptions, setAnswerOptions] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [hasSearched, setHasSearched] = useState(false);
  const [confirmingId, setConfirmingId] = useState<number | null>(null);

  const navigate = useNavigate();
  const { showToast } = useToast();

  const runIdentify = async (
    nextText: string,
    nextClues: string[],
    nextRejected: number[]
  ) => {
    if (!nextText.trim() && nextClues.length === 0) return;
    setLoading(true);
    setHasSearched(true);

    try {
      const res = await apiFetch<IdentifyResponse>("/api/identify", {
        method: "POST",
        body: JSON.stringify({
          clues_text: nextText,
          existing_clues: nextClues,
          rejected_tmdb_ids: nextRejected,
        }),
      });

      const mergedClues = Array.from(
        new Set([...nextClues, ...(res.extracted_clues || [])])
      );
      setClues(mergedClues);
      setCandidates(res.candidates || []);
      setExpandedTmdbId(res.candidates?.[0]?.tmdb_id ?? null);
      setQuestion(res.narrowing_question || null);
      setAnswerOptions(res.answer_options || []);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Could not analyze clues");
    } finally {
      setLoading(false);
    }
  };

  const handleAddClue = (e: React.FormEvent) => {
    e.preventDefault();
    const text = clueInput.trim();
    if (!text || loading) return;
    if (!initialStatement) setInitialStatement(text);
    setClueInput("");
    runIdentify(text, clues, rejectedIds);
  };

  const handleAnswerOption = (option: string) => {
    if (loading) return;
    const answerText =
      option.toLowerCase() === "not sure"
        ? `User is not sure about: ${question}`
        : `${question} -> ${option}`;
    runIdentify(answerText, clues, rejectedIds);
  };

  const handleRemoveClue = (chipToRemove: string) => {
    const remaining = clues.filter((c) => c !== chipToRemove);
    setClues(remaining);
    if (remaining.length === 0) {
      setInitialStatement(null);
      setCandidates([]);
      setQuestion(null);
      setAnswerOptions([]);
      setHasSearched(false);
      return;
    }
    runIdentify(`Updated clues: ${remaining.join(", ")}`, remaining, rejectedIds);
  };

  const handleNotIt = (tmdbId: number) => {
    const nextRejected = [...rejectedIds, tmdbId];
    setRejectedIds(nextRejected);
    const remainingLocal = candidates.filter((c) => c.tmdb_id !== tmdbId);
    setCandidates(remainingLocal);
    if (remainingLocal.length > 0) {
      setExpandedTmdbId(remainingLocal[0].tmdb_id);
    }
    runIdentify(
      `Exclude rejected match and refine using clues: ${clues.join(", ")}`,
      clues,
      nextRejected
    );
  };

  const handleConfirmOrDetails = async (movie: DiscoveredMovieCard, saveToast: boolean) => {
    if (movie.local_movie_id) {
      navigate(`/vault/${movie.local_movie_id}`);
      return;
    }
    setConfirmingId(movie.tmdb_id);
    try {
      const res = await apiFetch<{ movie: VaultMovieSummary }>("/api/movies", {
        method: "POST",
        body: JSON.stringify({ tmdb_id: movie.tmdb_id }),
      });
      if (saveToast) {
        showToast(`Confirmed & saved "${movie.title}" to your vault`);
      }
      navigate(`/vault/${res.movie.id}`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Could not open verified record");
    } finally {
      setConfirmingId(null);
    }
  };

  const handleStartOver = () => {
    setClueInput("");
    setInitialStatement(null);
    setClues([]);
    setRejectedIds([]);
    setCandidates([]);
    setExpandedTmdbId(null);
    setQuestion(null);
    setAnswerOptions([]);
    setHasSearched(false);
  };

  const activeExpandedId = expandedTmdbId ?? candidates[0]?.tmdb_id ?? null;

  return (
    <div style={{ maxWidth: 1080, margin: "0 auto", display: "flex", flexDirection: "column", gap: 18 }}>
      {/* Top Action Bar */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <span className="type-small" style={{ color: "var(--text-muted)" }}>
          Describe scenes, settings, era, or character details — every match is verified on TMDB.
        </span>
        {hasSearched && (
          <button type="button" className="btn btn-sm" onClick={handleStartOver}>
            <RotateCcw size={13} strokeWidth={1.6} />
            <span>Start over</span>
          </button>
        )}
      </div>

      <div className="identify-grid">
        {/* LEFT PANE: Clues & Narrowing Question */}
        <section style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          <div className="type-label">Your clues</div>

          {initialStatement && (
            <div className="surface-card" style={{ fontSize: 14 }}>
              “{initialStatement}”
            </div>
          )}

          {clues.length > 0 && (
            <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
              {clues.map((chip) => (
                <ProvenanceChip
                  key={chip}
                  kind="verified"
                  label={chip}
                  onRemove={() => handleRemoveClue(chip)}
                />
              ))}
            </div>
          )}

          {question && (
            <div
              style={{
                borderTop: "1px solid var(--border)",
                paddingTop: 14,
                display: "flex",
                flexDirection: "column",
                gap: 10,
              }}
            >
              <div style={{ display: "flex", gap: 10, alignItems: "flex-start" }}>
                <div
                  aria-hidden="true"
                  style={{
                    width: 26,
                    height: 26,
                    borderRadius: "50%",
                    border: "1px solid var(--control)",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    flexShrink: 0,
                    marginTop: 2,
                  }}
                >
                  <Sparkles size={13} strokeWidth={1.6} />
                </div>
                <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                  <p style={{ fontWeight: 600 }}>{question}</p>
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                    {answerOptions.map((opt) => (
                      <button
                        key={opt}
                        type="button"
                        className="btn btn-sm"
                        disabled={loading}
                        onClick={() => handleAnswerOption(opt)}
                      >
                        {opt}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Clue Composer */}
          <form
            onSubmit={handleAddClue}
            style={{
              display: "flex",
              alignItems: "center",
              gap: 8,
              padding: "6px 6px 6px 16px",
              borderRadius: 999,
              border: "1px solid var(--control)",
              background: "var(--surface)",
              marginTop: 4,
            }}
          >
            <input
              type="text"
              value={clueInput}
              onChange={(e) => setClueInput(e.target.value)}
              placeholder={
                hasSearched
                  ? "Add another clue..."
                  : "e.g. A man wakes up and lives the same day over and over..."
              }
              disabled={loading}
              style={{
                flex: 1,
                border: "none",
                background: "transparent",
                color: "var(--text)",
                fontSize: 13.5,
                outline: "none",
              }}
            />
            <button
              type="submit"
              className="btn btn-primary"
              disabled={loading || !clueInput.trim()}
              aria-label="Submit clue"
              style={{ width: 34, height: 34, padding: 0 }}
            >
              <ArrowUp size={16} strokeWidth={1.8} />
            </button>
          </form>

          {loading && (
            <div className="type-small" style={{ color: "var(--text-muted)" }}>
              Checking candidate matches against TMDB...
            </div>
          )}
        </section>

        {/* RIGHT PANE: Ranked Candidate Matches */}
        <section style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span className="type-label tabular">
              Candidates {candidates.length > 0 ? `· ${candidates.length}` : ""}
            </span>
            <span className="type-small" style={{ color: "var(--text-muted)" }}>
              Ranked by match, never auto-confirmed
            </span>
          </div>

          {!hasSearched && (
            <div className="surface-card" style={{ padding: 20 }}>
              <div className="type-heading">Describe what you remember</div>
              <p style={{ color: "var(--text-muted)", marginTop: 6 }}>
                Enter a scene, plot premise, character job, or approximate decade on the left. Concierge will rank verified TMDB candidates and ask narrowing questions.
              </p>
            </div>
          )}

          {hasSearched && !loading && candidates.length === 0 && (
            <div className="surface-card" style={{ padding: 20 }}>
              <div className="type-heading">No reliable match yet</div>
              <p style={{ color: "var(--text-muted)", marginTop: 6 }}>
                Add a clue: where was it set, who was in it, or how did it end? No title is ever invented to fill a gap.
              </p>
            </div>
          )}

          {candidates.map((movie) => {
            const isExpanded = movie.tmdb_id === activeExpandedId;
            const year = movie.release_date ? movie.release_date.slice(0, 4) : "N/A";
            const genre = movie.genres?.[0] || "Film";

            if (!isExpanded) {
              return (
                <article
                  key={movie.tmdb_id}
                  className="surface-card"
                  style={{
                    display: "grid",
                    gridTemplateColumns: "46px 1fr auto",
                    gap: 12,
                    alignItems: "center",
                    padding: 12,
                  }}
                >
                  <div className="poster-frame" style={{ width: 46 }}>
                    {movie.poster_url && (
                      <img src={movie.poster_url} alt={movie.title} loading="lazy" />
                    )}
                  </div>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ display: "flex", alignItems: "baseline", gap: 8, flexWrap: "wrap" }}>
                      <span className="type-title">{movie.title}</span>
                      <span className="type-small tabular" style={{ color: "var(--text-muted)" }}>
                        {year} · {genre}
                      </span>
                    </div>
                    <div style={{ marginTop: 4 }}>
                      <MatchMeter score={movie.match_score ?? 3} />
                    </div>
                  </div>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => setExpandedTmdbId(movie.tmdb_id)}
                  >
                    Compare
                  </button>
                </article>
              );
            }

            return (
              <article
                key={movie.tmdb_id}
                className="surface-card"
                style={{
                  borderColor: "var(--control)",
                  display: "grid",
                  gridTemplateColumns: "84px 1fr",
                  gap: 16,
                  alignItems: "start",
                }}
              >
                <div className="poster-frame" style={{ width: 84 }}>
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
                        padding: 6,
                        textAlign: "center",
                        color: "var(--text-muted)",
                      }}
                    >
                      No poster
                    </div>
                  )}
                </div>

                <div style={{ minWidth: 0, display: "flex", flexDirection: "column", gap: 10 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 8, flexWrap: "wrap" }}>
                    <div style={{ display: "flex", alignItems: "baseline", gap: 8, flexWrap: "wrap" }}>
                      <h3 className="type-heading">{movie.title}</h3>
                      <span className="type-small tabular" style={{ color: "var(--text-muted)" }}>
                        {year} · {genre}
                      </span>
                    </div>
                    {movie.vote_average !== null && (
                      <span
                        className="type-small tabular"
                        style={{ display: "inline-flex", alignItems: "center", gap: 4, fontWeight: 600 }}
                      >
                        <Star size={13} strokeWidth={1.6} />
                        <span>{movie.vote_average.toFixed(1)}</span>
                      </span>
                    )}
                  </div>

                  {/* Match Meter + AI-Estimated Provenance Chip */}
                  <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                    <MatchMeter score={movie.match_score ?? 4} />
                    <ProvenanceChip kind="ai" label="AI-estimated" />
                  </div>

                  {movie.overview && (
                    <p style={{ color: "var(--text-muted)" }}>{movie.overview}</p>
                  )}

                  {/* Matched vs. Unconfirmed Clues Checklist */}
                  <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                    {(movie.matched_clues && movie.matched_clues.length > 0
                      ? movie.matched_clues
                      : [movie.match_reason]
                    ).map((item) => (
                      <div
                        key={item}
                        className="type-small"
                        style={{ display: "flex", alignItems: "center", gap: 6 }}
                      >
                        <Check size={14} strokeWidth={1.8} />
                        <span>{item}</span>
                      </div>
                    ))}

                    {(movie.unconfirmed_clues || []).map((item) => (
                      <div
                        key={item}
                        className="type-small"
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: 6,
                          color: "var(--text-muted)",
                        }}
                      >
                        <X size={14} strokeWidth={1.6} />
                        <span>{item} — not confirmed</span>
                      </div>
                    ))}
                  </div>

                  {/* Confirmation & Rejection Actions */}
                  <div style={{ display: "flex", gap: 8, flexWrap: "wrap", paddingTop: 4 }}>
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      disabled={confirmingId === movie.tmdb_id}
                      onClick={() => handleConfirmOrDetails(movie, true)}
                    >
                      <Check size={14} strokeWidth={1.8} />
                      <span>This is it</span>
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm"
                      disabled={loading}
                      onClick={() => handleNotIt(movie.tmdb_id)}
                    >
                      Not it
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm"
                      disabled={confirmingId === movie.tmdb_id}
                      onClick={() => handleConfirmOrDetails(movie, false)}
                    >
                      Details
                    </button>
                  </div>
                </div>
              </article>
            );
          })}

          {candidates.length > 0 && (
            <p className="type-small" style={{ color: "var(--text-muted)", marginTop: 4 }}>
              None of these right? Add a clue and the list updates — no title is ever invented to fill a gap.
            </p>
          )}
        </section>
      </div>
    </div>
  );
}