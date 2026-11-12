import React, { useState, useEffect } from "react";
import { X, Send, Bot, Shield, FileText, AlertCircle, Sparkles } from "lucide-react";
import { AssistantContextMode, AssistantMessageItem, EmailItem } from "../../types";
import { secureFetch } from "../../services/apiClient";

interface AssistantDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  selectedEmail: EmailItem | null;
  accountIds: string[];
  privacyMode: "local_only" | "cloud_allowed";
  onPrivacyModeChange?: (mode: "local_only" | "cloud_allowed") => void;
  onOpenSource: (source: { account_id: string; email_id: string }) => void;
}

export const AssistantDrawer: React.FC<AssistantDrawerProps> = ({
  isOpen,
  onClose,
  selectedEmail,
  accountIds,
  privacyMode,
  onPrivacyModeChange,
  onOpenSource,
}) => {
  const [contextMode, setContextMode] = useState<AssistantContextMode>(
    selectedEmail ? "selected_email" : "search_imported_emails"
  );
  const [inputQuery, setInputQuery] = useState("");
  const [messages, setMessages] = useState<AssistantMessageItem[]>([
    {
      id: "intro-msg",
      role: "assistant",
      content:
        "Hello! I can search your emails, summarize conversations, and extract action items. How can I help you today?",
    },
  ]);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setContextMode(selectedEmail ? "selected_email" : "search_imported_emails");
    }
  }, [isOpen, selectedEmail?.id]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inputQuery.trim() || isLoading) return;

    const query = inputQuery.trim();

    const userMessage: AssistantMessageItem = {
      id: Date.now().toString(),
      role: "user",
      content: query,
    };
    setMessages((prev) => [...prev, userMessage]);
    setInputQuery("");
    setIsLoading(true);
    setErrorMessage(null);

    const scopedAccountIds = selectedEmail ? [selectedEmail.account_id] : accountIds;
    const response = await secureFetch<{
      answer: string;
      sources: Array<{ email_id: string; thread_id: string; account_id: string; subject: string; excerpt: string; cited?: boolean }>;
      model_identifier: string;
      uncertainty_flag: boolean;
    }>("/assistant/query", {
      method: "POST",
      body: JSON.stringify({
        message: query,
        context: {
          mode: contextMode,
          account_ids: scopedAccountIds,
          email_ids: contextMode === "selected_email" && selectedEmail ? [selectedEmail.id] : [],
        },
        privacy_mode: privacyMode,
      }),
    });

    if (response.ok && response.data) {
      setMessages((prev) => [
        ...prev,
        {
          id: (Date.now() + 1).toString(),
          role: "assistant",
          content: response.data!.answer,
          sources: response.data!.sources,
          uncertainty: response.data!.uncertainty_flag,
          model: response.data!.model_identifier,
        },
      ]);
    } else {
      setErrorMessage(response.error?.message || "The assistant request failed. Try again.");
    }
    setIsLoading(false);
  };

  return (
    <aside
      className="w-96 border-l border-border dark:border-slate-800 bg-background dark:bg-[#0B0F19] flex flex-col h-full shadow-2xl z-30 transition-all select-none animate-in slide-in-from-right duration-200"
      aria-label="Universal AI Assistant"
    >
      {/* Header */}
      <div className="p-4 border-b border-border dark:border-slate-800 flex items-center justify-between bg-muted/20 dark:bg-slate-900/40">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-xl bg-blue-100 dark:bg-blue-950/80 text-primary dark:text-blue-400 flex items-center justify-center">
            <Bot className="h-4 w-4" />
          </div>
          <div>
            <h2 className="font-bold text-sm text-foreground dark:text-slate-100">AI Assistant</h2>
            <p className="text-[10px] text-muted-foreground dark:text-slate-400">Smart email analysis &amp; answers</p>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="p-1.5 rounded-xl hover:bg-muted dark:hover:bg-slate-800 text-muted-foreground dark:text-slate-400 hover:text-foreground dark:hover:text-slate-200 transition-colors"
          aria-label="Close Assistant drawer"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Context & Model Selector */}
      <div className="p-3 border-b border-border dark:border-slate-800 bg-muted/30 dark:bg-slate-900/60 space-y-2.5">
        <div>
          <label className="text-[11px] font-semibold text-muted-foreground dark:text-slate-400 uppercase tracking-wider block mb-1">
            Search Scope
          </label>
          <select
            value={contextMode}
            onChange={(e) => setContextMode(e.target.value as AssistantContextMode)}
            className="w-full bg-background dark:bg-slate-800/80 border border-border dark:border-slate-700 rounded-xl text-xs p-2 text-foreground dark:text-slate-100 focus:ring-1 focus:ring-primary focus:outline-none"
            aria-label="Select Assistant Context Scope"
          >
            <option value="search_imported_emails">Search All Emails</option>
            {selectedEmail && <option value="selected_email">Selected Email: {selectedEmail.subject}</option>}
          </select>
        </div>

        {/* Inference Engine Toggle */}
        <div className="flex items-center justify-between pt-1 border-t border-border/50 dark:border-slate-800">
          <span className="text-[11px] font-semibold text-muted-foreground dark:text-slate-400 uppercase tracking-wider">
            Engine
          </span>
          <div className="flex items-center gap-1 bg-background dark:bg-slate-800/80 p-0.5 rounded-xl border border-border dark:border-slate-700 text-[11px]">
            <button
              type="button"
              onClick={() => onPrivacyModeChange?.("local_only")}
              className={`px-2.5 py-1 rounded-lg font-medium transition-colors flex items-center gap-1 ${
                privacyMode === "local_only"
                  ? "bg-primary text-primary-foreground shadow-2xs font-semibold"
                  : "text-muted-foreground dark:text-slate-400 hover:text-foreground dark:hover:text-slate-200"
              }`}
              title="Runs on-device (Zero external network requests)"
            >
              <Shield className="h-3 w-3 text-emerald-400" />
              <span>Local (1B)</span>
            </button>
            <button
              type="button"
              onClick={() => onPrivacyModeChange?.("cloud_allowed")}
              className={`px-2.5 py-1 rounded-lg font-medium transition-colors flex items-center gap-1 ${
                privacyMode === "cloud_allowed"
                  ? "bg-amber-600 text-white shadow-2xs font-semibold"
                  : "text-muted-foreground dark:text-slate-400 hover:text-foreground dark:hover:text-slate-200"
              }`}
              title="Enhanced multi-message reasoning via Gemini"
            >
              <Sparkles className="h-3 w-3 text-amber-200" />
              <span>Cloud (Gemini)</span>
            </button>
          </div>
        </div>
      </div>

      {/* Messages Scroll Area */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {messages.map((msg) => (
          <div
            key={msg.id}
            className={`flex flex-col ${msg.role === "user" ? "items-end" : "items-start"}`}
          >
            <div
              className={`rounded-2xl p-3.5 text-sm max-w-[88%] leading-relaxed shadow-2xs ${
                msg.role === "user"
                  ? "bg-[#0B57D0] text-white rounded-br-none"
                  : "bg-muted dark:bg-slate-800/90 text-foreground dark:text-slate-100 rounded-bl-none border border-transparent dark:border-slate-700/60"
              }`}
            >
              {msg.role === "assistant" && msg.model && (
                <div className="flex items-center gap-1.5 mb-2 pb-1.5 border-b border-border/40 dark:border-slate-700">
                  <span className={`text-[9px] px-2 py-0.5 rounded-full font-semibold flex items-center gap-1 ${
                    msg.model.includes("gemini")
                      ? "bg-amber-100 dark:bg-amber-950/80 text-amber-900 dark:text-amber-300"
                      : "bg-emerald-100 dark:bg-emerald-950/80 text-emerald-900 dark:text-emerald-300"
                  }`}>
                    {msg.model.includes("gemini") ? (
                      <>
                        <Sparkles className="h-2.5 w-2.5" />
                        <span>Cloud AI</span>
                      </>
                    ) : (
                      <>
                        <Shield className="h-2.5 w-2.5" />
                        <span>Private Local AI</span>
                      </>
                    )}
                  </span>
                </div>
              )}
              <p className="whitespace-pre-wrap">{msg.content}</p>

              {/* Citations & Evidence Excerpts */}
              {msg.sources && msg.sources.length > 0 && (
                <div className="mt-3 pt-2.5 border-t border-border/60 dark:border-slate-700 space-y-1.5">
                  <span className="text-[10px] font-bold text-muted-foreground dark:text-slate-400 uppercase flex items-center gap-1">
                    <FileText className="h-3 w-3" />
                    Referenced Messages
                  </span>
                  {msg.sources.map((src) => (
                    <button
                      type="button"
                      key={`${src.account_id}:${src.email_id}`}
                      onClick={() => onOpenSource({ account_id: src.account_id, email_id: src.email_id })}
                      className="block w-full p-2.5 bg-background/80 dark:bg-slate-900/80 rounded-xl border border-border dark:border-slate-700 text-left text-xs text-foreground/90 dark:text-slate-200 space-y-1 hover:border-primary dark:hover:border-blue-500 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                      aria-label={`Open email: ${src.subject}`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <div className="font-semibold truncate">{src.subject}</div>
                        {src.cited && (
                          <span className="text-[9px] px-1.5 py-0.5 rounded bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-300 font-medium shrink-0">
                            Cited
                          </span>
                        )}
                      </div>
                      <blockquote className="italic text-[11px] text-muted-foreground dark:text-slate-400 border-l-2 border-primary pl-1.5">
                        {src.excerpt}
                      </blockquote>
                      <span className="text-[10px] text-primary dark:text-blue-400 font-medium">Open referenced email →</span>
                    </button>
                  ))}
                </div>
              )}
              {msg.uncertainty && (
                <p className="mt-2 text-xs text-amber-700 dark:text-amber-400" role="status">
                  The available messages may not fully answer this question.
                </p>
              )}
            </div>
          </div>
        ))}
        {isLoading && (
          <div className="flex items-center gap-2 text-xs text-muted-foreground dark:text-slate-400 animate-pulse p-2">
            <Bot className="h-4 w-4 text-primary" />
            <span>Finding relevant messages and generating response...</span>
          </div>
        )}
        {errorMessage && (
          <div className="flex items-start gap-2 rounded-xl border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/50 p-3 text-xs text-red-800 dark:text-red-300" role="alert">
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
            <span>{errorMessage}</span>
          </div>
        )}
      </div>

      {/* Input Box */}
      <form onSubmit={handleSubmit} className="p-3 border-t border-border dark:border-slate-800 bg-background dark:bg-[#0B0F19]">
        <div className="flex items-center gap-2">
          <input
            type="text"
            value={inputQuery}
            onChange={(e) => setInputQuery(e.target.value)}
            placeholder="Ask about deadlines, summaries, senders..."
            aria-label="Ask the email assistant"
            className="flex-1 bg-muted/60 dark:bg-slate-800/80 focus:bg-background dark:focus:bg-slate-800 border border-border dark:border-slate-700 rounded-xl px-3.5 py-2 text-xs text-foreground dark:text-slate-100 focus:ring-1 focus:ring-primary focus:outline-none placeholder:text-muted-foreground dark:placeholder:text-slate-500"
          />
          <button
            type="submit"
            disabled={!inputQuery.trim() || isLoading}
            className="p-2.5 rounded-xl bg-primary text-primary-foreground disabled:opacity-40 hover:opacity-90 transition-opacity shadow-2xs"
            aria-label="Send query"
          >
            <Send className="h-3.5 w-3.5" />
          </button>
        </div>
      </form>
    </aside>
  );
};
