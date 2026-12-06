import React, { useState, useEffect, useCallback } from "react";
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
  Calendar,
  ChevronDown,
  ChevronUp,
  Forward,
} from "lucide-react";
import { EmailItem, ThreadResponse, ThreadMessageItem } from "../../types";
import { SafeHtmlViewer } from "../ui/SafeHtmlViewer";
import { downloadAttachmentFile, secureFetch } from "../../services/apiClient";
import { ReadingPaneSkeleton } from "../ui/Skeletons";

const parseUtcDate = (dateStr?: string) => {
  if (!dateStr) return new Date();
  let s = dateStr.trim();
  if (!s.endsWith("Z") && !s.match(/[+-]\d{2}:?\d{2}$/)) {
    s += "Z";
  }
  const d = new Date(s);
  return isNaN(d.getTime()) ? new Date(dateStr) : d;
};

interface LiveRenderState {
  htmlContent: string;
  imagesLoaded: number;
  loading: boolean;
}

interface ReadingPaneProps {
  email: EmailItem | null;
  onAskAssistantAboutEmail?: (email: EmailItem) => void;
  onToggleStar?: (email: EmailItem) => void;
  onToggleRead?: (email: EmailItem) => void;
  onArchive?: (email: EmailItem) => void;
  onTrash?: (email: EmailItem) => void;
  onReplyWithDraft?: (email: EmailItem, draftText: string) => void;
  onForwardEmail?: (email: EmailItem) => void;
}

