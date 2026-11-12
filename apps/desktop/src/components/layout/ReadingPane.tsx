import React from "react";
import {
  Star,
  Sparkles,
  AlertTriangle,
  MessageSquareReply,
  CheckCircle2,
  ShieldAlert,
  Clock,
  Layers,
  Paperclip,
  Archive,
  Trash2,
  Mail,
  MailOpen,
  Send,
  Download,
} from "lucide-react";
import { EmailItem } from "../../types";
import { SafeHtmlViewer } from "../ui/SafeHtmlViewer";

interface ReadingPaneProps {
  email: EmailItem | null;
  onAskAssistantAboutEmail?: (email: EmailItem) => void;
  onToggleStar?: (email: EmailItem) => void;
  onToggleRead?: (email: EmailItem) => void;
  onArchive?: (email: EmailItem) => void;
  onTrash?: (email: EmailItem) => void;
  onReplyWithDraft?: (email: EmailItem, draftText: string) => void;
}

export const ReadingPane: React.FC<ReadingPaneProps> = ({
  email,
  onAskAssistantAboutEmail,
  onToggleStar,
  onToggleRead,
  onArchive,
  onTrash,
  onReplyWithDraft,
}) => {
  if (!email) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center p-8 text-center text-[#747775] dark:text-slate-400 select-none bg-white dark:bg-[#0F1422]">
        <div className="w-16 h-16 rounded-2xl bg-[#F2F4F7] dark:bg-slate-800 flex items-center justify-center mb-3 text-2xl border border-[#E0E2EC] dark:border-slate-700">
          ✉️
        </div>
        <p className="text-sm font-bold text-[#1F1F1F] dark:text-slate-100">Select an email to view conversation</p>
        <p className="text-xs text-[#747775] dark:text-slate-400 mt-1 max-w-sm">
          Unified across your connected accounts with smart categorization and quick action detection.
        </p>
      </div>
    );
  }

  const intel = email.classification;
  const bodyContent = email.body_text || email.snippet || "Message text is unavailable.";

  return (
    <div className="flex-1 flex flex-col h-full bg-white dark:bg-[#0F1422] text-[#1F1F1F] dark:text-slate-100 overflow-y-auto">
      {/* Top Smart Summary & Highlights Card */}
      {intel && (
        <div className="m-6 mb-2 p-4 rounded-2xl bg-gradient-to-br from-[#F8FAFD] to-[#EDF2FA] dark:from-slate-900/90 dark:to-slate-850 border border-[#D3E3FD] dark:border-slate-750 shadow-xs">
          <div className="flex items-center justify-between gap-3 border-b border-[#D3E3FD]/60 dark:border-slate-750 pb-2.5 mb-3">
            <div className="flex items-center gap-2">
              <img src="/zeny-icon.png" alt="Zeny" className="w-5 h-5 object-contain" />
              <span className="text-xs font-bold text-[#1F1F1F] dark:text-slate-100">Smart Summary &amp; Highlights</span>
              <span className="text-[10px] px-2 py-0.5 rounded-full bg-[#0B57D0] text-white font-semibold shadow-2xs">
                {intel.category_label} → {intel.subcategory_label}
              </span>
            </div>

            <div className="flex items-center gap-2 text-xs">
              <span className="text-[11px] font-bold text-[#137333] dark:text-emerald-400">
                {Math.round(intel.confidence * 100)}% Match
              </span>
            </div>
          </div>

          {/* Intent & Action Callouts */}
          <div className="space-y-2 text-xs">
            <div className="flex items-start gap-2 text-[#1F1F1F] dark:text-slate-200">
              <span className="font-semibold text-[#444746] dark:text-slate-400 shrink-0">Main Topic:</span>
              <span className="font-medium">{intel.intent}</span>
            </div>

            {/* Badges Bar */}
            <div className="flex flex-wrap items-center gap-2 pt-1">
              {intel.is_urgent && (
                <span className="inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded-md font-bold bg-[#FCE8E6] dark:bg-red-950/80 text-[#B3261E] dark:text-red-300">
                  <AlertTriangle className="w-3.5 h-3.5" />
                  <span>IMPORTANT PRIORITY</span>
                </span>
              )}

              {intel.needs_reply_soon && (
                <span className="inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded-md font-bold bg-[#F3E8FD] dark:bg-purple-950/80 text-[#6E2594] dark:text-purple-300">
                  <MessageSquareReply className="w-3.5 h-3.5" />
                  <span>REPLY NEEDED SOON</span>
                </span>
              )}

              {intel.is_action_required && !intel.is_urgent && (
                <span className="inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded-md font-bold bg-[#FEF7E0] dark:bg-amber-950/80 text-[#B06000] dark:text-amber-300">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>ACTION REQUIRED</span>
                </span>
              )}

              {intel.deadline && (
                <span className="inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded-md font-bold bg-[#E8F0FE] dark:bg-blue-950/80 text-[#0B57D0] dark:text-blue-300 border border-blue-200 dark:border-blue-900">
                  <Clock className="w-3.5 h-3.5" />
                  <span>Deadline: {intel.deadline}</span>
                </span>
              )}

              <span className="text-[10px] px-2 py-0.5 rounded-md uppercase font-bold tracking-wider bg-white dark:bg-slate-800 border border-[#E0E2EC] dark:border-slate-700 text-[#444746] dark:text-slate-300">
                Priority: {intel.priority}
              </span>
            </div>

            {/* Executive AI Summary */}
            {email.summary && (
              <div className="p-3 rounded-xl bg-white dark:bg-slate-800/90 border border-[#D3E3FD] dark:border-slate-700 text-xs">
                <div className="font-bold text-[#0B57D0] dark:text-blue-400 mb-1 flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Executive Summary</span>
                </div>
                <div className="whitespace-pre-line text-[#1F1F1F] dark:text-slate-200 leading-relaxed font-sans">
                  {email.summary}
                </div>
              </div>
            )}

            {/* Key Quote */}
            {intel.evidence_quote && (
              <div className="p-2.5 rounded-xl bg-white dark:bg-slate-800/90 border border-[#E0E2EC] dark:border-slate-700 text-[11px] text-[#444746] dark:text-slate-300 italic">
                <span className="font-semibold not-italic text-[#1F1F1F] dark:text-slate-100">Key Evidence: </span>
                "{intel.evidence_quote}"
              </div>
            )}
          </div>
        </div>
      )}

      {/* Security Warning Banner */}
      {intel?.is_spam_or_suspicious && (
        <div className="mx-6 mb-2 p-3.5 rounded-xl bg-[#FCE8E6] dark:bg-red-950/60 border border-[#FAD2CF] dark:border-red-900/60 flex items-start gap-2.5 text-[#B3261E] dark:text-red-300 text-xs font-medium">
          <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
          <div>
            <div className="font-bold">Security Notice</div>
            <div className="text-[11px] mt-0.5">
              {intel.risk_warning || "Sender domain does not match claimed identity. Remote links and scripts are blocked."}
            </div>
          </div>
        </div>
      )}

      {/* Header & Metadata */}
      <div className="p-6 border-b border-[#E0E2EC] dark:border-slate-800 space-y-3">
        <div className="flex items-start justify-between gap-4">
          <h1 className="text-lg font-bold tracking-tight text-[#1F1F1F] dark:text-white leading-snug">
            {email.subject || "(No Subject)"}
          </h1>
          <div className="flex items-center gap-1.5 shrink-0">
            {onReplyWithDraft && (
              <button
                type="button"
                onClick={() => onReplyWithDraft(email, "")}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#0B57D0] hover:bg-[#0842A0] text-white text-xs font-semibold transition-colors shadow-2xs"
                title="Compose reply to this message"
              >
                <Send className="h-3.5 w-3.5" />
                <span>Reply</span>
              </button>
            )}
            {onAskAssistantAboutEmail && (
              <button
                type="button"
                onClick={() => onAskAssistantAboutEmail(email)}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#E8F0FE] dark:bg-blue-950/80 hover:bg-[#D3E3FD] dark:hover:bg-blue-900 text-[#0B57D0] dark:text-blue-300 text-xs font-semibold transition-colors border border-blue-200 dark:border-blue-900/50"
                title="Detect action items from this message"
              >
                <Sparkles className="h-3.5 w-3.5" />
                <span>Create To-Do</span>
              </button>
            )}
            {onToggleRead && (
              <button
                type="button"
                onClick={() => onToggleRead(email)}
                className="p-1.5 text-[#747775] dark:text-slate-400 hover:text-[#1F1F1F] dark:hover:text-slate-200 rounded-xl hover:bg-black/5 dark:hover:bg-white/5 transition-colors"
                title={email.is_unread ? "Mark as Read" : "Mark as Unread"}
              >
                {email.is_unread ? <MailOpen className="h-4 w-4" /> : <Mail className="h-4 w-4" />}
              </button>
            )}
            {onArchive && (
              <button
                type="button"
                onClick={() => onArchive(email)}
                className="p-1.5 text-[#747775] dark:text-slate-400 hover:text-[#1F1F1F] dark:hover:text-slate-200 rounded-xl hover:bg-black/5 dark:hover:bg-white/5 transition-colors"
                title="Archive (remove from Inbox)"
              >
                <Archive className="h-4 w-4" />
              </button>
            )}
            {onTrash && (
              <button
                type="button"
                onClick={() => onTrash(email)}
                className="p-1.5 text-[#747775] dark:text-slate-400 hover:text-[#D93025] rounded-xl hover:bg-black/5 dark:hover:bg-white/5 transition-colors"
                title="Move to Trash"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            )}
            {onToggleStar && (
              <button
                type="button"
                onClick={() => onToggleStar(email)}
                className="p-1.5 text-[#747775] dark:text-slate-400 hover:text-[#F29900] rounded-xl hover:bg-black/5 dark:hover:bg-white/5 transition-colors"
                title={email.is_starred ? "Remove Star" : "Add Star"}
              >
                <Star className={`h-4 w-4 ${email.is_starred ? "fill-[#F29900] text-[#F29900]" : ""}`} />
              </button>
            )}
          </div>
        </div>

        {/* Suggested Quick Replies */}
        {email.suggested_replies && email.suggested_replies.length > 0 && (
          <div className="pt-2 border-t border-[#E0E2EC]/60 dark:border-slate-800 flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-semibold text-[#444746] dark:text-slate-400 flex items-center gap-1">
              <Sparkles className="w-3 h-3 text-[#9333EA]" /> Suggested Replies:
            </span>
            {email.suggested_replies.map((reply, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => onReplyWithDraft?.(email, reply)}
                className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#F3E8FD] dark:bg-purple-950/70 hover:bg-[#E9D5FF] dark:hover:bg-purple-900 text-[#7E22CE] dark:text-purple-300 text-xs font-medium transition-colors border border-purple-200 dark:border-purple-800/60"
              >
                <Send className="w-2.5 h-2.5" />
                <span>{reply}</span>
              </button>
            ))}
          </div>
        )}

        {/* Sender & Receiver Info */}
        <div className="flex flex-wrap items-center justify-between text-xs text-[#747775] dark:text-slate-400 gap-2">
          <div className="flex items-center gap-2">
            <span className="font-bold text-[#1F1F1F] dark:text-slate-100 text-sm">{email.from_name || email.from_address}</span>
            <span>&lt;{email.from_address}&gt;</span>
          </div>

          <div className="flex items-center gap-3">
            {email.account_email && (
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#F2F4F7] dark:bg-slate-800 text-[11px] text-[#444746] dark:text-slate-300 font-medium">
                <Layers className="w-3 h-3 text-[#0B57D0] dark:text-blue-400" />
                <span>To: {email.account_email}</span>
              </span>
            )}
            <time dateTime={email.internal_date}>
              {new Date(email.internal_date).toLocaleString()}
            </time>
          </div>
        </div>

        {email.recipients && email.recipients.length > 0 && (
          <div className="flex flex-wrap gap-x-5 gap-y-1 text-[11px] text-[#5F6368] dark:text-slate-400" aria-label="Message recipients">
            {(["to", "cc", "bcc"] as const).map((kind) => {
              const recipients = email.recipients!.filter((recipient) => recipient.type.toLowerCase() === kind);
              if (recipients.length === 0) return null;
              return (
                <div key={kind}>
                  <span className="font-semibold uppercase">{kind}: </span>
                  {recipients.map((recipient) => recipient.name
                    ? `${recipient.name} <${recipient.address}>`
                    : recipient.address).join(", ")}
                </div>
              );
            })}
          </div>
        )}

        {email.attachments && email.attachments.length > 0 && (
          <section className="border-t border-[#E0E2EC] dark:border-slate-800 pt-3" aria-label="Attachment metadata">
            <h2 className="mb-2 text-xs font-semibold text-[#444746] dark:text-slate-300 flex items-center gap-1.5">
              <Paperclip className="w-3.5 h-3.5" />
              <span>Attachments ({email.attachments.length})</span>
            </h2>
            <ul className="flex flex-wrap gap-2">
              {email.attachments.map((attachment) => (
                <li
                  key={attachment.id}
                  className="max-w-full rounded-xl border border-[#E0E2EC] dark:border-slate-700 bg-[#F8FAFD] dark:bg-slate-800/80 px-3 py-2 text-xs flex items-center justify-between gap-4"
                >
                  <div>
                    <div className="truncate font-semibold text-[#1F1F1F] dark:text-slate-100">{attachment.filename || "Unnamed attachment"}</div>
                    <div className="text-[10px] text-[#747775] dark:text-slate-400">
                      {attachment.mime_type || "Unknown type"} · {Math.max(0, attachment.size_bytes).toLocaleString()} bytes
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      const url = `/api/v1/emails/${encodeURIComponent(email.id)}/attachments/${encodeURIComponent(attachment.id)}/download?account_id=${encodeURIComponent(email.account_id)}`;
                      window.open(url, "_blank");
                    }}
                    className="flex items-center gap-1 px-2 py-1 rounded-lg bg-white dark:bg-slate-700 hover:bg-[#E8F0FE] dark:hover:bg-blue-950 text-[#0B57D0] dark:text-blue-300 font-semibold text-[11px] border border-[#E0E2EC] dark:border-slate-600 transition-colors shadow-2xs"
                    title={`Download ${attachment.filename}`}
                  >
                    <Download className="w-3 h-3" />
                    <span>Download</span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>

      {/* Message Body */}
      <div className="p-6 flex-1 text-sm text-[#1F1F1F] dark:text-slate-100 leading-relaxed">
        <SafeHtmlViewer
          htmlContent={email.body_html_sanitized}
          plainText={bodyContent}
          defaultMode={email.body_html_sanitized ? "formatted" : "plain"}
        />
      </div>
    </div>
  );
};
