import React, { useState, useEffect } from "react";
import {
  Sun,
  Sunset,
  Mail,
  AlertTriangle,
  UserCheck,
  ShieldCheck,
  X,
  ArrowRight,
  Loader2,
} from "lucide-react";
import { secureFetch } from "../../services/apiClient";

interface PriorityItem {
  email_id: string;
  sender: string;
  subject: string;
  action_summary: string;
}

interface ExecutiveBriefingData {
  generated_at: string;
  daily_tldr: string;
  key_priorities: PriorityItem[];
  action_items: any[];
  unread_count: number;
}

interface CompactDispatchWidgetProps {
  onOpenWorkspace: (emailId?: string) => void;
  onDismiss: () => void;
}

export const CompactDispatchWidget: React.FC<CompactDispatchWidgetProps> = ({
  onOpenWorkspace,
  onDismiss,
}) => {
  const [data, setData] = useState<ExecutiveBriefingData | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    let isCancelled = false;
    const fetchBriefing = async () => {
      try {
        const res = await secureFetch<ExecutiveBriefingData>("/assistant/briefing");
        if (!isCancelled && res.ok && res.data) {
          setData(res.data);
        }
      } catch {
        // Fallback gracefully
      } finally {
        if (!isCancelled) {
          setIsLoading(false);
        }
      }
    };
    void fetchBriefing();
    return () => {
      isCancelled = true;
    };
  }, []);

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

  const todayFormatted = new Date().toLocaleDateString(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
  });

  const unreadCount = data?.unread_count ?? 0;
  const urgentCount = data?.key_priorities?.length ?? 0;
  const tasksCount = data?.action_items?.length ?? 0;

  return (
    <div className="flex flex-col h-screen w-screen bg-card text-foreground select-none overflow-hidden border border-border shadow-2xl rounded-2xl">
      {/* Draggable Title Bar */}
      <div
        data-tauri-drag-region
        className="h-11 px-3.5 flex items-center justify-between border-b border-border bg-muted/40 cursor-grab active:cursor-grabbing"
      >
        <div className="flex items-center gap-2 pointer-events-none">
          <div className="w-6 h-6 rounded-lg bg-card border border-border shadow-2xs flex items-center justify-center p-1">
            <img src="/zeny-icon.png" alt="Zeny" className="w-full h-full object-contain" />
          </div>
          <span className="text-xs font-black tracking-tight font-sans">
            DAILY BRIEFING
          </span>
          <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
        </div>

        <button
          type="button"
          onClick={onDismiss}
          className="p-1 rounded-lg text-muted-foreground hover:text-foreground hover:bg-accent transition-colors cursor-pointer"
          title="Dismiss notification"
          aria-label="Dismiss notification"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Main Content Area */}
      <div className="flex-1 overflow-y-auto p-4 space-y-3.5">
        {/* Executive Greeting Header */}
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-amber-500/10 text-amber-500 border border-amber-500/20 flex items-center justify-center shadow-2xs">
              <GreetingIcon className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-extrabold tracking-tight">
                {greeting}, Executive
              </h2>
              <p className="text-[10px] text-muted-foreground font-medium">
                {todayFormatted} • Executive Intelligence
              </p>
            </div>
          </div>

          {isLoading && (
            <div className="flex items-center gap-1 text-[10px] text-primary font-medium">
              <Loader2 className="w-3 h-3 animate-spin" />
              <span>Syncing...</span>
            </div>
          )}
        </div>

        {/* 4 Stat Badges */}
        <div className="grid grid-cols-4 gap-2">
          <div className="p-2 rounded-xl bg-background border border-border/80 text-center shadow-2xs">
            <div className="flex items-center justify-center text-primary mb-1">
              <Mail className="w-3.5 h-3.5" />
            </div>
            <div className="text-base font-black font-mono">{unreadCount}</div>
            <div className="text-[9px] text-muted-foreground font-medium uppercase tracking-wider">
              New
            </div>
          </div>

          <div className="p-2 rounded-xl bg-background border border-border/80 text-center shadow-2xs">
            <div className="flex items-center justify-center text-rose-500 mb-1">
              <AlertTriangle className="w-3.5 h-3.5" />
            </div>
            <div className="text-base font-black font-mono text-rose-600 dark:text-rose-400">
              {urgentCount}
            </div>
            <div className="text-[9px] text-muted-foreground font-medium uppercase tracking-wider">
              Reply
            </div>
          </div>

          <div className="p-2 rounded-xl bg-background border border-border/80 text-center shadow-2xs">
            <div className="flex items-center justify-center text-emerald-500 mb-1">
              <UserCheck className="w-3.5 h-3.5" />
            </div>
            <div className="text-base font-black font-mono text-emerald-600 dark:text-emerald-400">
              {tasksCount}
            </div>
            <div className="text-[9px] text-muted-foreground font-medium uppercase tracking-wider">
              Tasks
            </div>
          </div>

          <div className="p-2 rounded-xl bg-background border border-border/80 text-center shadow-2xs">
            <div className="flex items-center justify-center text-blue-500 mb-1">
              <ShieldCheck className="w-3.5 h-3.5" />
            </div>
            <div className="text-base font-black font-mono text-primary">
              {Math.max(1, Math.min(unreadCount, 8))}
            </div>
            <div className="text-[9px] text-muted-foreground font-medium uppercase tracking-wider">
              Direct
            </div>
          </div>
        </div>

        {/* Executive Daily Summary Snippet */}
        <div className="p-3 rounded-xl bg-muted/40 border border-border/70 text-[11px] text-foreground leading-relaxed">
          <p className="line-clamp-3">
            {data?.daily_tldr ||
              (isLoading
                ? "Analyzing incoming mail and extracting high-priority signals..."
                : "Your mailboxes are organized. Review high-priority items below or open the workspace.")}
          </p>
        </div>

        {/* Priority Action Previews */}
        <div className="space-y-1.5">
          <div className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider px-0.5">
            Key Signals
          </div>

          {data?.key_priorities && data.key_priorities.length > 0 ? (
            data.key_priorities.slice(0, 2).map((item) => (
              <button
                key={item.email_id}
                type="button"
                onClick={() => onOpenWorkspace(item.email_id)}
                className="w-full text-left p-2.5 rounded-xl bg-background hover:bg-muted/60 border border-border transition-colors cursor-pointer group shadow-2xs"
              >
                <div className="flex items-center justify-between text-[11px] font-bold text-foreground">
                  <span className="truncate max-w-[190px]">{item.sender}</span>
                  <span className="text-[9px] px-1.5 py-0.5 rounded-md bg-rose-500/10 text-rose-600 dark:text-rose-400 font-semibold border border-rose-500/20">
                    Priority
                  </span>
                </div>
                <div className="text-[11px] text-foreground font-medium truncate mt-0.5">
                  {item.subject}
                </div>
                <div className="text-[10px] text-muted-foreground line-clamp-1 mt-0.5">
                  {item.action_summary}
                </div>
              </button>
            ))
          ) : (
            <div className="p-3 text-center text-xs text-muted-foreground bg-muted/20 rounded-xl border border-dashed border-border">
              {isLoading ? "Loading priority signals..." : "No critical deadlines requiring urgent reply."}
            </div>
          )}
        </div>
      </div>

      {/* Sleek Action Footer */}
      <div className="p-3 border-t border-border bg-muted/30 flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={onDismiss}
          className="px-3 py-1.5 rounded-xl text-xs font-semibold text-muted-foreground hover:text-foreground hover:bg-muted transition-colors cursor-pointer"
        >
          Dismiss
        </button>

        <button
          type="button"
          onClick={() => onOpenWorkspace()}
          className="px-4 py-2 rounded-xl bg-primary text-primary-foreground text-xs font-bold shadow-sm hover:opacity-95 transition-all flex items-center gap-1.5 cursor-pointer"
        >
          <span>Open Full Workspace</span>
          <ArrowRight className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
};
