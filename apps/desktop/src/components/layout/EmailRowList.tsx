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
      <div className="flex-1 overflow-y-auto bg-white dark:bg-[#0F1422] p-6 space-y-4">
        {[1, 2, 3, 4, 5, 6].map((i) => (
          <div key={i} className="flex items-center gap-4 animate-pulse">
            <div className="w-4 h-4 bg-[#E0E2EC] dark:bg-slate-800 rounded" />
            <div className="w-4 h-4 bg-[#E0E2EC] dark:bg-slate-800 rounded" />
            <div className="w-36 h-4 bg-[#E0E2EC] dark:bg-slate-800 rounded" />
            <div className="flex-1 h-4 bg-[#F2F4F7] dark:bg-slate-800/60 rounded" />
            <div className="w-16 h-4 bg-[#E0E2EC] dark:bg-slate-800 rounded" />
          </div>
        ))}
      </div>
    );
  }

  if (emails.length === 0) {
    if (!hasAccount) {
      return (
        <div className="flex-1 flex flex-col items-center justify-center p-8 bg-white dark:bg-[#0F1422] text-center select-none">
          <div className="w-16 h-16 rounded-2xl bg-[#E8F0FE] dark:bg-blue-950/80 flex items-center justify-center text-[#0B57D0] dark:text-blue-400 mb-4 shadow-xs border border-blue-100 dark:border-blue-900/40">
            <Mail className="w-8 h-8" />
          </div>
          <h3 className="text-lg font-bold text-[#1F1F1F] dark:text-slate-100">No Google account connected</h3>
          <p className="text-sm text-[#444746] dark:text-slate-400 max-w-md mt-1 mb-6 leading-relaxed">
            Connect your Gmail account to start viewing your unified messages, summaries, and action items.
          </p>
          <button
            type="button"
            onClick={onOpenConnectAccount}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#0B57D0] hover:bg-[#0842A0] text-white text-sm font-semibold transition-all shadow-xs"
          >
            <Plus className="w-4 h-4" />
            <span>Connect Google Account</span>
          </button>
          <div className="flex items-center gap-1.5 mt-6 text-xs text-[#747775] dark:text-slate-400">
            <ShieldCheck className="w-3.5 h-3.5 text-[#137333] dark:text-emerald-400" />
            <span>Your credentials and emails stay private on your computer</span>
          </div>
        </div>
      );
    }

    return (
      <div className="flex-1 flex flex-col items-center justify-center p-8 bg-white dark:bg-[#0F1422] text-center select-none">
        <div className="w-16 h-16 rounded-2xl bg-[#F2F4F7] dark:bg-slate-800 flex items-center justify-center text-[#444746] dark:text-slate-400 mb-4 border border-[#E0E2EC] dark:border-slate-700">
          <Inbox className="w-8 h-8" />
        </div>
        <h3 className="text-lg font-bold text-[#1F1F1F] dark:text-slate-100">No messages in this view</h3>
        <p className="text-sm text-[#444746] dark:text-slate-400 max-w-sm mt-1 mb-6">
          There are no messages matching this category or filter right now.
        </p>
        {onRefresh && (
          <button
            type="button"
            onClick={onRefresh}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-[#747775] dark:border-slate-600 hover:bg-black/5 dark:hover:bg-white/5 text-[#1F1F1F] dark:text-slate-100 text-xs font-semibold transition-colors"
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
      className="flex-1 overflow-y-auto bg-white dark:bg-[#0F1422] select-none relative focus:outline-hidden"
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
              className={`flex items-center px-4 py-3 cursor-pointer text-sm transition-colors border-b border-[#F2F4F7] dark:border-slate-800/60 focus:outline-hidden focus:ring-2 focus:ring-[#0B57D0] focus:ring-inset ${
                isSelected
                  ? "bg-[#EAF1FB] dark:bg-blue-950/50"
                  : email.is_unread
                  ? "bg-white dark:bg-[#0F1422] hover:bg-slate-50/80 dark:hover:bg-slate-800/40 hover:shadow-2xs"
                  : "bg-[#F8FAFD]/60 dark:bg-[#0B0F19]/40 hover:bg-[#F2F6FC] dark:hover:bg-slate-800/30"
              }`}
            >
              {/* Star state */}
              <div className="w-7 shrink-0 mr-3 flex justify-center" aria-label={email.is_starred ? "Starred" : undefined}>
                {email.is_starred && <Star className="w-4 h-4 text-[#F29900] fill-current" />}
              </div>

              {/* Account Dot & Email Pill */}
              {email.account_email && (
                <div
                  className="hidden md:flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-[#F2F4F7] dark:bg-slate-800 text-[10px] text-[#444746] dark:text-slate-300 mr-3 shrink-0 max-w-[120px]"
                  title={`Received by: ${email.account_email}`}
                >
                  <span
                    className="w-2 h-2 rounded-full shrink-0"
                    style={{ backgroundColor: email.account_color || "#0B57D0" }}
                  />
                  <span className="truncate">{email.account_email.split("@")[0]}</span>
                </div>
              )}

              {/* Sender Column */}
              <div className="w-44 shrink-0 truncate mr-3">
                <span
                  className={`text-xs ${
                    email.is_unread
                      ? "font-bold text-[#1F1F1F] dark:text-white"
                      : "font-normal text-[#444746] dark:text-slate-300"
                  }`}
                >
                  {email.from_name || email.from_address}
                </span>
              </div>

              {/* Middle Col: Badges + Subject + Summary / Snippet */}
              <div className="flex-1 flex items-center gap-2 overflow-hidden mr-4">
                {/* Category Badge */}
                {intel && (
                  <span className="hidden sm:inline-flex items-center text-[10px] px-2 py-0.5 rounded-md font-semibold bg-[#E8F0FE] dark:bg-blue-950/70 text-[#0B57D0] dark:text-blue-300 shrink-0 border border-[#D3E3FD] dark:border-blue-900/60">
                    {intel.subcategory_label || intel.category_label}
                  </span>
                )}

                {/* Priority / Action Badges */}
                {intel?.is_urgent && (
                  <span className="inline-flex items-center gap-1 text-[10px] px-1.5 py-0.5 rounded-md font-bold bg-[#FCE8E6] dark:bg-red-950/70 text-[#B3261E] dark:text-red-300 shrink-0">
                    <AlertTriangle className="w-3 h-3" />
                    <span>IMPORTANT</span>
                  </span>
                )}

                {intel?.needs_reply_soon && (
                  <span className="inline-flex items-center gap-1 text-[10px] px-1.5 py-0.5 rounded-md font-bold bg-[#F3E8FD] dark:bg-purple-950/70 text-[#6E2594] dark:text-purple-300 shrink-0">
                    <MessageSquareReply className="w-3 h-3" />
                    <span>NEEDS REPLY</span>
                  </span>
                )}

                {intel?.is_action_required && !intel.is_urgent && (
                  <span className="hidden lg:inline-flex items-center gap-1 text-[10px] px-1.5 py-0.5 rounded-md font-bold bg-[#FEF7E0] dark:bg-amber-950/70 text-[#B06000] dark:text-amber-300 shrink-0">
                    <CheckCircle2 className="w-3 h-3" />
                    <span>TO-DO</span>
                  </span>
                )}

                {intel?.is_spam_or_suspicious && (
                  <span className="inline-flex items-center gap-1 text-[10px] px-1.5 py-0.5 rounded-md font-bold bg-[#F1F3F4] dark:bg-slate-800 text-[#444746] dark:text-slate-300 shrink-0">
                    <ShieldAlert className="w-3 h-3" />
                    <span>FILTERED</span>
                  </span>
                )}

                {/* Subject & Summary Line */}
                <div className="truncate flex items-center gap-1.5 flex-1">
                  <span
                    className={`text-xs ${
                      email.is_unread
                        ? "font-bold text-[#1F1F1F] dark:text-white"
                        : "font-normal text-[#1F1F1F] dark:text-slate-200"
                    }`}
                  >
                    {email.subject || "(No Subject)"}
                  </span>
                  <span className="text-xs text-[#747775] dark:text-slate-400 truncate">
                    — {intel?.intent || email.snippet}
                  </span>
                </div>
              </div>

              {/* Right Col: Date */}
              <div className="shrink-0 text-right min-w-[90px] flex items-center justify-end">
                <span
                  className={`text-xs ${
                    email.is_unread
                      ? "font-bold text-[#1F1F1F] dark:text-slate-200"
                      : "text-[#747775] dark:text-slate-400"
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
