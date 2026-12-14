import React, { createContext, useCallback, useContext, useRef, useState } from "react";
import { Check } from "lucide-react";

interface ToastState {
  message: string;
  onUndo?: () => void;
}

interface ToastContextValue {
  showToast: (message: string, onUndo?: () => void) => void;
}

const ToastContext = createContext<ToastContextValue>({ showToast: () => {} });

export function useToast() {
  return useContext(ToastContext);
}

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toast, setToast] = useState<ToastState | null>(null);
  const timerRef = useRef<number | null>(null);

  const showToast = useCallback((message: string, onUndo?: () => void) => {
    setToast({ message, onUndo });
    if (timerRef.current) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => setToast(null), 6000);
  }, []);

  const handleUndo = () => {
    if (toast?.onUndo) toast.onUndo();
    setToast(null);
  };

  return (
    <ToastContext.Provider value={{ showToast }}>
      {children}
      {toast && (
        <div className="toast-bar" role="status" aria-live="polite">
          <Check size={15} strokeWidth={1.8} />
          <span>{toast.message}</span>
          {toast.onUndo && (
            <button
              type="button"
              onClick={handleUndo}
              style={{
                background: "none",
                border: "none",
                color: "inherit",
                textDecoration: "underline",
                fontWeight: 600,
                cursor: "pointer",
              }}
            >
              Undo
            </button>
          )}
        </div>
      )}
    </ToastContext.Provider>
  );
}