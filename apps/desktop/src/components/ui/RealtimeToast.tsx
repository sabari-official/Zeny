import React, { useEffect, useState } from "react";
import { CheckCircle2, AlertTriangle, RefreshCw, X, Send } from "lucide-react";

export interface ToastNotice {
  kind: "success" | "error" | "info";
  title?: string;
  message: string;
  durationMs?: number;
}

interface RealtimeToastProps {
  notice: ToastNotice | null;
  onDismiss: () => void;
}

export const RealtimeToast: React.FC<RealtimeToastProps> = ({
  notice,
  onDismiss,
}) => {
  const [progress, setProgress] = useState(100);

  useEffect(() => {
    if (!notice) return;
    setProgress(100);

    const totalMs = notice.durationMs ?? 4500;
    const intervalMs = 30;
    const step = (intervalMs / totalMs) * 100;

    const timer = setInterval(() => {
      setProgress((p) => {
        if (p <= step) {
          clearInterval(timer);
          onDismiss();
          return 0;
        }
        return p - step;
      });
    }, intervalMs);

    return () => clearInterval(timer);
  }, [notice, onDismiss]);

  if (!notice) return null;

  const isSuccess = notice.kind === "success";
  const isError = notice.kind === "error";

  let defaultTitle = "Notice";
  if (isSuccess) {
    if (notice.message.toLowerCase().includes("sent") || notice.message.toLowerCase().includes("transmit")) {
      defaultTitle = "Transmission Confirmed";
    } else if (notice.message.toLowerCase().includes("sync")) {
      defaultTitle = "Mailbox Synchronized";
    } else {
      defaultTitle = "Action Completed";
    }
  } else if (isError) {
    defaultTitle = "Attention Required";
  }

  const title = notice.title || defaultTitle;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed top-5 right-6 z-[100] max-w-sm w-full select-none animate-in slide-in-from-top-4 fade-in zoom-in-95 duration-300 ease-out pointer-events-auto"
    >
      <div
        className={`relative overflow-hidden rounded-2xl bg-card/95 backdrop-blur-xl border shadow-2xl p-3.5 flex items-start gap-3 transition-all ${
          isSuccess
            ? "border-emerald-500/30 shadow-[0_12px_40px_rgba(16,185,129,0.18)]"
            : isError
            ? "border-rose-500/30 shadow-[0_12px_40px_rgba(239,68,68,0.18)]"
            : "border-primary/30 shadow-[0_12px_40px_rgba(37,99,235,0.18)]"
        }`}
      >
        {/* Soft Ambient Beacon Icon */}
        <div
          className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 border shadow-2xs ${
            isSuccess
              ? "bg-emerald-500/15 text-emerald-500 border-emerald-500/25"
              : isError
              ? "bg-rose-500/15 text-rose-500 border-rose-500/25"
              : "bg-primary/15 text-primary border-primary/25"
          }`}
        >
          {isSuccess ? (
            notice.message.toLowerCase().includes("sent") || notice.message.toLowerCase().includes("transmit") ? (
              <Send className="w-4 h-4 animate-in zoom-in duration-200" />
            ) : (
              <CheckCircle2 className="w-4 h-4 animate-in zoom-in duration-200" />
            )
          ) : isError ? (
            <AlertTriangle className="w-4 h-4 animate-in zoom-in duration-200" />
          ) : (
            <RefreshCw className="w-4 h-4 animate-spin text-primary" />
          )}
        </div>

        {/* Text Content */}
        <div className="flex-1 min-w-0 pr-2 pt-0.5">
          <div className="flex items-center gap-1.5">
            <span
              className={`w-1.5 h-1.5 rounded-full ${
                isSuccess
                  ? "bg-emerald-500 animate-pulse"
                  : isError
                  ? "bg-rose-500 animate-pulse"
                  : "bg-primary animate-pulse"
              }`}
            />
            <h4 className="text-xs font-bold tracking-tight text-foreground font-sans">
              {title}
            </h4>
          </div>
          <p className="text-xs text-muted-foreground font-medium leading-relaxed mt-0.5 break-words">
            {notice.message}
          </p>
        </div>

        {/* Close Button */}
        <button
          type="button"
          onClick={onDismiss}
          className="p-1 rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted/70 transition-colors cursor-pointer shrink-0"
          title="Dismiss notification"
          aria-label="Dismiss notification"
        >
          <X className="w-3.5 h-3.5" />
        </button>

        {/* Subtle Countdown Progress Bar */}
        <div className="absolute bottom-0 left-0 right-0 h-0.5 bg-muted/30 overflow-hidden">
          <div
            className={`h-full transition-all duration-75 ease-linear ${
              isSuccess ? "bg-emerald-500" : isError ? "bg-rose-500" : "bg-primary"
            }`}
            style={{ width: `${progress}%` }}
          />
        </div>
      </div>
    </div>
  );
};
