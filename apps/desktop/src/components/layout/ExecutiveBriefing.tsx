import React, { useState, useEffect } from "react";
import { Sparkles, RefreshCw, X, ChevronDown, ChevronUp, AlertTriangle, CheckSquare, CreditCard, ArrowRight } from "lucide-react";
import { secureFetch } from "../../services/apiClient";

interface PriorityItem {
  email_id: string;
  sender: string;
  subject: string;
  action_summary: string;
}

interface FinancialItem {
  email_id: string;
  subject: string;
  amount_or_details: string;
}

interface ActionTask {
  id: string;
  title: string;
  due_at: string | null;
  status: string;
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
}

export const ExecutiveBriefing: React.FC<ExecutiveBriefingProps> = ({
  selectedAccountId,
  onSelectEmailById,
  onOpenTasks,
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
      const url =
        selectedAccountId === "all"
          ? "/assistant/briefing"
          : `/assistant/briefing?account_id=${encodeURIComponent(selectedAccountId)}`;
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

  return (
    <div className="m-3 mb-2 rounded-xl bg-card border border-border shadow-xs transition-all overflow-hidden">
      {/* Banner Header: Authoritative Dispatch Header */}
      <div className="px-4 py-3 flex items-center justify-between border-b border-border bg-muted/30">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded-lg bg-primary text-primary-foreground flex items-center justify-center font-bold shadow-2xs">
            <Sparkles className="w-4 h-4" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-xs font-black uppercase tracking-wider text-foreground font-mono">
                Executive Dispatch
              </h2>
              <span className="text-[10px] px-2 py-0.5 rounded font-mono font-bold uppercase tracking-wider bg-primary/10 text-primary border border-primary/20">
                Verified Analysis
              </span>
            </div>
            <p className="text-[11px] text-muted-foreground font-mono mt-0.5">
              {briefing.unread_count} unread signals synthesized across connected workspaces
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={fetchBriefing}
            disabled={isLoading}
            className="p-1.5 text-muted-foreground hover:text-foreground rounded-md hover:bg-muted transition-colors disabled:opacity-40 cursor-pointer"
            title="Refresh briefing"
            aria-label="Refresh executive briefing"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? "animate-spin" : ""}`} />
          </button>
          <button
            type="button"
            onClick={toggleCollapse}
            className="p-1.5 text-muted-foreground hover:text-foreground rounded-md hover:bg-muted transition-colors cursor-pointer"
            title={isCollapsed ? "Expand briefing" : "Collapse briefing"}
            aria-label={isCollapsed ? "Expand briefing" : "Collapse briefing"}
          >
            {isCollapsed ? <ChevronDown className="w-4 h-4" /> : <ChevronUp className="w-4 h-4" />}
          </button>
          <button
            type="button"
            onClick={() => setIsDismissed(true)}
            className="p-1.5 text-muted-foreground hover:text-foreground rounded-md hover:bg-muted transition-colors cursor-pointer"
            title="Dismiss briefing"
            aria-label="Dismiss executive briefing"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Main Content */}
      {!isCollapsed && (
        <div className="p-4 space-y-3">
          {/* Executive TL;DR - Direct, unboxed editorial statement */}
          <div className="text-xs text-foreground leading-relaxed">
            <span className="font-bold text-primary font-mono text-[11px] uppercase mr-1.5">
              TL;DR:
            </span>
            <span className="font-medium">{briefing.daily_tldr}</span>
          </div>

          {/* 3 Pillars Grid: Clean unnested columns */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2 border-t border-border">
            {/* 1. Key Priorities */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between pb-1 border-b border-border">
                <div className="flex items-center gap-1.5 text-xs font-bold text-destructive">
                  <AlertTriangle className="w-3.5 h-3.5" />
                  <span className="font-mono text-[11px] uppercase">Critical Alerts</span>
                </div>
                <span className="text-[10px] font-mono font-bold text-destructive">
                  {briefing.key_priorities.length}
                </span>
              </div>
              {briefing.key_priorities.length > 0 ? (
                <ul className="space-y-1 text-xs">
                  {briefing.key_priorities.map((item, idx) => (
                    <li
                      key={idx}
                      onClick={() => onSelectEmailById(item.email_id)}
                      className="p-1.5 rounded-md hover:bg-muted/50 cursor-pointer transition-colors group"
                    >
                      <div className="font-semibold truncate text-[11px] text-foreground group-hover:text-primary transition-colors">
                        {item.subject}
                      </div>
                      <div className="text-[10px] text-muted-foreground line-clamp-1 font-mono">
                        {item.action_summary}
                      </div>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-[11px] text-muted-foreground italic py-1">
                  No urgent decision items pending.
                </p>
              )}
            </div>

            {/* 2. Action Items Due */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between pb-1 border-b border-border">
                <div className="flex items-center gap-1.5 text-xs font-bold text-amber-600 dark:text-amber-400">
                  <CheckSquare className="w-3.5 h-3.5" />
                  <span className="font-mono text-[11px] uppercase">Tasks Due</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-[10px] font-mono font-bold text-amber-600 dark:text-amber-400">
                    {briefing.action_items.length}
                  </span>
                  <button
                    type="button"
                    onClick={onOpenTasks}
                    className="text-[10px] text-primary hover:underline flex items-center gap-0.5 font-bold font-mono uppercase cursor-pointer"
                  >
                    <span>View</span>
                    <ArrowRight className="w-2.5 h-2.5" />
                  </button>
                </div>
              </div>
              {briefing.action_items.length > 0 ? (
                <ul className="space-y-1 text-xs">
                  {briefing.action_items.slice(0, 3).map((task) => (
                    <li
                      key={task.id}
                      onClick={onOpenTasks}
                      className="p-1.5 rounded-md hover:bg-muted/50 cursor-pointer transition-colors group"
                    >
                      <div className="font-semibold truncate text-[11px] text-foreground group-hover:text-primary transition-colors">
                        {task.title}
                      </div>
                      {task.due_at && (
                        <div className="text-[10px] text-amber-600 dark:text-amber-400 font-mono">
                          Due: {new Date(task.due_at).toLocaleDateString()}
                        </div>
                      )}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-[11px] text-muted-foreground italic py-1">
                  No tasks due today.
                </p>
              )}
            </div>

            {/* 3. Financial & Billing */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between pb-1 border-b border-border">
                <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-600 dark:text-emerald-400">
                  <CreditCard className="w-3.5 h-3.5" />
                  <span className="font-mono text-[11px] uppercase">Financials</span>
                </div>
                <span className="text-[10px] font-mono font-bold text-emerald-600 dark:text-emerald-400">
                  {briefing.financial_updates.length}
                </span>
              </div>
              {briefing.financial_updates.length > 0 ? (
                <ul className="space-y-1 text-xs">
                  {briefing.financial_updates.map((item, idx) => (
                    <li
                      key={idx}
                      onClick={() => onSelectEmailById(item.email_id)}
                      className="p-1.5 rounded-md hover:bg-muted/50 cursor-pointer transition-colors group"
                    >
                      <div className="font-semibold truncate text-[11px] text-foreground group-hover:text-primary transition-colors">
                        {item.subject}
                      </div>
                      <div className="text-[10px] text-muted-foreground line-clamp-1 font-mono">
                        {item.amount_or_details}
                      </div>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-[11px] text-muted-foreground italic py-1">
                  No recent invoices or bills.
                </p>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
