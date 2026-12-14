import React from "react";
import { CheckCircle2, Sparkles } from "lucide-react";

interface ProvenanceChipProps {
  kind: "verified" | "ai" | "yours";
  label: string;
  onRemove?: () => void;
}

export function ProvenanceChip({ kind, label, onRemove }: ProvenanceChipProps) {
  const cls =
    kind === "verified"
      ? "prov-chip prov-verified"
      : kind === "ai"
        ? "prov-chip prov-ai"
        : "prov-chip prov-yours";

  return (
    <span
      className={cls}
      aria-label={
        kind === "verified"
          ? `Verified: ${label}`
          : kind === "ai"
            ? `AI-inferred: ${label}`
            : `Your tag: ${label}`
      }
    >
      {kind === "verified" && <CheckCircle2 size={13} strokeWidth={1.6} />}
      {kind === "ai" && <Sparkles size={13} strokeWidth={1.6} />}
      <span>{label}</span>
      {onRemove && (
        <button
          type="button"
          onClick={onRemove}
          aria-label={`Remove ${label}`}
          style={{
            background: "none",
            border: "none",
            color: "inherit",
            cursor: "pointer",
            marginLeft: 2,
            fontSize: 12,
          }}
        >
          ×
        </button>
      )}
    </span>
  );
}

interface AiContainerProps {
  title?: string;
  children: React.ReactNode;
}

export function AiContainer({ title, children }: AiContainerProps) {
  return (
    <div className="ai-box">
      {title && (
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 6,
            color: "var(--text)",
            fontWeight: 600,
            fontSize: 12.5,
            marginBottom: 4,
          }}
        >
          <Sparkles size={13} strokeWidth={1.6} />
          <span>{title}</span>
        </div>
      )}
      <div>{children}</div>
    </div>
  );
}