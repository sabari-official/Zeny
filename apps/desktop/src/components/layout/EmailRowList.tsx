import React, { useEffect, useRef, useState } from "react";
import { useVirtualizer } from "@tanstack/react-virtual";
import {
  Star,
  Mail,
  MailOpen,
  Reply,
  Inbox,
  Plus,
  RefreshCw,
  AlertTriangle,
  MessageSquareReply,
  CheckCircle2,
  ShieldAlert,
} from "lucide-react";
import { EmailItem } from "../../types";
import { EmailListSkeleton } from "../ui/Skeletons";

interface EmailRowListProps {
  emails: EmailItem[];
  selectedEmailId: string | null;
  onSelectEmail: (email: EmailItem) => void;
  hasAccount?: boolean;
  isConnectingAccount?: boolean;
  onOpenConnectAccount?: () => void;
  onRefresh?: () => void;
  isLoading?: boolean;
  hasLoadError?: boolean;
  onToggleStar?: (email: EmailItem) => void;
  onToggleRead?: (email: EmailItem) => void;
  onQuickReply?: (email: EmailItem) => void;
  activeViewTitle?: string;
  activeViewDescription?: string;
}

const AVATAR_PALETTES = [
  "bg-blue-500/15 text-blue-600 dark:text-blue-400 border-blue-500/30",
  "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/30",
  "bg-violet-500/15 text-violet-600 dark:text-violet-400 border-violet-500/30",
  "bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-500/30",
  "bg-rose-500/15 text-rose-600 dark:text-rose-400 border-rose-500/30",
  "bg-cyan-500/15 text-cyan-600 dark:text-cyan-400 border-cyan-500/30",
  "bg-indigo-500/15 text-indigo-600 dark:text-indigo-400 border-indigo-500/30",
  "bg-fuchsia-500/15 text-fuchsia-600 dark:text-fuchsia-400 border-fuchsia-500/30",
];

const getAvatarStyle = (text: string) => {
  if (!text) return AVATAR_PALETTES[0];
  let hash = 0;
  for (let i = 0; i < text.length; i++) {
    hash = text.charCodeAt(i) + ((hash << 5) - hash);
  }
  return AVATAR_PALETTES[Math.abs(hash) % AVATAR_PALETTES.length];
};

const getInitials = (fromName?: string, fromAddress?: string) => {
  const display = (fromName || fromAddress || "?").trim();
  const parts = display.split(/[\s@._-]+/).filter(Boolean);
  if (parts.length >= 2) {
    return (parts[0][0] + parts[1][0]).toUpperCase();
  }
  return display.slice(0, 2).toUpperCase();
};

