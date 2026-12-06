import React, { useEffect, useMemo, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import {
  AlertTriangle,
  ArrowUpRight,
  Clock,
  Mail,
  Sparkles,
  X,
} from "lucide-react";
import type {
  NotificationCardItem,
  NotificationCardPayload,
  NotificationItemSeverity,
} from "../../services/emailNotifications";
import { isTauriEnvironment } from "../../services/desktopService";

function formatRelativeTime(iso: string): string {
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return "";
  const diffMin = Math.max(0, Math.round((Date.now() - ts) / 60_000));
  if (diffMin < 1) return "Just now";
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.round(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  return new Date(ts).toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

const SEVERITY_META: Record<
  NotificationItemSeverity,
  { label: string; stripe: string; pill: string }
> = {
  urgent: {
    label: "Urgent",
    stripe: "bg-rose-500",
    pill: "bg-rose-500/15 text-rose-600 dark:text-rose-300 border-rose-500/30",
  },
  needs_reply: {
    label: "Needs reply",
    stripe: "bg-amber-500",
    pill: "bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30",
  },
  important: {
    label: "Important",
    stripe: "bg-indigo-500",
    pill: "bg-indigo-500/15 text-indigo-600 dark:text-indigo-300 border-indigo-500/30",
  },
  normal: {
    label: "New",
    stripe: "bg-slate-400 dark:bg-slate-600",
    pill: "bg-muted text-muted-foreground border-border",
  },
};

export const NotificationPopupView: React.FC = () => {
  const [payload, setPayload] = useState<NotificationCardPayload | null>(null);
  const [isHovered, setIsHovered] = useState(false);
  const [remainingMs, setRemainingMs] = useState<number | null>(null);
  const totalHideMsRef = useRef<number>(0);

  useEffect(() => {
    document.getElementById("startup-splash")?.remove();
  }, []);

  useEffect(() => {
    const theme = payload?.design?.theme ?? (localStorage.getItem("zeny_theme") === "dark" ? "dark" : "light");
    const root = document.documentElement;
    root.classList.remove("light", "dark");
    root.classList.add(theme);
  }, [payload?.design?.theme]);

  useEffect(() => {
    if (!isTauriEnvironment()) return;

    let active = true;
    void invoke<NotificationCardPayload | null>("get_pending_notification_payload")
      .then((pending) => {
        if (active && pending) setPayload(pending);
      })
      .catch(() => undefined);

    const unlistenPromise = listen<NotificationCardPayload>("zeny-notification-payload", (event) => {
      if (active && event.payload) {
        setPayload(event.payload);
      }
    });

    return () => {
      active = false;
      void unlistenPromise.then((unlisten) => unlisten());
    };
  }, []);

  useEffect(() => {
    if (!payload) {
      setRemainingMs(null);
      totalHideMsRef.current = 0;
      return;
    }
    const seconds = payload.design.autoHideSeconds;
    if (!seconds || seconds <= 0) {
      setRemainingMs(null);
      totalHideMsRef.current = 0;
      return;
    }
    const ms = seconds * 1000;
    totalHideMsRef.current = ms;
    setRemainingMs(ms);
  }, [payload]);

  useEffect(() => {
    if (remainingMs === null || isHovered) return;
    if (remainingMs <= 0) {
      void invoke("hide_email_notification_card").catch(() => undefined);
      return;
    }
    const timer = window.setInterval(() => {
      setRemainingMs((prev) => (prev === null ? null : Math.max(0, prev - 100)));
    }, 100);
    return () => window.clearInterval(timer);
  }, [remainingMs, isHovered]);

  const accent = payload?.design.accent ?? "zeny";
  const isCompact = payload?.design.style === "compact";

  const themeTokens = useMemo(() => {
    if (accent === "urgent") {
      return {
        outerBorder: "border-rose-500/50",
        topStripe: "bg-gradient-to-r from-rose-600 via-red-500 to-amber-500",
        headerBg: "bg-rose-500/15 dark:bg-rose-950/60 border-b border-rose-500/30",
        brandText: "text-rose-600 dark:text-rose-400",
        ctaBtn: "bg-rose-600 text-white hover:bg-rose-700",
        progressBar: "bg-rose-500",
      };
    }
    if (accent === "minimal") {
      return {
        outerBorder: "border-border",
        topStripe: "bg-slate-400 dark:bg-slate-600",
        headerBg: "bg-muted/40 border-b border-border",
        brandText: "text-foreground",
        ctaBtn: "bg-foreground text-background hover:opacity-90",
        progressBar: "bg-foreground",
      };
    }
    return {
      outerBorder: "border-indigo-500/40",
      topStripe: "bg-gradient-to-r from-indigo-600 via-violet-500 to-blue-500",
      headerBg: "bg-indigo-500/15 dark:bg-indigo-950/50 border-b border-indigo-500/25",
      brandText: "text-indigo-600 dark:text-indigo-400",
      ctaBtn: "bg-indigo-600 text-white hover:bg-indigo-700",
      progressBar: "bg-indigo-500",
    };
  }, [accent]);

  const handleDismiss = () => {
    void invoke("hide_email_notification_card").catch(() => undefined);
  };

  const handleOpenEmail = (item?: NotificationCardItem) => {
    void invoke("open_email_from_notification", {
      emailId: item?.id ?? null,
      accountId: item?.accountId ?? null,
    }).catch(() => undefined);
  };

  if (!payload) {
    return (
      <div className="h-screen w-screen bg-card text-foreground border border-border rounded-2xl flex items-center justify-center p-4 text-xs text-muted-foreground">
        Preparing Zeny mail summary…
      </div>
    );
  }

  const modeBadge =
    payload.mode === "priority_digest"
      ? "PRIORITY CHECK"
      : payload.mode === "preview"
        ? "DESIGN PREVIEW"
        : "STARTUP SUMMARY";

  const progressPct =
    remainingMs !== null && totalHideMsRef.current > 0
      ? Math.max(0, Math.min(100, (remainingMs / totalHideMsRef.current) * 100))
      : 0;

  return (
    <div
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
      className={`h-screen w-screen bg-card text-foreground border rounded-2xl overflow-hidden flex flex-col select-none shadow-2xl ${themeTokens.outerBorder}`}
    >
      <div className={`h-1 w-full shrink-0 ${themeTokens.topStripe}`} aria-hidden="true" />
      {/* Draggable Brand Header */}
      <div
        data-tauri-drag-region
        className={`px-4 py-3 flex items-start justify-between gap-3 cursor-grab active:cursor-grabbing ${themeTokens.headerBg}`}
      >
        <div className="flex items-start gap-2.5 min-w-0 pointer-events-none">
          <div className="w-8 h-8 rounded-xl bg-background border border-border shadow-xs flex items-center justify-center p-1.5 shrink-0 mt-0.5">
            <img src="/zeny-icon.png" alt="Zeny" className="w-full h-full object-contain" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className={`text-[10px] font-black tracking-wider uppercase ${themeTokens.brandText}`}>
                ZENY
              </span>
              <span className="text-[9px] font-bold tracking-wider uppercase px-1.5 py-0.5 rounded-full bg-background/90 border border-border text-muted-foreground">
                {modeBadge}
              </span>
            </div>
            <h1 className="text-sm font-extrabold tracking-tight text-foreground mt-0.5 truncate">
              {payload.title}
            </h1>
            <p className="text-[11px] text-muted-foreground truncate">
              {payload.subtitle}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={handleDismiss}
          className="p-1.5 rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted/80 transition-colors cursor-pointer shrink-0"
          title="Dismiss notification"
          aria-label="Dismiss notification"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Count Summary Strip */}
      <div className="px-4 py-2 border-b border-border bg-muted/20 flex items-center gap-2 flex-wrap text-[11px]">
        {payload.counts.urgent > 0 && (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full font-bold bg-rose-500/15 text-rose-600 dark:text-rose-300 border border-rose-500/30">
            <AlertTriangle className="w-3 h-3" />
            {payload.counts.urgent} Urgent
          </span>
        )}
        {payload.counts.important > 0 && (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full font-bold bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30">
            <Sparkles className="w-3 h-3" />
            {payload.counts.important} Important
          </span>
        )}
        {payload.counts.regular > 0 && (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full font-medium bg-background text-muted-foreground border border-border">
            <Mail className="w-3 h-3" />
            {payload.counts.regular} Other
          </span>
        )}
        {payload.counts.urgent === 0 && payload.counts.important === 0 && (
          <span className="text-[11px] text-muted-foreground">
            Click any message below to open it in Zeny.
          </span>
        )}
      </div>

      {/* Scrollable Email Cards */}
      <div className={`flex-1 overflow-y-auto px-3 py-2.5 ${isCompact ? "space-y-1.5" : "space-y-2"}`}>
        {payload.items.map((item) => {
          const sev = SEVERITY_META[item.severity] ?? SEVERITY_META.normal;
          const relTime = formatRelativeTime(item.receivedAt);
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleOpenEmail(item)}
              className={`w-full text-left relative overflow-hidden rounded-xl border border-border bg-background hover:bg-muted/50 hover:border-primary/40 transition-all cursor-pointer group ${
                isCompact ? "px-3 py-2" : "px-3.5 py-2.5"
              }`}
            >
              <span className={`absolute left-0 top-0 bottom-0 w-1 ${sev.stripe}`} aria-hidden="true" />
              <div className="pl-1.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="text-[11px] font-bold text-foreground truncate">
                      {item.sender}
                    </span>
                    <span className={`text-[9px] font-bold px-1.5 py-0.5 rounded-full border shrink-0 ${sev.pill}`}>
                      {sev.label}
                    </span>
                  </div>
                  <span className="text-[10px] text-muted-foreground shrink-0 inline-flex items-center gap-1">
                    {relTime}
                    <ArrowUpRight className="w-3 h-3 opacity-0 group-hover:opacity-100 transition-opacity text-primary" />
                  </span>
                </div>

                <div className="text-xs font-semibold text-foreground truncate mt-0.5">
                  {item.subject}
                </div>

                <p className={`text-[11px] text-muted-foreground leading-snug mt-1 ${isCompact ? "line-clamp-1" : "line-clamp-2"}`}>
                  {item.explanation}
                </p>

                {!isCompact && item.excerpt && (
                  <p className="text-[10px] text-muted-foreground/80 line-clamp-1 mt-1 border-t border-border/60 pt-1">
                    {item.excerpt}
                  </p>
                )}
              </div>
            </button>
          );
        })}

        {payload.counts.total > payload.items.length && (
          <div className="text-center text-[11px] text-muted-foreground py-1">
            +{payload.counts.total - payload.items.length} more message(s) in your inbox
          </div>
        )}
      </div>

      {/* Footer + Optional Auto-Hide Bar */}
      <div className="border-t border-border bg-muted/20">
        {remainingMs !== null && totalHideMsRef.current > 0 && (
          <div className="h-0.5 w-full bg-border/50 overflow-hidden">
            <div
              className={`h-full transition-[width] duration-100 ease-linear ${themeTokens.progressBar}`}
              style={{ width: `${progressPct}%` }}
            />
          </div>
        )}
        <div className="px-3.5 py-2 flex items-center justify-between gap-2">
          <div className="text-[10px] text-muted-foreground inline-flex items-center gap-1">
            {remainingMs !== null ? (
              <>
                <Clock className="w-3 h-3" />
                <span>{isHovered ? "Paused while hovered" : `Hides in ${Math.ceil(remainingMs / 1000)}s`}</span>
              </>
            ) : (
              <span>Pinned until you dismiss</span>
            )}
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={handleDismiss}
              className="px-2.5 py-1.5 rounded-lg border border-border text-[11px] font-semibold text-muted-foreground hover:text-foreground hover:bg-muted transition-colors cursor-pointer"
            >
              Dismiss
            </button>
            <button
              type="button"
              onClick={() => handleOpenEmail(payload.items[0])}
              className={`px-3 py-1.5 rounded-lg text-[11px] font-semibold transition-opacity cursor-pointer ${themeTokens.ctaBtn}`}
            >
              Open Zeny
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