export const ReadingPane: React.FC<ReadingPaneProps> = ({
  email,
  onAskAssistantAboutEmail,
  onToggleStar,
  onToggleRead,
  onArchive,
  onTrash,
  onReplyWithDraft,
  onForwardEmail,
}) => {
  const [threadMessages, setThreadMessages] = useState<ThreadMessageItem[]>([]);
  const [expandedMap, setExpandedMap] = useState<Record<string, boolean>>({});
  const [isLoadingThread, setIsLoadingThread] = useState(false);
  const [isGeneratingDraft, setIsGeneratingDraft] = useState(false);
  const [isCalendarLoading, setIsCalendarLoading] = useState(false);
  const [isSummaryExpanded, setIsSummaryExpanded] = useState(false);
  // Ephemeral in-memory map of live-rendered email HTML (never persisted to disk or localStorage).
  const [liveRenderMap, setLiveRenderMap] = useState<Record<string, LiveRenderState>>({});

  const fetchLiveRender = useCallback(async (messageId: string, accountId: string) => {
    setLiveRenderMap((prev) => {
      if (prev[messageId]?.loading || prev[messageId]?.htmlContent) return prev;
      return {
        ...prev,
        [messageId]: { htmlContent: "", imagesLoaded: 0, loading: true },
      };
    });

    try {
      const res = await secureFetch<{
        email_id: string;
        html_content: string;
        images_loaded: number;
        images_total: number;
        source: string;
      }>(`/emails/${encodeURIComponent(messageId)}/live-render?account_id=${encodeURIComponent(accountId)}`);

      if (res.ok && res.data) {
        setLiveRenderMap((prev) => ({
          ...prev,
          [messageId]: {
            htmlContent: res.data!.html_content,
            imagesLoaded: res.data!.images_loaded || 0,
            loading: false,
          },
        }));
      } else {
        setLiveRenderMap((prev) => ({
          ...prev,
          [messageId]: { htmlContent: "", imagesLoaded: 0, loading: false },
        }));
      }
    } catch {
      setLiveRenderMap((prev) => ({
        ...prev,
        [messageId]: { htmlContent: "", imagesLoaded: 0, loading: false },
      }));
    }
  }, []);

  const handleAddToCalendar = async () => {
    if (!email?.account_id || !email?.id) return;
    setIsCalendarLoading(true);
    try {
      const res = await secureFetch<{
        title: string;
        google_calendar_url: string;
        ics_download_url: string;
      }>(`/accounts/${encodeURIComponent(email.account_id)}/emails/${encodeURIComponent(email.id)}/calendar-event`);
      if (res.ok && res.data?.google_calendar_url) {
        window.open(res.data.google_calendar_url, "_blank", "noopener,noreferrer");
      }
    } catch {
      // Graceful error fallback
    } finally {
      setIsCalendarLoading(false);
    }
  };

  useEffect(() => {
    setLiveRenderMap({});
    setIsSummaryExpanded(false);
    if (email?.id && email?.account_id) {
      void fetchLiveRender(email.id, email.account_id);
    }
  }, [email?.id, email?.account_id, fetchLiveRender]);

  useEffect(() => {
    if (!email?.thread_id || !email?.account_id) {
      setThreadMessages([]);
      setExpandedMap({});
      return;
    }

    let isMounted = true;
    setIsLoadingThread(true);

    const fetchThread = async () => {
      try {
        const res = await secureFetch<ThreadResponse>(
          `/threads/${encodeURIComponent(email.thread_id)}?account_id=${encodeURIComponent(email.account_id)}`
        );
        if (isMounted && res.ok && res.data && Array.isArray(res.data.messages)) {
          const msgs = res.data.messages;
          setThreadMessages(msgs);
          const initial: Record<string, boolean> = {};
          msgs.forEach((m, idx) => {
            if (m.id === email.id || idx === msgs.length - 1) {
              initial[m.id] = true;
              void fetchLiveRender(m.id, m.gmail_account_id || email.account_id);
            }
          });
          setExpandedMap(initial);
        }
      } catch {
        // Fallback to single-message view
      } finally {
        if (isMounted) setIsLoadingThread(false);
      }
    };

    void fetchThread();
    return () => {
      isMounted = false;
    };
  }, [email?.id, email?.thread_id, email?.account_id, fetchLiveRender]);

  if (!email) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center p-8 text-center text-muted-foreground select-none bg-background animate-kinetic-fade">
        <div className="w-14 h-14 rounded-2xl bg-muted/60 flex items-center justify-center mb-3 text-2xl border border-border">
          ✉️
        </div>
        <p className="text-sm font-bold text-foreground">Select an email to view conversation</p>
        <p className="text-xs text-muted-foreground mt-1 max-w-xs">
          Unified across your connected accounts with smart categorization and quick action detection.
        </p>
      </div>
    );
  }

  if (isLoadingThread && threadMessages.length === 0 && !email.body_text && !email.body_html_sanitized) {
    return <ReadingPaneSkeleton />;
  }

  const intel = email.classification;
  const isMultiMessageThread = threadMessages.length > 1;

  const toggleExpand = (msg: ThreadMessageItem) => {
    const nextExpanded = !expandedMap[msg.id];
    setExpandedMap((prev) => ({ ...prev, [msg.id]: nextExpanded }));
    if (nextExpanded) {
      void fetchLiveRender(msg.id, msg.gmail_account_id || email.account_id);
    }
  };

  const handleToggleAll = (expandAll: boolean) => {
    const nextMap: Record<string, boolean> = {};
    threadMessages.forEach((m) => {
      nextMap[m.id] = expandAll;
      if (expandAll) {
        void fetchLiveRender(m.id, m.gmail_account_id || email.account_id);
      }
    });
    setExpandedMap(nextMap);
  };

  const allExpanded = threadMessages.length > 0 && threadMessages.every((m) => expandedMap[m.id]);

  return (
    <div className="flex-1 flex flex-col h-full bg-background text-foreground overflow-y-auto">
      {/* 1. Email-First Header & Action Toolbar */}
      <div className="px-6 pt-5 pb-4 border-b border-border bg-card/50 space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1.5 min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-1.5">
              {intel && (
                <span className="text-[10px] px-2 py-0.5 rounded-full font-semibold bg-primary/10 text-primary border border-primary/20">
                  {intel.category_label} · {intel.subcategory_label}
                </span>
              )}
              {intel?.is_urgent ? (
                <span className="inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded-full font-semibold bg-red-500/10 text-red-600 dark:text-red-400 border border-red-500/20">
                  <AlertTriangle className="w-3 h-3" />
                  <span>Urgent</span>
                </span>
              ) : intel?.needs_reply_soon ? (
                <span className="inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded-full font-semibold bg-blue-500/10 text-blue-600 dark:text-blue-400 border border-blue-500/20">
                  <MessageSquareReply className="w-3 h-3" />
                  <span>Reply needed</span>
                </span>
              ) : intel?.is_action_required ? (
                <span className="inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded-full font-semibold bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20">
                  <CheckCircle2 className="w-3 h-3" />
                  <span>Action item</span>
                </span>
              ) : null}
              {intel?.deadline && (
                <span className="inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded-full font-semibold bg-primary/10 text-primary border border-primary/20">
                  <Clock className="w-3 h-3" />
                  <span>Due: {intel.deadline}</span>
                </span>
              )}
            </div>

            <h1 className="text-xl font-bold tracking-tight text-foreground leading-snug break-words">
              {email.subject || "(No Subject)"}
            </h1>

            {isLoadingThread ? (
              <p className="text-xs text-muted-foreground">Loading conversation…</p>
            ) : isMultiMessageThread ? (
              <div className="flex items-center gap-2 text-xs">
                <span className="font-medium text-muted-foreground">
                  {threadMessages.length} messages in conversation
                </span>
                <button
                  type="button"
                  onClick={() => handleToggleAll(!allExpanded)}
                  className="text-xs text-primary font-semibold hover:underline cursor-pointer"
                >
                  {allExpanded ? "Collapse all" : "Expand all"}
                </button>
              </div>
            ) : null}
          </div>

          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
            {onReplyWithDraft && (
              <button
                type="button"
                onClick={() => onReplyWithDraft(email, "")}
                className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-primary hover:bg-primary/90 text-primary-foreground text-xs font-bold transition-all shadow-2xs active:scale-95 cursor-pointer"
                title="Compose reply to this message"
                aria-label="Reply to message"
              >
                <Send className="h-3.5 w-3.5" />
                <span>Reply</span>
              </button>
            )}
            {onForwardEmail && (
              <button
                type="button"
                onClick={() => onForwardEmail(email)}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-muted hover:bg-muted/80 text-foreground text-xs font-semibold border border-border transition-all active:scale-95 cursor-pointer"
                title="Forward this message"
                aria-label="Forward message"
              >
                <Forward className="h-3.5 w-3.5" />
                <span>Forward</span>
              </button>
            )}
            <button
              type="button"
              onClick={handleAddToCalendar}
              disabled={isCalendarLoading}
              className="p-2 text-muted-foreground hover:text-foreground rounded-xl hover:bg-muted active:scale-95 transition-all cursor-pointer"
              title="Add commitment to Google Calendar / iCal"
              aria-label="Add to Calendar"
            >
              <Calendar className={`h-4 w-4 ${isCalendarLoading ? "animate-spin" : ""}`} />
            </button>
            {onAskAssistantAboutEmail && (
              <button
                type="button"
                onClick={() => onAskAssistantAboutEmail(email)}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-primary/10 hover:bg-primary/20 text-primary text-xs font-semibold transition-all border border-primary/20 active:scale-95 cursor-pointer"
                title="Detect action items from this message"
                aria-label="Create To-Do from email"
              >
                <Sparkles className="h-3.5 w-3.5" />
                <span>Create To-Do</span>
              </button>
            )}
            {onToggleRead && (
              <button
                type="button"
                onClick={() => onToggleRead(email)}
                className="p-2 text-muted-foreground hover:text-foreground rounded-xl hover:bg-muted active:scale-95 transition-all cursor-pointer"
                title={email.is_unread ? "Mark as Read" : "Mark as Unread"}
                aria-label={email.is_unread ? "Mark as Read" : "Mark as Unread"}
              >
                {email.is_unread ? <MailOpen className="h-4 w-4" /> : <Mail className="h-4 w-4" />}
              </button>
            )}
            {onArchive && (
              <button
                type="button"
                onClick={() => onArchive(email)}
                className="p-2 text-muted-foreground hover:text-foreground rounded-xl hover:bg-muted active:scale-95 transition-all cursor-pointer"
                title="Archive (remove from Inbox)"
                aria-label="Archive message"
              >
                <Archive className="h-4 w-4" />
              </button>
            )}
            {onTrash && (
              <button
                type="button"
                onClick={() => onTrash(email)}
                className="p-2 text-muted-foreground hover:text-red-500 rounded-xl hover:bg-red-500/10 active:scale-95 transition-all cursor-pointer"
                title="Move to Trash"
                aria-label="Move to Trash"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            )}
            {onToggleStar && (
              <button
                type="button"
                onClick={() => onToggleStar(email)}
                className="p-2 text-muted-foreground hover:text-amber-500 rounded-xl hover:bg-muted active:scale-95 transition-all cursor-pointer"
                title={email.is_starred ? "Remove Star" : "Add Star"}
                aria-label={email.is_starred ? "Remove Star" : "Add Star"}
              >
                <Star className={`h-4 w-4 ${email.is_starred ? "fill-amber-500 text-amber-500" : ""}`} />
              </button>
            )}
          </div>
        </div>

        {/* Security Warning Banner */}
        {intel?.is_spam_or_suspicious && (
          <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/20 flex items-start gap-2.5 text-red-600 dark:text-red-400 text-xs font-medium">
            <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
            <div>
              <div className="font-bold">Security Notice</div>
              <div className="text-[11px] mt-0.5">
                {intel.risk_warning || "Sender domain does not match claimed identity."}
              </div>
            </div>
          </div>
        )}

        {/* 2. Compact AI Summary Strip (non-intrusive, keeps email body above the fold) */}
        {(email.summary || (email.suggested_replies && email.suggested_replies.length > 0)) && (
          <div className="rounded-xl bg-primary/5 border border-primary/15 px-3.5 py-2.5 space-y-2">
            {email.summary && (
              <div className="flex items-start justify-between gap-3">
                <div className="space-y-0.5 min-w-0 flex-1">
                  <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-primary">
                    <Sparkles className="w-3 h-3" />
                    <span>Message summary</span>
                  </div>
                  <p className="text-xs text-foreground/90 leading-relaxed whitespace-pre-line">
                    {email.summary}
                  </p>
                </div>
                {intel && (intel.intent || intel.evidence_quote) && (
                  <button
                    type="button"
                    onClick={() => setIsSummaryExpanded(!isSummaryExpanded)}
                    className="text-[11px] font-semibold text-primary hover:underline shrink-0 cursor-pointer"
                  >
                    {isSummaryExpanded ? "Less" : "Details"}
                  </button>
                )}
              </div>
            )}

            {isSummaryExpanded && intel && (
              <div className="pt-1.5 border-t border-primary/15 space-y-1 text-[11px] text-muted-foreground">
                {intel.intent && (
                  <div>
                    <span className="font-semibold text-foreground">Intent: </span>
                    <span>{intel.intent}</span>
                  </div>
                )}
                {intel.evidence_quote && (
                  <div className="italic">"{intel.evidence_quote}"</div>
                )}
              </div>
            )}

            {email.suggested_replies && email.suggested_replies.length > 0 && (
              <div className="pt-1.5 border-t border-primary/15 flex flex-wrap items-center gap-1.5">
                <span className="text-[10px] font-semibold text-muted-foreground mr-1">Quick reply:</span>
                {email.suggested_replies.map((reply, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => onReplyWithDraft?.(email, reply)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-background/90 hover:bg-primary/15 text-primary text-[11px] font-medium transition-colors border border-primary/20 cursor-pointer"
                  >
                    <Send className="w-2.5 h-2.5" />
                    <span>{reply}</span>
                  </button>
                ))}
                <button
                  type="button"
                  disabled={isGeneratingDraft}
                  onClick={async () => {
                    setIsGeneratingDraft(true);
                    try {
                      const res = await secureFetch<{ suggested_body: string }>("/compose/ai-draft", {
                        method: "POST",
                        body: JSON.stringify({
                          intent_prompt: "Acknowledge receipt, confirm agreement, and note that I am on it.",
                          tone: "professional",
                          account_id: email.account_id,
                          context_email_id: email.id,
                        }),
                      });
                      if (res.ok && res.data?.suggested_body) {
                        onReplyWithDraft?.(email, res.data.suggested_body);
                      }
                    } catch {
                      onReplyWithDraft?.(email, "Thank you. Confirmed and proceeding as discussed.");
                    } finally {
                      setIsGeneratingDraft(false);
                    }
                  }}
                  className="px-2.5 py-1 rounded-full bg-primary/10 hover:bg-primary/20 text-primary text-[11px] font-medium border border-primary/20 cursor-pointer disabled:opacity-50"
                >
                  {isGeneratingDraft ? "Drafting…" : "+ Confirm & Proceed"}
                </button>
                <button
                  type="button"
                  disabled={isGeneratingDraft}
                  onClick={async () => {
                    setIsGeneratingDraft(true);
                    try {
                      const res = await secureFetch<{ suggested_body: string }>("/compose/ai-draft", {
                        method: "POST",
                        body: JSON.stringify({
                          intent_prompt: "Politely decline due to current scheduling constraints and express gratitude.",
                          tone: "formal",
                          account_id: email.account_id,
                          context_email_id: email.id,
                        }),
                      });
                      if (res.ok && res.data?.suggested_body) {
                        onReplyWithDraft?.(email, res.data.suggested_body);
                      }
                    } catch {
                      onReplyWithDraft?.(email, "Thank you for reaching out. Unfortunately, I will have to pass due to scheduling constraints.");
                    } finally {
                      setIsGeneratingDraft(false);
                    }
                  }}
                  className="px-2.5 py-1 rounded-full bg-red-500/10 hover:bg-red-500/20 text-red-600 dark:text-red-400 text-[11px] font-medium border border-red-500/20 cursor-pointer disabled:opacity-50"
                >
                  {isGeneratingDraft ? "Drafting…" : "+ Decline Politely"}
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* 3. Message Stream / Single Email View */}
      {isMultiMessageThread ? (
        <div className="p-6 space-y-4 flex-1">
          {threadMessages.map((msg, index) => {
            const isExpanded = Boolean(expandedMap[msg.id]);
            const msgBody = msg.body_text || msg.snippet || "Message text is unavailable.";
            const isLatest = index === threadMessages.length - 1;
            const liveState = liveRenderMap[msg.id];
            const effectiveHtml = liveState?.htmlContent || msg.body_html_sanitized;

            return (
              <div
                key={msg.id}
                className={`rounded-2xl border transition-all ${
                  isExpanded
                    ? "border-border bg-card/70 shadow-elevation-1"
                    : "border-border/60 bg-muted/30 hover:bg-muted/50 cursor-pointer"
                }`}
              >
                <div
                  onClick={() => toggleExpand(msg)}
                  className="p-4 flex items-center justify-between gap-3 select-none"
                >
                  <div className="flex items-center gap-3 overflow-hidden">
                    <div className="w-9 h-9 rounded-xl bg-primary/12 text-primary flex items-center justify-center font-bold text-xs shrink-0 border border-primary/20">
                      {(msg.from_name || msg.from_address || "U").charAt(0).toUpperCase()}
                    </div>
                    <div className="overflow-hidden">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-bold text-xs text-foreground truncate">
                          {msg.from_name || msg.from_address}
                        </span>
                        <span className="text-[11px] text-muted-foreground truncate">
                          &lt;{msg.from_address}&gt;
                        </span>
                        {isLatest && (
                          <span className="text-[9px] px-1.5 py-0.5 rounded-full bg-primary/10 text-primary font-bold uppercase">
                            Latest
                          </span>
                        )}
                      </div>
                      {!isExpanded && (
                        <p className="text-xs text-muted-foreground truncate mt-0.5 max-w-xl">
                          {msg.snippet || "Click to read message..."}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-3 shrink-0 text-xs text-muted-foreground">
                    <time dateTime={msg.internal_date}>{parseUtcDate(msg.internal_date).toLocaleString()}</time>
                    <button
                      type="button"
                      aria-label={isExpanded ? "Collapse message" : "Expand message"}
                      className="p-1 rounded-lg hover:bg-muted text-muted-foreground"
                    >
                      {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                {isExpanded && (
                  <div className="px-5 pb-5 pt-2 border-t border-border/80 space-y-4">
                    {msg.recipients && msg.recipients.length > 0 && (
                      <div className="flex flex-wrap gap-x-5 gap-y-1 text-[11px] text-muted-foreground">
                        {(["to", "cc", "bcc"] as const).map((kind) => {
                          const recipients = msg.recipients!.filter((r) => r.type.toLowerCase() === kind);
                          if (recipients.length === 0) return null;
                          return (
                            <div key={kind}>
                              <span className="font-semibold uppercase text-foreground">{kind}: </span>
                              {recipients.map((r) => (r.name ? `${r.name} <${r.address}>` : r.address)).join(", ")}
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {msg.attachments && msg.attachments.length > 0 && (
                      <section className="border-t border-border/70 pt-3" aria-label="Attachments">
                        <h3 className="mb-2 text-xs font-semibold text-foreground flex items-center gap-1.5">
                          <Paperclip className="w-3.5 h-3.5 text-muted-foreground" />
                          <span>Attachments ({msg.attachments.length})</span>
                        </h3>
                        <ul className="flex flex-wrap gap-2">
                          {msg.attachments.map((att) => (
                            <li
                              key={att.id}
                              className="max-w-full rounded-xl border border-border bg-card px-3 py-2 text-xs flex items-center justify-between gap-4 shadow-2xs"
                            >
                              <div>
                                <div className="flex items-center gap-1.5 truncate">
                                  <span className="font-semibold text-foreground truncate">{att.filename || "Attachment"}</span>
                                  {(att.is_cached || att.download_status === "downloaded") && (
                                    <span
                                      className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[9px] font-mono uppercase tracking-wider bg-emerald-500/10 text-emerald-500 border border-emerald-500/20"
                                      title="Cached locally for offline access"
                                    >
                                      <CheckCircle2 className="w-2.5 h-2.5" />
                                      <span>Offline</span>
                                    </span>
                                  )}
                                </div>
                                <div className="text-[10px] text-muted-foreground">
                                  {att.mime_type || "Unknown type"} · {Math.max(0, att.size_bytes).toLocaleString()} bytes
                                </div>
                              </div>
                              <button
                                type="button"
                                onClick={async () => {
                                  const downloadUrl = `/emails/${encodeURIComponent(msg.id)}/attachments/${encodeURIComponent(att.id)}/download?account_id=${encodeURIComponent(msg.gmail_account_id || email.account_id)}`;
                                  await downloadAttachmentFile(downloadUrl, att.filename || "attachment", att.mime_type);
                                }}
                                className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-primary/10 hover:bg-primary/20 text-primary font-semibold text-[11px] border border-primary/20 transition-all active:scale-95 cursor-pointer"
                              >
                                <Download className="w-3 h-3" />
                                <span>Download</span>
                              </button>
                            </li>
                          ))}
                        </ul>
                      </section>
                    )}

                    <SafeHtmlViewer
                      htmlContent={effectiveHtml}
                      plainText={msgBody}
                      defaultMode="formatted"
                      hideToolbar={true}
                      autoLoadRemoteImages={true}
                      isLoadingLiveView={Boolean(liveState?.loading)}
                      liveImagesLoaded={liveState?.imagesLoaded || 0}
                    />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      ) : (
        /* Single Message View */
        <>
          <div className="px-6 py-4 border-b border-border/70 space-y-3 bg-card/20">
            <div className="flex flex-wrap items-center justify-between text-xs text-muted-foreground gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-primary/12 text-primary flex items-center justify-center font-bold text-sm shrink-0 border border-primary/20">
                  {(email.from_name || email.from_address || "U").charAt(0).toUpperCase()}
                </div>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-bold text-foreground text-sm">{email.from_name || email.from_address}</span>
                    <span className="text-xs text-muted-foreground">&lt;{email.from_address}&gt;</span>
                  </div>
                  {email.recipients && email.recipients.length > 0 && (
                    <div className="flex flex-wrap gap-x-4 gap-y-0.5 text-[11px] text-muted-foreground mt-0.5" aria-label="Message recipients">
                      {(["to", "cc", "bcc"] as const).map((kind) => {
                        const recipients = email.recipients!.filter((recipient) => recipient.type.toLowerCase() === kind);
                        if (recipients.length === 0) return null;
                        return (
                          <div key={kind}>
                            <span className="font-semibold uppercase text-foreground/80">{kind}: </span>
                            {recipients.map((recipient) => recipient.name
                              ? `${recipient.name} <${recipient.address}>`
                              : recipient.address).join(", ")}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-2.5 shrink-0">
                {email.account_email && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-muted text-[11px] text-foreground font-medium border border-border">
                    <Layers className="w-3 h-3 text-primary" />
                    <span>{email.account_email}</span>
                  </span>
                )}
                <time dateTime={email.internal_date} className="text-xs text-muted-foreground">
                  {parseUtcDate(email.internal_date).toLocaleString()}
                </time>
              </div>
            </div>

            {email.attachments && email.attachments.length > 0 && (
              <section className="border-t border-border/70 pt-3" aria-label="Attachment metadata">
                <h2 className="mb-2 text-xs font-semibold text-foreground flex items-center gap-1.5">
                  <Paperclip className="w-3.5 h-3.5 text-muted-foreground" />
                  <span>Attachments ({email.attachments.length})</span>
                </h2>
                <ul className="flex flex-wrap gap-2">
                  {email.attachments.map((attachment) => (
                    <li
                      key={attachment.id}
                      className="max-w-full rounded-xl border border-border bg-card px-3 py-2 text-xs flex items-center justify-between gap-4 shadow-2xs"
                    >
                      <div>
                        <div className="flex items-center gap-1.5 truncate">
                          <span className="font-semibold text-foreground truncate">{attachment.filename || "Unnamed attachment"}</span>
                          {(attachment.is_cached || attachment.download_status === "downloaded") && (
                            <span
                              className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[9px] font-mono uppercase tracking-wider bg-emerald-500/10 text-emerald-500 border border-emerald-500/20"
                              title="Cached locally for offline access"
                            >
                              <CheckCircle2 className="w-2.5 h-2.5" />
                              <span>Offline</span>
                            </span>
                          )}
                        </div>
                        <div className="text-[10px] text-muted-foreground">
                          {attachment.mime_type || "Unknown type"} · {Math.max(0, attachment.size_bytes).toLocaleString()} bytes
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={async () => {
                          const downloadUrl = `/emails/${encodeURIComponent(email.id)}/attachments/${encodeURIComponent(attachment.id)}/download?account_id=${encodeURIComponent(email.account_id)}`;
                          await downloadAttachmentFile(downloadUrl, attachment.filename || "attachment", attachment.mime_type);
                        }}
                        className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-primary/10 hover:bg-primary/20 text-primary font-semibold text-[11px] border border-primary/20 transition-all active:scale-95 cursor-pointer"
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

          <div className="p-6 flex-1 text-sm text-foreground leading-relaxed">
            <SafeHtmlViewer
              htmlContent={liveRenderMap[email.id]?.htmlContent || email.body_html_sanitized}
              plainText={email.body_text || email.snippet || "Message text is unavailable."}
              defaultMode="formatted"
              hideToolbar={true}
              autoLoadRemoteImages={true}
              isLoadingLiveView={Boolean(liveRenderMap[email.id]?.loading)}
              liveImagesLoaded={liveRenderMap[email.id]?.imagesLoaded || 0}
            />
          </div>

          {/* Quick Action Footer */}
          <div className="px-6 py-3 border-t border-border bg-card/60 flex items-center gap-3 shrink-0">
            {onReplyWithDraft && (
              <button
                type="button"
                onClick={() => onReplyWithDraft(email, "")}
                className="flex items-center gap-2 px-4 py-2 rounded-xl bg-primary hover:bg-primary/90 text-primary-foreground text-xs font-bold active:scale-95 transition-all shadow-elevation-1 cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" />
                <span>Reply</span>
              </button>
            )}
            {onForwardEmail && (
              <button
                type="button"
                onClick={() => onForwardEmail(email)}
                className="flex items-center gap-2 px-4 py-2 rounded-xl bg-muted hover:bg-muted/80 text-foreground text-xs font-semibold border border-border active:scale-95 transition-all cursor-pointer"
              >
                <Forward className="w-3.5 h-3.5" />
                <span>Forward</span>
              </button>
            )}
          </div>
        </>
      )}
    </div>
  );
};