export const EmailRowList: React.FC<EmailRowListProps> = ({
  emails,
  selectedEmailId,
  onSelectEmail,
  hasAccount = true,
  isConnectingAccount = false,
  onOpenConnectAccount,
  onRefresh,
  isLoading = false,
  hasLoadError = false,
  onToggleStar,
  onToggleRead,
  onQuickReply,
  activeViewTitle,
  activeViewDescription,
}) => {
  const parentRef = useRef<HTMLDivElement | null>(null);
  const [isCompact, setIsCompact] = useState<boolean>(() => {
    const stream = localStorage.getItem("zeny_stream_density");
    const legacy = localStorage.getItem("zeny_density");
    return (stream ?? legacy) === "compact";
  });

  useEffect(() => {
    const syncDensity = () => {
      const stream = localStorage.getItem("zeny_stream_density");
      const legacy = localStorage.getItem("zeny_density");
      setIsCompact((stream ?? legacy) === "compact");
    };
    window.addEventListener("zeny-density-changed", syncDensity);
    return () => window.removeEventListener("zeny-density-changed", syncDensity);
  }, []);

  const virtualizer = useVirtualizer({
    count: emails.length,
    getScrollElement: () => parentRef.current,
    estimateSize: () => (isCompact ? 56 : 74),
    overscan: 8,
  });

  useEffect(() => {
    virtualizer.measure();
  }, [isCompact, virtualizer]);

  const formatTimestamp = (dateStr: string) => {
    try {
      if (!dateStr) return "";
      let s = dateStr.trim();
      if (!s.endsWith("Z") && !s.match(/[+-]\d{2}:?\d{2}$/)) {
        s += "Z";
      }
      const d = new Date(s);
      if (isNaN(d.getTime())) return dateStr;

      const now = new Date();
      const isToday =
        d.getDate() === now.getDate() &&
        d.getMonth() === now.getMonth() &&
        d.getFullYear() === now.getFullYear();

      const timeFormatted = d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });

      if (isToday) {
        return timeFormatted;
      }

      const yesterday = new Date(now);
      yesterday.setDate(now.getDate() - 1);
      const isYesterday =
        d.getDate() === yesterday.getDate() &&
        d.getMonth() === yesterday.getMonth() &&
        d.getFullYear() === yesterday.getFullYear();

      if (isYesterday) {
        return `Yesterday, ${timeFormatted}`;
      }

      const diffDays = Math.floor((now.getTime() - d.getTime()) / (1000 * 60 * 60 * 24));
      if (diffDays < 7) {
        const weekday = d.toLocaleDateString([], { weekday: "short" });
        return `${weekday}, ${timeFormatted}`;
      }

      const isThisYear = d.getFullYear() === now.getFullYear();
      if (isThisYear) {
        const dateMonth = d.toLocaleDateString([], { month: "short", day: "numeric" });
        return `${dateMonth}, ${timeFormatted}`;
      }

      return `${d.toLocaleDateString([], { month: "short", day: "numeric", year: "numeric" })}, ${timeFormatted}`;
    } catch {
      return dateStr;
    }
  };

  if (isLoading) {
    return <EmailListSkeleton count={10} />;
  }

  if (hasLoadError && emails.length === 0) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center p-8 bg-card text-center animate-kinetic-fade" role="alert">
        <div className="w-14 h-14 rounded-2xl bg-amber-500/10 flex items-center justify-center text-amber-700 dark:text-amber-300 mb-3 border border-amber-500/30">
          <AlertTriangle className="w-7 h-7" />
        </div>
        <h3 className="text-base font-bold text-foreground">Your mail couldn’t be loaded</h3>
        <p className="text-xs text-muted-foreground max-w-sm mt-1 mb-5 leading-relaxed">
          Your saved messages are safe. Try again, or close and reopen Zeny if the problem continues.
        </p>
        {onRefresh && (
          <button
            type="button"
            onClick={onRefresh}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-primary text-primary-foreground text-xs font-semibold hover:opacity-90 cursor-pointer"
          >
            <RefreshCw className="w-4 h-4" />
            <span>Try again</span>
          </button>
        )}
      </div>
    );
  }

  if (emails.length === 0) {
    if (!hasAccount) {
      return (
        <div className="flex-1 flex flex-col items-center justify-center p-8 bg-card text-center select-none animate-kinetic-fade">
          <div className="w-14 h-14 rounded-2xl bg-primary/10 flex items-center justify-center text-primary mb-3 shadow-2xs border border-primary/20">
            <Mail className="w-7 h-7" />
          </div>
          <h3 className="text-base font-bold text-foreground">No Gmail account connected</h3>
          <p className="text-xs text-muted-foreground max-w-sm mt-1 mb-5 leading-relaxed">
            Connect a Gmail account to see your messages, summaries, and reminders here.
          </p>
          <button
            type="button"
            onClick={onOpenConnectAccount}
            disabled={isConnectingAccount}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-primary hover:bg-primary/90 text-primary-foreground text-xs font-semibold active:scale-95 transition-all shadow-elevation-1 cursor-pointer disabled:opacity-60 disabled:cursor-wait"
          >
            <Plus className="w-4 h-4" />
            <span>{isConnectingAccount ? "Connecting Gmail…" : "Connect Gmail"}</span>
          </button>
        </div>
      );
    }

    return (
      <div className="flex-1 flex flex-col items-center justify-center p-8 bg-card text-center select-none animate-kinetic-fade">
        <div className="w-14 h-14 rounded-2xl bg-muted/60 flex items-center justify-center text-muted-foreground mb-3 border border-border">
          <Inbox className="w-7 h-7" />
        </div>
        <h3 className="text-base font-bold text-foreground">
          {activeViewTitle ? `No messages in ${activeViewTitle}` : "Inbox Zero"}
        </h3>
        <p className="text-xs text-muted-foreground max-w-xs mt-1 mb-5">
          {activeViewDescription || "You're all caught up! No messages match this filter."}
        </p>
        {onRefresh && (
          <button
            type="button"
            onClick={onRefresh}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-border hover:bg-muted text-foreground text-xs font-semibold active:scale-95 transition-all cursor-pointer"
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
      className="flex-1 overflow-y-auto bg-background/40 select-none relative focus:outline-hidden px-2 py-1.5"
      role="list"
      aria-label="Email message list"
    >
      {/* Category Viewpoint Banner (if active) */}
      {activeViewTitle && (
        <div className="mx-1 mb-2 px-3 py-2 rounded-xl bg-card border border-border flex items-center justify-between text-xs shadow-2xs">
          <div className="flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-primary" />
            <span className="font-bold text-foreground">{activeViewTitle}</span>
            {activeViewDescription && (
              <span className="text-muted-foreground hidden md:inline">— {activeViewDescription}</span>
            )}
          </div>
          <span className="text-[11px] font-mono font-semibold px-2 py-0.5 rounded-full bg-muted text-muted-foreground">
            {emails.length} {emails.length === 1 ? "email" : "emails"}
          </span>
        </div>
      )}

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
          const senderDisplay = email.from_name || email.from_address;
          const avatarStyle = getAvatarStyle(senderDisplay);
          const initials = getInitials(email.from_name, email.from_address);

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
                padding: "2px 2px",
              }}
            >
              <div
                className={`group relative h-full flex items-center gap-3 ${
                  isCompact ? "px-2.5 py-1.5" : "px-3.5 py-2"
                } rounded-xl cursor-pointer text-sm transition-all border ${
                  isSelected
                    ? "bg-primary/10 border-primary shadow-xs ring-1 ring-primary/20"
                    : email.is_unread
                    ? "bg-card hover:bg-muted/60 border-border/80 shadow-2xs"
                    : "bg-card/40 hover:bg-card border-border/40 text-muted-foreground"
                }`}
              >
                {/* Left Active/Unread Indicator Bar */}
                <div
                  className={`absolute left-0 top-2 bottom-2 w-1 rounded-r-full transition-all ${
                    isSelected
                      ? "bg-primary shadow-xs"
                      : email.is_unread
                      ? "bg-primary"
                      : "bg-transparent group-hover:bg-muted-foreground/30"
                  }`}
                />

                {/* Avatar Monogram */}
                <div
                  className={`${
                    isCompact ? "w-7 h-7 text-[10px]" : "w-8 h-8 text-xs"
                  } rounded-xl flex items-center justify-center font-bold shrink-0 border shadow-2xs transition-transform group-hover:scale-105 ${avatarStyle}`}
                >
                  {initials}
                </div>

                {/* Main Card Body */}
                <div className="flex-1 min-w-0 flex flex-col justify-center gap-0.5">
                  {/* Top Line: Sender, Account Pill, Category Badge, Priority Pills, Date */}
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0 overflow-hidden">
                      <span
                        className={`truncate text-xs ${
                          email.is_unread
                            ? "font-bold text-foreground"
                            : "font-semibold text-foreground/85"
                        }`}
                      >
                        {senderDisplay}
                      </span>

                      {/* Account Identifier */}
                      {email.account_email && (
                        <span
                          className="hidden sm:inline-flex items-center gap-1 px-1.5 py-0.2 rounded text-[10px] bg-muted text-muted-foreground font-mono shrink-0 max-w-[110px] truncate border border-border"
                          title={`Received on ${email.account_email}`}
                        >
                          <span
                            className="w-1.5 h-1.5 rounded-full shrink-0"
                            style={{ backgroundColor: email.account_color || "#3b82f6" }}
                          />
                          <span className="truncate">{email.account_email.split("@")[0]}</span>
                        </span>
                      )}

                      {/* Category Badge */}
                      {intel && (intel.subcategory_label || intel.category_label) && (
                        <span className="hidden md:inline-flex items-center text-[10px] font-medium px-2 py-0.2 rounded-full bg-primary/10 text-primary border border-primary/20 shrink-0">
                          {intel.subcategory_label || intel.category_label}
                        </span>
                      )}

                      {/* Priority Badges */}
                      {intel?.is_urgent && (
                        <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.2 rounded-full bg-red-500/10 text-red-600 dark:text-red-400 border border-red-500/20 shrink-0">
                          <AlertTriangle className="w-2.5 h-2.5" />
                          <span>Urgent</span>
                        </span>
                      )}
                      {intel?.needs_reply_soon && (
                        <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.2 rounded-full bg-blue-500/10 text-blue-600 dark:text-blue-400 border border-blue-500/20 shrink-0">
                          <MessageSquareReply className="w-2.5 h-2.5" />
                          <span>Needs Reply</span>
                        </span>
                      )}
                      {intel?.is_action_required && !intel.is_urgent && !intel.needs_reply_soon && (
                        <span className="hidden lg:inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.2 rounded-full bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20 shrink-0">
                          <CheckCircle2 className="w-2.5 h-2.5" />
                          <span>Action</span>
                        </span>
                      )}
                      {intel?.is_spam_or_suspicious && (
                        <span className="inline-flex items-center gap-1 text-[10px] font-medium px-2 py-0.2 rounded-full bg-muted text-muted-foreground border border-border shrink-0">
                          <ShieldAlert className="w-2.5 h-2.5" />
                          <span>Filtered</span>
                        </span>
                      )}
                    </div>

                    {/* Date / Time */}
                    <span
                      title={formatTimestamp(email.internal_date)}
                      className={`text-[11px] font-mono tabular-nums shrink-0 ml-2 ${
                        email.is_unread ? "font-bold text-foreground" : "text-muted-foreground"
                      }`}
                    >
                      {formatTimestamp(email.internal_date)}
                    </span>
                  </div>

                  {/* Bottom Line: Subject + Preview Snippet */}
                  <div className="flex items-center gap-2 overflow-hidden text-xs">
                    <span
                      className={`truncate ${
                        email.is_unread
                          ? "font-semibold text-foreground"
                          : "font-normal text-muted-foreground"
                      }`}
                    >
                      {email.subject || "(No Subject)"}
                    </span>
                    <span className="text-muted-foreground/60 truncate hidden sm:inline text-[11px]">
                      — {intel?.intent || email.snippet}
                    </span>
                  </div>
                </div>

                {/* Right Hover Actions Dock */}
                <div className="shrink-0 flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                  {onToggleStar && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onToggleStar(email);
                      }}
                      className="p-1 rounded-lg text-muted-foreground hover:text-amber-500 hover:bg-muted transition-colors"
                      title={email.is_starred ? "Remove star" : "Star message"}
                    >
                      <Star
                        className={`w-3.5 h-3.5 ${
                          email.is_starred ? "text-amber-500 fill-current" : ""
                        }`}
                      />
                    </button>
                  )}

                  {onToggleRead && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onToggleRead(email);
                      }}
                      className="p-1 rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
                      title={email.is_unread ? "Mark as read" : "Mark as unread"}
                    >
                      {email.is_unread ? (
                        <MailOpen className="w-3.5 h-3.5" />
                      ) : (
                        <Mail className="w-3.5 h-3.5" />
                      )}
                    </button>
                  )}

                  {onQuickReply && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onQuickReply(email);
                      }}
                      className="p-1 rounded-lg text-muted-foreground hover:text-primary hover:bg-primary/10 transition-colors"
                      title="Quick reply"
                    >
                      <Reply className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
