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
}

export const ExecutiveBriefing: React.FC<ExecutiveBriefingProps> = ({
  selectedAccountId,
  onSelectEmailById,
  onOpenTasks,
  onOpenComposeWithContext,
}) => {
  const [briefing, setBriefing] = useState<ExecutiveBriefingData | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isCollapsed, setIsCollapsed] = useState(() => {
    return localStorage.getItem("zeny_briefing_collapsed") === "true";
  });
  const [isDismissed, setIsDismissed] = useState(false);

  const fetchBriefing = async () => {
    setIsLoading(true);
    try {
      const url = selectedAccountId
        ? `/assistant/briefing?account_id=${encodeURIComponent(selectedAccountId)}`
        : "/assistant/briefing";
      const res = await secureFetch<ExecutiveBriefingData>(url);
      if (res.ok && res.data) {
        setBriefing(res.data);
      }
    } catch {
      // Graceful fallback
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    void fetchBriefing();
  }, [selectedAccountId]);

  if (isDismissed || !briefing) return null;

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
      className="m-3 mb-2 rounded-2xl bg-card border border-border shadow-xs overflow-hidden transition-all text-foreground"
    >
      {/* Modern Executive Header */}
      <div className="px-5 py-3 flex items-center justify-between border-b border-border/80 bg-muted/20">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded-xl bg-primary/10 text-primary border border-primary/20 flex items-center justify-center font-bold shadow-2xs">
            <Sparkles className="w-4 h-4" />
          </div>
          <div className="flex items-center gap-3">
            <h2 className="text-xs font-black tracking-tight text-foreground uppercase font-sans">
              Daily Briefing
            </h2>
            <div className="hidden sm:flex items-center gap-2">
              <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-primary/10 text-primary border border-primary/20 flex items-center gap-1">
                <Mail className="w-3 h-3" />
                <span>{briefing.unread_count} Unread</span>
              </span>
              {urgentCount > 0 && (
                <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-500/20 flex items-center gap-1">
                  <AlertTriangle className="w-3 h-3" />
                  <span>{urgentCount} Urgent</span>
                </span>
              )}
              {actionItemsCount > 0 && (
                <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20 flex items-center gap-1">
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
            onClick={fetchBriefing}
            disabled={isLoading}
            className="p-1.5 text-muted-foreground hover:text-foreground rounded-lg hover:bg-accent transition-colors disabled:opacity-40 cursor-pointer"
            title="Refresh briefing"
            aria-label="Refresh intelligence briefing"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? "animate-spin text-primary" : ""}`} />
          </button>
          <button
            type="button"
            onClick={toggleCollapse}
            className="p-1.5 text-muted-foreground hover:text-foreground rounded-lg hover:bg-accent transition-colors cursor-pointer"
            title={isCollapsed ? "Expand briefing" : "Collapse briefing"}
            aria-label={isCollapsed ? "Expand intelligence briefing" : "Collapse intelligence briefing"}
          >
            {isCollapsed ? <ChevronDown className="w-4 h-4" /> : <ChevronUp className="w-4 h-4" />}
          </button>
          <button
            type="button"
            onClick={() => setIsDismissed(true)}
            className="p-1.5 text-muted-foreground hover:text-foreground rounded-lg hover:bg-accent transition-colors cursor-pointer"
            title="Dismiss briefing"
            aria-label="Dismiss intelligence briefing"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Expanded Content Panel */}
      {!isCollapsed && (
        <div className="p-4 space-y-3">
          {/* Executive Summary TLDR */}
          <div className="p-3 rounded-xl bg-muted/30 border border-border/60 text-xs text-foreground leading-relaxed flex items-center justify-between gap-4">
            <p className="font-medium text-muted-foreground">
              {briefing.daily_tldr || "All communications synchronized smoothly. No urgent bottlenecks detected."}
            </p>
            {actionItemsCount > 0 && (
              <button
                type="button"
                onClick={onOpenTasks}
                className="text-[11px] font-bold text-primary hover:underline shrink-0 flex items-center gap-1 cursor-pointer"
              >
                <span>View Action Items ({actionItemsCount})</span>
                <ArrowRight className="w-3 h-3" />
              </button>
            )}
          </div>

          {/* High Attention & Important Messages Feed */}
          {briefing.key_priorities.length > 0 && (
            <div className="space-y-1.5 pt-1">
              <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground block px-1">
                Priority Communications
              </span>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
                {briefing.key_priorities.map((item) => (
                  <div
                    key={item.email_id}
                    className="p-3 rounded-xl bg-background border border-border hover:border-primary/50 transition-all flex flex-col justify-between gap-2 shadow-2xs group"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2 mb-1">
                        <span className="text-xs font-bold text-foreground truncate">
                          {item.sender}
                        </span>
                        <span className="text-[9px] px-1.5 py-0.5 rounded bg-rose-500/10 text-rose-600 dark:text-rose-400 font-bold shrink-0">
                          Needs Action
                        </span>
                      </div>
                      <p className="text-[11px] font-medium text-foreground line-clamp-1">
                        {item.subject}
                      </p>
                      <p className="text-[10px] text-muted-foreground line-clamp-2 mt-0.5">
                        {item.action_summary}
                      </p>
                    </div>

                    <div className="flex items-center justify-end gap-1.5 pt-1 border-t border-border/40">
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
                          className="text-[10px] font-semibold bg-primary text-primary-foreground hover:bg-primary/90 px-2 py-1 rounded-lg transition-colors cursor-pointer shadow-2xs"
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
