/* eslint-disable react-refresh/only-export-components */
import { useState, useEffect } from "react";
import { CheckCircle2, AlertCircle, Info, X } from "lucide-react";

export type ToastVariant = "success" | "error" | "info";

export interface ToastMessage {
  id: string;
  message: string;
  variant: ToastVariant;
}

type ToastListener = (toast: ToastMessage) => void;

const listeners = new Set<ToastListener>();
let toastSeq = 0;

export function showToast(
  message: string,
  variant: ToastVariant = "info",
): void {
  const item: ToastMessage = {
    id: `toast-${Date.now()}-${++toastSeq}`,
    message,
    variant,
  };
  listeners.forEach((listener) => listener(item));
}

export function Toaster() {
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  useEffect(() => {
    const handleToast: ToastListener = (toast) => {
      setToasts((prev) => [...prev.slice(-4), toast]);
      setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== toast.id));
      }, 4500);
    };

    listeners.add(handleToast);
    return () => {
      listeners.delete(handleToast);
    };
  }, []);

  if (toasts.length === 0) return null;

  return (
    <div
      aria-live="polite"
      aria-atomic="false"
      className="fixed top-4 right-4 z-[9998] flex flex-col gap-2 max-w-sm w-[calc(100vw-2rem)] pointer-events-none"
    >
      {toasts.map((toast) => {
        const isError = toast.variant === "error";
        const isSuccess = toast.variant === "success";
        return (
          <div
            key={toast.id}
            role={isError ? "alert" : "status"}
            className={`pointer-events-auto flex items-start gap-2.5 p-3.5 rounded-xl border shadow-lg backdrop-blur-md text-xs font-medium animate-in fade-in slide-in-from-top-2 duration-200 ${
              isError
                ? "bg-card/95 border-destructive/40 text-destructive"
                : isSuccess
                  ? "bg-card/95 border-emerald-500/40 text-emerald-600 dark:text-emerald-400"
                  : "bg-card/95 border-border/70 text-foreground"
            }`}
          >
            {isError ? (
              <AlertCircle size={15} className="shrink-0 mt-0.5" />
            ) : isSuccess ? (
              <CheckCircle2 size={15} className="shrink-0 mt-0.5" />
            ) : (
              <Info size={15} className="shrink-0 mt-0.5 text-primary" />
            )}
            <span className="flex-1 leading-relaxed text-foreground">
              {toast.message}
            </span>
            <button
              type="button"
              aria-label="Fechar notificação"
              onClick={() =>
                setToasts((prev) => prev.filter((t) => t.id !== toast.id))
              }
              className="text-muted-foreground hover:text-foreground p-0.5 rounded cursor-pointer shrink-0"
            >
              <X size={13} />
            </button>
          </div>
        );
      })}
    </div>
  );
}
