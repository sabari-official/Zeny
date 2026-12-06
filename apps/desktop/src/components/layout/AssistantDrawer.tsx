import React, { useState, useEffect, useRef } from "react";
import {
  X,
  Send,
  Bot,
  Shield,
  FileText,
  AlertCircle,
  Sparkles,
  CheckSquare,
  Mail,
  Mic,
  MicOff,
  Volume2,
  VolumeX,
  Copy,
  Check,
  Edit2,
  RotateCw,
} from "lucide-react";
import {
  AssistantActionProposal,
  AssistantContextMode,
  AssistantMessageItem,
  EmailItem,
} from "../../types";
import { secureFetch } from "../../services/apiClient";

interface SpeechRecognitionEventLike extends Event {
  results: ArrayLike<ArrayLike<{ transcript: string }>>;
}

interface SpeechRecognitionLike {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

type SpeechRecognitionConstructor = new () => SpeechRecognitionLike;
type WindowWithSpeechRecognition = Window & {
  SpeechRecognition?: SpeechRecognitionConstructor;
  webkitSpeechRecognition?: SpeechRecognitionConstructor;
};

interface AssistantDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  selectedEmail: EmailItem | null;
  accountIds: string[];
  privacyMode: "local_only" | "cloud_allowed";
  onPrivacyModeChange?: (mode: "local_only" | "cloud_allowed") => void;
  onOpenSource: (source: { account_id: string; email_id: string }) => void;
  onDraftReply?: (reply: {
    to: string;
    subject: string;
    body: string;
    emailId?: string;
    accountId?: string;
  }) => void;
  onTaskCreated?: () => void;
  width?: number;
  onResize?: (width: number) => void;
  onSwitchToTasks?: () => void;
  tasksCount?: number;
}

const QUICK_SUGGESTIONS = [
  {
    label: "⚡ Needs Reply Today",
    query: "What emails need my urgent reply or have approaching deadlines?",
  },
  {
    label: "💳 Banking & Bills",
    query: "Summarize recent financial statements, invoices, and payment receipts.",
  },
  {
    label: "🎓 Jobs & Placements",
    query: "Show me recent career opportunities, interviews, and updates.",
  },
  {
    label: "🔒 Security & Alerts",
    query: "Are there any recent sign-in alerts or critical security notices?",
  },
];

interface ExecutiveAnswerViewProps {
  content: string;
  sources?: Array<{
    email_id: string;
    thread_id?: string;
    account_id: string;
    subject: string;
    excerpt: string;
    cited?: boolean;
  }>;
  onOpenSource: (source: { account_id: string; email_id: string }) => void;
}

