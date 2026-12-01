import { useCallback, useMemo, useRef, useState, type ReactNode } from "react";
import { AnimatePresence, motion } from "motion/react";
import { AlertCircle, CheckCircle2, Info, X } from "lucide-react";
import { ToastContext, type ToastApi, type ToastKind } from "../../hooks/useToast.ts";

interface ToastItem {
  id: number;
  kind: ToastKind;
  message: string;
}

const STYLE_BY_KIND: Record<ToastKind, { container: string; icon: typeof Info }> = {
  success: {
    container: "bg-secondary text-foreground border-foreground",
    icon: CheckCircle2,
  },
  error: {
    container: "bg-rose-600 text-white border-foreground",
    icon: AlertCircle,
  },
  info: {
    container: "bg-surface text-foreground border-foreground",
    icon: Info,
  },
};

const AUTO_DISMISS_MS = 4500;

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const nextId = useRef(1);

  const dismiss = useCallback((id: number) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const push = useCallback(
    (kind: ToastKind, message: string) => {
      const id = nextId.current++;
      setToasts((prev) => [...prev.slice(-3), { id, kind, message }]);
      window.setTimeout(() => dismiss(id), AUTO_DISMISS_MS);
    },
    [dismiss],
  );

  const api = useMemo<ToastApi>(
    () => ({
      success: (msg) => push("success", msg),
      error: (msg) => push("error", msg),
      info: (msg) => push("info", msg),
    }),
    [push],
  );

  return (
    <ToastContext.Provider value={api}>
      {children}
      <div
        aria-live="polite"
        aria-atomic="true"
        className="fixed bottom-5 right-5 z-50 flex flex-col gap-3 max-w-sm w-[calc(100vw-2.5rem)] pointer-events-none"
      >
        <AnimatePresence>
          {toasts.map((toast) => {
            const { container, icon: Icon } = STYLE_BY_KIND[toast.kind];
            return (
              <motion.div
                key={toast.id}
                role="status"
                initial={{ opacity: 0, y: 16, scale: 0.96 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 8, scale: 0.96 }}
                className={`pointer-events-auto flex items-start gap-3 p-4 rounded-2xl border-4 shadow-brutal font-bold text-sm ${container}`}
              >
                <Icon className="w-5 h-5 shrink-0 stroke-[2.5] mt-0.5" />
                <span className="flex-1 leading-snug">{toast.message}</span>
                <button
                  type="button"
                  onClick={() => dismiss(toast.id)}
                  aria-label="Dismiss notification"
                  className="opacity-70 hover:opacity-100 transition-opacity cursor-pointer"
                >
                  <X className="w-4 h-4 stroke-[3]" />
                </button>
              </motion.div>
            );
          })}
        </AnimatePresence>
      </div>
    </ToastContext.Provider>
  );
}
