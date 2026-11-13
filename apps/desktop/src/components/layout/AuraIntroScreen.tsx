import React, { useEffect, useState } from "react";
import { ArrowRight, RefreshCw, ShieldCheck } from "lucide-react";
import { secureFetch } from "../../services/apiClient";

interface AuraIntroScreenProps {
  onComplete: () => void;
}

export const AuraIntroScreen: React.FC<AuraIntroScreenProps> = ({ onComplete }) => {
  const [statusMessage, setStatusMessage] = useState("Connecting to local email engine...");
  const [isRetrying, setIsRetrying] = useState(false);

  useEffect(() => {
    let isCancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const checkSidecarHealth = async () => {
      try {
        const res = await secureFetch<{ status: string }>("/health");
        if (isCancelled) return;

        if (res.ok && res.data?.status === "ok") {
          // Immediately complete without artificial delay
          onComplete();
        } else {
          setIsRetrying(true);
          setStatusMessage("Waiting for local service initialization...");
          timer = setTimeout(checkSidecarHealth, 500);
        }
      } catch {
        if (!isCancelled) {
          setIsRetrying(true);
          setStatusMessage("Waiting for local service initialization...");
          timer = setTimeout(checkSidecarHealth, 500);
        }
      }
    };

    void checkSidecarHealth();

    return () => {
      isCancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [onComplete]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Application Startup"
      className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-background text-foreground transition-colors select-none"
    >
      <div className="flex flex-col items-center max-w-sm px-6 text-center animate-in fade-in duration-200">
        <div className="relative mb-6 flex items-center justify-center">
          <div className="p-3 rounded-2xl bg-card border border-border shadow-xs">
            <img
              src="/zeny-icon.png"
              alt="Zeny"
              className="w-16 h-16 object-contain"
            />
          </div>
        </div>

        <div className="space-y-1 mb-6">
          <h1 className="text-3xl font-black tracking-tight text-foreground uppercase font-mono">
            Zeny
          </h1>
          <p className="text-xs font-mono font-medium text-muted-foreground uppercase tracking-wider">
            Beyond the Inbox • Local-First Intelligence
          </p>
        </div>

        <div className="flex items-center gap-2.5 text-xs text-foreground font-mono bg-card px-4 py-2 rounded-lg border border-border shadow-xs">
          <span className="w-2 h-2 rounded-full bg-primary animate-pulse shrink-0" />
          <span>{statusMessage}</span>
          {isRetrying && <RefreshCw className="w-3.5 h-3.5 animate-spin text-primary shrink-0 ml-1" />}
        </div>

        <div className="mt-8 flex items-center gap-1.5 text-[10px] font-mono font-semibold uppercase tracking-wider text-muted-foreground">
          <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
          <span>On-Device Vector Storage • Zero Cloud Leakage</span>
        </div>

        <button
          type="button"
          onClick={onComplete}
          className="mt-6 inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-card border border-border hover:border-primary/60 font-mono text-xs font-bold uppercase tracking-wider text-foreground hover:text-primary transition-all shadow-xs cursor-pointer group"
        >
          <span>Enter Workspace</span>
          <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
        </button>
      </div>
    </div>
  );
};
