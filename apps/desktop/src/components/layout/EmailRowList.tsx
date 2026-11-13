import React, { useRef } from "react";
import { useVirtualizer } from "@tanstack/react-virtual";
import {
  Star,
  Mail,
  Inbox,
  Plus,
  RefreshCw,
  ShieldCheck,
  AlertTriangle,
  MessageSquareReply,
  CheckCircle2,
  ShieldAlert,
} from "lucide-react";
import { EmailItem } from "../../types";

interface EmailRowListProps {
  emails: EmailItem[];
  selectedEmailId: string | null;
  onSelectEmail: (email: EmailItem) => void;
  hasAccount?: boolean;
  onOpenConnectAccount?: () => void;
  onRefresh?: () => void;
  isLoading?: boolean;
}

export const EmailRowList: React.FC<EmailRowListProps> = ({
  emails,
  selectedEmailId,
  onSelectEmail,
  hasAccount = true,
  onOpenConnectAccount,
  onRefresh,
  isLoading = false,
}) => {
  const parentRef = useRef<HTMLDivElement | null>(null);

  const virtualizer = useVirtualizer({
    count: emails.length,
    getScrollElement: () => parentRef.current,
    estimateSize: () => 52,
    overscan: 10,
  });

  const formatTimestamp = (dateStr: string) => {
    try {
      const d = new Date(dateStr);
      const now = new Date();
      const isToday =
        d.getDate() === now.getDate() &&
        d.getMonth() === now.getMonth() &&
        d.getFullYear() === now.getFullYear();

      if (isToday) {
        return d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
      }
      return d.toLocaleDateString([], { month: "short", day: "numeric" });
    } catch {
      return dateStr;
    }
  };

  if (isLoading) {
    return (
      <div className="flex-1 overflow-y-auto bg-card p-6 space-y-4">
        {[1, 2, 3, 4, 5, 6].map((i) => (
          <div key={i} className="flex items-center gap-4 animate-pulse">
            <div className="w-4 h-4 bg-muted rounded" />
            <div className="w-4 h-4 bg-muted rounded" />
            <div className="w-36 h-4 bg-muted rounded" />
            <div className="flex-1 h-4 bg-muted/60 rounded" />
            <div className="w-16 h-4 bg-muted rounded" />
          </div>
        ))}
      </div>
    );
  }

  if (emails.length === 0) {
    if (!hasAccount) {
      return (
        <div className="flex-1 flex flex-col items-center justify-center p-8 bg-card text-center select-none">
          <div className="w-16 h-16 rounded-2xl bg-primary/10 flex items-center justify-center text-primary mb-4 shadow-xs border border-primary/20">
            <Mail className="w-8 h-8" />
          </div>
          <h3 className="text-lg font-bold text-foreground">No Google account connected</h3>
          <p className="text-sm text-muted-foreground max-w-md mt-1 mb-6 leading-relaxed">
            Connect your Gmail account to start viewing your unified messages, summaries, and action items.
          </p>
          <button
            type="button"
            onClick={onOpenConnectAccount}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-primary hover:bg-primary/90 text-primary-foreground text-sm font-semibold transition-all shadow-xs"
          >
            <Plus className="w-4 h-4" />
            <span>Connect Google Account</span>
          </button>
          <div className="flex items-center gap-1.5 mt-6 text-xs text-muted-foreground">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
            <span>Your credentials and emails stay private on your computer</span>
          </div>
        </div>
      );
    }

    return (
      <div className="flex-1 flex flex-col items-center justify-center p-8 bg-card text-center select-none">
        <div className="w-16 h-16 rounded-2xl bg-muted/50 flex items-center justify-center text-muted-foreground mb-4 border border-border">
          <Inbox className="w-8 h-8" />
        </div>
        <h3 className="text-lg font-bold text-foreground">No messages in this view</h3>
        <p className="text-sm text-muted-foreground max-w-sm mt-1 mb-6">
          There are no messages matching this category or filter right now.
        </p>
        {onRefresh && (
          <button
            type="button"
            onClick={onRefresh}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-border hover:bg-accent text-foreground text-xs font-semibold transition-colors"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Check for New Mail</span>
          </button>
        )}
      </div>
    );
  }

  const virtualItems = virtualizer.getVirtualItems();

  return (
    <div
      ref={parentRef}
      className="flex-1 overflow-y-auto bg-card select-none relative focus:outline-hidden"
      role="list"
      aria-label="Email message list"
    >
      <div
        style={{
          height: `${virtualizer.getTotalSize()}px`,
          width: "100%",
          position: "relative",
        }}
      >
        {virtualItems.map((virtualRow) => {
          const email = emails[virtualRow.index];
          if (!email) return null;
          const isSelected = selectedEmailId === email.id;
          const intel = email.classification;

          return (
            <div
              key={email.id}
              role="listitem"
              tabIndex={0}
              aria-selected={isSelected}
              onClick={() => onSelectEmail(email)}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  onSelectEmail(email);
                }
              }}
              style={{
                position: "absolute",
                top: 0,
                left: 0,
                width: "100%",
                height: `${virtualRow.size}px`,
                transform: `translateY(${virtualRow.start}px)`,
              }}
              className={`flex items-center px-4 py-3 cursor-pointer text-sm transition-all border-b border-border/60 focus:outline-hidden focus:ring-2 focus:ring-primary focus:ring-inset ${
                isSelected
                  ? "bg-primary/10 text-foreground ring-1 ring-primary/30 shadow-2xs"
                  : email.is_unread
                  ? "bg-card hover:bg-muted/40"
                  : "bg-muted/10 hover:bg-muted/30 text-muted-foreground"
              }`}
            >
              {/* Unread Pip / Star state */}
              <div className="w-8 shrink-0 mr-2 flex items-center justify-center gap-1.5" aria-label={email.is_starred ? "Starred" : undefined}>
                {email.is_unread ? (
                  <span className="w-2 h-2 rounded-full bg-primary shrink-0 shadow-xs" title="Unread message" />
                ) : (
                  <span className="w-2 h-2 rounded-full bg-transparent shrink-0" />
                )}
                {email.is_starred ? (
                  <Star className="w-3.5 h-3.5 text-amber-500 fill-current shrink-0" />
                ) : (
                  <span className="w-3.5 h-3.5 shrink-0" />
                )}
              </div>

              {/* Account Dot & Email Pill */}
              {email.account_email && (
                <div
                  className="hidden md:flex items-center gap-1.5 px-2 py-0.5 rounded bg-muted/60 text-[10px] text-muted-foreground mr-3 shrink-0 max-w-[120px] font-mono border border-border/50"
                  title={`Received by: ${email.account_email}`}
                >
                  <span
                    className="w-1.5 h-1.5 rounded-full shrink-0"
                    style={{ backgroundColor: email.account_color || "#2563eb" }}
                  />
                  <span className="truncate">{email.account_email.split("@")[0]}</span>
                </div>
              )}

              {/* Sender Column */}
              <div className="w-44 shrink-0 truncate mr-3">
                <span
                  className={`text-xs ${
                    email.is_unread
                      ? "font-black text-foreground tracking-tight"
                      : "font-medium text-muted-foreground"
                  }`}
                >
                  {email.from_name || email.from_address}
                </span>
              </div>

              {/* Middle Col: Single Primary Badge + Subject + Summary / Snippet */}
              <div className="flex-1 flex items-center gap-2 overflow-hidden mr-4">
                {/* Single Primary Badge */}
                {intel?.is_spam_or_suspicious ? (
                  <span className="inline-flex items-center gap-1 text-[9px] font-mono uppercase tracking-wider px-1.5 py-0.5 rounded font-bold bg-muted text-muted-foreground shrink-0 border border-border">
                    <ShieldAlert className="w-3 h-3" />
                    <span>FILTERED</span>
                  </span>
                ) : intel?.is_urgent ? (
                  <span className="inline-flex items-center gap-1 text-[9px] font-mono uppercase tracking-wider px-1.5 py-0.5 rounded font-bold bg-destructive/10 text-destructive shrink-0 border border-destructive/20">
                    <AlertTriangle className="w-3 h-3" />
                    <span>URGENT</span>
                  </span>
                ) : intel?.needs_reply_soon ? (
                  <span className="inline-flex items-center gap-1 text-[9px] font-mono uppercase tracking-wider px-1.5 py-0.5 rounded font-bold bg-primary/10 text-primary shrink-0 border border-primary/20">
                    <MessageSquareReply className="w-3 h-3" />
                    <span>REPLY DUE</span>
                  </span>
                ) : intel?.is_action_required ? (
                  <span className="hidden lg:inline-flex items-center gap-1 text-[9px] font-mono uppercase tracking-wider px-1.5 py-0.5 rounded font-bold bg-amber-500/10 text-amber-600 dark:text-amber-400 shrink-0 border border-amber-500/20">
                    <CheckCircle2 className="w-3 h-3" />
                    <span>ACTION</span>
                  </span>
                ) : intel ? (
                  <span className="hidden sm:inline-flex items-center text-[9px] font-mono uppercase tracking-wider px-1.5 py-0.5 rounded font-semibold bg-muted text-muted-foreground shrink-0 border border-border">
                    {intel.subcategory_label || intel.category_label}
                  </span>
                ) : null}

                {/* Subject & Summary Line */}
                <div className="truncate flex items-center gap-1.5 flex-1">
                  <span
                    className={`text-xs ${
                      email.is_unread
                        ? "font-bold text-foreground"
                        : "font-normal text-muted-foreground"
                    }`}
                  >
                    {email.subject || "(No Subject)"}
                  </span>
                  <span className="text-xs text-muted-foreground/80 truncate">
                    — {intel?.intent || email.snippet}
                  </span>
                </div>
              </div>

              {/* Right Col: Date */}
              <div className="shrink-0 text-right min-w-[90px] flex items-center justify-end">
                <span
                  className={`text-xs font-mono tabular-nums ${
                    email.is_unread
                      ? "font-bold text-foreground"
                      : "text-muted-foreground"
                  }`}
                >
                  {formatTimestamp(email.internal_date)}
                </span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
