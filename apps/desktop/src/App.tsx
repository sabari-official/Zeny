import React, { useState, useMemo, useEffect, useCallback, useRef } from "react";
import { listen } from "@tauri-apps/api/event";
import { TitleBar } from "./components/layout/TitleBar";
import { Header } from "./components/layout/Header";
import { Sidebar } from "./components/layout/Sidebar";
import { Toolbar } from "./components/layout/Toolbar";
import { EmailRowList } from "./components/layout/EmailRowList";
import { ReadingPane } from "./components/layout/ReadingPane";
import { ComposeModal } from "./components/layout/ComposeModal";
import { KeyboardShortcutsModal } from "./components/layout/KeyboardShortcutsModal";
import { AssistantDrawer } from "./components/layout/AssistantDrawer";
import { TasksDrawer, ActionItemUI } from "./components/layout/TasksDrawer";
import { BrainConsoleView } from "./components/layout/BrainConsoleView";
import { ExecutiveBriefing } from "./components/layout/ExecutiveBriefing";
import { CompactDispatchWidget } from "./components/layout/CompactDispatchWidget";
import {
  getDesktopLaunchMode,
  expandToFullDesktopWorkspace,
  dismissDesktopDispatch,
  isTauriEnvironment,
  startGmailAccountAuthorization,
} from "./services/desktopService";
import {
  EmailItem,
  AccountItem,
  AIClassificationMetadata,
  CategoryKey,
  SubcategoryKey,
  CategorySummaryItem,
} from "./types";
import { classifyEmail, CATEGORY_DEFINITIONS, humanizeCategorySlug } from "./services/classificationEngine";
import { secureFetch } from "./services/apiClient";
import { useMailboxStore } from "./stores/mailboxStore";
import { useAccountStore } from "./stores/accountStore";
import { useUIStore } from "./stores/uiStore";
import { RealtimeToast } from "./components/ui/RealtimeToast";
import { EmailNotificationRunner } from "./services/EmailNotificationRunner";
import { ErrorBoundary } from "./components/ui/ErrorBoundary";
import { ArrowLeft } from "lucide-react";

const ACCOUNT_COLORS = ["#2563eb", "#10b981", "#8b5cf6", "#ef4444", "#f59e0b", "#06b6d4"];
const EMAIL_PAGE_SIZE = 100;

interface RawEmailResponse {
  id: string;
  gmail_account_id: string;
  thread_id: string;
  from_name: string | null;
  from_address: string;
  subject: string | null;
  snippet: string | null;
  internal_date: string;
  is_unread: boolean;
  is_starred: boolean;
  provider_labels: string[];
  ai_category?: CategoryKey | null;
  ai_subcategory?: SubcategoryKey | null;
  ai_priority?: "critical" | "high" | "normal" | "low" | null;
  ai_intent?: string | null;
  ai_summary?: string | null;
  is_urgent?: boolean;
  needs_reply_soon?: boolean;
  is_action_required?: boolean;
}

interface RawEmailDetailResponse extends RawEmailResponse {
  body_text: string | null;
  body_html_sanitized?: string | null;
  recipients: Array<{ type: string; name: string | null; address: string }>;
  attachments: Array<{ id: string; filename: string; mime_type: string; size_bytes: number }>;
  suggested_replies?: string[];
}

function classifyStoredEmail(item: RawEmailResponse): AIClassificationMetadata {
  const categoryKey = item.ai_category as CategoryKey | null | undefined;
  const category = categoryKey ? CATEGORY_DEFINITIONS[categoryKey] : undefined;
  if (!categoryKey) {
    return classifyEmail({
      subject: item.subject,
      snippet: item.snippet,
      from_address: item.from_address,
      from_name: item.from_name,
      provider_labels: item.provider_labels,
    });
  }

  const subcategory = item.ai_subcategory || "direct_correspondence";
  return {
    category: categoryKey,
    category_label: category?.label || humanizeCategorySlug(categoryKey),
    subcategory,
    subcategory_label: category?.subcategories[subcategory] || humanizeCategorySlug(subcategory),
    intent: item.ai_intent || item.snippet || item.subject || "Incoming Message",
    priority: item.ai_priority || "normal",
    action_status: item.is_action_required
      ? "action_required"
      : item.needs_reply_soon
        ? "reply_needed"
        : "none",
    is_urgent: Boolean(item.is_urgent),
    needs_reply_soon: Boolean(item.needs_reply_soon),
    is_action_required: Boolean(item.is_action_required),
    is_spam_or_suspicious: false,
    confidence: 0.95,
  };
}

interface RawTaskResponse {
  id: string;
  title: string;
  description: string | null;
  due_at: string | null;
  due_date_evidence: string | null;
  status: ActionItemUI["status"];
  confidence: number | null;
}

interface EmailCountsResponse {
  total: number;
  unread: number;
  starred: number;
  urgent: number;
  action_required: number;
  reply_soon: number;
}