const ExecutiveAnswerView: React.FC<ExecutiveAnswerViewProps> = ({
  content,
  sources = [],
  onOpenSource,
}) => {
  const hasExecutiveSections =
    /###\s*(?:📌\s*)?Executive Summary/i.test(content) ||
    /###\s*(?:📊\s*)?Key Signals/i.test(content) ||
    /###\s*(?:⚡\s*)?(?:Action Items|Recommended Next Steps)/i.test(content);

  const renderInlineTokens = (text: string) => {
    const parts = text.split(/(\[\d+\])/g);
    return parts.map((part, i) => {
      const match = part.match(/^\[(\d+)\]$/);
      if (match) {
        const index = parseInt(match[1], 10) - 1;
        const src = sources[index];
        if (src) {
          return (
            <button
              key={i}
              type="button"
              onClick={() => onOpenSource({ account_id: src.account_id, email_id: src.email_id })}
              className="inline-flex items-center mx-0.5 px-1.5 py-0.5 rounded-md bg-primary/12 hover:bg-primary/20 text-primary text-[10px] font-mono font-bold border border-primary/25 transition-colors cursor-pointer align-baseline"
              title={`Open cited email: ${src.subject}`}
            >
              [{match[1]}]
            </button>
          );
        }
      }
      const boldAndCode = part.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
      return boldAndCode.map((token, tidx) => {
        if (token.startsWith("**") && token.endsWith("**")) {
          return (
            <strong key={`${i}-${tidx}`} className="font-semibold text-foreground">
              {token.slice(2, -2)}
            </strong>
          );
        }
        if (token.startsWith("`") && token.endsWith("`")) {
          return (
            <span
              key={`${i}-${tidx}`}
              className="font-medium text-foreground/90 bg-muted/80 px-1.5 py-0.5 rounded text-[11px]"
            >
              {token.slice(1, -1)}
            </span>
          );
        }
        return token;
      });
    });
  };

  if (!hasExecutiveSections) {
    const paragraphs = content
      .split(/\n{2,}/)
      .map((p) => p.trim())
      .filter(Boolean);
    return (
      <div className="space-y-2.5 text-[12.5px] leading-relaxed text-foreground/95 break-words [overflow-wrap:anywhere]">
        {paragraphs.map((para, idx) => {
          const lines = para.split("\n").map((l) => l.trim()).filter(Boolean);
          const isList = lines.length > 0 && lines.every((l) => /^[-*•]\s+/.test(l) || /^\d+\.\s+/.test(l));
          if (isList) {
            return (
              <ul key={idx} className="space-y-1.5 pl-1">
                {lines.map((line, lidx) => (
                  <li key={lidx} className="flex items-start gap-2">
                    <span className="mt-1.5 h-1.5 w-1.5 rounded-full bg-primary/70 shrink-0" />
                    <span className="min-w-0 flex-1">{renderInlineTokens(line.replace(/^(?:[-*•]|\d+\.)\s+/, ""))}</span>
                  </li>
                ))}
              </ul>
            );
          }
          if (para.startsWith("### ")) {
            return (
              <h4 key={idx} className="text-[11px] font-bold uppercase tracking-wider text-primary pt-1">
                {para.replace(/^###\s+/, "")}
              </h4>
            );
          }
          return (
            <p key={idx} className="leading-relaxed">
              {renderInlineTokens(para)}
            </p>
          );
        })}
      </div>
    );
  }

  const summaryMatch = content.match(
    /###\s*(?:📌\s*)?Executive Summary\s*([\s\S]*?)(?=###\s*(?:📊\s*)?Key Signals|###\s*(?:⚡\s*)?(?:Action Items|Recommended Next Steps)|$)/i
  );
  const signalsMatch = content.match(
    /###\s*(?:📊\s*)?Key Signals\s*([\s\S]*?)(?=###\s*(?:⚡\s*)?(?:Action Items|Recommended Next Steps)|$)/i
  );
  const actionsMatch = content.match(/###\s*(?:⚡\s*)?(?:Action Items|Recommended Next Steps)[^\n]*\s*([\s\S]*?)$/i);

  const summaryText = summaryMatch ? summaryMatch[1].trim() : "";
  const signalsText = signalsMatch ? signalsMatch[1].trim() : "";
  const actionsText = actionsMatch ? actionsMatch[1].trim() : "";

  const signalLines = signalsText
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l.length > 0)
    .reduce<string[]>((acc, line) => {
      if (/^(?:[-*•]|\d+\.)\s+/.test(line) || acc.length === 0) {
        acc.push(line.replace(/^(?:[-*•]|\d+\.)\s+/, ""));
      } else {
        acc[acc.length - 1] = `${acc[acc.length - 1]} ${line}`;
      }
      return acc;
    }, []);

  return (
    <div className="space-y-3 text-xs leading-relaxed min-w-0 [overflow-wrap:anywhere]">
      {summaryText && (
        <div className="border-l-2 border-primary pl-3 py-0.5 space-y-1">
          <div className="text-[10px] font-bold uppercase tracking-wider text-primary">
            Executive Summary
          </div>
          <div className="text-[12.5px] text-foreground font-medium leading-relaxed">
            {renderInlineTokens(summaryText)}
          </div>
        </div>
      )}

      {signalLines.length > 0 && (
        <div className="space-y-1.5 min-w-0">
          <div className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground px-0.5">
            Key Signals
          </div>
          <div className="rounded-xl bg-card/90 border border-border/80 divide-y divide-border/50 overflow-hidden">
            {signalLines.map((cleanLine, idx) => {
              const structured = cleanLine.match(/^\*\*([^*]+)\*\*\s*\((?:`([^`]+)`|([^)]+))\)\s*:\s*([\s\S]+)$/);
              if (structured) {
                const sender = structured[1].trim();
                const subj = (structured[2] || structured[3] || "").trim();
                const detail = structured[4].trim();
                return (
                  <div key={idx} className="px-3 py-2.5 space-y-1 min-w-0 hover:bg-muted/30 transition-colors">
                    <div className="flex items-center justify-between gap-2 min-w-0">
                      <span className="font-semibold text-[11.5px] text-foreground truncate">{sender}</span>
                      {subj && (
                        <span className="text-[10px] text-muted-foreground truncate max-w-[58%] bg-muted/70 px-1.5 py-0.5 rounded">
                          {subj}
                        </span>
                      )}
                    </div>
                    <div className="text-[11.5px] text-foreground/85 leading-relaxed break-words">
                      {renderInlineTokens(detail)}
                    </div>
                  </div>
                );
              }
              return (
                <div key={idx} className="px-3 py-2.5 text-[11.5px] text-foreground/90 leading-relaxed break-words">
                  {renderInlineTokens(cleanLine)}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {actionsText && (
        <div className="rounded-xl bg-emerald-500/5 border border-emerald-500/20 px-3 py-2.5 space-y-1.5">
          <div className="text-[10px] font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
            Action Items &amp; Next Steps
          </div>
          <div className="space-y-1 text-[11.5px] text-foreground">
            {actionsText
              .split("\n")
              .map((l) => l.trim())
              .filter(Boolean)
              .map((line, idx) => (
                <div key={idx} className="flex items-start gap-2">
                  <span className="text-emerald-500 shrink-0 font-bold">•</span>
                  <span className="min-w-0 flex-1">{renderInlineTokens(line.replace(/^(?:[-*•]|\d+\.)\s+/, ""))}</span>
                </div>
              ))}
          </div>
        </div>
      )}
    </div>
  );
};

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
  width = 420,
  onResize,
  onSwitchToTasks: _onSwitchToTasks,
  tasksCount: _tasksCount,
}) => {
  const isResizingRef = useRef(false);

  const handleStartResize = (e: React.MouseEvent) => {
    e.preventDefault();
    isResizingRef.current = true;
    const startX = e.clientX;
    const startWidth = width;

    const onMouseMove = (moveEvent: MouseEvent) => {
      if (!isResizingRef.current) return;
      const delta = startX - moveEvent.clientX;
      const newWidth = Math.min(Math.max(startWidth + delta, 340), 750);
      onResize?.(newWidth);
    };

    const onMouseUp = () => {
      isResizingRef.current = false;
      window.removeEventListener("mousemove", onMouseMove);
      window.removeEventListener("mouseup", onMouseUp);
      if (onResize) {
        localStorage.setItem("zeny_right_panel_width", String(width));
      }
    };

    window.addEventListener("mousemove", onMouseMove);
    window.addEventListener("mouseup", onMouseUp);
  };
  const [contextMode, setContextMode] = useState<AssistantContextMode>(
    selectedEmail ? "selected_email" : "search_imported_emails"
  );
  const [inputQuery, setInputQuery] = useState("");
  const [messages, setMessages] = useState<AssistantMessageItem[]>([
    {
      id: "intro-msg",
      role: "assistant",
      content:
        "Hello! I am Zendaya, your executive email assistant. I analyze your mailboxes, detect urgent deadlines, and formulate structured answers.\n\nAsk me anything or choose a quick intelligence briefing below:",
    },
  ]);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [executedActionIds, setExecutedActionIds] = useState<Set<string>>(new Set());
  const [expandedSourcesByMsg, setExpandedSourcesByMsg] = useState<Record<string, boolean>>({});

  // Voice & Interaction states
  const [isListening, setIsListening] = useState(false);
  const [speakingMessageId, setSpeakingMessageId] = useState<string | null>(null);
  const [copiedMessageId, setCopiedMessageId] = useState<string | null>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (typeof messagesEndRef.current?.scrollIntoView === "function") {
      messagesEndRef.current.scrollIntoView({ behavior: "smooth" });
    }
  }, [messages, isLoading]);

  const toggleListening = () => {
    const speechWindow = window as WindowWithSpeechRecognition;
    const SpeechRecognition = speechWindow.SpeechRecognition || speechWindow.webkitSpeechRecognition;
    if (!SpeechRecognition) {
      alert("Speech recognition is not supported in this browser/environment.");
      return;
    }

    if (isListening) {
      recognitionRef.current?.stop();
      setIsListening(false);
    } else {
      const recognition = new SpeechRecognition();
      recognition.continuous = false;
      recognition.interimResults = false;
      recognition.lang = "en-US";

      recognition.onresult = (event: SpeechRecognitionEventLike) => {
        const transcript = event.results?.[0]?.[0]?.transcript || "";
        setInputQuery((prev) => (prev ? `${prev} ${transcript}` : transcript));
        setIsListening(false);
        inputRef.current?.focus();
      };
      recognition.onerror = () => setIsListening(false);
      recognition.onend = () => setIsListening(false);
      recognitionRef.current = recognition;
      try {
        recognition.start();
        setIsListening(true);
      } catch {
        setIsListening(false);
      }
    }
  };

  const toggleSpeak = (msgId: string, text: string) => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;

    if (speakingMessageId === msgId) {
      window.speechSynthesis.cancel();
      setSpeakingMessageId(null);
    } else {
      window.speechSynthesis.cancel();
      const cleanText = text
        .replace(/###|\*|\[\d+\]|<action>[\s\S]*?<\/action>/g, "")
        .replace(/📌|📊|⚡/g, "")
        .trim();
      const utterance = new SpeechSynthesisUtterance(cleanText);
      utterance.onend = () => setSpeakingMessageId(null);
      utterance.onerror = () => setSpeakingMessageId(null);
      setSpeakingMessageId(msgId);
      window.speechSynthesis.speak(utterance);
    }
  };

  const handleCopy = (msgId: string, text: string) => {
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      navigator.clipboard.writeText(text);
      setCopiedMessageId(msgId);
      setTimeout(() => setCopiedMessageId(null), 2000);
    }
  };

  const handleEditPrompt = (text: string) => {
    setInputQuery(text);
    inputRef.current?.focus();
  };

  const handleExecuteTask = async (act: AssistantActionProposal) => {
    const accountId = act.payload.account_id;
    if (typeof accountId !== "string") return;
    const title = act.payload.title;
    const description = act.payload.description;
    const sourceEmailId = act.payload.source_email_id;
    try {
      const res = await secureFetch("/tasks", {
        method: "POST",
        body: JSON.stringify({
          account_id: accountId,
          title: typeof title === "string" ? title : act.title,
          description: typeof description === "string" ? description : undefined,
          source_email_id: typeof sourceEmailId === "string" ? sourceEmailId : undefined,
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
      const payloadText = (key: string) => {
        const value = act.payload[key];
        return typeof value === "string" ? value : "";
      };
      onDraftReply({
        to: payloadText("to"),
        subject: payloadText("subject"),
        body: payloadText("body"),
        emailId: payloadText("email_id") || undefined,
        accountId: payloadText("account_id") || undefined,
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
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const executeAssistantQuery = async (queryText: string, forcedPrivacyMode?: "local_only" | "cloud_allowed") => {
    const query = queryText.trim();
    if (!query || isLoading) return;

    const userMessage: AssistantMessageItem = {
      id: Date.now().toString(),
      role: "user",
      content: query,
    };
    setMessages((prev) => [...prev, userMessage]);
    setInputQuery("");
    setIsLoading(true);
    setErrorMessage(null);

    const effectivePrivacy = forcedPrivacyMode || privacyMode;
    const scopedAccountIds = selectedEmail ? [selectedEmail.account_id] : accountIds;
    const response = await secureFetch<{
      answer: string;
      sources: Array<{
        email_id: string;
        thread_id: string;
        account_id: string;
        subject: string;
        excerpt: string;
        cited?: boolean;
      }>;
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
        privacy_mode: effectivePrivacy,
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

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void executeAssistantQuery(inputQuery);
  };

  const handleRegenerateLast = (forcedMode?: "local_only" | "cloud_allowed") => {
    const userMessages = messages.filter((m) => m.role === "user");
    if (userMessages.length > 0) {
      const lastUserMsg = userMessages[userMessages.length - 1];
      void executeAssistantQuery(lastUserMsg.content, forcedMode);
    }
  };

  return (
    <>
      {/* Mobile backdrop */}
      <div
        className="fixed inset-0 bg-black/50 backdrop-blur-xs z-40 lg:hidden"
        onClick={onClose}
        aria-hidden="true"
      />

      <aside
        style={width ? { width: `${width}px` } : undefined}
        className="fixed lg:static inset-y-0 right-0 w-full lg:w-auto border-l border-border bg-card flex flex-col h-full shadow-elevation-3 z-40 transition-all select-none animate-kinetic-fade relative shrink-0"
        aria-label="Email help"
      >
        {/* Left Drag Handle */}
        <div
          onMouseDown={handleStartResize}
          className="hidden lg:flex absolute top-0 -left-1.5 w-3 h-full cursor-col-resize hover:bg-primary/25 active:bg-primary/50 transition-all z-30 items-center justify-center select-none group"
          title="Drag to resize assistant panel"
        >
          <div className="w-1 h-12 rounded-full bg-border/80 group-hover:bg-primary group-active:bg-primary transition-all group-hover:scale-y-125 shadow-2xs" />
        </div>

        {/* Header - Dedicated Single-Purpose Header */}
        <div className="p-3.5 border-b border-border flex items-center justify-between bg-card">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-primary/10 border border-primary/20 flex items-center justify-center text-primary shadow-2xs">
              <Sparkles className="w-4 h-4" />
            </div>
            <div className="flex flex-col">
              <div className="flex items-center gap-2">
                <span className="text-sm font-bold text-foreground tracking-tight">Zendaya</span>
                <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" title="Online & Ready" />
              </div>
                <span className="text-[10px] text-muted-foreground font-medium">Help with your email</span>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-accent text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
            title="Close Panel (Esc)"
            aria-label="Close Assistant"
          >
            <X className="h-4 w-4" />
          </button>
        </div>



        {/* Quick Suggestion Prompt Chips */}
        <div className="px-3 pt-2 pb-1 border-b border-border/40 bg-background/50 flex flex-wrap gap-1.5">
          {QUICK_SUGGESTIONS.map((sug) => (
            <button
              key={sug.label}
              type="button"
              onClick={() => void executeAssistantQuery(sug.query)}
              disabled={isLoading}
              className="text-[10px] px-2.5 py-1 rounded-full bg-muted/70 hover:bg-muted border border-border text-foreground transition-all flex items-center gap-1 disabled:opacity-50 cursor-pointer"
            >
              <span>{sug.label}</span>
            </button>
          ))}
        </div>

        {/* Messages Scroll Area */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {messages.map((msg) => (
            <div
              key={msg.id}
              className={`flex flex-col ${msg.role === "user" ? "items-end" : "items-start"}`}
            >
              <div
                className={`rounded-2xl p-3.5 text-xs leading-relaxed shadow-2xs min-w-0 overflow-hidden break-words ${
                  msg.role === "user"
                    ? "max-w-[88%] bg-primary text-primary-foreground rounded-br-none font-medium"
                    : "w-full bg-muted/65 text-foreground rounded-bl-none border border-border/80"
                }`}
              >
                {/* Assistant Message Header Bar */}
                {msg.role === "assistant" && msg.model && (
                  <div className="flex items-center justify-between gap-1.5 mb-2 pb-1.5 border-b border-border/40">
                    <span
                      className={`text-[9px] px-2 py-0.5 rounded-full font-semibold flex items-center gap-1 ${
                        msg.model === "zeny-smart-synthesis"
                          ? "bg-amber-500/10 text-amber-700 dark:text-amber-300 border border-amber-500/20"
                          : msg.model.includes("gemini")
                          ? "bg-amber-500/10 text-amber-700 dark:text-amber-300 border border-amber-500/20"
                          : "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/20"
                      }`}
                    >
                      {msg.model === "zeny-smart-synthesis" ? (
                        <>
                          <AlertCircle className="h-2.5 w-2.5" />
                          <span>Quick mail search</span>
                        </>
                      ) : msg.model.includes("gemini") ? (
                        <>
                          <Sparkles className="h-2.5 w-2.5" />
                          <span>Online help</span>
                        </>
                      ) : (
                        <>
                          <Shield className="h-2.5 w-2.5" />
                          <span>On this laptop</span>
                        </>
                      )}
                    </span>

                    {/* Speech & Copy Action Tools */}
                    <div className="flex items-center gap-1 text-muted-foreground">
                      <button
                        type="button"
                        onClick={() => toggleSpeak(msg.id, msg.content)}
                        className="p-1 rounded-md hover:bg-black/5 dark:hover:bg-white/10 text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
                        title={speakingMessageId === msg.id ? "Stop voice playback" : "Read aloud"}
                      >
                        {speakingMessageId === msg.id ? (
                          <VolumeX className="h-3 w-3 text-primary animate-pulse" />
                        ) : (
                          <Volume2 className="h-3 w-3" />
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleCopy(msg.id, msg.content)}
                        className="p-1 rounded-md hover:bg-black/5 dark:hover:bg-white/10 text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
                        title="Copy answer"
                      >
                        {copiedMessageId === msg.id ? (
                          <Check className="h-3 w-3 text-emerald-500" />
                        ) : (
                          <Copy className="h-3 w-3" />
                        )}
                      </button>
                    </div>
                  </div>
                )}

                {msg.role === "assistant" && msg.model === "zeny-smart-synthesis" && (
                  <p className="mb-2 text-[10px] text-amber-700 dark:text-amber-300" role="status">
                    The AI helper didn’t respond. This is a basic summary of matching messages.
                  </p>
                )}

                {/* User Message Edit Tool */}
                {msg.role === "user" && (
                  <div className="flex items-center justify-between gap-2 mb-1 opacity-80">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-primary-foreground/80">
                      You
                    </span>
                    <button
                      type="button"
                      onClick={() => handleEditPrompt(msg.content)}
                      className="p-0.5 rounded hover:bg-white/20 text-primary-foreground/90 transition-colors cursor-pointer"
                      title="Edit this question"
                    >
                      <Edit2 className="h-3 w-3" />
                    </button>
                  </div>
                )}

                {/* Structured Content Body */}
                <ExecutiveAnswerView
                  content={msg.content}
                  sources={msg.sources}
                  onOpenSource={onOpenSource}
                />

                {/* Citations & Evidence Excerpts */}
                {msg.sources && msg.sources.length > 0 && (
                  <div className="mt-3 pt-2.5 border-t border-border/60 space-y-2 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10px] font-bold text-muted-foreground uppercase flex items-center gap-1">
                        <FileText className="h-3 w-3" />
                        Referenced Messages ({msg.sources.length})
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedSourcesByMsg((prev) => ({ ...prev, [msg.id]: !prev[msg.id] }))
                        }
                        className="text-[10px] font-semibold text-primary hover:underline cursor-pointer"
                      >
                        {expandedSourcesByMsg[msg.id] ? "Hide excerpts" : "Show excerpts"}
                      </button>
                    </div>

                    {!expandedSourcesByMsg[msg.id] ? (
                      <div className="flex flex-wrap gap-1.5">
                        {msg.sources.map((src, sIdx) => (
                          <button
                            type="button"
                            key={`${src.account_id}:${src.email_id}`}
                            onClick={() =>
                              onOpenSource({ account_id: src.account_id, email_id: src.email_id })
                            }
                            className="inline-flex items-center gap-1.5 max-w-full px-2.5 py-1 rounded-lg bg-background/90 border border-border hover:border-primary/60 text-left text-[11px] text-foreground transition-colors cursor-pointer"
                            aria-label={`Open email: ${src.subject}`}
                            title={src.excerpt}
                          >
                            <span className="font-mono text-[10px] font-bold text-primary shrink-0">
                              [{sIdx + 1}]
                            </span>
                            <span className="truncate max-w-[200px] font-medium">{src.subject}</span>
                            {src.cited && (
                              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 shrink-0" title="Cited" />
                            )}
                          </button>
                        ))}
                      </div>
                    ) : (
                      <div className="space-y-1.5">
                        {msg.sources.map((src, sIdx) => (
                          <button
                            type="button"
                            key={`${src.account_id}:${src.email_id}`}
                            onClick={() =>
                              onOpenSource({ account_id: src.account_id, email_id: src.email_id })
                            }
                            className="block w-full p-2.5 bg-background/85 rounded-xl border border-border text-left text-xs text-foreground space-y-1 hover:border-primary transition-colors focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary cursor-pointer min-w-0 overflow-hidden"
                            aria-label={`Open email: ${src.subject}`}
                          >
                            <div className="flex items-center justify-between gap-2 min-w-0">
                              <div className="font-semibold truncate text-[11px]">
                                <span className="font-mono text-primary mr-1">[{sIdx + 1}]</span>
                                {src.subject}
                              </div>
                              {src.cited && (
                                <span className="text-[9px] px-1.5 py-0.5 rounded bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 font-medium shrink-0">
                                  Cited
                                </span>
                              )}
                            </div>
                            <blockquote className="text-[10.5px] text-muted-foreground border-l-2 border-primary/70 pl-2 line-clamp-2 break-words">
                              {src.excerpt}
                            </blockquote>
                          </button>
                        ))}
                      </div>
                    )}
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
                          <span className="font-semibold text-foreground truncate pr-2 text-[11px]">
                            {act.title}
                          </span>
                          <span className="text-[9px] px-1.5 py-0.5 rounded-md font-medium bg-primary/10 text-primary shrink-0">
                            {act.action_type === "create_task"
                              ? "Task"
                              : act.action_type === "draft_reply"
                              ? "Reply"
                              : "Action"}
                          </span>
                        </div>
                        {act.action_type === "create_task" && (
                          <button
                            type="button"
                            onClick={() => void handleExecuteTask(act)}
                            disabled={executedActionIds.has(act.id)}
                            className="w-full flex items-center justify-center gap-1.5 py-1.5 rounded-lg bg-primary text-primary-foreground font-semibold text-xs hover:opacity-90 disabled:opacity-50 transition-all cursor-pointer"
                          >
                            <CheckSquare className="h-3.5 w-3.5" />
                            <span>
                              {executedActionIds.has(act.id) ? "Task Created" : "Add to Action Items"}
                            </span>
                          </button>
                        )}
                        {act.action_type === "draft_reply" && (
                          <button
                            type="button"
                            onClick={() => handleExecuteDraftReply(act)}
                            className="w-full flex items-center justify-center gap-1.5 py-1.5 rounded-lg bg-primary text-primary-foreground font-semibold text-xs hover:opacity-90 transition-all cursor-pointer"
                          >
                            <Mail className="h-3.5 w-3.5" />
                            <span>Draft Reply in Compose</span>
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}

                {msg.uncertainty && (
                  <p className="mt-2 text-[11px] text-amber-600 dark:text-amber-400" role="status">
                    The available messages may not fully answer this question.
                  </p>
                )}
              </div>
            </div>
          ))}

          {isLoading && (
            <div className="flex items-center gap-2 text-xs text-muted-foreground animate-pulse p-2">
              <Bot className="h-4 w-4 text-primary" />
              <span>Looking through your messages…</span>
            </div>
          )}

          {errorMessage && (
            <div
              className="flex flex-col gap-2 rounded-xl border border-destructive/20 bg-destructive/10 p-3 text-xs text-destructive shadow-2xs"
              role="alert"
            >
              <div className="flex items-start gap-2">
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                <span className="leading-relaxed">{errorMessage}</span>
              </div>
              {privacyMode === "local_only" && onPrivacyModeChange && (
                <button
                  type="button"
                  onClick={() => {
                    onPrivacyModeChange("cloud_allowed");
                    handleRegenerateLast("cloud_allowed");
                  }}
                  className="self-start mt-1 px-3 py-1.5 rounded-lg bg-primary text-primary-foreground font-semibold text-[11px] hover:opacity-90 flex items-center gap-1.5 shadow-xs cursor-pointer"
                >
                  <Sparkles className="w-3 h-3" />
                  <span>Try online help</span>
                </button>
              )}
            </div>
          )}

          <div ref={messagesEndRef} />
        </div>

        {/* Model Selector & Input Controls */}
        <div className="p-3 border-t border-border bg-card space-y-2">
          {/* Model Selector Pill (ChatGPT / Gemini style) */}
          <div className="flex items-center justify-between px-1">
            <div className="flex items-center gap-1 bg-muted/60 p-0.5 rounded-xl border border-border text-[11px]">
              <button
                type="button"
                onClick={() => onPrivacyModeChange?.("local_only")}
                className={`px-2.5 py-1 rounded-lg text-xs font-medium transition-all flex items-center gap-1.5 cursor-pointer ${
                  privacyMode === "local_only"
                    ? "bg-card text-foreground shadow-xs font-bold"
                    : "text-muted-foreground hover:text-foreground"
                }`}
                title="Keep your message on this laptop while getting a suggestion"
              >
                <span>On this laptop</span>
              </button>
              <button
                type="button"
                onClick={() => onPrivacyModeChange?.("cloud_allowed")}
                className={`px-2.5 py-1 rounded-lg text-xs font-medium transition-all flex items-center gap-1.5 cursor-pointer ${
                  privacyMode === "cloud_allowed"
                    ? "bg-primary text-primary-foreground shadow-xs font-bold"
                    : "text-muted-foreground hover:text-foreground"
                }`}
                title="Selected message details may be sent to Google for an online suggestion"
              >
                <span>Online help</span>
              </button>
            </div>

            <span className="text-[10px] text-muted-foreground font-medium">
              {privacyMode === "cloud_allowed" ? "Message details go to Google" : "Message stays on this laptop"}
            </span>
          </div>
          {isListening && (
            <div className="flex items-center gap-2 text-[11px] text-red-500 font-semibold animate-pulse px-1">
              <span className="w-2 h-2 rounded-full bg-red-500 animate-ping" />
              <span>Listening to speech... speak your question now</span>
            </div>
          )}
          <form onSubmit={handleSubmit} className="flex items-center gap-2">
            <input
              ref={inputRef}
              type="text"
              value={inputQuery}
              onChange={(e) => setInputQuery(e.target.value)}
              placeholder="Ask about your messages…"
              aria-label="Ask the email assistant"
              className="flex-1 bg-muted/50 focus:bg-background border border-border rounded-xl px-3.5 py-2 text-xs text-foreground focus:ring-1 focus:ring-primary focus:outline-hidden placeholder:text-muted-foreground"
            />

            {/* Voice Dictation (Speech to Text) */}
            <button
              type="button"
              onClick={toggleListening}
              className={`p-2 rounded-xl border transition-colors cursor-pointer ${
                isListening
                  ? "bg-red-500 text-white border-red-600 animate-pulse"
                  : "bg-muted/70 hover:bg-muted border-border text-muted-foreground hover:text-foreground"
              }`}
              title={isListening ? "Stop listening" : "Ask using your voice"}
            >
              {isListening ? <MicOff className="h-3.5 w-3.5" /> : <Mic className="h-3.5 w-3.5" />}
            </button>

            {/* Regenerate Last Response */}
            {messages.length > 1 && (
              <button
                type="button"
                onClick={() => handleRegenerateLast()}
                disabled={isLoading}
                className="p-2 rounded-xl border border-border bg-muted/70 hover:bg-muted text-muted-foreground hover:text-foreground disabled:opacity-40 transition-colors cursor-pointer"
                title="Regenerate answer"
              >
                <RotateCw className={`h-3.5 w-3.5 ${isLoading ? "animate-spin" : ""}`} />
              </button>
            )}

            {/* Send Query */}
            <button
              type="submit"
              disabled={!inputQuery.trim() || isLoading}
              className="p-2.5 rounded-xl bg-primary text-primary-foreground disabled:opacity-40 hover:opacity-90 transition-opacity shadow-2xs shrink-0 cursor-pointer"
              aria-label="Send query"
            >
              <Send className="h-3.5 w-3.5" />
            </button>
          </form>
        </div>
      </aside>
    </>
  );
};
