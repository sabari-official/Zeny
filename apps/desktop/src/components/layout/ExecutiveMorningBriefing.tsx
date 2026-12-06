import React, { useState, useEffect } from "react";
import {
  AlertTriangle,
  X,
  ArrowRight,
  Sun,
  Sunset,
  Mail,
  UserCheck,
  CheckCircle2,
  Loader2,
} from "lucide-react";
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

interface ExecutiveMorningBriefingProps {
  isOpen: boolean;
  onClose: () => void;
  selectedAccountId: string | "all";
  onSelectEmailById: (emailId: string) => void;
  onOpenComposeWithContext?: (subject: string, to: string, contextId: string) => void;
}

export const ExecutiveMorningBriefing: React.FC<ExecutiveMorningBriefingProps> = ({
  isOpen,
  onClose,
  selectedAccountId,
  onSelectEmailById,
  onOpenComposeWithContext,
}) => {
  const [data, setData] = useState<ExecutiveBriefingData | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [retryCount, setRetryCount] = useState(0);

  useEffect(() => {
    if (!isOpen) return;
    setIsLoading(true);
    setLoadError(false);
    const fetchBriefing = async () => {
      try {
        const url =
          selectedAccountId === "all"
            ? "/assistant/briefing"
            : `/assistant/briefing?account_id=${encodeURIComponent(selectedAccountId)}`;
        const res = await secureFetch<ExecutiveBriefingData>(url);
        if (res.ok && res.data) {
          setData(res.data);
        } else {
          setLoadError(true);
        }
      } catch {
        setLoadError(true);
      } finally {
        setIsLoading(false);
      }
    };
    void fetchBriefing();
  }, [isOpen, selectedAccountId, retryCount]);

  if (!isOpen) return null;

  const currentHour = new Date().getHours();
  let greeting = "Good morning";
  let GreetingIcon = Sun;
  if (currentHour >= 12 && currentHour < 17) {
    greeting = "Good afternoon";
    GreetingIcon = Sun;
  } else if (currentHour >= 17) {
    greeting = "Good evening";
    GreetingIcon = Sunset;
  }

  const handleDismiss = () => {
    const todayStr = new Date().toISOString().split("T")[0];
    localStorage.setItem("zeny_briefing_seen_date", todayStr);
    onClose();
  };

  const urgentCount = data?.key_priorities?.length ?? 0;
  const tasksCount = data?.action_items?.length ?? 0;
  const unreadCount = data?.unread_count ?? 0;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Morning Dispatch"
      className="fixed inset-0 z-[90] flex items-center justify-center p-4 bg-black/60 backdrop-blur-md animate-kinetic-fade select-none"
    >
      <div className="relative w-full max-w-2xl bg-card rounded-3xl shadow-elevation-3 border border-border flex flex-col max-h-[88vh] overflow-hidden animate-kinetic-scale text-foreground">
        
        {/* Header with Executive Greeting */}
        <div className="px-6 py-4 border-b border-border bg-muted/30 flex items-center justify-between">
          <div className="flex items-center gap-3.5">
            <div className="w-10 h-10 rounded-2xl bg-primary/10 text-primary border border-primary/20 flex items-center justify-center shadow-2xs">
              <GreetingIcon className="w-5 h-5 text-amber-500 dark:text-amber-400" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-base font-black tracking-tight text-foreground font-sans">
                  {greeting}
                </h1>
                {isLoading ? (
                  <span className="text-[10px] px-2 py-0.5 rounded-full bg-primary/10 text-primary font-bold border border-primary/20 font-mono flex items-center gap-1">
                    <Loader2 className="w-3 h-3 animate-spin" />
                    <span>UPDATING</span>
                  </span>
                ) : (
                  <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 font-bold border border-emerald-500/20 font-mono">
                    READY
                  </span>
                )}
              </div>
              <p className="text-xs text-muted-foreground font-medium mt-0.5">
                Here’s a summary of messages that may need your attention.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleDismiss}
            className="p-2 rounded-xl text-muted-foreground hover:text-foreground hover:bg-muted active:scale-95 transition-all cursor-pointer"
            title="Close Dispatch"
            aria-label="Close Dispatch"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Content Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-4">
          {loadError && !data && (
            <div className="flex items-center justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200" role="alert">
              <span>Your email summary couldn’t load. Try again in a moment.</span>
              <button type="button" onClick={() => setRetryCount((count) => count + 1)} className="shrink-0 font-semibold underline">Try again</button>
            </div>
          )}
          {/* Executive Stat Counters */}
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            <div className="p-3.5 rounded-2xl bg-background border border-border shadow-2xs">
              <div className="flex items-center gap-1.5 text-muted-foreground text-[11px] font-semibold">
                <Mail className="w-3.5 h-3.5 text-primary" />
                <span>New Messages</span>
              </div>
              <div className="text-2xl font-black text-foreground mt-1.5 font-mono">
                {unreadCount}
              </div>
            </div>

            <div className="p-3.5 rounded-2xl bg-background border border-border shadow-2xs">
              <div className="flex items-center gap-1.5 text-muted-foreground text-[11px] font-semibold">
                <AlertTriangle className="w-3.5 h-3.5 text-red-500" />
                <span>Important</span>
              </div>
              <div className="text-2xl font-black text-red-600 dark:text-red-400 mt-1.5 font-mono">
                {urgentCount}
              </div>
            </div>

            <div className="p-3.5 rounded-2xl bg-background border border-border shadow-2xs">
              <div className="flex items-center gap-1.5 text-muted-foreground text-[11px] font-semibold">
                <UserCheck className="w-3.5 h-3.5 text-emerald-500" />
                <span>Reminders</span>
              </div>
              <div className="text-2xl font-black text-emerald-600 dark:text-emerald-400 mt-1.5 font-mono">
                {tasksCount}
              </div>
            </div>

          </div>

          {/* Executive Daily TLDR */}
          <div className="p-4 rounded-2xl bg-muted/40 border border-border text-xs text-foreground leading-relaxed">
            <span className="text-[10px] font-bold uppercase tracking-wider text-primary block mb-1">
              Email summary
            </span>
            <p className="font-medium text-foreground">
              {data?.daily_tldr || "Your email summary will appear here when it is ready."}
            </p>
          </div>

          {/* High Priority Messages */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between px-1">
              <span className="text-xs font-bold text-foreground">
                Important messages ({urgentCount})
              </span>
              <span className="text-[10px] text-muted-foreground">Messages that may need a reply or action</span>
            </div>

            {data?.key_priorities && data.key_priorities.length > 0 ? (
              <div className="space-y-2">
                {data.key_priorities.map((item) => (
                  <div
                    key={item.email_id}
                    className="p-3.5 rounded-2xl bg-card border border-border hover:border-primary/50 transition-all flex items-center justify-between gap-3 shadow-2xs group"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 mb-1">
                        <span className="text-xs font-bold text-foreground truncate">
                          {item.sender}
                        </span>
                        <span className="text-[9px] px-1.5 py-0.5 rounded-full bg-red-500/10 text-red-600 dark:text-red-400 font-bold shrink-0">
                          Action Required
                        </span>
                      </div>
                      <p className="text-xs font-semibold text-foreground truncate">
                        {item.subject}
                      </p>
                      <p className="text-[11px] text-muted-foreground truncate mt-0.5">
                        {item.action_summary}
                      </p>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {onOpenComposeWithContext && (
                        <button
                          type="button"
                          onClick={() => {
                            onClose();
                            onOpenComposeWithContext(`Re: ${item.subject}`, item.sender, item.email_id);
                          }}
                          className="px-3 py-1.5 rounded-xl bg-primary text-primary-foreground text-xs font-semibold hover:bg-primary/90 active:scale-95 transition-all shadow-2xs cursor-pointer"
                        >
                          Quick Reply
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onSelectEmailById(item.email_id);
                        }}
                        className="px-3 py-1.5 rounded-xl bg-muted hover:bg-muted/80 text-foreground text-xs font-semibold active:scale-95 transition-all cursor-pointer"
                      >
                        View
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="p-6 rounded-2xl bg-card border border-dashed border-border text-center flex flex-col items-center gap-1.5 text-muted-foreground">
                <CheckCircle2 className="w-6 h-6 text-emerald-500" />
                <span className="text-xs font-semibold text-foreground">Nothing urgent right now</span>
                <span className="text-[11px]">No important messages need your attention.</span>
              </div>
            )}
          </div>
        </div>

        {/* Modal Footer with Enter Workspace Action */}
        <div className="px-6 py-3.5 border-t border-border bg-muted/20 flex items-center justify-between">
          <span className="text-xs text-muted-foreground font-mono">
              {unreadCount} unread messages
          </span>
          <button
            type="button"
            onClick={handleDismiss}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-primary text-primary-foreground hover:bg-primary/90 font-bold text-xs transition-all shadow-elevation-1 cursor-pointer active:scale-95"
          >
            <span>Open inbox</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>

      </div>
    </div>
  );
};