export const App: React.FC = () => {
  // Decoupled Zustand Stores (Task 5.1)
  const {
    emails,
    setEmails,
    selectedEmail,
    setSelectedEmail,
    currentView,
    setCurrentView,
    activeQuickFilter,
    setActiveQuickFilter,
    sortBy,
    setSortBy,
    searchQuery,
    setSearchQuery,
    emailSearchQuery,
    setEmailSearchQuery,
    emailOffset,
    setEmailOffset,
    hasNextEmailPage,
    setHasNextEmailPage,
    isLoading,
    setIsLoading,
    isSyncing,
    setIsSyncing,
  } = useMailboxStore();

  const {
    accounts,
    setAccounts,
    selectedAccountId,
    setSelectedAccountId,
  } = useAccountStore();

  const {
    theme,
    toggleTheme,
    isSidebarCollapsed,
    setIsSidebarCollapsed,
    isTasksOpen,
    setIsTasksOpen,
    isAssistantOpen,
    setIsAssistantOpen,
    assistantPrivacyMode,
    setAssistantPrivacyMode,
    isBrainConsoleOpen,
    setIsBrainConsoleOpen,
    syncNotice,
    setSyncNotice,
    rightPanelWidth,
    setRightPanelWidth,
    mailLoadErrors,
    setMailLoadErrors,
    composeState,
    setComposeState,
  } = useUIStore();

  // Local component state
  const [tasks, setTasks] = useState<ActionItemUI[]>([]);
  const [categories, setCategories] = useState<CategorySummaryItem[]>([]);
  const [emailCounts, setEmailCounts] = useState<EmailCountsResponse | null>(null);
  const [focusedEmailId, setFocusedEmailId] = useState<string | null>(null);
  const [isShortcutsOpen, setIsShortcutsOpen] = useState(false);
  const [isDispatchOnlyMode, setIsDispatchOnlyMode] = useState(false);
  const [isBackendReady, setIsBackendReady] = useState(false);
  const [isConnectingAccount, setIsConnectingAccount] = useState(false);
  const latestLoadId = useRef(0);
  const startupRetryTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const startupRetryCount = useRef(0);

  useEffect(() => {
    document.getElementById("startup-splash")?.remove();
  }, []);

  useEffect(() => {
    let active = true;
    let pollTimer: ReturnType<typeof setTimeout> | undefined;
    const deadline = Date.now() + 45_000;
    setIsLoading(true);

    const pollReady = async () => {
      try {
        const res = await secureFetch<{ ready: boolean }>("/ready");
        if (!active) return;
        if (res.ok && res.data?.ready) {
          setIsBackendReady(true);
          return;
        }
      } catch {
        // Keep waiting until the local backend finishes starting or the deadline expires.
      }
      if (!active) return;
      if (Date.now() >= deadline) {
        setIsBackendReady(true);
        return;
      }
      pollTimer = window.setTimeout(pollReady, 500);
    };

    void pollReady();
    return () => {
      active = false;
      if (pollTimer) window.clearTimeout(pollTimer);
    };
  }, [setIsLoading]);

  useEffect(() => {
    void getDesktopLaunchMode().then((mode) => {
      if (mode === "dispatch_only") {
        setIsDispatchOnlyMode(true);
      }
    });
  }, []);

  useEffect(() => {
    const timeout = window.setTimeout(() => {
      setEmailSearchQuery(searchQuery.trim());
      setEmailOffset(0);
    }, 300);
    return () => window.clearTimeout(timeout);
  }, [searchQuery]);

  // Load persisted accounts, mail and task records from the backend.
  const loadData = useCallback(async (isSilent = false) => {
    if (startupRetryTimer.current) {
      window.clearTimeout(startupRetryTimer.current);
      startupRetryTimer.current = null;
    }
    const loadId = ++latestLoadId.current;
    let scheduledStartupRetry = false;
    if (!isSilent) {
      setIsLoading(true);
    }
    try {
      const accRes = await secureFetch<Array<{ id: string; email_address: string; status: string; granted_scopes?: string[] }>>("/accounts");
      if (loadId !== latestLoadId.current) return;
      if (!accRes.ok || !Array.isArray(accRes.data)) {
        if (
          (accRes.error?.code === "APP_SESSION_STARTING" || accRes.status === 503) &&
          startupRetryCount.current < 10
        ) {
          startupRetryCount.current += 1;
          scheduledStartupRetry = true;
          startupRetryTimer.current = window.setTimeout(() => {
            void loadData(isSilent);
          }, 1500);
          return;
        }
        setMailLoadErrors([accRes.error?.message || "Zeny couldn’t reach your Gmail accounts. Try again."]);
        return;
      }
      const loadedAccounts: AccountItem[] = (accRes.ok && Array.isArray(accRes.data) ? accRes.data : []).map(
        (acc, idx) => ({
          id: acc.id,
          email_address: acc.email_address,
          status: acc.status,
          color: ACCOUNT_COLORS[idx % ACCOUNT_COLORS.length],
          granted_scopes: acc.granted_scopes,
        })
      );

      // Account selection: empty string defaults to All Accounts (Unified)
      let currentAccountId = selectedAccountId;
      if (currentAccountId && !loadedAccounts.some((a) => a.id === currentAccountId)) {
        currentAccountId = "";
        setSelectedAccountId("");
      }

      const params = new URLSearchParams({
        limit: String(EMAIL_PAGE_SIZE),
        offset: String(emailOffset),
      });
      if (currentAccountId) {
        params.set("account_id", currentAccountId);
      }
      if (emailSearchQuery) params.set("q", emailSearchQuery);
      if (currentView === "stream:unread") {
        params.set("unread_only", "true");
      } else if (currentView === "stream:read") {
        params.set("read_only", "true");
      } else if (currentView === "action:urgent") {
        params.set("urgent_only", "true");
      } else if (currentView === "action:reply_soon") {
        params.set("reply_soon_only", "true");
      } else if (currentView === "action:action_req") {
        params.set("action_required_only", "true");
      } else if (currentView.startsWith("cat:")) {
        params.set("category", currentView.slice("cat:".length));
      } else if (currentView.startsWith("subcat:")) {
        const [, targetCategory, targetSubcategory] = currentView.split(":");
        if (targetCategory) params.set("category", targetCategory);
        if (targetSubcategory) params.set("subcategory", targetSubcategory);
      }

      const emailFetchPromise = currentAccountId
        ? secureFetch<RawEmailResponse[]>(`/emails?${params.toString()}`)
        : secureFetch<RawEmailResponse[]>(`/emails/unified?${params.toString()}`);
      const categoriesPath = currentAccountId
        ? `/emails/categories?account_id=${encodeURIComponent(currentAccountId)}`
        : "/emails/categories";
      const countsPath = currentAccountId
        ? `/emails/counts?account_id=${encodeURIComponent(currentAccountId)}`
        : "/emails/counts";

      const [emailsRes, tasksRes, categoriesRes, countsRes] = await Promise.all([
        emailFetchPromise,
        secureFetch<RawTaskResponse[]>("/tasks?limit=200"),
        secureFetch<CategorySummaryItem[]>(categoriesPath),
        secureFetch<EmailCountsResponse>(countsPath),
      ]);
      if (loadId !== latestLoadId.current) return;

      setAccounts(loadedAccounts);
      setCategories(categoriesRes.ok && Array.isArray(categoriesRes.data) ? categoriesRes.data : []);
      if (countsRes.ok && countsRes.data) {
        setEmailCounts(countsRes.data);
      }

      setTasks(
        tasksRes.ok && Array.isArray(tasksRes.data)
          ? tasksRes.data.map((task) => ({
              id: task.id,
              title: task.title,
              description: task.description || undefined,
              due_at: task.due_at || undefined,
              due_date_evidence: task.due_date_evidence || undefined,
              status: task.status,
              confidence: task.confidence || undefined,
            }))
          : []
      );

      const retrievedEmails = emailsRes.ok && Array.isArray(emailsRes.data) ? emailsRes.data : [];
      if (!emailsRes.ok) {
        if (
          (emailsRes.error?.code === "APP_SESSION_STARTING" || emailsRes.status === 503) &&
          startupRetryCount.current < 10
        ) {
          startupRetryCount.current += 1;
          scheduledStartupRetry = true;
          startupRetryTimer.current = window.setTimeout(() => {
            void loadData(isSilent);
          }, 1500);
          return;
        }
        setMailLoadErrors([emailsRes.error?.message || "Zeny couldn’t load your saved messages. Try again."]);
      } else {
        startupRetryCount.current = 0;
        setMailLoadErrors([]);
      }
      if (emailsRes.ok) setHasNextEmailPage(retrievedEmails.length === EMAIL_PAGE_SIZE);

      if (emailsRes.ok && retrievedEmails.length > 0) {
        const mappedEmails: EmailItem[] = retrievedEmails.map((item) => {
          const matchingAccount = loadedAccounts.find((a) => a.id === item.gmail_account_id);
          const classification = classifyStoredEmail(item);

          return {
            id: item.id,
            account_id: item.gmail_account_id,
            account_email: matchingAccount?.email_address || "",
            account_color: matchingAccount?.color || "#2563eb",
            thread_id: item.thread_id,
            from_name: item.from_name || item.from_address || "Unknown",
            from_address: item.from_address || "",
            subject: item.subject || "(No Subject)",
            snippet: item.snippet || "",
            internal_date: item.internal_date || new Date().toISOString(),
            is_unread: Boolean(item.is_unread),
            is_starred: Boolean(item.is_starred),
            provider_labels: item.provider_labels || [],
            classification,
            summary: item.ai_summary || undefined,
          };
        });

        setEmails(mappedEmails);
      } else if (emailsRes.ok) {
        setEmails([]);
      }
    } catch {
      if (loadId === latestLoadId.current) {
        setMailLoadErrors(["Zeny couldn’t reach your saved messages. Check the connection and try again."]);
      }
    } finally {
      if (loadId === latestLoadId.current && !scheduledStartupRetry) setIsLoading(false);
    }
  }, [emailOffset, emailSearchQuery, selectedAccountId, currentView]);

  useEffect(() => {
    if (!isBackendReady) return;
    void loadData();
    return () => {
      if (startupRetryTimer.current) {
        window.clearTimeout(startupRetryTimer.current);
        startupRetryTimer.current = null;
      }
    };
  }, [isBackendReady, loadData]);

  // Periodic background sync: refresh inbox state seamlessly every 45s without full loader
  useEffect(() => {
    if (!isBackendReady) return;
    const interval = window.setInterval(() => {
      void loadData(true);
    }, 45000);
    return () => window.clearInterval(interval);
  }, [isBackendReady, loadData]);

  // Scoped Emails based on selectedAccountId
  const scopedEmails = useMemo(() => {
    if (!selectedAccountId) return emails;
    return emails.filter((e) => e.account_id === selectedAccountId);
  }, [emails, selectedAccountId]);

  // Derived counts for sidebar and header
  const unreadCount = useMemo(
    () => emailCounts?.unread ?? scopedEmails.filter((e) => e.is_unread).length,
    [emailCounts, scopedEmails]
  );
  const urgentCount = useMemo(
    () => emailCounts?.urgent ?? scopedEmails.filter((e) => e.classification?.is_urgent).length,
    [emailCounts, scopedEmails]
  );
  const replySoonCount = useMemo(
    () => emailCounts?.reply_soon ?? scopedEmails.filter((e) => e.classification?.needs_reply_soon).length,
    [emailCounts, scopedEmails]
  );
  const actionReqCount = useMemo(
    () => emailCounts?.action_required ?? scopedEmails.filter((e) => e.classification?.is_action_required).length,
    [emailCounts, scopedEmails]
  );
  const pendingTasksCount = useMemo(
    () => tasks.filter((t) => t.status !== "completed" && t.status !== "dismissed").length,
    [tasks]
  );

  // Filtered & Sorted emails
  const filteredEmails = useMemo(() => {
    const result = scopedEmails.filter((email) => {
      const intel = email.classification;

      // 1. Sidebar view filter
      if (currentView === "stream:unread" && !email.is_unread) return false;
      if (currentView === "stream:read" && email.is_unread) return false;
      if (currentView === "action:urgent" && !intel?.is_urgent) return false;
      if (currentView === "action:reply_soon" && !intel?.needs_reply_soon) return false;
      if (currentView === "action:action_req" && !intel?.is_action_required) return false;
      if (currentView === "action:spam" && !intel?.is_spam_or_suspicious) return false;

      if (currentView.startsWith("cat:")) {
        const targetCat = currentView.replace("cat:", "");
        if (intel?.category !== targetCat) return false;
      }

      if (currentView.startsWith("subcat:")) {
        const [, targetCategory, targetSubcategory] = currentView.split(":");
        if (intel?.category !== targetCategory || intel?.subcategory !== targetSubcategory) return false;
      }

      // 2. Quick Filter Chip filter
      if (activeQuickFilter === "urgent" && !intel?.is_urgent) return false;
      if (activeQuickFilter === "reply_soon" && !intel?.needs_reply_soon) return false;
      if (activeQuickFilter === "action_req" && !intel?.is_action_required) return false;
      if (activeQuickFilter === "career" && intel?.category !== "career_and_professional") return false;
      if (activeQuickFilter === "security" && intel?.category !== "security_and_system") return false;

      return true;
    });

    // Sort order
    result.sort((a, b) => {
      if (sortBy === "oldest") {
        return new Date(a.internal_date).getTime() - new Date(b.internal_date).getTime();
      }
      if (sortBy === "priority") {
        const order: Record<string, number> = { critical: 4, high: 3, normal: 2, low: 1 };
        const pA = order[a.classification?.priority || "normal"] || 2;
        const pB = order[b.classification?.priority || "normal"] || 2;
        return pB - pA;
      }
      if (sortBy === "sender") {
        return (a.from_name || "").localeCompare(b.from_name || "");
      }
      // default: newest first
      return new Date(b.internal_date).getTime() - new Date(a.internal_date).getTime();
    });

    return result;
  }, [scopedEmails, currentView, activeQuickFilter, sortBy]);

  const handleManualSync = useCallback(async (silent = false) => {
    if (isSyncing) return;
    if (!silent) {
      setIsSyncing(true);
      setSyncNotice(null);
    }
    try {
      const activeAccounts = accounts.filter((account) => account.status === "active");
      const matched = activeAccounts.filter((account) => account.id === selectedAccountId);
      const targets = matched.length > 0 ? matched : activeAccounts.slice(0, 1);
      if (targets.length === 0) {
        if (!silent) {
          setSyncNotice({ kind: "error", message: "No active Gmail account is selected for sync." });
        }
        return;
      }

      const outcomes: Array<{ address: string; ok: boolean; message?: string }> = [];
      for (const account of targets) {
        const result = await secureFetch<{
          status: string;
          safe_error_message?: string | null;
        }>(
          `/accounts/${encodeURIComponent(account.id)}/sync?idempotency_key=${encodeURIComponent(`sync_${account.id}_${Date.now()}`)}`,
          { method: "POST" }
        );
        outcomes.push({
          address: account.email_address,
          ok: result.ok && result.data?.status === "completed",
          message: result.data?.safe_error_message || result.error?.message,
        });
      }
      await loadData(silent);
      if (!silent) {
        const failed = outcomes.filter((outcome) => !outcome.ok);
        if (failed.length === 0) {
          setSyncNotice({
            kind: "success",
            message: `Sync completed for ${outcomes.length} account${outcomes.length === 1 ? "" : "s"}.`,
          });
        } else {
          setSyncNotice({
            kind: "error",
            message: failed
              .map((outcome) =>
                outcome.message
                  ? `${outcome.address}: ${outcome.message}`
                  : `${outcome.address}: Sync failed. Review account connection and retry.`,
              )
              .join(" "),
          });
        }
      }
    } catch {
      if (!silent) {
        setSyncNotice({ kind: "error", message: "Zeny couldn’t check for new mail. Try again in a moment." });
      }
    } finally {
      if (!silent) setIsSyncing(false);
    }
  }, [accounts, isSyncing, loadData, selectedAccountId]);

  const handleSelectEmail = async (email: EmailItem) => {
    setFocusedEmailId(email.id);
    setSelectedEmail(email);
    if (!email.account_id) return;

    const accountId = encodeURIComponent(email.account_id);
    const emailId = encodeURIComponent(email.id);
    const result = await secureFetch<RawEmailDetailResponse>(
      `/emails/${emailId}?account_id=${accountId}`
    );
    if (result.ok && result.data) {
      setSelectedEmail((current) =>
        current?.id === email.id
          ? {
              ...current,
              body_text: result.data?.body_text,
              body_html_sanitized: result.data?.body_html_sanitized,
              recipients: result.data?.recipients || [],
              attachments: result.data?.attachments || [],
              summary: result.data?.ai_summary || current?.summary,
              suggested_replies: result.data?.suggested_replies || current?.suggested_replies,
            }
          : current
      );
    }
  };

  const handleSelectEmailById = useCallback(
    async (emailId: string) => {
      const target = emails.find((e) => e.id === emailId);
      if (target) {
        await handleSelectEmail(target);
        return;
      }
      const accId = selectedAccountId || accounts[0]?.id || "";
      if (!accId) return;

      const result = await secureFetch<RawEmailDetailResponse>(
        `/emails/${encodeURIComponent(emailId)}?account_id=${encodeURIComponent(accId)}`
      );
      if (result.ok && result.data) {
        const item = result.data;
        const matchingAccount = accounts.find((a) => a.id === item.gmail_account_id);
        const mapped: EmailItem = {
          id: item.id,
          account_id: item.gmail_account_id,
          account_email: matchingAccount?.email_address || "",
          account_color: matchingAccount?.color || "#2563eb",
          thread_id: item.thread_id,
          from_name: item.from_name || item.from_address || "Unknown",
          from_address: item.from_address,
          subject: item.subject || "(No Subject)",
          snippet: item.snippet || "",
          internal_date: item.internal_date,
          is_unread: item.is_unread,
          is_starred: item.is_starred,
          provider_labels: item.provider_labels || [],
          body_text: item.body_text,
          body_html_sanitized: item.body_html_sanitized,
          recipients: item.recipients || [],
          attachments: item.attachments || [],
        };
        setFocusedEmailId(mapped.id);
        setSelectedEmail(mapped);
      }
    },
    [accounts, emails, selectedAccountId]
  );

  const handleToggleStar = async (email: EmailItem) => {
    const nextStarred = !email.is_starred;
    setEmails((prev) =>
      prev.map((e) => (e.id === email.id ? { ...e, is_starred: nextStarred } : e))
    );
    if (selectedEmail?.id === email.id) {
      setSelectedEmail((prev) => (prev ? { ...prev, is_starred: nextStarred } : null));
    }

    try {
      await secureFetch(
        `/emails/${encodeURIComponent(email.id)}/toggle-star?account_id=${encodeURIComponent(email.account_id)}`,
        { method: "PATCH" }
      );
    } catch {
      // Revert if failed
      setEmails((prev) =>
        prev.map((e) => (e.id === email.id ? { ...e, is_starred: !nextStarred } : e))
      );
    }
  };

  const handleToggleRead = async (email: EmailItem) => {
    const nextUnread = !email.is_unread;
    setEmails((prev) =>
      prev.map((e) => (e.id === email.id ? { ...e, is_unread: nextUnread } : e))
    );
    if (selectedEmail?.id === email.id) {
      setSelectedEmail((prev) => (prev ? { ...prev, is_unread: nextUnread } : null));
    }

    try {
      await secureFetch(
        `/emails/${encodeURIComponent(email.id)}/toggle-read?account_id=${encodeURIComponent(email.account_id)}`,
        { method: "PATCH" }
      );
    } catch {
      setEmails((prev) =>
        prev.map((e) => (e.id === email.id ? { ...e, is_unread: !nextUnread } : e))
      );
    }
  };

  const handleArchive = async (email: EmailItem) => {
    // Remove INBOX label optimistically
    setEmails((prev) =>
      prev.map((e) =>
        e.id === email.id
          ? { ...e, provider_labels: e.provider_labels.filter((l) => l !== "INBOX") }
          : e
      )
    );
    if (selectedEmail?.id === email.id) {
      setSelectedEmail(null);
    }
    setSyncNotice({ kind: "success", message: "Conversation archived." });

    try {
      await secureFetch(
        `/emails/${encodeURIComponent(email.id)}/archive?account_id=${encodeURIComponent(email.account_id)}`,
        { method: "POST" }
      );
    } catch {
      setSyncNotice({ kind: "error", message: "Failed to archive conversation." });
      void loadData(true);
    }
  };

  const handleTrash = async (email: EmailItem) => {
    setEmails((prev) => prev.filter((e) => e.id !== email.id));
    if (selectedEmail?.id === email.id) {
      setSelectedEmail(null);
    }
    setSyncNotice({ kind: "success", message: "Conversation moved to Trash." });

    try {
      await secureFetch(
        `/emails/${encodeURIComponent(email.id)}/trash?account_id=${encodeURIComponent(email.account_id)}`,
        { method: "POST" }
      );
    } catch {
      setSyncNotice({ kind: "error", message: "Failed to move conversation to Trash." });
      void loadData(true);
    }
  };

  const handleReplyWithDraft = (email: EmailItem, draftText: string) => {
    setComposeState({
      isOpen: true,
      initialTo: email.from_address,
      initialSubject: email.subject.startsWith("Re:") ? email.subject : `Re: ${email.subject}`,
      initialBody: draftText
        ? `${draftText}\n\n---\nOn ${new Date(
            email.internal_date && !email.internal_date.endsWith("Z") && !/[+-]\d{2}:?\d{2}$/.test(email.internal_date)
              ? `${email.internal_date}Z`
              : email.internal_date
          ).toLocaleString()}, ${email.from_name} <${email.from_address}> wrote:\n> ${email.snippet || email.body_text || ""}`
        : "",
      contextEmailId: email.id,
      accountId: email.account_id,
    });
  };

  const handleOpenCompose = () => {
    setComposeState({
      isOpen: true,
      initialTo: "",
      initialSubject: "",
      initialBody: "",
      accountId: selectedAccountId || accounts[0]?.id,
    });
  };

  // WCAG 2.1 AA Keyboard Navigation (Task 5.3)
  // j/k: next/previous email, Enter/o: open email, e: archive, s: star, c: compose, /: search, Esc: dismiss/back
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isInput =
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.isContentEditable ||
          target.closest("[contenteditable='true']"));

      // Always allow Escape to dismiss or blur
      if (e.key === "Escape") {
        if (isInput) {
          target?.blur();
          return;
        }
        if (composeState.isOpen) {
          setComposeState({ isOpen: false });
          return;
        }
        if (isTasksOpen) {
          setIsTasksOpen(false);
          return;
        }
        if (isAssistantOpen) {
          setIsAssistantOpen(false);
          return;
        }
        if (isBrainConsoleOpen) {
          setIsBrainConsoleOpen(false);
          return;
        }
        if (selectedEmail) {
          setSelectedEmail(null);
          return;
        }
        if (searchQuery) {
          setSearchQuery("");
          return;
        }
        if (focusedEmailId) {
          setFocusedEmailId(null);
          return;
        }
        return;
      }

      // Do not intercept standard typing inside inputs, textareas, or modals
      if (isInput) return;
      if (composeState.isOpen || isBrainConsoleOpen) return;

      const key = e.key.toLowerCase();

      // '/' -> Focus search input
      if (e.key === "/" && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        const searchInput = document.getElementById("global-search-input") as HTMLInputElement | null;
        searchInput?.focus();
        return;
      }

      // '?' -> Toggle keyboard shortcuts cheatsheet
      if (e.key === "?" && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        setIsShortcutsOpen((prev) => !prev);
        return;
      }

      // 't' -> Toggle action items drawer
      if (key === "t" && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        setIsTasksOpen(!isTasksOpen);
        return;
      }

      // 'a' -> Toggle AI assistant drawer
      if (key === "a" && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        setIsAssistantOpen(!isAssistantOpen);
        return;
      }

      // 'c' -> Open Compose modal
      if (key === "c" && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        handleOpenCompose();
        return;
      }

      // Inside Reading Pane shortcuts
      if (selectedEmail) {
        if (key === "e") {
          e.preventDefault();
          void handleArchive(selectedEmail);
          return;
        }
        if (key === "s") {
          e.preventDefault();
          void handleToggleStar(selectedEmail);
          return;
        }
        if (key === "j" || e.key === "ArrowDown") {
          e.preventDefault();
          const currIdx = filteredEmails.findIndex((m) => m.id === selectedEmail.id);
          if (currIdx >= 0 && currIdx < filteredEmails.length - 1) {
            const nextEmail = filteredEmails[currIdx + 1];
            void handleSelectEmail(nextEmail);
          }
          return;
        }
        if (key === "k" || e.key === "ArrowUp") {
          e.preventDefault();
          const currIdx = filteredEmails.findIndex((m) => m.id === selectedEmail.id);
          if (currIdx > 0) {
            const prevEmail = filteredEmails[currIdx - 1];
            void handleSelectEmail(prevEmail);
          }
          return;
        }
        return;
      }

      // Email Stream List shortcuts
      if (filteredEmails.length === 0) return;

      // 'j' or ArrowDown -> navigate to next email
      if (key === "j" || e.key === "ArrowDown") {
        e.preventDefault();
        setFocusedEmailId((currentId) => {
          const currentIdx = filteredEmails.findIndex((m) => m.id === currentId);
          if (currentIdx === -1) {
            return filteredEmails[0]?.id || null;
          }
          const nextIdx = Math.min(filteredEmails.length - 1, currentIdx + 1);
          return filteredEmails[nextIdx]?.id || null;
        });
        return;
      }

      // 'k' or ArrowUp -> navigate to previous email
      if (key === "k" || e.key === "ArrowUp") {
        e.preventDefault();
        setFocusedEmailId((currentId) => {
          const currentIdx = filteredEmails.findIndex((m) => m.id === currentId);
          if (currentIdx === -1) {
            return filteredEmails[0]?.id || null;
          }
          const prevIdx = Math.max(0, currentIdx - 1);
          return filteredEmails[prevIdx]?.id || null;
        });
        return;
      }

      // Enter or 'o' -> Open focused email in reading pane
      if (e.key === "Enter" || key === "o") {
        if (focusedEmailId) {
          e.preventDefault();
          const target = filteredEmails.find((m) => m.id === focusedEmailId);
          if (target) {
            void handleSelectEmail(target);
          }
        }
        return;
      }

      // 'e' -> Archive focused email
      if (key === "e") {
        if (focusedEmailId) {
          e.preventDefault();
          const target = filteredEmails.find((m) => m.id === focusedEmailId);
          if (target) {
            void handleArchive(target);
          }
        }
        return;
      }

      // 's' -> Toggle star on focused email
      if (key === "s") {
        if (focusedEmailId) {
          e.preventDefault();
          const target = filteredEmails.find((m) => m.id === focusedEmailId);
          if (target) {
            void handleToggleStar(target);
          }
        }
        return;
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [
    filteredEmails,
    selectedEmail,
    focusedEmailId,
    composeState.isOpen,
    isTasksOpen,
    isAssistantOpen,
    isBrainConsoleOpen,
    searchQuery,
  ]);

  const handleOpenAssistantSource = async (source: { account_id: string; email_id: string }) => {
    const accountId = encodeURIComponent(source.account_id);
    const emailId = encodeURIComponent(source.email_id);
    const result = await secureFetch<RawEmailDetailResponse>(
      `/emails/${emailId}?account_id=${accountId}`
    );
    if (!result.ok || !result.data) {
      setSyncNotice({ kind: "error", message: "The source email could not be opened. Refresh imported mail and retry." });
      return;
    }

    const email = result.data;
    const account = accounts.find((candidate) => candidate.id === email.gmail_account_id);
    setSelectedAccountId(email.gmail_account_id);
    setEmailOffset(0);
    setSelectedEmail({
      id: email.id,
      account_id: email.gmail_account_id,
      account_email: account?.email_address || "",
      account_color: account?.color || "#2563eb",
      thread_id: email.thread_id,
      from_name: email.from_name || email.from_address || "Unknown",
      from_address: email.from_address,
      subject: email.subject || "(No Subject)",
      snippet: email.snippet || "",
      internal_date: email.internal_date,
      is_unread: email.is_unread,
      is_starred: email.is_starred,
      provider_labels: email.provider_labels || [],
      body_text: email.body_text,
      body_html_sanitized: email.body_html_sanitized,
      recipients: email.recipients || [],
      attachments: email.attachments || [],
      classification: classifyStoredEmail(email),
    });
    setIsAssistantOpen(false);
    setIsBrainConsoleOpen(false);
    setIsTasksOpen(false);
  };

  const openNotificationEmailRef = useRef(handleOpenAssistantSource);
  openNotificationEmailRef.current = handleOpenAssistantSource;

  useEffect(() => {
    if (!isTauriEnvironment()) return;
    const unlistenPromise = listen<{ email_id?: string | null; account_id?: string | null }>(
      "zeny-open-email",
      (event) => {
        const emailId = event.payload?.email_id;
        if (!emailId) return;
        const targetAccountId =
          event.payload?.account_id ||
          accounts.find((acc) => acc.status === "active")?.id ||
          accounts[0]?.id;
        if (!targetAccountId) return;
        void openNotificationEmailRef.current({
          email_id: emailId,
          account_id: targetAccountId,
        });
      },
    );
    return () => {
      void unlistenPromise.then((unlisten) => unlisten());
    };
  }, [accounts]);

  const handleConnectGmail = async () => {
    if (isConnectingAccount) return;
    setIsConnectingAccount(true);
    setSyncNotice(null);
    try {
      const outcome = await startGmailAccountAuthorization();
      setSyncNotice({
        kind: outcome.ok ? "success" : "error",
        message: outcome.message,
      });
      if (outcome.ok) {
        await loadData();
      }
    } finally {
      setIsConnectingAccount(false);
    }
  };

  const handleExtractTasksFromEmail = async (email: EmailItem) => {
    if (!email.account_id || !email.id) return;
    try {
      const res = await secureFetch<RawTaskResponse[]>(
        `/tasks/extract/${encodeURIComponent(email.id)}?account_id=${encodeURIComponent(email.account_id)}`,
        { method: "POST" }
      );
      if (res.ok && Array.isArray(res.data) && res.data.length > 0) {
        const tasksRes = await secureFetch<RawTaskResponse[]>("/tasks?limit=200");
        if (tasksRes.ok && Array.isArray(tasksRes.data)) {
          setTasks(
            tasksRes.data.map((task) => ({
              id: task.id,
              title: task.title,
              description: task.description || undefined,
              due_at: task.due_at || undefined,
              due_date_evidence: task.due_date_evidence || undefined,
              status: task.status as ActionItemUI["status"],
              confidence: task.confidence || undefined,
            }))
          );
        }
        setIsTasksOpen(true);
        setSyncNotice({
          kind: "success",
          message: `Identified and registered ${res.data.length} action item(s) from this email.`,
        });
      } else {
        setIsAssistantOpen(true);
      }
    } catch {
      setIsAssistantOpen(true);
    }
  };

  const updateTaskStatus = async (
    taskId: string,
    status: ActionItemUI["status"]
  ) => {
    const result = await secureFetch<RawTaskResponse>(`/tasks/${encodeURIComponent(taskId)}`, {
      method: "PATCH",
      body: JSON.stringify({ status }),
    });
    if (result.ok && result.data) {
      setTasks((current) => current.map((task) =>
        task.id === taskId ? { ...task, status: result.data!.status } : task
      ));
    }
  };

  if (isDispatchOnlyMode) {
    return (
      <>
        <EmailNotificationRunner />
        <CompactDispatchWidget
          onOpenWorkspace={(emailId) => {
            setIsDispatchOnlyMode(false);
            void expandToFullDesktopWorkspace();
            if (emailId) {
              setFocusedEmailId(emailId);
            }
          }}
          onDismiss={() => {
            void dismissDesktopDispatch();
          }}
        />
      </>
    );
  }

  return (
    <div
      className="flex flex-col overflow-hidden bg-background text-foreground font-sans transition-colors duration-200"
      style={{
        width: "calc(100vw / var(--zeny-zoom, 1))",
        height: "calc(100vh / var(--zeny-zoom, 1))",
      }}
    >
      <EmailNotificationRunner />
      {/* Tier 1: Dedicated Windows Native Title Bar (- o x) */}
      <TitleBar />

      {/* Top Header */}
      <Header
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        activeFilter={activeQuickFilter}
        onSelectFilter={setActiveQuickFilter}
        onToggleSidebar={() => setIsSidebarCollapsed(!isSidebarCollapsed)}
        onOpenSettings={() => setIsBrainConsoleOpen(true)}
        onOpenShortcuts={() => setIsShortcutsOpen(true)}
        onToggleTasks={() => setIsTasksOpen(!isTasksOpen)}
        onOpenAssistant={() => setIsAssistantOpen(true)}
        onManualSync={handleManualSync}
        isSyncing={isSyncing}
        pendingTasksCount={pendingTasksCount}
        theme={theme}
        onToggleTheme={toggleTheme}
      />

      {/* Real-time Floating Notification Beacon (Zero Layout Shift) */}
      <RealtimeToast notice={syncNotice} onDismiss={() => setSyncNotice(null)} />
      {mailLoadErrors.length > 0 && (
        <div
          className="mx-3 mt-1 flex items-center justify-between gap-3 rounded-xl border border-amber-200 dark:border-amber-900/80 bg-amber-50 dark:bg-amber-950/70 px-4 py-2 text-sm text-amber-900 dark:text-amber-300 shadow-2xs"
          role="alert"
        >
          <span>
            {mailLoadErrors[0] || "Zeny couldn’t load your mail right now. Try again."}
          </span>
          <button
            type="button"
            onClick={() => void loadData()}
            className="shrink-0 rounded-lg px-2 py-1 font-semibold hover:bg-amber-100 dark:hover:bg-amber-900/50"
          >
            Try again
          </button>
        </div>
      )}

      {/* Main Body */}
      <div className="flex flex-1 overflow-hidden relative">
        {/* Left Hierarchical Navigation Sidebar */}
        <Sidebar
          currentView={isBrainConsoleOpen ? "settings:brain" : currentView}
          onSelectView={(view) => {
            setIsBrainConsoleOpen(false);
            setCurrentView(view);
            setEmailOffset(0);
            setSelectedEmail(null);
          }}
          accounts={accounts}
          categories={categories}
          selectedAccountId={selectedAccountId}
          onSelectAccount={(accId) => {
            setIsBrainConsoleOpen(false);
            setSelectedAccountId(accId);
            setEmailOffset(0);
            setSelectedEmail(null);
          }}
          onOpenCompose={handleOpenCompose}
          unreadCount={unreadCount}
          urgentCount={urgentCount}
          replySoonCount={replySoonCount}
          actionReqCount={actionReqCount}
          isCollapsed={isSidebarCollapsed}
        />

        {/* Center Canvas (In-Workspace Brain Console OR Reading Pane OR Email Stream) */}
        <div className="flex-1 flex flex-col h-full bg-card rounded-2xl m-2 ml-0 shadow-2xs border border-border overflow-hidden transition-colors duration-200">
          {isBrainConsoleOpen ? (
            /* Embedded In-Workspace Brain Console View */
            <div className="flex-1 flex flex-col h-full overflow-hidden animate-kinetic-fade">
              <BrainConsoleView
                onBackToMail={() => {
                  setIsBrainConsoleOpen(false);
                  loadData();
                }}
                onRefreshData={loadData}
                onManualSync={handleManualSync}
                onManualImport={() => setIsTasksOpen(true)}
                isSyncing={isSyncing}
                theme={theme}
                onToggleTheme={toggleTheme}
              />
            </div>
          ) : selectedEmail ? (
                /* Full Reading Pane View with Back Button */
                <div className="flex-1 flex flex-col h-full overflow-hidden">
                  <div className="h-12 px-4 border-b border-border flex items-center gap-3 bg-card shrink-0">
                    <button
                      onClick={() => setSelectedEmail(null)}
                      className="p-2 rounded-xl hover:bg-muted text-muted-foreground hover:text-foreground transition-colors"
                      title="Back to inbox"
                    >
                      <ArrowLeft className="w-5 h-5" />
                    </button>
                    <span className="text-sm font-bold text-foreground truncate">
                      {selectedEmail.subject}
                    </span>
                  </div>
                  <div className="flex-1 overflow-y-auto">
                    <ErrorBoundary fallbackTitle="Unable to display this conversation">
                      <ReadingPane
                        email={selectedEmail}
                        onAskAssistantAboutEmail={handleExtractTasksFromEmail}
                        onToggleStar={handleToggleStar}
                        onToggleRead={handleToggleRead}
                        onArchive={handleArchive}
                        onTrash={handleTrash}
                        onReplyWithDraft={handleReplyWithDraft}
                      />
                    </ErrorBoundary>
                  </div>
                </div>
              ) : (
                /* Standard Email Stream View */
                <div className="flex-1 flex flex-col h-full overflow-hidden">
                  {/* Autonomous AI Executive Daily Briefing (Milestone 3) */}
                  <ErrorBoundary fallbackTitle="Executive digest temporarily unavailable">
                    <ExecutiveBriefing
                      selectedAccountId={selectedAccountId}
                      onSelectEmailById={handleSelectEmailById}
                      onOpenTasks={() => setIsTasksOpen(true)}
                      backendReady={isBackendReady}
                    />
                  </ErrorBoundary>

                  {/* Top Action & Sorting Toolbar */}
                  <Toolbar
                    totalCount={filteredEmails.length}
                    onRefresh={handleManualSync}
                    isRefreshing={isSyncing}
                    sortBy={sortBy}
                    onSortChange={setSortBy}
                    accounts={accounts}
                    selectedAccountId={selectedAccountId}
                    onSelectAccount={(accId) => {
                      setSelectedAccountId(accId || "");
                      setEmailOffset(0);
                      setSelectedEmail(null);
                    }}
                    pageNumber={Math.floor(emailOffset / EMAIL_PAGE_SIZE) + 1}
                    hasPreviousPage={emailOffset > 0}
                    hasNextPage={hasNextEmailPage}
                    onPreviousPage={() => setEmailOffset((offset) => Math.max(0, offset - EMAIL_PAGE_SIZE))}
                    onNextPage={() => setEmailOffset((offset) => offset + EMAIL_PAGE_SIZE)}
                  />

                  {/* Hierarchical Email List Table */}
                  <ErrorBoundary fallbackTitle="Unable to render email list">
                    <EmailRowList
                      emails={filteredEmails}
                      selectedEmailId={focusedEmailId}
                      onSelectEmail={handleSelectEmail}
                      hasAccount={accounts.length > 0}
                      isConnectingAccount={isConnectingAccount}
                      hasLoadError={mailLoadErrors.length > 0}
                      onOpenConnectAccount={() => void handleConnectGmail()}
                      onRefresh={mailLoadErrors.length > 0 ? () => void loadData() : handleManualSync}
                      isLoading={isLoading}
                    />
                  </ErrorBoundary>
                </div>
              )}
            </div>

            {/* ⚡ Action Items & Follow-up Tasks Drawer */}
            <TasksDrawer
              isOpen={isTasksOpen}
              onClose={() => setIsTasksOpen(false)}
              tasks={tasks}
              onAcceptTask={(id) => void updateTaskStatus(id, "accepted")}
              onDismissTask={(id) => void updateTaskStatus(id, "dismissed")}
              onCompleteTask={(id) => void updateTaskStatus(id, "completed")}
              width={rightPanelWidth}
              onResize={setRightPanelWidth}
              onSwitchToAssistant={() => setIsAssistantOpen(true)}
            />
            {/* 💬 Zendaya Executive Assistant Drawer */}
            <AssistantDrawer
              isOpen={isAssistantOpen}
              onClose={() => setIsAssistantOpen(false)}
              selectedEmail={selectedEmail}
              accountIds={accounts.filter((account) => account.status === "active").map((account) => account.id)}
              privacyMode={assistantPrivacyMode}
              onPrivacyModeChange={setAssistantPrivacyMode}
              onOpenSource={handleOpenAssistantSource}
              width={rightPanelWidth}
              onResize={setRightPanelWidth}
              onSwitchToTasks={() => setIsTasksOpen(true)}
              tasksCount={tasks.length}
            />

            {/* Outbound Email Compose & AI Reply Modal */}
            <ComposeModal
              isOpen={composeState.isOpen}
              onClose={() => setComposeState({ isOpen: false })}
              accounts={accounts}
              defaultAccountId={composeState.accountId}
              initialTo={composeState.initialTo}
              initialSubject={composeState.initialSubject}
              initialBody={composeState.initialBody}
              contextEmailId={composeState.contextEmailId}
              privacyMode={assistantPrivacyMode}
              onPrivacyModeChange={setAssistantPrivacyMode}
              onSendSuccess={() => {
                setSyncNotice({
                  kind: "success",
                  message: "Your message was sent.",
                });
                void loadData(true);
              }}
            />
            {/* Keyboard Shortcuts Cheatsheet Modal */}
            <KeyboardShortcutsModal
              isOpen={isShortcutsOpen}
              onClose={() => setIsShortcutsOpen(false)}
            />
          </div>
    </div>
  );
};
