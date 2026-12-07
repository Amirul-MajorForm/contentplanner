"use client";

import { createContext, useCallback, useContext, useState } from "react";
import { Icon } from "./Icon";

type Toast = { id: number; text: string; tone: "info" | "error"; leaving?: boolean };
const Ctx = createContext<(text: string, tone?: Toast["tone"]) => void>(() => {});
const EXIT_MS = 220;

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const dismiss = useCallback((id: number) => {
    setToasts((t) => t.map((x) => (x.id === id ? { ...x, leaving: true } : x)));
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), EXIT_MS);
  }, []);
  const push = useCallback(
    (text: string, tone: Toast["tone"] = "info") => {
      const id = Date.now() + Math.random();
      setToasts((t) => [...t.slice(-2), { id, text, tone }]);
      if (tone === "error") navigator.vibrate?.([12, 60, 12]);
      setTimeout(() => dismiss(id), tone === "error" ? 5000 : 2800);
    },
    [dismiss],
  );
  return (
    <Ctx.Provider value={push}>
      {children}
      <div className="toast-wrap" role="status" aria-live="polite">
        {toasts.map((t) => (
          <button
            type="button"
            key={t.id}
            className={`toast${t.tone === "error" ? " error" : ""}${t.leaving ? " leaving" : ""}`}
            onClick={() => dismiss(t.id)}
            title="Dismiss"
          >
            <span className="toast-icon" aria-hidden="true">
              <Icon name={t.tone === "error" ? "x" : "check"} size={13} />
            </span>
            {t.text}
          </button>
        ))}
      </div>
    </Ctx.Provider>
  );
}

export const useToast = () => useContext(Ctx);
