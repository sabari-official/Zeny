import React, { useState, useEffect } from "react";
import {
  Sparkles,
  RefreshCw,
  X,
  ChevronDown,
  ChevronUp,
  AlertTriangle,
  ArrowRight,
  Mail,
  UserCheck,
} from "lucide-react";
import { secureFetch } from "../../services/apiClient";
import { ExecutiveBriefingSkeleton } from "../ui/Skeletons";

interface PriorityItem {
  email_id: string;
  sender: string;
  subject: string;
  action_summary: string;
}

interface ActionTask {
  id: string;
  title: string;
  due_at: string | null;
  status: string;
}

interface FinancialItem {
  email_id: string;
  subject: string;
  amount_or_details: string;
}

interface ExecutiveBriefingData {
  generated_at: string;
  daily_tldr: string;
  key_priorities: PriorityItem[];
  action_items: ActionTask[];
  financial_updates: FinancialItem[];
  unread_count: number;
}

interface ExecutiveBriefingProps {
  selectedAccountId: string | "all";
  onSelectEmailById: (emailId: string) => void;
  onOpenTasks: () => void;
  onOpenComposeWithContext?: (subject: string, to: string, contextId: string) => void;
  backendReady?: boolean;
}

export const ExecutiveBriefing: React.FC<ExecutiveBriefingProps> = ({
  selectedAccountId,
  onSelectEmailById,
  onOpenTasks,
  onOpenComposeWithContext,
  backendReady = true,
}) => {
  const [briefing, setBriefing] = useState<ExecutiveBriefingData | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [loadErrorMessage, setLoadErrorMessage] = useState<string | null>(null);
  const [isCollapsed, setIsCollapsed] = useState(() => {
    return localStorage.getItem("zeny_briefing_collapsed") === "true";
  });
  const [isDismissed, setIsDismissed] = useState(false);
  const retryTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const retryCountRef = React.useRef(0);

  const fetchBriefing = async (isAutoRetry = false) => {
    if (retryTimerRef.current) {
      clearTimeout(retryTimerRef.current);
      retryTimerRef.current = null;
    }
    if (!isAutoRetry) {
      retryCountRef.current = 0;
    }
    setIsLoading(true);
    setLoadError(false);
    setLoadErrorMessage(null);
    let scheduledRetry = false;
    try {
      const url = selectedAccountId
        ? `/assistant/briefing?account_id=${encodeURIComponent(selectedAccountId)}`
        : "/assistant/briefing";
      const res = await secureFetch<ExecutiveBriefingData>(url);
      if (res.ok && res.data) {
        retryCountRef.current = 0;
        setBriefing(res.data);
      } else if (
        (res.error?.code === "APP_SESSION_STARTING" || res.status === 503) &&
        retryCountRef.current < 10
      ) {
        retryCountRef.current += 1;
        scheduledRetry = true;
        retryTimerRef.current = setTimeout(() => {
          void fetchBriefing(true);
        }, 1500);
      } else {
        setLoadError(true);
        setLoadErrorMessage(res.error?.message || null);
      }
    } catch {
      setLoadError(true);
      setLoadErrorMessage(null);
    } finally {
      if (!scheduledRetry) {
        setIsLoading(false);
      }
    }
  };

  useEffect(() => {
    if (!backendReady) {
      setIsLoading(true);
      setLoadError(false);
      return;
    }
    void fetchBriefing();
    return () => {
      if (retryTimerRef.current) {
        clearTimeout(retryTimerRef.current);
        retryTimerRef.current = null;
      }
    };
  }, [selectedAccountId, backendReady]);

  if (isDismissed) return null;

  if ((!backendReady || isLoading) && !briefing) {
    return <ExecutiveBriefingSkeleton />;
  }

  if (!briefing) {
    if (!loadError) return null;
    return (
      <section className="m-3 mb-2 flex items-center justify-between gap-3 rounded-2xl border border-border bg-card p-4 text-foreground" role="status">
        <div>
          <h2 className="text-sm font-semibold">Your daily summary couldn’t load</h2>
          <p className="mt-1 text-xs text-muted-foreground">
            {loadErrorMessage || "Your inbox is still available. Try loading the summary again."}
          </p>
        </div>
        <button
          type="button"
          onClick={() => void fetchBriefing()}
          disabled={isLoading}
          className="shrink-0 rounded-lg border border-border px-3 py-2 text-xs font-semibold hover:bg-muted disabled:opacity-50"
        >
          {isLoading ? "Trying again…" : "Try again"}
        </button>
      </section>
    );
  }

  const toggleCollapse = () => {
    setIsCollapsed((prev) => {
      const next = !prev;
      localStorage.setItem("zeny_briefing_collapsed", String(next));
      return next;
    });
  };

  const urgentCount = briefing.key_priorities.length;
  const actionItemsCount = briefing.action_items.length;

  return (
    <section 
      aria-label="Daily Inbox Intelligence"
      className="m-3 mb-2 rounded-2xl bg-card border border-border shadow-elevation-1 overflow-hidden transition-all text-foreground animate-kinetic-fade"
    >
      {/* Modern Executive Header */}
      <div className="px-4 py-2.5 flex items-center justify-between border-b border-border bg-muted/30">
        <div className="flex items-center gap-2.5">
          <div className="w-7 h-7 rounded-lg bg-primary/10 text-primary border border-primary/20 flex items-center justify-center font-bold shadow-2xs">
            <Sparkles className="w-3.5 h-3.5" />
          </div>
          <div className="flex items-center gap-2.5">
              <h2 className="text-xs font-black tracking-tight text-foreground uppercase font-sans">
              Daily summary
            </h2>
            <div className="hidden sm:flex items-center gap-1.5">
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-primary/10 text-primary border border-primary/20 flex items-center gap-1">
                <Mail className="w-3 h-3" />
                <span>{briefing.unread_count} Unread</span>
              </span>
              {urgentCount > 0 && (
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-red-500/10 text-red-600 dark:text-red-400 border border-red-500/20 flex items-center gap-1">
                  <AlertTriangle className="w-3 h-3" />
                  <span>{urgentCount} Urgent</span>
                </span>
              )}
              {actionItemsCount > 0 && (
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20 flex items-center gap-1">
                  <UserCheck className="w-3 h-3" />
                  <span>{actionItemsCount} Action Items</span>
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Action Controls */}
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => void fetchBriefing()}
            disabled={isLoading}
            className="p-1.5 text-muted-foreground hover:text-foreground rounded-lg hover:bg-muted active:scale-95 transition-all disabled:opacity-40 cursor-pointer"
            title="Refresh briefing"
            aria-label="Refresh intelligence briefing"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? "animate-spin text-primary" : ""}`} />
          </button>
          <button
            type="button"
            onClick={toggleCollapse}
            className="p-1.5 text-muted-foreground hover:text-foreground rounded-lg hover:bg-muted active:scale-95 transition-all cursor-pointer"
            title={isCollapsed ? "Expand briefing" : "Collapse briefing"}
            aria-label={isCollapsed ? "Expand intelligence briefing" : "Collapse intelligence briefing"}
          >
            {isCollapsed ? <ChevronDown className="w-4 h-4" /> : <ChevronUp className="w-4 h-4" />}
          </button>
          <button
            type="button"
            onClick={() => setIsDismissed(true)}
            className="p-1.5 text-muted-foreground hover:text-foreground rounded-lg hover:bg-muted active:scale-95 transition-all cursor-pointer"
            title="Dismiss briefing"
            aria-label="Dismiss intelligence briefing"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Expanded Content Panel */}
      {!isCollapsed && (
        <div className="p-3.5 space-y-3">
          {/* Executive Summary TLDR */}
          <div className="p-3 rounded-xl bg-muted/40 border border-border text-xs text-foreground leading-relaxed flex items-center justify-between gap-4">
            <p className="font-medium text-foreground/90">
              {briefing.daily_tldr || "Your inbox is up to date. No urgent messages need your attention."}
            </p>
            {actionItemsCount > 0 && (
              <button
                type="button"
                onClick={onOpenTasks}
                className="text-[11px] font-bold text-primary hover:underline shrink-0 flex items-center gap-1 cursor-pointer"
              >
                <span>View Tasks ({actionItemsCount})</span>
                <ArrowRight className="w-3 h-3" />
              </button>
            )}
          </div>

          {/* High Attention & Important Messages Feed */}
          {briefing.key_priorities.length > 0 && (
            <div className="space-y-1.5 pt-1">
              <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground block px-1">
                Important messages
              </span>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
                {briefing.key_priorities.map((item) => (
                  <div
                    key={item.email_id}
                    className="p-3 rounded-xl bg-card border border-border hover:border-primary/50 transition-all flex flex-col justify-between gap-2 shadow-2xs group"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2 mb-1">
                        <span className="text-xs font-bold text-foreground truncate">
                          {item.sender}
                        </span>
                        <span className="text-[9px] px-1.5 py-0.5 rounded-full bg-red-500/10 text-red-600 dark:text-red-400 font-bold shrink-0">
                          Needs Action
                        </span>
                      </div>
                      <p className="text-[11px] font-semibold text-foreground line-clamp-1">
                        {item.subject}
                      </p>
                      <p className="text-[10px] text-muted-foreground line-clamp-2 mt-0.5">
                        {item.action_summary}
                      </p>
                    </div>

                    <div className="flex items-center justify-end gap-1.5 pt-1.5 border-t border-border/40">
                      <button
                        type="button"
                        onClick={() => onSelectEmailById(item.email_id)}
                        className="text-[10px] font-semibold text-primary hover:underline px-2 py-1 rounded cursor-pointer"
                      >
                        View Email
                      </button>
                      {onOpenComposeWithContext && (
                        <button
                          type="button"
                          onClick={() => onOpenComposeWithContext(`Re: ${item.subject}`, item.sender, item.email_id)}
                          className="text-[10px] font-semibold bg-primary text-primary-foreground hover:bg-primary/90 px-2 py-1 rounded-lg transition-all active:scale-95 cursor-pointer shadow-2xs"
                        >
                          Quick Reply
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
};
