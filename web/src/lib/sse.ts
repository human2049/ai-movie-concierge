import type { DiscoveredMovieCard } from "./api";

export interface CriteriaChipItem {
  key: string;
  label: string;
  value: string;
}

export interface StreamCallbacks {
  onStatus?: (data: { step: string; label: string }) => void;
  onCriteria?: (data: { chips: CriteriaChipItem[] }) => void;
  onTextDelta?: (data: { text: string }) => void;
  onMovieCards?: (data: { movies: DiscoveredMovieCard[] }) => void;
  onFollowUps?: (data: { chips: string[] }) => void;
  onDone?: (data: { conversation_id: number; intent: string; total_verified: number }) => void;
  onError?: (data: { code?: string; message: string; retryable?: boolean; source?: string }) => void;
}

export async function streamChatRequest(
  payload: { message: string; conversation_id?: number | null },
  callbacks: StreamCallbacks,
  signal?: AbortSignal
): Promise<void> {
  const response = await fetch("/api/chat/stream", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
    signal,
  });

  if (!response.ok || !response.body) {
    const errBody = await response.json().catch(() => ({}));
    throw new Error(errBody.detail || `Stream request failed (${response.status})`);
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder("utf-8");
  let buffer = "";
  let currentEvent = "message";

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;

    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split("\n");
    buffer = lines.pop() ?? "";

    for (const rawLine of lines) {
      const line = rawLine.trimEnd();
      if (!line) {
        currentEvent = "message";
        continue;
      }
      if (line.startsWith("event:")) {
        currentEvent = line.slice(6).trim();
        continue;
      }
      if (line.startsWith("data:")) {
        const jsonStr = line.slice(5).trim();
        if (!jsonStr) continue;
        try {
          const parsed = JSON.parse(jsonStr);
          if (currentEvent === "status") callbacks.onStatus?.(parsed);
          else if (currentEvent === "criteria") callbacks.onCriteria?.(parsed);
          else if (currentEvent === "text_delta") callbacks.onTextDelta?.(parsed);
          else if (currentEvent === "movie_cards") callbacks.onMovieCards?.(parsed);
          else if (currentEvent === "follow_ups") callbacks.onFollowUps?.(parsed);
          else if (currentEvent === "done") callbacks.onDone?.(parsed);
          else if (currentEvent === "error") callbacks.onError?.(parsed);
        } catch {
          // Ignore incomplete JSON fragments
        }
      }
    }
  }
}