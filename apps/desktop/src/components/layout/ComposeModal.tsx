import React, { useState, useEffect, useRef } from "react";
import { X, Send, Sparkles, Loader2, AlertCircle } from "lucide-react";
import { AccountItem } from "../../types";
import { secureFetch } from "../../services/apiClient";

interface ComposeModalProps {
  isOpen: boolean;
  onClose: () => void;
  accounts: AccountItem[];
  defaultAccountId?: string;
  initialTo?: string;
  initialSubject?: string;
  initialBody?: string;
  contextEmailId?: string;
  privacyMode?: "local_only" | "cloud_allowed";
  onSendSuccess?: (messageId: string) => void;
}

export const ComposeModal: React.FC<ComposeModalProps> = ({
  isOpen,
  onClose,
  accounts,
  defaultAccountId,
  initialTo = "",
  initialSubject = "",
  initialBody = "",
  contextEmailId,
  privacyMode = "local_only",
  onSendSuccess,
}) => {
  const activeAccounts = accounts.filter((a) => a.status === "active");
  const fallbackAccountId = defaultAccountId || activeAccounts[0]?.id || accounts[0]?.id || "";
  const [selectedAccountId, setSelectedAccountId] = useState<string>(fallbackAccountId);

  const [to, setTo] = useState(initialTo);
  const [cc, setCc] = useState("");
  const [bcc, setBcc] = useState("");
  const [showCcBcc, setShowCcBcc] = useState(false);
  const [subject, setSubject] = useState(initialSubject);
  const [body, setBody] = useState(initialBody);

  // AI draft state
  const [aiPrompt, setAiPrompt] = useState("");
  const [aiTone, setAiTone] = useState<"professional" | "friendly" | "concise" | "formal">("professional");
  const [isGeneratingAi, setIsGeneratingAi] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);

  // Sending & Confirmation state
  const [isConfirmingSend, setIsConfirmingSend] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);

  const QUICK_TEMPLATES = [
    { label: "🤝 Confirm & Accept", prompt: "Write a polite confirmation accepting this invitation or proposal." },
    { label: "📅 Request Reschedule", prompt: "Politely ask to reschedule this meeting to a later date or time." },
    { label: "❓ Ask for Details", prompt: "Thank them and ask for more details, agenda, and requirements." },
    { label: "🙏 Polite Decline", prompt: "Politely decline this offer or meeting due to current bandwidth." },
  ];

  const wasOpenRef = useRef(false);

  useEffect(() => {
    if (isOpen && !wasOpenRef.current) {
      setTo(initialTo || "");
      setSubject(initialSubject || "");
      setBody(initialBody || "");
      setAiPrompt(initialBody ? `Refine this response: ${initialBody}` : "");

      const sendAllowedAccount = activeAccounts.find((a) =>
        (a.granted_scopes || []).includes("https://www.googleapis.com/auth/gmail.send")
      );

      if (defaultAccountId) {
        setSelectedAccountId(defaultAccountId);
      } else if (sendAllowedAccount) {
        setSelectedAccountId(sendAllowedAccount.id);
      } else if (activeAccounts.length > 0) {
        setSelectedAccountId(activeAccounts[0].id);
      } else if (accounts.length > 0) {
        setSelectedAccountId(accounts[0].id);
      }
      setIsConfirmingSend(false);
      setSendError(null);
      setAiError(null);
    }
    wasOpenRef.current = isOpen;
  }, [isOpen, initialTo, initialSubject, initialBody, defaultAccountId, activeAccounts, accounts]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (isConfirmingSend) {
          setIsConfirmingSend(false);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, isConfirmingSend, onClose]);

  if (!isOpen) return null;

  const currentAccount = accounts.find((a) => a.id === selectedAccountId);

  const handleGenerateAiDraft = async (customPrompt?: string) => {
    const promptToUse = customPrompt || aiPrompt.trim();
    if (!promptToUse) return;
    setIsGeneratingAi(true);
    setAiError(null);

    try {
      const res = await secureFetch<{
        suggested_subject: string;
        suggested_body: string;
        tone: string;
        model_identifier: string;
      }>("/compose/ai-draft", {
        method: "POST",
        body: JSON.stringify({
          intent_prompt: promptToUse,
          tone: aiTone,
          account_id: selectedAccountId || undefined,
          context_email_id: contextEmailId || undefined,
          privacy_mode: privacyMode,
        }),
      });

      if (res.ok && res.data) {
        if (!subject || subject.startsWith("Re:")) {
          if (!subject) setSubject(res.data.suggested_subject);
        }
        setBody(res.data.suggested_body);
      } else {
        setAiError(res.error?.message || "Could not generate AI draft. Check AI service status.");
      }
    } catch (err: any) {
      setAiError(err?.message || "Failed to contact AI service.");
    } finally {
      setIsGeneratingAi(false);
    }
  };

  const handleInitiateSend = () => {
    setSendError(null);
    if (!selectedAccountId) {
      setSendError("Please select an active Google account to send from.");
      return;
    }
    if (!to.trim()) {
      setSendError("Please specify at least one recipient in the 'To' field.");
      return;
    }
    if (!body.trim()) {
      setSendError("Cannot send an empty email body.");
      return;
    }
    // Open confirmation dialogue (Explicit User Confirmation Rule)
    setIsConfirmingSend(true);
  };

  const handleConfirmedSend = async () => {
    setIsSending(true);
    setSendError(null);

    try {
      const res = await secureFetch<{
        status: string;
        gmail_message_id: string;
        recipient: string;
      }>("/compose/send", {
        method: "POST",
        body: JSON.stringify({
          account_id: selectedAccountId,
          to: to.trim(),
          subject: subject.trim(),
          body: body.trim(),
          cc: cc.trim() || undefined,
          bcc: bcc.trim() || undefined,
          confirmed: true,
        }),
      });

      if (res.ok && res.data) {
        setIsConfirmingSend(false);
        onSendSuccess?.(res.data.gmail_message_id);
        onClose();
      } else {
        setSendError(res.error?.message || "Send failed. Review your Gmail connection and retry.");
        setIsConfirmingSend(false);
      }
    } catch (err: any) {
      setSendError(err?.message || "Network error while sending message.");
      setIsConfirmingSend(false);
    } finally {
      setIsSending(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={contextEmailId ? "Reply to Email" : "New Message"}
      className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm animate-in fade-in duration-150"
    >
      <div className="relative w-full max-w-2xl bg-card rounded-2xl shadow-2xl border border-border flex flex-col max-h-[90vh] overflow-hidden">
        {/* Modal Header */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-border bg-background/80">
          <div className="flex items-center gap-2">
            <span className="font-bold text-sm text-foreground">
              {contextEmailId ? (initialSubject.startsWith("Fwd:") ? "Forward Email" : "Reply to Email") : "New Message"}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-muted-foreground hover:text-foreground hover:bg-accent transition-colors"
            title="Close"
            aria-label="Close modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-3.5">
          {/* Error Banner */}
          {sendError && (
            <div className="p-3 rounded-xl bg-destructive/10 border border-destructive/20 text-destructive text-xs flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{sendError}</span>
            </div>
          )}

          {/* Account From Selector with Read-Only Detection */}
          <div className="flex items-center gap-3 text-xs">
            <label className="w-14 font-semibold text-muted-foreground shrink-0">From:</label>
            {activeAccounts.length > 1 ? (
              <select
                value={selectedAccountId}
                onChange={(e) => setSelectedAccountId(e.target.value)}
                className="flex-1 bg-background border border-border rounded-lg px-2.5 py-1.5 text-xs text-foreground focus:outline-hidden focus:border-primary cursor-pointer font-medium"
              >
                {activeAccounts.map((acc) => {
                  const hasSend = (acc.granted_scopes || []).includes("https://www.googleapis.com/auth/gmail.send");
                  return (
                    <option key={acc.id} value={acc.id}>
                      {acc.email_address} {hasSend ? "(Full Send & Reply)" : "(Read-Only)"}
                    </option>
                  );
                })}
              </select>
            ) : (
              <span className="text-foreground font-medium">
                {currentAccount?.email_address || activeAccounts[0]?.email_address || "No active account"}
              </span>
            )}
          </div>

          {currentAccount && !(currentAccount.granted_scopes || []).includes("https://www.googleapis.com/auth/gmail.send") && (
            <div className="p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/20 text-amber-800 dark:text-amber-200 text-xs flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 text-amber-600 dark:text-amber-400" />
                <span>This account has read-only access. Switch to an authorized sender or enable sending.</span>
              </div>
              <button
                type="button"
                onClick={async () => {
                  try {
                    await secureFetch("/accounts/authorize_oauth", { method: "POST" });
                  } catch (e) {
                    console.error(e);
                  }
                }}
                className="px-2.5 py-1 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-semibold text-[11px] shrink-0 transition-colors shadow-2xs cursor-pointer"
              >
                Enable Send &amp; Reply
              </button>
            </div>
          )}

          {/* To Field */}
          <div className="flex items-center gap-3 text-xs">
            <label className="w-14 font-semibold text-muted-foreground shrink-0">To:</label>
            <input
              type="email"
              value={to}
              onChange={(e) => setTo(e.target.value)}
              placeholder="recipient@example.com"
              className="flex-1 bg-transparent border-b border-border py-1 text-xs text-foreground placeholder:text-muted-foreground focus:outline-hidden focus:border-primary"
            />
            <button
              type="button"
              onClick={() => setShowCcBcc(!showCcBcc)}
              className="text-[11px] text-primary font-medium hover:underline shrink-0"
            >
              {showCcBcc ? "Hide Cc/Bcc" : "Cc/Bcc"}
            </button>
          </div>

          {/* Cc / Bcc Fields */}
          {showCcBcc && (
            <div className="space-y-2 pt-1 border-t border-border/50">
              <div className="flex items-center gap-3 text-xs">
                <label className="w-14 font-semibold text-muted-foreground shrink-0">Cc:</label>
                <input
                  type="email"
                  value={cc}
                  onChange={(e) => setCc(e.target.value)}
                  placeholder="cc@example.com"
                  className="flex-1 bg-transparent border-b border-border py-1 text-xs text-foreground placeholder:text-muted-foreground focus:outline-hidden focus:border-primary"
                />
              </div>
              <div className="flex items-center gap-3 text-xs">
                <label className="w-14 font-semibold text-muted-foreground shrink-0">Bcc:</label>
                <input
                  type="email"
                  value={bcc}
                  onChange={(e) => setBcc(e.target.value)}
                  placeholder="bcc@example.com"
                  className="flex-1 bg-transparent border-b border-border py-1 text-xs text-foreground placeholder:text-muted-foreground focus:outline-hidden focus:border-primary"
                />
              </div>
            </div>
          )}

          {/* Subject Field */}
          <div className="flex items-center gap-3 text-xs">
            <label className="w-14 font-semibold text-muted-foreground shrink-0">Subject:</label>
            <input
              type="text"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder="Subject line"
              className="flex-1 bg-transparent border-b border-border py-1 text-xs font-semibold text-foreground placeholder:text-muted-foreground focus:outline-hidden focus:border-primary"
            />
          </div>

          {/* AI Drafting & Polishing Suite */}
          <div className="p-3 rounded-xl bg-muted/40 border border-border space-y-2.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-foreground flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-primary" />
                <span>AI Compose &amp; Polish Assistant</span>
              </span>
              <div className="flex items-center gap-1">
                {(["professional", "friendly", "concise", "formal"] as const).map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setAiTone(t)}
                    className={`text-[10px] px-2 py-0.5 rounded-full capitalize font-medium transition-colors border ${
                      aiTone === t
                        ? "bg-primary text-primary-foreground border-primary font-bold"
                        : "bg-background text-muted-foreground border-border hover:bg-accent hover:text-foreground"
                    }`}
                  >
                    {t}
                  </button>
                ))}
              </div>
            </div>

            {/* Quick Template Suggestion Chips */}
            <div className="flex flex-wrap items-center gap-1.5">
              {QUICK_TEMPLATES.map((tmpl) => (
                <button
                  key={tmpl.label}
                  type="button"
                  onClick={() => {
                    setAiPrompt(tmpl.prompt);
                    void handleGenerateAiDraft(tmpl.prompt);
                  }}
                  className="text-[10px] px-2 py-1 rounded-lg bg-background border border-border hover:border-primary/50 text-foreground transition-all flex items-center gap-1"
                >
                  <span>{tmpl.label}</span>
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2">
              <input
                type="text"
                value={aiPrompt}
                onChange={(e) => setAiPrompt(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && handleGenerateAiDraft()}
                placeholder="Describe reply or intent (e.g., 'Confirm meeting at 3 PM and request agenda')"
                className="flex-1 bg-background border border-border rounded-lg px-3 py-1.5 text-xs text-foreground placeholder:text-muted-foreground focus:outline-hidden focus:border-primary"
              />
              <button
                type="button"
                onClick={() => handleGenerateAiDraft()}
                disabled={isGeneratingAi || !aiPrompt.trim()}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-primary hover:bg-primary/90 disabled:opacity-50 text-primary-foreground text-xs font-semibold shadow-xs transition-colors shrink-0"
              >
                {isGeneratingAi ? (
                  <>
                    <Loader2 className="w-3 h-3 animate-spin" />
                    <span>Drafting...</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="w-3 h-3" />
                    <span>Generate</span>
                  </>
                )}
              </button>
            </div>
            {aiError && <div className="text-[11px] text-destructive">{aiError}</div>}
          </div>

          {/* Email Body */}
          <div>
            <textarea
              value={body}
              onChange={(e) => setBody(e.target.value)}
              placeholder="Write your email here..."
              rows={10}
              className="w-full bg-background border border-border rounded-xl p-3 text-xs leading-relaxed text-foreground placeholder:text-muted-foreground focus:outline-hidden focus:border-primary resize-y"
            />
          </div>
        </div>

        {/* Modal Footer */}
        <div className="px-5 py-3 border-t border-border bg-background/80 flex items-center justify-between">
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-1.5 rounded-xl text-xs font-semibold text-muted-foreground hover:text-foreground hover:bg-accent transition-colors"
          >
            Discard
          </button>

          {isConfirmingSend ? (
            /* Explicit Confirmation Barrier */
            <div className="flex items-center gap-2">
              <span className="text-xs text-amber-600 dark:text-amber-400 font-semibold">
                Send to {to}?
              </span>
              <button
                type="button"
                onClick={() => setIsConfirmingSend(false)}
                className="px-3 py-1.5 rounded-xl text-xs font-semibold text-muted-foreground hover:text-foreground hover:bg-accent"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmedSend}
                disabled={isSending}
                className="flex items-center gap-1.5 px-4 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-xs transition-colors"
              >
                {isSending ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Sending...</span>
                  </>
                ) : (
                  <>
                    <Send className="w-3.5 h-3.5" />
                    <span>Confirm &amp; Send</span>
                  </>
                )}
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={handleInitiateSend}
              className="flex items-center gap-2 px-4 py-2 rounded-xl bg-primary hover:bg-primary/90 text-primary-foreground text-xs font-semibold shadow-xs transition-colors"
            >
              <Send className="w-3.5 h-3.5" />
              <span>Send Email</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

