import React, { useState, useEffect } from "react";
import { X, Send, Sparkles, Loader2, ShieldCheck, AlertCircle } from "lucide-react";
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
  onSendSuccess,
}) => {
  const activeAccounts = accounts.filter((a) => a.status === "active");
  const [selectedAccountId, setSelectedAccountId] = useState<string>(
    defaultAccountId || activeAccounts[0]?.id || ""
  );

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

  useEffect(() => {
    if (isOpen) {
      setTo(initialTo);
      setSubject(initialSubject);
      setBody(initialBody);
      setAiPrompt(initialBody ? `Refine this response: ${initialBody}` : "");
      if (defaultAccountId) {
        setSelectedAccountId(defaultAccountId);
      } else if (activeAccounts.length > 0) {
        setSelectedAccountId(activeAccounts[0].id);
      }
      setIsConfirmingSend(false);
      setSendError(null);
      setAiError(null);
    }
  }, [isOpen, initialTo, initialSubject, initialBody, defaultAccountId, accounts]);

  if (!isOpen) return null;

  const currentAccount = accounts.find((a) => a.id === selectedAccountId);

  const handleGenerateAiDraft = async () => {
    if (!aiPrompt.trim()) return;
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
          intent_prompt: aiPrompt.trim(),
          tone: aiTone,
          account_id: selectedAccountId || undefined,
          context_email_id: contextEmailId || undefined,
          privacy_mode: "local_only",
        }),
      });

      if (res.ok && res.data) {
        if (!subject || subject.startsWith("Re:")) {
          // If we had no subject, or it's a new email, apply suggested subject
          if (!subject) setSubject(res.data.suggested_subject);
        }
        setBody(res.data.suggested_body);
      } else {
        setAiError(res.error?.message || "Could not generate AI draft. Check local Ollama status.");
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
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs animate-in fade-in duration-150">
      <div className="relative w-full max-w-2xl bg-white dark:bg-[#0F1422] rounded-2xl shadow-2xl border border-[#E0E2EC] dark:border-slate-800 flex flex-col max-h-[90vh] overflow-hidden">
        {/* Modal Header */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-[#E0E2EC] dark:border-slate-800 bg-[#F8FAFD] dark:bg-slate-900/60">
          <div className="flex items-center gap-2">
            <span className="font-bold text-sm text-[#1F1F1F] dark:text-slate-100">
              {contextEmailId ? "Reply to Email" : "New Message"}
            </span>
            <span className="inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 font-medium">
              <ShieldCheck className="w-3 h-3" />
              <span>Direct Gmail API</span>
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-[#747775] dark:text-slate-400 hover:bg-black/5 dark:hover:bg-white/5 transition-colors"
            title="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-3.5">
          {/* Error Banner */}
          {sendError && (
            <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-900/60 text-red-800 dark:text-red-300 text-xs flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{sendError}</span>
            </div>
          )}

          {/* Account From Selector */}
          <div className="flex items-center gap-3 text-xs">
            <label className="w-14 font-semibold text-[#444746] dark:text-slate-400 shrink-0">From:</label>
            {activeAccounts.length > 1 ? (
              <select
                value={selectedAccountId}
                onChange={(e) => setSelectedAccountId(e.target.value)}
                className="flex-1 bg-white dark:bg-slate-800 border border-[#E0E2EC] dark:border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-[#1F1F1F] dark:text-slate-200 focus:outline-hidden focus:border-[#0B57D0]"
              >
                {activeAccounts.map((acc) => (
                  <option key={acc.id} value={acc.id}>
                    {acc.email_address}
                  </option>
                ))}
              </select>
            ) : (
              <span className="text-[#1F1F1F] dark:text-slate-200 font-medium">
                {currentAccount?.email_address || "No active account"}
              </span>
            )}
          </div>

          {/* To Field */}
          <div className="flex items-center gap-3 text-xs">
            <label className="w-14 font-semibold text-[#444746] dark:text-slate-400 shrink-0">To:</label>
            <input
              type="email"
              value={to}
              onChange={(e) => setTo(e.target.value)}
              placeholder="recipient@example.com"
              className="flex-1 bg-transparent border-b border-[#E0E2EC] dark:border-slate-800 py-1 text-xs text-[#1F1F1F] dark:text-slate-100 placeholder-[#747775] dark:placeholder-slate-500 focus:outline-hidden focus:border-[#0B57D0]"
            />
            <button
              type="button"
              onClick={() => setShowCcBcc(!showCcBcc)}
              className="text-[11px] text-[#0B57D0] dark:text-blue-400 font-medium hover:underline shrink-0"
            >
              {showCcBcc ? "Hide Cc/Bcc" : "Cc/Bcc"}
            </button>
          </div>

          {/* Cc / Bcc Fields */}
          {showCcBcc && (
            <div className="space-y-2 pt-1 border-t border-[#F2F4F7] dark:border-slate-800">
              <div className="flex items-center gap-3 text-xs">
                <label className="w-14 font-semibold text-[#444746] dark:text-slate-400 shrink-0">Cc:</label>
                <input
                  type="email"
                  value={cc}
                  onChange={(e) => setCc(e.target.value)}
                  placeholder="cc@example.com"
                  className="flex-1 bg-transparent border-b border-[#E0E2EC] dark:border-slate-800 py-1 text-xs text-[#1F1F1F] dark:text-slate-100 placeholder-[#747775] dark:placeholder-slate-500 focus:outline-hidden focus:border-[#0B57D0]"
                />
              </div>
              <div className="flex items-center gap-3 text-xs">
                <label className="w-14 font-semibold text-[#444746] dark:text-slate-400 shrink-0">Bcc:</label>
                <input
                  type="email"
                  value={bcc}
                  onChange={(e) => setBcc(e.target.value)}
                  placeholder="bcc@example.com"
                  className="flex-1 bg-transparent border-b border-[#E0E2EC] dark:border-slate-800 py-1 text-xs text-[#1F1F1F] dark:text-slate-100 placeholder-[#747775] dark:placeholder-slate-500 focus:outline-hidden focus:border-[#0B57D0]"
                />
              </div>
            </div>
          )}

          {/* Subject Field */}
          <div className="flex items-center gap-3 text-xs">
            <label className="w-14 font-semibold text-[#444746] dark:text-slate-400 shrink-0">Subject:</label>
            <input
              type="text"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder="Subject line"
              className="flex-1 bg-transparent border-b border-[#E0E2EC] dark:border-slate-800 py-1 text-xs font-semibold text-[#1F1F1F] dark:text-slate-100 placeholder-[#747775] dark:placeholder-slate-500 focus:outline-hidden focus:border-[#0B57D0]"
            />
          </div>

          {/* AI Drafting & Polishing Suite */}
          <div className="p-3 rounded-xl bg-gradient-to-r from-purple-50 to-blue-50 dark:from-purple-950/30 dark:to-blue-950/30 border border-purple-200/70 dark:border-purple-900/50 space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-bold text-purple-900 dark:text-purple-300 flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-purple-600 dark:text-purple-400" />
                <span>AI Compose &amp; Polish Assistant</span>
              </span>
              <div className="flex items-center gap-1">
                {(["professional", "friendly", "concise", "formal"] as const).map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setAiTone(t)}
                    className={`text-[10px] px-2 py-0.5 rounded-full capitalize font-medium transition-colors ${
                      aiTone === t
                        ? "bg-purple-600 text-white font-bold"
                        : "bg-white/80 dark:bg-slate-800 text-[#444746] dark:text-slate-300 hover:bg-purple-100 dark:hover:bg-purple-950"
                    }`}
                  >
                    {t}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center gap-2">
              <input
                type="text"
                value={aiPrompt}
                onChange={(e) => setAiPrompt(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && handleGenerateAiDraft()}
                placeholder="Describe reply or intent (e.g., 'Confirm meeting at 3 PM and request agenda')"
                className="flex-1 bg-white dark:bg-slate-800 border border-purple-200 dark:border-purple-900/60 rounded-lg px-3 py-1.5 text-xs text-[#1F1F1F] dark:text-slate-100 placeholder-[#747775] dark:placeholder-slate-400 focus:outline-hidden focus:border-purple-500"
              />
              <button
                type="button"
                onClick={handleGenerateAiDraft}
                disabled={isGeneratingAi || !aiPrompt.trim()}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-purple-600 hover:bg-purple-700 disabled:opacity-50 text-white text-xs font-semibold shadow-2xs transition-colors shrink-0"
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
            {aiError && <div className="text-[11px] text-red-600 dark:text-red-400">{aiError}</div>}
          </div>

          {/* Email Body */}
          <div>
            <textarea
              value={body}
              onChange={(e) => setBody(e.target.value)}
              placeholder="Write your email here..."
              rows={10}
              className="w-full bg-white dark:bg-slate-900/70 border border-[#E0E2EC] dark:border-slate-800 rounded-xl p-3 text-xs leading-relaxed text-[#1F1F1F] dark:text-slate-100 placeholder-[#747775] dark:placeholder-slate-500 focus:outline-hidden focus:border-[#0B57D0] resize-y"
            />
          </div>
        </div>

        {/* Modal Footer */}
        <div className="px-5 py-3 border-t border-[#E0E2EC] dark:border-slate-800 bg-[#F8FAFD] dark:bg-slate-900/60 flex items-center justify-between">
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-1.5 rounded-xl text-xs font-semibold text-[#444746] dark:text-slate-300 hover:bg-black/5 dark:hover:bg-white/5 transition-colors"
          >
            Discard
          </button>

          {isConfirmingSend ? (
            /* Explicit Confirmation Barrier */
            <div className="flex items-center gap-2">
              <span className="text-xs text-amber-700 dark:text-amber-300 font-semibold">
                Send to {to}?
              </span>
              <button
                type="button"
                onClick={() => setIsConfirmingSend(false)}
                className="px-3 py-1.5 rounded-xl text-xs font-semibold text-[#444746] dark:text-slate-300 hover:bg-black/5 dark:hover:bg-white/5"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmedSend}
                disabled={isSending}
                className="flex items-center gap-1.5 px-4 py-1.5 rounded-xl bg-green-700 hover:bg-green-800 text-white text-xs font-bold shadow-xs transition-colors"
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
              className="flex items-center gap-2 px-4 py-2 rounded-xl bg-[#0B57D0] hover:bg-[#0842A0] text-white text-xs font-semibold shadow-xs transition-colors"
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

