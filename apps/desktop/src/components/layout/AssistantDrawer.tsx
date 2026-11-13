import React, { useState, useEffect } from "react";
import { X, Send, Bot, Shield, FileText, AlertCircle, Sparkles, CheckSquare, Mail } from "lucide-react";
import { AssistantActionProposal, AssistantContextMode, AssistantMessageItem, EmailItem } from "../../types";
import { secureFetch } from "../../services/apiClient";

interface AssistantDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  selectedEmail: EmailItem | null;
  accountIds: string[];
  privacyMode: "local_only" | "cloud_allowed";
  onPrivacyModeChange?: (mode: "local_only" | "cloud_allowed") => void;
  onOpenSource: (source: { account_id: string; email_id: string }) => void;
  onDraftReply?: (reply: { to: string; subject: string; body: string; emailId?: string; accountId?: string }) => void;
  onTaskCreated?: () => void;
}

export const AssistantDrawer: React.FC<AssistantDrawerProps> = ({
  isOpen,
  onClose,
  selectedEmail,
  accountIds,
  privacyMode,
  onPrivacyModeChange,
  onOpenSource,
  onDraftReply,
  onTaskCreated,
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
  const [executedActionIds, setExecutedActionIds] = useState<Set<string>>(new Set());

  const handleExecuteTask = async (act: AssistantActionProposal) => {
    if (!act.payload.account_id) return;
    try {
      const res = await secureFetch("/tasks", {
        method: "POST",
        body: JSON.stringify({
          account_id: act.payload.account_id,
          title: act.payload.title || act.title,
          description: act.payload.description,
          source_email_id: act.payload.source_email_id,
        }),
      });
      if (res.ok) {
        setExecutedActionIds((prev) => new Set(prev).add(act.id));
        onTaskCreated?.();
      }
    } catch {
      // Ignored
    }
  };

  const handleExecuteDraftReply = (act: AssistantActionProposal) => {
    if (onDraftReply) {
      onDraftReply({
        to: act.payload.to || "",
        subject: act.payload.subject || "",
        body: act.payload.body || "",
        emailId: act.payload.email_id,
        accountId: act.payload.account_id,
      });
    }
  };

  useEffect(() => {
    if (isOpen) {
      setContextMode(selectedEmail ? "selected_email" : "search_imported_emails");
    }
  }, [isOpen, selectedEmail?.id]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, onClose]);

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
      actions?: AssistantActionProposal[];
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
          actions: response.data!.actions,
        },
      ]);
    } else {
      setErrorMessage(response.error?.message || "The assistant request failed. Try again.");
    }
    setIsLoading(false);
  };

  return (
    <>
      {/* Mobile/Narrow screen backdrop */}
      <div
        className="fixed inset-0 bg-black/40 backdrop-blur-xs z-40 lg:hidden"
        onClick={onClose}
        aria-hidden="true"
      />

      <aside
        className="fixed lg:static inset-y-0 right-0 w-full max-w-[400px] border-l border-border bg-card flex flex-col h-full shadow-2xl z-50 transition-all select-none animate-in slide-in-from-right duration-200"
        aria-label="Universal AI Assistant"
      >
        {/* Header */}
        <div className="p-4 border-b border-border flex items-center justify-between bg-muted/20">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-xl bg-primary/10 text-primary flex items-center justify-center">
              <Bot className="h-4 w-4" />
            </div>
            <div>
              <h2 className="font-bold text-sm text-foreground">AI Assistant</h2>
              <p className="text-[10px] text-muted-foreground">Smart email analysis &amp; answers</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-xl hover:bg-muted text-muted-foreground hover:text-foreground transition-colors"
            aria-label="Close Assistant drawer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Context & Model Selector */}
        <div className="p-3 border-b border-border bg-muted/30 space-y-2.5">
          <div>
            <label className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider block mb-1">
              Search Scope
            </label>
            <select
              value={contextMode}
              onChange={(e) => setContextMode(e.target.value as AssistantContextMode)}
              className="w-full bg-background border border-border rounded-xl text-xs p-2 text-foreground focus:ring-1 focus:ring-primary focus:outline-none"
              aria-label="Select Assistant Context Scope"
            >
              <option value="search_imported_emails">Search All Emails</option>
              {selectedEmail && <option value="selected_email">Selected Email: {selectedEmail.subject}</option>}
            </select>
          </div>

          {/* Inference Engine Toggle */}
          <div className="flex items-center justify-between pt-1 border-t border-border/50">
            <span className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider">
              Engine
            </span>
            <div className="flex items-center gap-1 bg-background p-0.5 rounded-xl border border-border text-[11px]">
              <button
                type="button"
                onClick={() => onPrivacyModeChange?.("local_only")}
                className={`px-2.5 py-1 rounded-lg font-medium transition-colors flex items-center gap-1 ${
                  privacyMode === "local_only"
                    ? "bg-primary text-primary-foreground shadow-2xs font-semibold"
                    : "text-muted-foreground hover:text-foreground"
                }`}
                title="Runs on-device (Zero external network requests)"
              >
                <Shield className="h-3 w-3 text-emerald-500" />
                <span>Local (1B)</span>
              </button>
              <button
                type="button"
                onClick={() => onPrivacyModeChange?.("cloud_allowed")}
                className={`px-2.5 py-1 rounded-lg font-medium transition-colors flex items-center gap-1 ${
                  privacyMode === "cloud_allowed"
                    ? "bg-amber-600 text-white shadow-2xs font-semibold"
                    : "text-muted-foreground hover:text-foreground"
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
                    ? "bg-primary text-primary-foreground rounded-br-none font-medium"
                    : "bg-muted text-foreground rounded-bl-none border border-border"
                }`}
              >
                {msg.role === "assistant" && msg.model && (
                  <div className="flex items-center gap-1.5 mb-2 pb-1.5 border-b border-border/40">
                    <span className={`text-[9px] px-2 py-0.5 rounded-full font-semibold flex items-center gap-1 ${
                      msg.model.includes("gemini")
                        ? "bg-amber-500/10 text-amber-700 dark:text-amber-300 border border-amber-500/20"
                        : "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/20"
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
                  <div className="mt-3 pt-2.5 border-t border-border/60 space-y-1.5">
                    <span className="text-[10px] font-bold text-muted-foreground uppercase flex items-center gap-1">
                      <FileText className="h-3 w-3" />
                      Referenced Messages
                    </span>
                    {msg.sources.map((src) => (
                      <button
                        type="button"
                        key={`${src.account_id}:${src.email_id}`}
                        onClick={() => onOpenSource({ account_id: src.account_id, email_id: src.email_id })}
                        className="block w-full p-2.5 bg-background/80 rounded-xl border border-border text-left text-xs text-foreground space-y-1 hover:border-primary transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                        aria-label={`Open email: ${src.subject}`}
                      >
                        <div className="flex items-center justify-between gap-1">
                          <div className="font-semibold truncate">{src.subject}</div>
                          {src.cited && (
                            <span className="text-[9px] px-1.5 py-0.5 rounded bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 font-medium shrink-0">
                              Cited
                            </span>
                          )}
                        </div>
                        <blockquote className="italic text-[11px] text-muted-foreground border-l-2 border-primary pl-1.5">
                          {src.excerpt}
                        </blockquote>
                        <span className="text-[10px] text-primary font-medium">Open referenced email →</span>
                      </button>
                    ))}
                  </div>
                )}
                {/* Agentic Action Proposals */}
                {msg.actions && msg.actions.length > 0 && (
                  <div className="mt-3 space-y-2 border-t border-border/40 pt-2.5">
                    <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground block">
                      ⚡ Suggested Actions
                    </span>
                    {msg.actions.map((act) => (
                      <div
                        key={act.id}
                        className="p-2.5 rounded-xl border border-primary/20 bg-primary/5 text-xs space-y-1.5"
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-semibold text-foreground truncate pr-2">
                            {act.title}
                          </span>
                          <span className="text-[9px] px-1.5 py-0.5 rounded-md font-medium bg-primary/10 text-primary shrink-0">
                            {act.action_type === "create_task" ? "Task" : act.action_type === "draft_reply" ? "Reply" : "Action"}
                          </span>
                        </div>
                        {act.action_type === "create_task" && (
                          <button
                            type="button"
                            onClick={() => handleExecuteTask(act)}
                            disabled={executedActionIds.has(act.id)}
                            className="w-full mt-1 py-1 px-2.5 rounded-lg text-xs font-semibold bg-primary text-primary-foreground hover:opacity-90 disabled:opacity-60 transition-opacity flex items-center justify-center gap-1.5"
                          >
                            <CheckSquare className="h-3.5 w-3.5" />
                            <span>{executedActionIds.has(act.id) ? "✓ Task Added" : "+ Add to Tasks"}</span>
                          </button>
                        )}
                        {act.action_type === "draft_reply" && (
                          <button
                            type="button"
                            onClick={() => handleExecuteDraftReply(act)}
                            className="w-full mt-1 py-1 px-2.5 rounded-lg text-xs font-semibold bg-emerald-600 text-white hover:bg-emerald-700 transition-colors flex items-center justify-center gap-1.5"
                          >
                            <Mail className="h-3.5 w-3.5" />
                            <span>Open in Compose →</span>
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
                {msg.uncertainty && (
                  <p className="mt-2 text-xs text-amber-600 dark:text-amber-400" role="status">
                    The available messages may not fully answer this question.
                  </p>
                )}
              </div>
            </div>
          ))}
          {isLoading && (
            <div className="flex items-center gap-2 text-xs text-muted-foreground animate-pulse p-2">
              <Bot className="h-4 w-4 text-primary" />
              <span>Finding relevant messages and generating response...</span>
            </div>
          )}
          {errorMessage && (
            <div className="flex items-start gap-2 rounded-xl border border-destructive/20 bg-destructive/10 p-3 text-xs text-destructive" role="alert">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{errorMessage}</span>
            </div>
          )}
        </div>

        {/* Input Box */}
        <form onSubmit={handleSubmit} className="p-3 border-t border-border bg-background">
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={inputQuery}
              onChange={(e) => setInputQuery(e.target.value)}
              placeholder="Ask about deadlines, summaries, senders..."
              aria-label="Ask the email assistant"
              className="flex-1 bg-muted/50 focus:bg-background border border-border rounded-xl px-3.5 py-2 text-xs text-foreground focus:ring-1 focus:ring-primary focus:outline-none placeholder:text-muted-foreground"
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
    </>
  );
};
