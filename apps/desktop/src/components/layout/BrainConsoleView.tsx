import React, { useEffect, useMemo, useState } from "react";
import {
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  ShieldCheck,
  Plus,
  Mail,
  Sun,
  Moon,
  Database,
  Activity,
  Search,
  Copy,
  Check,
  Inbox,
  Clock,
  HardDrive,
  Lock,
  Shield,
  Eye,
  X,
  MessageSquare,
  CheckSquare,
  Users,
  Cpu,
  Minus,
  RotateCcw,
  ZoomIn,
} from "lucide-react";
import { secureFetch } from "../../services/apiClient";
import { BrainConsoleSkeleton } from "../ui/Skeletons";
import { requestPermission, sendNotification } from "@tauri-apps/plugin-notification";
import {
  EMAIL_ALERTS_ENABLED_KEY,
  EMAIL_ALERTS_INTERVAL_KEY,
  EMAIL_ALERTS_PREVIEW_KEY,
  EMAIL_PRIORITY_ALERTS_ENABLED_KEY,
  EMAIL_STARTUP_SUMMARY_ENABLED_KEY,
  NOTIFICATION_ACCENT_KEY,
  NOTIFICATION_AUTO_HIDE_KEY,
  NOTIFICATION_STYLE_KEY,
  PRESET_INTERVAL_HOURS,
  refreshOpenNotificationPreview,
  sendTestCustomNotification,
  type NotificationAccentTheme,
  type NotificationAutoHideOption,
  type NotificationDesignStyle,
} from "../../services/emailNotifications";
import {
  getStartupDispatchConfig,
  setStartupDispatchConfig,
  startGmailAccountAuthorization,
} from "../../services/desktopService";
import { DEFAULT_ZOOM, MAX_ZOOM, MIN_ZOOM, ZOOM_STEP, getZoomLevel, setZoomLevel } from "../../services/zoomControls";
import { useUIStore } from "../../stores/uiStore";

interface BrainTelemetry {
  cpu_percent: number;
  memory_used_mb: number;
  memory_total_mb: number;
  memory_percent: number;
  process_pid: number;
  threads_count: number;
  uptime_seconds: number;
}

interface DatabaseStats {
  accounts_count: number;
  threads_count: number;
  emails_count: number;
  tasks_count: number;
  embeddings_count: number;
  jobs_count: number;
  audit_events_count: number;
}

interface AssignedModelStructure {
  task_name: string;
  assigned_model: string;
  provider: string;
  context_window: string;
  status: string;
  role_description: string;
  memory_profile: string;
}

interface AIModelGovernance {
  privacy_mode: string;
  gemini_api_key_configured: boolean;
  gemini_api_key_masked: string | null;
  ollama_endpoint: string;
  ollama_online: boolean;
  assigned_models: AssignedModelStructure[];
}

interface RecentJobItem {
  id: string;
  type: string;
  title?: string;
  summary?: string;
  account_email?: string;
  emails_fetched?: number;
  is_heartbeat?: boolean;
  new_unread?: number;
  duration_ms?: number;
  status: string;
  progress: string;
  created_at: string;
}

interface AccountMetricItem {
  account_id: string;
  email_address: string;
  email_count: number;
  thread_count: number;
  last_synced_at: string | null;
  last_attempt_at?: string | null;
  last_error_code?: string | null;
  status: string;
}

interface SyncSummaryData {
  sync_engine_status: string;
  total_ingested_today: number;
  monitored_accounts_count: number;
  last_ingest_time: string | null;
  last_check_time: string | null;
}

interface BrainStatusData {
  app_version: string;
  app_env: string;
  privacy_mode: string;
  database_connected: boolean;
  ollama_online: boolean;
  ollama_endpoint: string;
  active_chat_model: string;
  active_embedding_model: string;
  telemetry: BrainTelemetry;
  database_stats: DatabaseStats;
  ai_governance: AIModelGovernance;
  recent_jobs: RecentJobItem[];
  recent_audit_events: Array<{
    id: string;
    action: string;
    target: string;
    result: string;
    created_at: string;
  }>;
  account_metrics?: AccountMetricItem[];
  sync_summary?: SyncSummaryData;
}

interface AccountItem {
  id: string;
  email_address: string;
  status: string;
  granted_scopes: string[];
  has_oauth_token?: boolean;
}

interface CredentialsStatusData {
  google_oauth_configured: boolean;
  config_path: string | null;
  client_id: string | null;
  accounts_count: number;
  accounts: AccountItem[];
}

interface DatabaseOverview {
  file_size_mb: number;
  wal_size_mb: number;
  journal_mode: string;
  page_size: number;
  page_count: number;
  tables: Record<string, number>;
  database_path: string;
}

interface TableRecord extends Record<string, unknown> {
  id?: string;
  subject?: string;
  snippet?: string;
  from_name?: string;
  from_address?: string;
  received_at?: string;
  category?: string;
  is_read?: boolean;
  email_address?: string;
  status?: string;
  last_synced_at?: string;
  title?: string;
  due_date?: string;
  confidence_score?: number;
  last_message_at?: string;
  message_count?: number;
}

interface TableRecordsData {
  table: string;
  total_count: number;
  columns: string[];
  records: TableRecord[];
}

interface BrainConsoleViewProps {
  onBackToMail: () => void;
  onRefreshData?: () => void;
  onManualSync?: () => void;
  onManualImport?: () => void;
  isSyncing?: boolean;
  theme?: "light" | "dark";
  onToggleTheme?: () => void;
}

type SettingsSection =
  | "general"
  | "accounts"
  | "ai"
  | "database"
  | "activity"
  | "privacy";

interface AvailableModel {
  identifier: string;
  provider: string;
  is_local: boolean;
  context_window: number;
  supports_embeddings: boolean;
}

interface ModelUsageData {
  days: number;
  requests: number;
  prompt_tokens: number;
  reply_tokens: number;
  total_tokens: number;
  requests_with_counts: number;
  by_model?: Array<{
    model_identifier: string;
    provider: string;
    requests: number;
    requests_with_counts: number;
    prompt_tokens: number;
    reply_tokens: number;
    total_tokens: number;
  }>;
}

interface ModelAssignments {
  assistant_model: string;
  writing_model: string;
  email_summary_model: string;
  embedding_model: string;
}

interface OllamaStatusData {
  reachable: boolean;
  installed: boolean;
  endpoint: string;
  installed_models: string[];
}

interface ModelListRow {
  identifier: string;
  provider: string;
  isLocal: boolean;
  isInstalled: boolean;
  roles: string[];
  usage: NonNullable<ModelUsageData["by_model"]>[number] | null;
}

function syncFailureLabel(code?: string | null): string {
  switch (code) {
    case "GMAIL_AUTH_REFRESH_FAILED":
      return "Gmail sign-in expired. Reconnect this account, then check again.";
    case "GMAIL_PERMISSION_DENIED":
    case "POLICY_VIOLATION":
      return "Google denied mail access. Reconnect and allow the requested access.";
    case "GMAIL_RATE_LIMITED":
      return "Google is limiting requests. Zeny will try again later.";
    case "GMAIL_TEMPORARILY_UNAVAILABLE":
      return "Google is temporarily unavailable. Zeny will try again later.";
    case "NETWORK_ERROR":
      return "Zeny could not reach Gmail. Check your internet connection.";
    default:
      return "The last mail check could not finish. Select Check now to retry.";
  }
}

export const BrainConsoleView: React.FC<BrainConsoleViewProps> = ({
  onBackToMail,
  onRefreshData,
  onManualSync,
  isSyncing = false,
  theme = "light",
  onToggleTheme,
}) => {
  const [activeSection, setActiveSection] = useState<SettingsSection>("general");
  const [data, setData] = useState<BrainStatusData | null>(null);
  const [availableModels, setAvailableModels] = useState<AvailableModel[]>([]);
  const [modelAssignments, setModelAssignments] = useState<ModelAssignments | null>(null);
  const [isSavingModelAssignments, setIsSavingModelAssignments] = useState(false);
  const [modelAssignmentNotice, setModelAssignmentNotice] = useState<{ kind: "success" | "error"; text: string } | null>(null);
  const [installedModels, setInstalledModels] = useState<string[]>([]);
  const [ollamaInstalled, setOllamaInstalled] = useState<boolean | null>(null);
  const [ollamaReachable, setOllamaReachable] = useState<boolean | null>(null);
  const [modelUsage, setModelUsage] = useState<ModelUsageData | null>(null);
  const [modelUsageLoadError, setModelUsageLoadError] = useState(false);
  const [isLoadingUsage, setIsLoadingUsage] = useState(false);
  const [isLoadingModelInfo, setIsLoadingModelInfo] = useState(false);
  const [credsData, setCredsData] = useState<CredentialsStatusData | null>(null);
  const [dbOverview, setDbOverview] = useState<DatabaseOverview | null>(null);
  const [isLoadingStatus, setIsLoadingStatus] = useState(true);
  const [statusLoadError, setStatusLoadError] = useState<string | null>(null);
  const [credentialsLoadError, setCredentialsLoadError] = useState<string | null>(null);
  const [selectedTable, setSelectedTable] = useState<string>("emails");
  const [tableRecords, setTableRecords] = useState<TableRecordsData | null>(null);
  const [tableOffset, setTableOffset] = useState<number>(0);
  const [tableSearch, setTableSearch] = useState<string>("");
  const [isLoadingRecords, setIsLoadingRecords] = useState<boolean>(false);
  const [isOptimizing, setIsOptimizing] = useState<boolean>(false);
  const [optimizeNotice, setOptimizeNotice] = useState<string | null>(null);
  const [inspectedRecord, setInspectedRecord] = useState<TableRecord | null>(null);
  const [recordModalTab, setRecordModalTab] = useState<"formatted" | "raw">("formatted");
  const [copiedRecordId, setCopiedRecordId] = useState(false);
  const [copiedJson, setCopiedJson] = useState(false);

  // Sync Activity & Privacy states
  const [activityFilter, setActivityFilter] = useState<"all" | "ingestions" | "manual" | "heartbeats">("all");

  const [actionNotice, setActionNotice] = useState<{ kind: "success" | "error"; text: string } | null>(null);
  const [runningSystemAction, setRunningSystemAction] = useState<string | null>(null);
  const [isAuthorizing, setIsAuthorizing] = useState(false);
  const [syncingAccountId, setSyncingAccountId] = useState<string | null>(null);
  const [disconnectingAccountId, setDisconnectingAccountId] = useState<string | null>(null);
  const [accountToDisconnect, setAccountToDisconnect] = useState<AccountItem | null>(null);
  const [customPathInput, setCustomPathInput] = useState("");
  const [isSavingPath, setIsSavingPath] = useState(false);
  const [pathMessage, setPathMessage] = useState<string | null>(null);

  // Preferences local state
  const [density, setDensity] = useState<string>(() => localStorage.getItem("zeny_stream_density") || "comfortable");
  const [notificationIntervalHours, setNotificationIntervalHours] = useState<string>(
    () => localStorage.getItem(EMAIL_ALERTS_INTERVAL_KEY) || "2",
  );
  const [customIntervalInput, setCustomIntervalInput] = useState<string>(
    () => localStorage.getItem(EMAIL_ALERTS_INTERVAL_KEY) || "2",
  );
  const [isCustomInterval, setIsCustomInterval] = useState<boolean>(() => {
    const saved = Number(localStorage.getItem(EMAIL_ALERTS_INTERVAL_KEY) || 2);
    return !PRESET_INTERVAL_HOURS.includes(saved as (typeof PRESET_INTERVAL_HOURS)[number]);
  });
  const [emailAlertsEnabled, setEmailAlertsEnabled] = useState<boolean>(
    () => localStorage.getItem(EMAIL_ALERTS_ENABLED_KEY) === "true",
  );
  const [startupSummaryEnabled, setStartupSummaryEnabled] = useState<boolean>(
    () => localStorage.getItem(EMAIL_STARTUP_SUMMARY_ENABLED_KEY) !== "false",
  );
  const [priorityAlertsEnabled, setPriorityAlertsEnabled] = useState<boolean>(
    () => localStorage.getItem(EMAIL_PRIORITY_ALERTS_ENABLED_KEY) !== "false",
  );
  const [emailPreviewEnabled, setEmailPreviewEnabled] = useState<boolean>(
    () => localStorage.getItem(EMAIL_ALERTS_PREVIEW_KEY) === "true",
  );
  const [notificationStyle, setNotificationStyle] = useState<NotificationDesignStyle>(() =>
    localStorage.getItem(NOTIFICATION_STYLE_KEY) === "compact" ? "compact" : "detailed",
  );
  const [notificationAccent, setNotificationAccent] = useState<NotificationAccentTheme>(() => {
    const raw = localStorage.getItem(NOTIFICATION_ACCENT_KEY);
    return raw === "urgent" || raw === "minimal" ? raw : "zeny";
  });
  const [notificationAutoHide, setNotificationAutoHide] = useState<NotificationAutoHideOption>(() => {
    const raw = localStorage.getItem(NOTIFICATION_AUTO_HIDE_KEY);
    return raw === "0" || raw === "10" || raw === "15" || raw === "30" ? raw : "smart";
  });
  const [isSendingTestNotification, setIsSendingTestNotification] = useState(false);
  const [startWithWindowsEnabled, setStartWithWindowsEnabled] = useState<boolean>(false);
  const [zoomLevel, setZoomLevelState] = useState<number>(() => getZoomLevel());

  useEffect(() => {
    const updateZoom = (event: Event) => {
      const zoom = (event as CustomEvent<number>).detail;
      if (typeof zoom === "number") setZoomLevelState(zoom);
    };
    window.addEventListener("zeny-zoom-changed", updateZoom);
    return () => window.removeEventListener("zeny-zoom-changed", updateZoom);
  }, []);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (inspectedRecord) {
          e.stopPropagation();
          setInspectedRecord(null);
        } else {
          onBackToMail();
        }
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [inspectedRecord, onBackToMail]);

  const fetchStatus = async () => {
    setIsLoadingStatus(true);
    setStatusLoadError(null);
    setCredentialsLoadError(null);
    try {
      const [res, credsRes, dbRes] = await Promise.all([
        secureFetch<BrainStatusData>("/brain/status"),
        secureFetch<CredentialsStatusData>("/accounts/credentials_status"),
        secureFetch<DatabaseOverview>("/brain/database/overview"),
      ]);

      if (res.ok && res.data) {
        setData(res.data);
      } else {
        setStatusLoadError("Zeny couldn’t load these details. Try again in a moment.");
      }
      if (credsRes.ok && credsRes.data) {
        setCredsData(credsRes.data);
        if (credsRes.data.config_path) {
          setCustomPathInput(credsRes.data.config_path);
        }
      } else {
        setCredentialsLoadError("Your Gmail accounts couldn’t be loaded. Try again in a moment.");
      }
      if (dbRes.ok && dbRes.data) {
        setDbOverview(dbRes.data);
      }
    } catch {
      setStatusLoadError("Zeny couldn’t load these details. Try again, or close and reopen the app if this continues.");
      setCredentialsLoadError("Your Gmail accounts couldn’t be loaded. Try again, or close and reopen Zeny.");
    } finally {
      setIsLoadingStatus(false);
    }
  };

  const fetchTableRecords = async (table: string, offset = 0, search = "") => {
    setIsLoadingRecords(true);
    const searchParam = search ? `&search=${encodeURIComponent(search)}` : "";
    const res = await secureFetch<TableRecordsData>(
      `/brain/database/table-records?table=${table}&limit=15&offset=${offset}${searchParam}`
    );
    if (res.ok && res.data) {
      setTableRecords(res.data);
    }
    setIsLoadingRecords(false);
  };

  const fetchModelSettings = async () => {
    setIsLoadingModelInfo(true);
    try {
      const localResult = await secureFetch<OllamaStatusData>("/models/ollama/status");
      const [modelsResult, assignmentsResult] = await Promise.allSettled([
        secureFetch<AvailableModel[]>("/models"),
        secureFetch<ModelAssignments>("/models/assignments"),
      ]);
      if (modelsResult.status === "fulfilled" && modelsResult.value.ok && modelsResult.value.data) {
        setAvailableModels(modelsResult.value.data);
      }
      if (localResult.ok && localResult.data) {
        setOllamaReachable(localResult.data.reachable);
        setOllamaInstalled(localResult.data.installed);
        setInstalledModels(localResult.data.installed_models);
      } else {
        setOllamaReachable(null);
        setOllamaInstalled(null);
      }
      if (assignmentsResult.status === "fulfilled" && assignmentsResult.value.ok && assignmentsResult.value.data) {
        setModelAssignments(assignmentsResult.value.data);
      }
    } catch {
      setOllamaReachable(null);
      setOllamaInstalled(null);
    } finally {
      setIsLoadingModelInfo(false);
    }
  };

  const saveModelAssignment = async (key: keyof ModelAssignments, value: string) => {
    if (!modelAssignments || isSavingModelAssignments) return;
    const nextAssignments = { ...modelAssignments, [key]: value };
    setIsSavingModelAssignments(true);
    setActionNotice(null);
    setModelAssignmentNotice(null);
    try {
      const result = await secureFetch<ModelAssignments>("/models/assignments", {
        method: "PUT",
        body: JSON.stringify(nextAssignments),
      });
      if (!result.ok || !result.data) {
        const message = result.error?.message || "Zeny couldn’t save that model choice.";
        setActionNotice({ kind: "error", text: message });
        setModelAssignmentNotice({ kind: "error", text: message });
        return;
      }
      setModelAssignments(result.data);
      const chosenModel = availableModels.find((model) => model.identifier === value);
      if (chosenModel && !chosenModel.is_local) {
        useUIStore.getState().setAssistantPrivacyMode("cloud_allowed");
      }
      setActionNotice({ kind: "success", text: "Model choice saved." });
      setModelAssignmentNotice({ kind: "success", text: `Saved ${value}.` });
      void fetchStatus();
    } catch {
      const message = "Zeny couldn’t save that model choice. Try again.";
      setActionNotice({ kind: "error", text: message });
      setModelAssignmentNotice({ kind: "error", text: message });
    } finally {
      setIsSavingModelAssignments(false);
    }
  };

  const fetchModelUsage = async () => {
    setIsLoadingUsage(true);
    setModelUsageLoadError(false);
    try {
      const result = await secureFetch<ModelUsageData>("/models/usage");
      if (result.ok && result.data) {
        setModelUsage(result.data);
      } else {
        setModelUsage(null);
        setModelUsageLoadError(true);
      }
    } catch {
      setModelUsageLoadError(true);
      setModelUsage(null);
    } finally {
      setIsLoadingUsage(false);
    }
  };

  useEffect(() => {
    void fetchStatus();
    void fetchModelSettings();
    void getStartupDispatchConfig().then(setStartWithWindowsEnabled);
  }, []);

  useEffect(() => {
    if (activeSection === "ai") {
      void fetchModelUsage();
      void fetchModelSettings();
    }
  }, [activeSection]);

  const modelRows = useMemo<ModelListRow[]>(() => {
    const models = new Map<string, ModelListRow>();
    const isInstalledLocally = (identifier: string) =>
      installedModels.some((name) => name === identifier || name.startsWith(`${identifier}:`));
    const addModel = (
      identifier: string,
      provider: string,
      isLocal: boolean,
      role?: string,
      usage?: ModelListRow["usage"],
    ) => {
      if (!identifier) return;
      const isOllamaCloudModel = isLocal && /:cloud$/i.test(identifier);
      const runsLocally = isLocal && !isOllamaCloudModel;
      const displayProvider = isOllamaCloudModel ? "Ollama Cloud" : provider;
      const current = models.get(identifier);
      if (current) {
        if (role && !current.roles.includes(role)) current.roles.push(role);
        if (usage) current.usage = usage;
        current.isInstalled ||= runsLocally && isInstalledLocally(identifier);
        current.isLocal = runsLocally;
        current.provider = displayProvider;
        return;
      }
      models.set(identifier, {
        identifier,
        provider: displayProvider,
        isLocal: runsLocally,
        isInstalled: runsLocally && isInstalledLocally(identifier),
        roles: role ? [role] : [],
        usage: usage || null,
      });
    };

    availableModels.forEach((model) => addModel(model.identifier, model.provider, model.is_local));
    installedModels.forEach((model) => addModel(model, "ollama", true));
    if (modelAssignments) {
      addModel(modelAssignments.assistant_model, "ollama", /local|ollama/i.test(availableModels.find((model) => model.identifier === modelAssignments.assistant_model)?.provider || "ollama"), "Assistant and summaries");
      addModel(modelAssignments.writing_model, "ollama", /local|ollama/i.test(availableModels.find((model) => model.identifier === modelAssignments.writing_model)?.provider || "ollama"), "Email writing");
      addModel(modelAssignments.email_summary_model, "ollama", true, "New email summaries");
      addModel(modelAssignments.embedding_model, "ollama", true, "Mail search and indexing");
    }
    modelUsage?.by_model?.forEach((usage) =>
      addModel(usage.model_identifier, usage.provider, /ollama|local/i.test(usage.provider), undefined, usage),
    );

    return [...models.values()].sort((left, right) =>
      Number(right.isLocal) - Number(left.isLocal) || left.identifier.localeCompare(right.identifier),
    );
  }, [availableModels, installedModels, modelAssignments, modelUsage?.by_model]);

  const updateEmailAlertToggle = async (enable: boolean) => {
    if (enable) {
      try {
        await requestPermission();
      } catch {
        // Zeny uses its own custom floating notification card when Windows toasts are unavailable.
      }
    }
    localStorage.setItem(EMAIL_ALERTS_ENABLED_KEY, String(enable));
    setEmailAlertsEnabled(enable);
    window.dispatchEvent(new Event("zeny-email-alert-settings-updated"));
    setActionNotice({
      kind: "success",
      text: enable ? "Zeny email notifications are enabled." : "Email notifications are paused.",
    });
  };

  const sendTestNotification = async () => {
    setIsSendingTestNotification(true);
    try {
      const shown = await sendTestCustomNotification();
      if (shown) {
        setActionNotice({ kind: "success", text: "Zeny custom notification card opened in the bottom-right corner." });
        return;
      }
      const permission = await requestPermission().catch(() => "denied");
      if (permission === "granted") {
        await sendNotification({
          title: "Zeny notifications are working",
          body: "Email summaries and important-message alerts will appear here.",
        });
        setActionNotice({ kind: "success", text: "A sample Zeny notification was sent." });
      } else {
        setActionNotice({ kind: "error", text: "Could not open the preview notification. Try again." });
      }
    } catch {
      setActionNotice({ kind: "error", text: "Could not open the preview notification." });
    } finally {
      setIsSendingTestNotification(false);
    }
  };

  const updateWindowsStartup = async (enable: boolean) => {
    const result = await setStartupDispatchConfig(enable);
    setStartWithWindowsEnabled(result.enabled);
    setActionNotice({
      kind: result.ok ? "success" : "error",
      text: result.ok
        ? result.enabled
          ? "Zeny will check email quietly when you sign in to Windows."
          : "Zeny will no longer start when you sign in to Windows."
        : result.error || "Windows could not update the sign-in setting.",
    });
  };

  useEffect(() => {
    if (activeSection === "database") {
      void fetchTableRecords(selectedTable, tableOffset, tableSearch);
    }
  }, [activeSection, selectedTable, tableOffset]);

  const handleOptimizeDatabase = async () => {
    setIsOptimizing(true);
    setOptimizeNotice(null);
    const res = await secureFetch<{ status: string; message: string; previous_size_mb: number; new_size_mb: number }>(
      "/brain/database/optimize",
      { method: "POST" }
    );
    setIsOptimizing(false);
    if (res.ok && res.data) {
      setOptimizeNotice(`Optimization complete! Size: ${res.data.new_size_mb} MB.`);
      void fetchStatus();
      void fetchTableRecords(selectedTable, 0);
    } else {
      setOptimizeNotice("Optimization encountered an error.");
    }
  };

  const handleStartOAuth = async () => {
    setIsAuthorizing(true);
    setActionNotice(null);
    try {
      const outcome = await startGmailAccountAuthorization();
      setActionNotice({
        kind: outcome.ok ? "success" : "error",
        text: outcome.message,
      });
    } finally {
      setIsAuthorizing(false);
      void fetchStatus();
      onRefreshData?.();
    }
  };

  const handleSyncAccount = async (accountId: string) => {
    setSyncingAccountId(accountId);
    setActionNotice(null);
    try {
      const idempotencyKey = `sync-${Date.now()}`;
      const res = await secureFetch<{
        status: string;
        safe_error_code?: string | null;
        safe_error_message?: string | null;
      }>(`/accounts/${accountId}/sync?idempotency_key=${idempotencyKey}`, {
        method: "POST",
      });
      if (res.ok && res.data?.status === "completed") {
        setActionNotice({ kind: "success", text: "Synchronization completed successfully." });
        onRefreshData?.();
      } else if (res.ok && res.data?.status === "failed") {
        setActionNotice({
          kind: "error",
          text: res.data.safe_error_message || syncFailureLabel(res.data.safe_error_code),
        });
      } else {
        setActionNotice({ kind: "error", text: res.error?.message || "Account sync failed." });
      }
      void fetchStatus();
    } catch {
      setActionNotice({ kind: "error", text: "Network error triggering sync." });
    } finally {
      setSyncingAccountId(null);
    }
  };

  const handleDisconnectAccount = async () => {
    if (!accountToDisconnect) return;
    const account = accountToDisconnect;
    setDisconnectingAccountId(account.id);
    setActionNotice(null);
    try {
      const result = await secureFetch(`/accounts/${account.id}/disconnect`, { method: "POST" });
      if (result.ok) {
        setActionNotice({ kind: "success", text: `${account.email_address} is disconnected. Saved messages stay on this laptop.` });
        setAccountToDisconnect(null);
        void fetchStatus();
        onRefreshData?.();
      } else {
        setActionNotice({ kind: "error", text: result.error?.message || "Zeny couldn’t disconnect this account." });
      }
    } catch {
      setActionNotice({ kind: "error", text: "Zeny couldn’t disconnect this account. Try again." });
    } finally {
      setDisconnectingAccountId(null);
    }
  };

  const runSystemAction = async (command: "ping_db" | "probe_ollama", label: string) => {
    setRunningSystemAction(command);
    setActionNotice(null);
    try {
      const result = await secureFetch<{ status: string; message: string }>("/brain/execute", {
        method: "POST",
        body: JSON.stringify({ command }),
      });
      const succeeded = result.ok && result.data?.status === "ok";
      setActionNotice({
        kind: succeeded ? "success" : "error",
        text: succeeded ? `${label} is working.` : result.error?.message || `${label} needs attention.`,
      });
      void fetchStatus();
    } catch {
      setActionNotice({ kind: "error", text: `Zeny couldn’t check ${label.toLowerCase()}. Try again.` });
    } finally {
      setRunningSystemAction(null);
    }
  };

  const handleSaveCredentialsPath = async () => {
    if (!customPathInput.trim()) return;
    setIsSavingPath(true);
    setPathMessage(null);
    try {
      const res = await secureFetch<{ status: string; config_path: string }>("/accounts/update_credentials_path", {
        method: "POST",
        body: JSON.stringify({ config_path: customPathInput.trim() }),
      });
      if (res.ok) {
        setPathMessage("Credentials path updated successfully.");
        void fetchStatus();
      } else {
        setPathMessage(res.error?.message || "Failed to update path.");
      }
    } catch {
      setPathMessage("Network error updating path.");
    } finally {
      setIsSavingPath(false);
    }
  };

  const parseUtcIsoDate = (isoStr: string): Date => {
    let normalized = isoStr.trim();
    if (!normalized.endsWith("Z") && !/[+-]\d{2}:?\d{2}$/.test(normalized)) {
      normalized += "Z";
    }
    return new Date(normalized);
  };

  const formatTimestamp = (isoStr: string) => {
    if (!isoStr) return "";
    try {
      const d = parseUtcIsoDate(isoStr);
      return Number.isNaN(d.getTime())
        ? isoStr
        : d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
    } catch {
      return isoStr;
    }
  };

  const formatFullDateTime = (isoStr: string) => {
    if (!isoStr) return "Not available";
    try {
      const d = parseUtcIsoDate(isoStr);
      return Number.isNaN(d.getTime())
        ? isoStr
        : d.toLocaleString([], {
            month: "short",
            day: "numeric",
            year: "numeric",
            hour: "numeric",
            minute: "2-digit",
          });
    } catch {
      return isoStr;
    }
  };

  const handleCopyRecordId = (recId: string) => {
    void navigator.clipboard.writeText(recId);
    setCopiedRecordId(true);
    setTimeout(() => setCopiedRecordId(false), 2000);
  };

  const handleCopyJson = (obj: TableRecord) => {
    void navigator.clipboard.writeText(JSON.stringify(obj, null, 2));
    setCopiedJson(true);
    setTimeout(() => setCopiedJson(false), 2000);
  };

  return (
    <div className="flex h-full w-full bg-background text-foreground overflow-hidden font-sans select-none transition-colors duration-200">
      <main className="flex-1 h-full overflow-y-auto p-8 space-y-6 bg-background text-foreground">
        <header className="-mx-8 -mt-8 border-b border-border bg-background px-5 pt-4">
            <div className="mb-3 flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-border bg-card p-1">
              <img src="/zeny-icon.png" alt="Zeny" className="h-8 w-8 object-contain" />
            </div>
            <div>
              <h1 className="text-sm font-bold text-foreground">Zeny settings</h1>
              <p className="text-[11px] text-muted-foreground">Make Zeny work the way you want</p>
            </div>
          </div>
          <nav aria-label="Settings sections" className="flex gap-1 overflow-x-auto pb-2">
            {([
              ["general", "Everyday"],
              ["accounts", "Email accounts"],
              ["ai", "Models"],
              ["database", "Saved mail"],
              ["activity", "Mail updates"],
              ["privacy", "Privacy"],
            ] as [SettingsSection, string][]).map(([section, label]) => (
              <button
                key={section}
                type="button"
                onClick={() => setActiveSection(section)}
                aria-current={activeSection === section ? "page" : undefined}
                className={`shrink-0 rounded-lg px-3 py-2 text-xs font-medium transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary ${
                  activeSection === section
                    ? "bg-primary text-primary-foreground font-bold"
                    : "text-muted-foreground hover:bg-muted hover:text-foreground"
                }`}
              >
                {label}
                {section === "accounts" && credsData && credsData.accounts.some((account) => account.status !== "disconnected")
                  ? ` (${credsData.accounts.filter((account) => account.status !== "disconnected").length})`
                  : ""}
              </button>
            ))}
          </nav>
        </header>
        {/* Universal Top Notice Banner */}
        {actionNotice && (
          <div
            className={`p-3.5 rounded-2xl border text-xs font-medium flex items-center justify-between shadow-xs transition-all ${
              actionNotice.kind === "success"
                ? "bg-emerald-500/10 border-emerald-500/20 text-emerald-700 dark:text-emerald-300"
                : "bg-destructive/10 border-destructive/20 text-destructive"
            }`}
          >
            <div className="flex items-center gap-2">
              {actionNotice.kind === "success" ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-500" />
              ) : (
                <AlertCircle className="w-4 h-4 text-destructive" />
              )}
              <span>{actionNotice.text}</span>
            </div>
            <button
              type="button"
              onClick={() => setActionNotice(null)}
              className="text-[10px] font-bold underline cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        )}

        {isLoadingStatus && !data && !credsData ? (
          <div className="pt-6"><BrainConsoleSkeleton /></div>
        ) : (
          <div className="space-y-6 pt-6">
            {statusLoadError && !data && (
              <div className="flex items-center justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200" role="alert">
                <span>{statusLoadError}</span>
                <button
                  type="button"
                  onClick={() => void fetchStatus()}
                  disabled={isLoadingStatus}
                  className="shrink-0 font-semibold underline disabled:opacity-50"
                >
                  {isLoadingStatus ? "Retrying…" : "Retry"}
                </button>
              </div>
            )}
            {/* ===================================================================== */}
            {/* SECTION 1: GENERAL PREFERENCES                                        */}
            {/* ===================================================================== */}
        {activeSection === "general" && (
          <div className="space-y-6 max-w-4xl animate-in fade-in duration-150">
            <div>
              <h2 className="text-xl font-bold tracking-tight text-foreground">Everyday settings</h2>
              <p className="text-xs text-muted-foreground mt-0.5">
                Choose how Zeny looks, how messages appear, and when you get updates.
              </p>
            </div>

            {/* Appearance Theme Card */}
            <div className="p-6 rounded-2xl bg-card border border-border shadow-2xs space-y-4">
              <div>
                <h3 className="text-sm font-bold text-foreground">Light or dark appearance</h3>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Choose the look that feels comfortable to you.
                </p>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <button
                  type="button"
                  onClick={() => onToggleTheme && theme !== "light" && onToggleTheme()}
                  aria-pressed={theme === "light"}
                  aria-label="Use light appearance"
                  className={`p-4 rounded-xl border flex items-center gap-3 transition-all cursor-pointer text-left ${
                    theme === "light"
                      ? "border-primary bg-primary/5 ring-2 ring-primary/20 shadow-xs"
                      : "border-border hover:border-primary/40 bg-card"
                  }`}
                >
                  <div className="p-2.5 rounded-xl bg-amber-500/10 text-amber-500">
                    <Sun className="w-5 h-5" />
                  </div>
                  <div>
                    <div className="text-xs font-bold text-foreground">Light</div>
                    <div className="text-[10px] text-muted-foreground">Bright background for daytime</div>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => onToggleTheme && theme !== "dark" && onToggleTheme()}
                  aria-pressed={theme === "dark"}
                  aria-label="Use dark appearance"
                  className={`p-4 rounded-xl border flex items-center gap-3 transition-all cursor-pointer text-left ${
                    theme === "dark"
                      ? "border-primary bg-primary/5 ring-2 ring-primary/20 shadow-xs"
                      : "border-border hover:border-primary/40 bg-card"
                  }`}
                >
                  <div className="p-2.5 rounded-xl bg-indigo-500/10 text-indigo-400">
                    <Moon className="w-5 h-5" />
                  </div>
                  <div>
                    <div className="text-xs font-bold text-foreground">Dark</div>
                    <div className="text-[10px] text-muted-foreground">Dim background for evening</div>
                  </div>
                </button>
              </div>
            </div>

            <section className="flex flex-col gap-4 rounded-2xl border border-border bg-card p-5 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h3 className="text-sm font-bold text-foreground">Application size</h3>
                <p className="mt-1 text-xs text-muted-foreground">Change the size of text and controls across Zeny. Use Ctrl + Plus or Ctrl + Minus; Ctrl + 0 resets it.</p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  aria-label="Zoom out"
                  title="Zoom out (Ctrl + Minus)"
                  disabled={zoomLevel <= MIN_ZOOM}
                  onClick={() => setZoomLevelState(setZoomLevel(zoomLevel - ZOOM_STEP))}
                  className="flex h-10 w-10 items-center justify-center rounded-xl border border-border text-foreground hover:bg-muted disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                ><Minus className="h-4 w-4" aria-hidden="true" /></button>
                <span className="min-w-14 text-center text-sm font-semibold tabular-nums" aria-live="polite">{Math.round(zoomLevel * 100)}%</span>
                <button
                  type="button"
                  aria-label="Zoom in"
                  title="Zoom in (Ctrl + Plus)"
                  disabled={zoomLevel >= MAX_ZOOM}
                  onClick={() => setZoomLevelState(setZoomLevel(zoomLevel + ZOOM_STEP))}
                  className="flex h-10 w-10 items-center justify-center rounded-xl border border-border text-foreground hover:bg-muted disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                ><ZoomIn className="h-4 w-4" aria-hidden="true" /></button>
                <button
                  type="button"
                  onClick={() => setZoomLevelState(setZoomLevel(DEFAULT_ZOOM))}
                  disabled={zoomLevel === DEFAULT_ZOOM}
                  className="inline-flex h-10 items-center gap-2 rounded-xl border border-border px-3 text-xs font-semibold text-foreground hover:bg-muted disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                ><RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />Reset</button>
              </div>
            </section>

            {/* Stream Density & Notification Settings */}
            <div className="p-6 rounded-2xl bg-card border border-border shadow-2xs space-y-4">
              <div>
                <h3 className="text-sm font-bold text-foreground">Messages and notifications</h3>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Choose how your messages appear and when Zeny checks for updates.
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-foreground">Message list</label>
                  <select
                    value={density}
                    onChange={(e) => {
                      setDensity(e.target.value);
                      localStorage.setItem("zeny_stream_density", e.target.value);
                      localStorage.setItem("zeny_density", e.target.value);
                      window.dispatchEvent(new Event("zeny-density-changed"));
                    }}
                    className="w-full bg-muted/50 border border-border rounded-xl px-3 py-2 text-xs text-foreground outline-none cursor-pointer"
                  >
                    <option value="comfortable">Roomy</option>
                    <option value="compact">Compact</option>
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-foreground">How often to check priority mail</label>
                  <div className="flex items-center gap-2">
                    <select
                      value={isCustomInterval ? "custom" : notificationIntervalHours}
                      onChange={(e) => {
                        if (e.target.value === "custom") {
                          setIsCustomInterval(true);
                          return;
                        }
                        setIsCustomInterval(false);
                        setNotificationIntervalHours(e.target.value);
                        setCustomIntervalInput(e.target.value);
                        localStorage.setItem(EMAIL_ALERTS_INTERVAL_KEY, e.target.value);
                        window.dispatchEvent(new Event("zeny-email-alert-settings-updated"));
                      }}
                      className="flex-1 bg-muted/50 border border-border rounded-xl px-3 py-2 text-xs text-foreground outline-none cursor-pointer"
                    >
                      <option value="1">Every hour</option>
                      <option value="2">Every 2 hours (Recommended)</option>
                      <option value="3">Every 3 hours</option>
                      <option value="4">Every 4 hours</option>
                      <option value="6">Every 6 hours</option>
                      <option value="8">Every 8 hours</option>
                      <option value="12">Every 12 hours</option>
                      <option value="24">Once a day</option>
                      <option value="custom">Custom hours…</option>
                    </select>
                    {isCustomInterval && (
                      <>
                        <input
                          type="number"
                          min={0.5}
                          max={24}
                          step={0.5}
                          aria-label="Custom priority check hours"
                          value={customIntervalInput}
                          onChange={(e) => setCustomIntervalInput(e.target.value)}
                          onBlur={() => {
                            const parsed = Number(customIntervalInput);
                            const clamped = Number.isFinite(parsed) ? Math.min(24, Math.max(0.5, Math.round(parsed * 10) / 10)) : 2;
                            const text = String(clamped);
                            setCustomIntervalInput(text);
                            setNotificationIntervalHours(text);
                            localStorage.setItem(EMAIL_ALERTS_INTERVAL_KEY, text);
                            window.dispatchEvent(new Event("zeny-email-alert-settings-updated"));
                          }}
                          className="w-20 bg-muted/50 border border-border rounded-xl px-2.5 py-2 text-xs text-foreground outline-none tabular-nums"
                          title="Custom interval in hours (0.5 to 24)"
                        />
                        <span className="text-[11px] text-muted-foreground">hrs</span>
                      </>
                    )}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-foreground">Notification card theme</label>
                  <select
                    value={notificationAccent}
                    onChange={(e) => {
                      const val = e.target.value as NotificationAccentTheme;
                      setNotificationAccent(val);
                      localStorage.setItem(NOTIFICATION_ACCENT_KEY, val);
                      void refreshOpenNotificationPreview();
                    }}
                    className="w-full bg-muted/50 border border-border rounded-xl px-3 py-2 text-xs text-foreground outline-none cursor-pointer"
                  >
                    <option value="zeny">Zeny Signature (Indigo accent)</option>
                    <option value="urgent">High-Contrast Alert (Crimson &amp; amber)</option>
                    <option value="minimal">Minimal Clean (Monochrome)</option>
                  </select>
                  <div className="flex items-center gap-2 pt-0.5 text-[11px] text-muted-foreground">
                    <span
                      className={`inline-block h-2.5 w-8 rounded-full ${
                        notificationAccent === "urgent"
                          ? "bg-gradient-to-r from-rose-600 to-amber-500"
                          : notificationAccent === "minimal"
                            ? "bg-slate-400 dark:bg-slate-600"
                            : "bg-gradient-to-r from-indigo-600 to-violet-500"
                      }`}
                    />
                    <span>
                      {notificationAccent === "urgent"
                        ? "Crimson header & urgent CTA"
                        : notificationAccent === "minimal"
                          ? "Monochrome clean card"
                          : "Indigo header & Zeny accent"}
                    </span>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-foreground">Notification card layout</label>
                  <select
                    value={notificationStyle}
                    onChange={(e) => {
                      const val = e.target.value as NotificationDesignStyle;
                      setNotificationStyle(val);
                      localStorage.setItem(NOTIFICATION_STYLE_KEY, val);
                      void refreshOpenNotificationPreview();
                    }}
                    className="w-full bg-muted/50 border border-border rounded-xl px-3 py-2 text-xs text-foreground outline-none cursor-pointer"
                  >
                    <option value="detailed">Detailed (Sender, subject &amp; full simple explanation)</option>
                    <option value="compact">Compact (Tighter rows, fits more emails)</option>
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-foreground">Popup auto-hide behavior</label>
                  <select
                    value={notificationAutoHide}
                    onChange={(e) => {
                      const val = e.target.value as NotificationAutoHideOption;
                      setNotificationAutoHide(val);
                      localStorage.setItem(NOTIFICATION_AUTO_HIDE_KEY, val);
                      void refreshOpenNotificationPreview();
                    }}
                    className="w-full bg-muted/50 border border-border rounded-xl px-3 py-2 text-xs text-foreground outline-none cursor-pointer"
                  >
                    <option value="smart">Smart (Auto-hide startup summary in 15s, pin urgent alerts)</option>
                    <option value="10">Hide after 10 seconds</option>
                    <option value="15">Hide after 15 seconds</option>
                    <option value="30">Hide after 30 seconds</option>
                    <option value="0">Stay visible until dismissed</option>
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-foreground">Email notification cards</label>
                  <div className="flex items-center justify-between p-2 rounded-xl bg-muted/40 border border-border">
                    <span className="text-xs text-muted-foreground">Enable custom desktop email alerts</span>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={emailAlertsEnabled}
                      onClick={() => void updateEmailAlertToggle(!emailAlertsEnabled)}
                      className={`w-10 h-6 rounded-full transition-colors p-0.5 cursor-pointer ${
                        emailAlertsEnabled ? "bg-primary" : "bg-muted-foreground/30"
                      }`}
                    >
                      <div className={`w-5 h-5 rounded-full bg-white transition-transform ${emailAlertsEnabled ? "translate-x-4" : "translate-x-0"}`} />
                    </button>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-foreground">Startup mail summary</label>
                  <div className="flex items-center justify-between p-2 rounded-xl bg-muted/40 border border-border">
                    <span className="text-xs text-muted-foreground">Show new email summary card on boot</span>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={startupSummaryEnabled}
                      onClick={() => {
                        const next = !startupSummaryEnabled;
                        setStartupSummaryEnabled(next);
                        localStorage.setItem(EMAIL_STARTUP_SUMMARY_ENABLED_KEY, String(next));
                        window.dispatchEvent(new Event("zeny-email-alert-settings-updated"));
                      }}
                      className={`w-10 h-6 rounded-full transition-colors p-0.5 cursor-pointer ${
                        startupSummaryEnabled ? "bg-primary" : "bg-muted-foreground/30"
                      }`}
                    >
                      <div className={`w-5 h-5 rounded-full bg-white transition-transform ${startupSummaryEnabled ? "translate-x-4" : "translate-x-0"}`} />
                    </button>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-foreground">Periodic priority alerts</label>
                  <div className="flex items-center justify-between p-2 rounded-xl bg-muted/40 border border-border">
                    <span className="text-xs text-muted-foreground">Notify every {notificationIntervalHours}h for urgent/important mail</span>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={priorityAlertsEnabled}
                      onClick={() => {
                        const next = !priorityAlertsEnabled;
                        setPriorityAlertsEnabled(next);
                        localStorage.setItem(EMAIL_PRIORITY_ALERTS_ENABLED_KEY, String(next));
                        window.dispatchEvent(new Event("zeny-email-alert-settings-updated"));
                      }}
                      className={`w-10 h-6 rounded-full transition-colors p-0.5 cursor-pointer ${
                        priorityAlertsEnabled ? "bg-primary" : "bg-muted-foreground/30"
                      }`}
                    >
                      <div className={`w-5 h-5 rounded-full bg-white transition-transform ${priorityAlertsEnabled ? "translate-x-4" : "translate-x-0"}`} />
                    </button>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-foreground">Message preview lines</label>
                  <div className="flex items-center justify-between p-2 rounded-xl bg-muted/40 border border-border">
                    <span className="text-xs text-muted-foreground">Include short message snippet on card</span>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={emailPreviewEnabled}
                      onClick={() => {
                        const next = !emailPreviewEnabled;
                        setEmailPreviewEnabled(next);
                        localStorage.setItem(EMAIL_ALERTS_PREVIEW_KEY, String(next));
                        void refreshOpenNotificationPreview();
                      }}
                      className={`w-10 h-6 rounded-full transition-colors p-0.5 cursor-pointer ${
                        emailPreviewEnabled ? "bg-primary" : "bg-muted-foreground/30"
                      }`}
                    >
                      <div className={`w-5 h-5 rounded-full bg-white transition-transform ${emailPreviewEnabled ? "translate-x-4" : "translate-x-0"}`} />
                    </button>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-foreground">When Windows starts</label>
                  <div className="flex items-center justify-between p-2 rounded-xl bg-muted/40 border border-border">
                    <span className="text-xs text-muted-foreground">Check email when I sign in to Windows</span>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={startWithWindowsEnabled}
                      onClick={() => void updateWindowsStartup(!startWithWindowsEnabled)}
                      className={`w-10 h-6 rounded-full transition-colors p-0.5 cursor-pointer ${
                        startWithWindowsEnabled ? "bg-primary" : "bg-muted-foreground/30"
                      }`}
                    >
                      <div className={`w-5 h-5 rounded-full bg-white transition-transform ${startWithWindowsEnabled ? "translate-x-4" : "translate-x-0"}`} />
                    </button>
                  </div>
                </div>

                <div className="md:col-span-2 flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-border/60">
                  <div className="text-[11px] text-muted-foreground">
                    Zeny runs quietly in the tray and checks for urgent or important mail every {notificationIntervalHours} hour(s).
                  </div>
                  <button
                    type="button"
                    onClick={() => void sendTestNotification()}
                    disabled={isSendingTestNotification}
                    className="px-3.5 py-2 rounded-xl border border-border bg-background text-xs font-semibold text-foreground hover:bg-muted disabled:opacity-50 cursor-pointer"
                  >
                    {isSendingTestNotification ? "Opening preview…" : "Preview notification card"}
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ===================================================================== */}
        {/* SECTION 2: CONNECTED ACCOUNTS                                         */}
        {/* ===================================================================== */}
        {activeSection === "accounts" && (
          <div className="space-y-6 max-w-4xl animate-in fade-in duration-150">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-xl font-bold tracking-tight text-foreground">Your email accounts</h2>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Connect Gmail accounts and check them for new messages.
                </p>
              </div>

              <button
                type="button"
                onClick={handleStartOAuth}
                disabled={isAuthorizing}
                className="px-4 py-2 rounded-xl bg-primary text-primary-foreground font-semibold text-xs flex items-center gap-2 hover:opacity-90 disabled:opacity-50 transition-all shadow-xs cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>{isAuthorizing ? "Connecting…" : "Add Gmail account"}</span>
              </button>
            </div>

            {/* Accounts List */}
            <div className="space-y-3">
              {credsData ? credsData.accounts.filter((account) => account.status !== "disconnected").length > 0 ? (
                credsData.accounts.filter((account) => account.status !== "disconnected").map((acc) => (
                  <div
                    key={acc.id}
                    className="p-5 rounded-2xl bg-card border border-border shadow-2xs flex items-center justify-between"
                  >
                    <div className="flex items-center gap-3.5">
                      <div className="w-10 h-10 rounded-xl bg-primary/10 border border-primary/20 flex items-center justify-center font-bold text-primary text-sm shadow-xs">
                        {acc.email_address[0].toUpperCase()}
                      </div>
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-bold text-foreground">{acc.email_address}</span>
                          <span
                            className={`text-[10px] px-2 py-0.5 rounded-full font-bold ${
                              acc.status === "active"
                                ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20"
                                : "bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20"
                            }`}
                          >
                            {acc.status === "active" ? "Connected" : "Needs attention"}
                          </span>
                        </div>
                        <div className="text-xs text-muted-foreground mt-0.5 flex items-center gap-2">
                          <span>Can read and send mail</span>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleSyncAccount(acc.id)}
                        disabled={syncingAccountId === acc.id}
                        className="px-3 py-1.5 rounded-xl border border-border hover:bg-muted text-xs font-semibold text-foreground transition-all flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                      >
                        <RefreshCw className={`w-3.5 h-3.5 ${syncingAccountId === acc.id ? "animate-spin text-primary" : ""}`} />
                        <span>{syncingAccountId === acc.id ? "Checking…" : "Check for new mail"}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setAccountToDisconnect(acc)}
                        className="rounded-xl px-3 py-1.5 text-xs font-semibold text-destructive hover:bg-destructive/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                      >
                        Disconnect
                      </button>
                    </div>
                  </div>
                ))
              ) : (
                <div className="p-8 rounded-2xl bg-card border border-border text-center space-y-3">
                  <Mail className="w-8 h-8 text-muted-foreground mx-auto" />
                  <p className="text-xs text-muted-foreground">No Gmail accounts are connected yet.</p>
                  <button
                    type="button"
                    onClick={handleStartOAuth}
                    className="px-4 py-2 rounded-xl bg-primary text-primary-foreground font-semibold text-xs"
                  >
                    Connect Your First Account
                  </button>
                </div>
              ) : credentialsLoadError ? (
                <div className="p-6 rounded-2xl border border-amber-300 bg-amber-50 text-center text-amber-950 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-100" role="alert">
                  <p className="text-sm font-semibold">Your Gmail accounts couldn’t be loaded.</p>
                  <p className="mt-1 text-xs opacity-80">{credentialsLoadError}</p>
                  <button
                    type="button"
                    onClick={() => void fetchStatus()}
                    disabled={isLoadingStatus}
                    className="mt-3 inline-flex items-center gap-1.5 rounded-lg border border-current/20 px-3 py-1.5 text-xs font-semibold disabled:opacity-50"
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${isLoadingStatus ? "animate-spin" : ""}`} />
                    {isLoadingStatus ? "Trying again…" : "Try again"}
                  </button>
                </div>
              ) : (
                <div className="p-5 rounded-2xl border border-border bg-card text-xs text-muted-foreground" role="status">
                  Loading connected accounts…
                </div>
              )}
            </div>

            {/* Custom OAuth Credentials File Setup */}
            {credsData && !credsData.google_oauth_configured && (
            <div className="p-6 rounded-2xl bg-card border border-border shadow-2xs space-y-3">
              <h3 className="text-sm font-bold text-foreground">Google sign-in file</h3>
              <p className="text-xs text-muted-foreground">
                Zeny needs a Google sign-in file before it can connect Gmail. Choose the file from your setup folder.
              </p>
              <div className="flex gap-2 pt-1">
                <input
                  type="text"
                  value={customPathInput}
                  onChange={(e) => setCustomPathInput(e.target.value)}
                  placeholder="Paste the file location"
                  className="flex-1 bg-muted/50 border border-border rounded-xl px-3 py-2 text-xs font-mono text-foreground outline-none"
                />
                <button
                  type="button"
                  onClick={handleSaveCredentialsPath}
                  disabled={isSavingPath}
                  className="px-4 py-2 rounded-xl bg-primary text-primary-foreground font-semibold text-xs hover:opacity-90 disabled:opacity-50 cursor-pointer"
                >
                  {isSavingPath ? "Saving…" : "Save file location"}
                </button>
              </div>
              {pathMessage && <p className="text-xs text-primary font-medium">{pathMessage}</p>}
            </div>
            )}
          </div>
        )}

        {/* ===================================================================== */}
        {/* SECTION 3: MODELS & USAGE                                              */}
        {/* ===================================================================== */}
        {activeSection === "ai" && (
          <section className="mx-auto w-full max-w-6xl space-y-5 animate-in fade-in duration-150">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <h2 className="text-xl font-bold tracking-tight text-foreground">Models and usage</h2>
                <p className="mt-1 text-xs text-muted-foreground">See which models Zeny can use, what they help with, and their recorded use over the last 30 days.</p>
              </div>
              <button
                type="button"
                onClick={() => { void fetchModelSettings(); void fetchModelUsage(); void fetchStatus(); }}
                disabled={isLoadingUsage || isLoadingModelInfo || isLoadingStatus}
                className="inline-flex items-center gap-2 rounded-xl border border-border bg-card px-3 py-2 text-xs font-semibold text-foreground hover:bg-muted disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${isLoadingUsage || isLoadingModelInfo ? "animate-spin" : ""}`} aria-hidden="true" />
                Refresh
              </button>
            </div>

            {modelUsageLoadError && (
              <div className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-950 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-100" role="alert">
                Model usage could not be loaded. Refresh to try again.
              </div>
            )}

            {isLoadingUsage && !modelUsage ? (
              <div className="rounded-2xl border border-border bg-card p-6 text-sm text-muted-foreground" role="status">Loading model details…</div>
            ) : (
              <>
                {modelUsage && (
                  <section className="rounded-2xl border border-border bg-card p-5" aria-label="Recorded token use in the last 30 days">
                    <div className="flex flex-wrap items-baseline gap-x-8 gap-y-3">
                      <div><span className="text-xs text-muted-foreground">Tokens recorded</span><p className="mt-1 text-lg font-bold tabular-nums text-foreground">{modelUsage.total_tokens.toLocaleString()}</p></div>
                      <div><span className="text-xs text-muted-foreground">Input</span><p className="mt-1 text-sm font-semibold tabular-nums text-foreground">{modelUsage.prompt_tokens.toLocaleString()}</p></div>
                      <div><span className="text-xs text-muted-foreground">Output</span><p className="mt-1 text-sm font-semibold tabular-nums text-foreground">{modelUsage.reply_tokens.toLocaleString()}</p></div>
                      <div><span className="text-xs text-muted-foreground">AI requests</span><p className="mt-1 text-sm font-semibold tabular-nums text-foreground">{modelUsage.requests.toLocaleString()}</p></div>
                    </div>
                    <p className="mt-3 text-[11px] leading-relaxed text-muted-foreground">
                      Counts are shown only when a model reports them. They measure AI work, not email volume or a bill.
                    </p>
                  </section>
                )}

                <section className="rounded-2xl border border-border bg-card p-5">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h3 className="text-sm font-bold text-foreground">On-device AI</h3>
                      <p className="mt-1 text-xs text-muted-foreground">Zeny prepares email context; Ollama runs the local models.</p>
                    </div>
                    <span className={`rounded-full px-2.5 py-1 text-[11px] font-semibold ${ollamaReachable
                      ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                      : "bg-amber-500/10 text-amber-700 dark:text-amber-300"}`}>
                      {isLoadingModelInfo && ollamaReachable === null
                        ? "Checking…"
                        : ollamaReachable === true
                          ? "Connected"
                          : ollamaReachable === false && ollamaInstalled
                            ? "Installed, not connected"
                            : ollamaReachable === false
                              ? "Not installed"
                              : "Status unavailable"}
                    </span>
                  </div>
                  <p className="mt-3 text-xs leading-relaxed text-foreground">
                    {isLoadingModelInfo && ollamaReachable === null
                      ? "Checking Ollama on this laptop…"
                      : ollamaReachable === null
                        ? "Zeny could not check Ollama right now. Refresh to check the connection and installed models."
                        : ollamaReachable === false && ollamaInstalled
                        ? "Ollama appears to be installed, but Zeny cannot connect to it right now. Open Ollama, then refresh. You do not need to download it again."
                        : ollamaReachable === false
                          ? "Zeny cannot find Ollama on this laptop. Install Ollama only if you want on-device writing and assistant features."
                          : installedModels.length === 0
                            ? "Ollama is connected, but no models are downloaded yet. Zeny’s email helper is already included; it does not need a separate download."
                            : `${installedModels.length} local model${installedModels.length === 1 ? " is" : "s are"} available. Zeny uses your saved model choices for each feature.`}
                  </p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    {ollamaReachable === false && ollamaInstalled === false && (
                      <a
                        href="https://ollama.com/download/windows"
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex min-h-9 items-center rounded-xl bg-primary px-3 py-2 text-xs font-semibold text-primary-foreground hover:opacity-90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                      >
                        Get Ollama for Windows
                      </a>
                    )}
                    {ollamaReachable && installedModels.length === 0 && (
                      <a
                        href="https://ollama.com/library"
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex min-h-9 items-center rounded-xl bg-primary px-3 py-2 text-xs font-semibold text-primary-foreground hover:opacity-90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                      >
                        Browse Ollama models
                      </a>
                    )}
                    <button
                      type="button"
                      onClick={() => { void fetchModelSettings(); void fetchStatus(); }}
                      disabled={isLoadingModelInfo || isLoadingStatus}
                      className="inline-flex min-h-9 items-center rounded-xl border border-border px-3 py-2 text-xs font-semibold text-foreground hover:bg-muted disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                    >
                      Check again
                    </button>
                  </div>
                  {ollamaReachable && installedModels.length > 0 && (
                    <p className="mt-3 text-[11px] text-muted-foreground">
                      Zeny’s email writing model: <span className="font-semibold text-foreground">{modelAssignments?.writing_model || "Not reported"}</span>
                      {modelAssignments?.writing_model && availableModels.find((model) => model.identifier === modelAssignments.writing_model)?.is_local && !installedModels.some((name) => name === modelAssignments.writing_model || name.startsWith(`${modelAssignments.writing_model}:`))
                        ? " · This model is not in the installed list."
                        : ""}
                    </p>
                  )}
                </section>

                <section className="overflow-hidden rounded-2xl border border-border bg-card" aria-labelledby="model-assignments-title">
                  <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border px-5 py-4">
                    <div>
                      <h3 id="model-assignments-title" className="text-sm font-bold text-foreground">Choose models for Zeny features</h3>
                      <p className="mt-1 text-xs text-muted-foreground">Each choice is saved on this laptop and used for that feature. Online choices appear only when online AI is enabled.</p>
                    </div>
                    {modelAssignmentNotice && (
                      <span
                        role="status"
                        className={`rounded-full px-2.5 py-1 text-[11px] font-semibold ${
                          modelAssignmentNotice.kind === "success"
                            ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                            : "bg-destructive/10 text-destructive"
                        }`}
                      >
                        {modelAssignmentNotice.text}
                      </span>
                    )}
                  </div>
                  <div className="divide-y divide-border">
                    {([
                      ["assistant_model", "Assistant and summaries", "Answers questions about your mail and prepares inbox summaries.", false],
                      ["writing_model", "Email writing", "Creates and improves email drafts.", false],
                      ["email_summary_model", "New email summaries", "Finds the main point and priority of incoming messages.", false],
                      ["embedding_model", "Mail search and indexing", "Helps Zeny find related messages. Changing this model may leave older saved messages out of semantic results until they are indexed again.", true],
                    ] as [keyof ModelAssignments, string, string, boolean][]).map(([key, title, description, needsEmbeddings]) => {
                      const current = modelAssignments?.[key] || "";
                      const options = availableModels.filter((model) => {
                        if (needsEmbeddings && !model.supports_embeddings) return false;
                        if (!needsEmbeddings && model.supports_embeddings) return false;
                        if (key === "email_summary_model" && !model.is_local) return false;
                        if (!model.is_local && (data?.privacy_mode !== "cloud_allowed" || !data?.ai_governance.gemini_api_key_configured)) return false;
                        if (model.is_local && (!ollamaReachable || !installedModels.some((name) => name === model.identifier || name.startsWith(`${model.identifier}:`)))) return model.identifier === current;
                        return true;
                      });
                      return (
                        <label key={key} className="grid gap-3 px-5 py-4 sm:grid-cols-[minmax(0,1fr)_minmax(240px,0.9fr)] sm:items-center">
                          <span>
                            <span className="block text-sm font-semibold text-foreground">{title}</span>
                            <span className="mt-1 block text-xs leading-relaxed text-muted-foreground">{description}</span>
                          </span>
                          <select
                            value={current}
                            onChange={(event) => void saveModelAssignment(key, event.target.value)}
                            disabled={!modelAssignments || isSavingModelAssignments || options.length === 0}
                            aria-label={`Model for ${title}`}
                            className="min-h-10 w-full rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground outline-none focus-visible:ring-2 focus-visible:ring-primary/40 disabled:opacity-60"
                          >
                            {options.length === 0 && <option value={current}>{current || "No compatible models available"}</option>}
                            {options.map((model) => <option key={model.identifier} value={model.identifier}>{model.identifier} · {model.is_local ? "On this laptop" : "Online"}</option>)}
                          </select>
                        </label>
                      );
                    })}
                  </div>
                </section>

                <section className="overflow-hidden rounded-2xl border border-border bg-card">
                  <div className="border-b border-border px-5 py-4">
                    <h3 className="text-sm font-bold text-foreground">Models in Zeny</h3>
                    <p className="mt-1 text-xs text-muted-foreground">Installed local models, models assigned to Zeny features, and models with recorded use.</p>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[760px] text-left text-xs">
                      <thead className="bg-muted/40 text-muted-foreground">
                        <tr>
                          <th scope="col" className="px-5 py-3 font-semibold">Model</th>
                          <th scope="col" className="px-5 py-3 font-semibold">Used for</th>
                          <th scope="col" className="px-5 py-3 font-semibold">Where</th>
                          <th scope="col" className="px-5 py-3 text-right font-semibold">Requests</th>
                          <th scope="col" className="px-5 py-3 text-right font-semibold">Tokens</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border">
                        {modelRows.map((model) => {
                          const onlineReady = Boolean(data?.ai_governance.gemini_api_key_configured && data?.privacy_mode === "cloud_allowed");
                          const availability = model.isLocal
                            ? model.isInstalled
                              ? "Installed"
                              : ollamaReachable === false
                                ? "Ollama not connected"
                                : "Not downloaded"
                            : model.provider === "Ollama Cloud"
                              ? "Online through Ollama"
                              : onlineReady ? "Online access ready" : "Online access off";
                          return (
                            <tr key={model.identifier} className="align-top hover:bg-muted/20">
                              <th scope="row" className="px-5 py-3 font-semibold text-foreground">
                                <span className="block">{model.identifier}</span>
                                <span className={`mt-1 inline-block rounded-full px-2 py-0.5 text-[10px] font-medium ${model.isLocal ? "bg-muted text-muted-foreground" : "bg-primary/10 text-primary"}`}>{availability}</span>
                              </th>
                              <td className="max-w-sm px-5 py-3 leading-relaxed text-muted-foreground">{model.roles.length ? model.roles.join(" · ") : model.isLocal ? "Available locally" : "Online model"}</td>
                              <td className="px-5 py-3 text-foreground">{model.isLocal ? "This laptop" : model.provider === "Ollama Cloud" ? "Through Ollama" : "Online"}</td>
                              <td className="px-5 py-3 text-right tabular-nums text-foreground">{model.usage ? model.usage.requests.toLocaleString() : "0"}</td>
                              <td className="px-5 py-3 text-right tabular-nums text-foreground">{model.usage?.requests_with_counts ? model.usage.total_tokens.toLocaleString() : "Not reported"}</td>
                            </tr>
                          );
                        })}
                        {modelRows.length === 0 && (
                          <tr><td colSpan={5} className="px-5 py-8 text-center text-muted-foreground">No model information is available yet. Refresh to check again.</td></tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                  <p className="border-t border-border px-5 py-3 text-[11px] leading-relaxed text-muted-foreground">
                    Zeny selects models automatically. No model selection is needed. Token totals are reported by the model when available; unreported counts are not estimated.
                  </p>
                </section>

                <div className="rounded-xl border border-border bg-muted/30 p-4 text-xs leading-relaxed text-muted-foreground">
                  {data?.privacy_mode === "cloud_allowed" && data.ai_governance.gemini_api_key_configured
                    ? "Online models are configured. Email content is sent online only for requests where you explicitly choose online AI."
                    : "Online models are off. Email content stays on this laptop for AI work."}
                </div>
              </>
            )}
          </section>
        )}

        {/* ===================================================================== */}
        {/* SECTION 4: SAVED MAIL                                                 */}
        {/* ===================================================================== */}
        {activeSection === "database" && (
          <div className="space-y-6 max-w-5xl animate-in fade-in duration-150">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-xl font-bold tracking-tight text-foreground flex items-center gap-2">
                  <Database className="w-5 h-5 text-primary" />
                  <span>Saved mail</span>
                </h2>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Find messages, accounts, conversations, and follow-ups saved on this laptop.
                </p>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => fetchTableRecords(selectedTable, tableOffset, tableSearch)}
                  className="px-3 py-2 rounded-xl border border-border bg-card hover:bg-muted text-xs font-semibold text-foreground flex items-center gap-1.5 transition-all cursor-pointer shadow-2xs"
                  title="Refresh Table Data"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isLoadingRecords ? "animate-spin text-primary" : ""}`} />
                  <span>Refresh</span>
                </button>

                <button
                  type="button"
                  onClick={handleOptimizeDatabase}
                  disabled={isOptimizing}
                  className="px-4 py-2 rounded-xl bg-primary text-primary-foreground font-semibold text-xs flex items-center gap-2 hover:opacity-90 disabled:opacity-50 transition-all shadow-xs cursor-pointer"
                >
                  <Database className={`w-4 h-4 ${isOptimizing ? "animate-spin" : ""}`} />
                  <span>{isOptimizing ? "Tidying up…" : "Tidy saved information"}</span>
                </button>
              </div>
            </div>

            {optimizeNotice && (
              <div className="p-3.5 rounded-2xl bg-emerald-500/10 border border-emerald-500/20 text-xs text-emerald-700 dark:text-emerald-300 font-medium flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-500" />
                <span>{optimizeNotice}</span>
              </div>
            )}

            {/* Top Database Metrics Cards */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              <div className="p-4 rounded-2xl bg-card border border-border shadow-2xs">
                <span className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider flex items-center gap-1.5">
                  <HardDrive className="w-3.5 h-3.5 text-primary" />
                  Saved mail size
                </span>
                <div className="text-xl font-mono font-bold text-foreground mt-1">
                  {dbOverview ? `${dbOverview.file_size_mb} MB` : "..."}
                </div>
                <span className="text-[10px] text-muted-foreground">Saved mail file</span>
              </div>

              <div className="p-4 rounded-2xl bg-card border border-border shadow-2xs">
                <span className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider flex items-center gap-1.5">
                  <Activity className="w-3.5 h-3.5 text-primary" />
                  Recent changes
                </span>
                <div className="text-xl font-mono font-bold text-primary mt-1">
                  {dbOverview ? `${dbOverview.wal_size_mb} MB` : "..."}
                </div>
                <span className="text-[10px] text-muted-foreground">Recent changes</span>
              </div>

              <div className="p-4 rounded-2xl bg-card border border-border shadow-2xs">
                <span className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider flex items-center gap-1.5">
                  <Mail className="w-3.5 h-3.5 text-primary" />
                  Messages saved
                </span>
                <div className="text-xl font-mono font-bold text-foreground mt-1">
                  {dbOverview?.tables?.emails?.toLocaleString() ?? 0}
                </div>
                <span className="text-[10px] text-muted-foreground">Mail accounts</span>
              </div>

              <div className="p-4 rounded-2xl bg-card border border-border shadow-2xs">
                <span className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider flex items-center gap-1.5">
                  <CheckSquare className="w-3.5 h-3.5 text-emerald-500" />
                  Action Items
                </span>
                <div className="text-xl font-mono font-bold text-emerald-600 dark:text-emerald-400 mt-1">
                  {dbOverview?.tables?.action_items?.toLocaleString() ?? 0}
                </div>
                <span className="text-[10px] text-muted-foreground">Detected Follow-ups</span>
              </div>
            </div>

            {/* Interactive Table Records Browser */}
            <div className="p-6 rounded-2xl bg-card border border-border shadow-2xs space-y-4">
              <div className="flex flex-col gap-3 border-b border-border pb-4">
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-bold text-foreground">Browse saved mail</h3>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      Search saved items and open a row to see its details.
                    </p>
                  </div>

                  {/* Search Input */}
                  <div className="flex items-center gap-2">
                    <div className="relative">
                      <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
                      <input
                        type="text"
                        value={tableSearch}
                        onChange={(e) => setTableSearch(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            setTableOffset(0);
                            fetchTableRecords(selectedTable, 0, tableSearch);
                          }
                        }}
                        placeholder={`Search ${selectedTable}...`}
                        className="pl-8 pr-7 py-1.5 bg-muted/50 border border-border rounded-xl text-xs text-foreground placeholder:text-muted-foreground outline-none focus:border-primary w-52 md:w-64"
                      />
                      {tableSearch && (
                        <button
                          type="button"
                          onClick={() => {
                            setTableSearch("");
                            setTableOffset(0);
                            fetchTableRecords(selectedTable, 0, "");
                          }}
                          className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground p-0.5"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        setTableOffset(0);
                        fetchTableRecords(selectedTable, 0, tableSearch);
                      }}
                      className="px-3 py-1.5 rounded-xl bg-primary text-primary-foreground font-semibold text-xs hover:opacity-90 transition-all cursor-pointer"
                    >
                      Search
                    </button>
                  </div>
                </div>

                {/* Table Switcher Tabs */}
                <div className="flex flex-wrap items-center gap-1.5 bg-muted/50 p-1 rounded-xl border border-border text-xs">
                  {[
                    { id: "emails", label: "Emails", icon: Mail },
                    { id: "gmail_accounts", label: "Accounts", icon: Users },
                    { id: "email_threads", label: "Conversations", icon: MessageSquare },
                    { id: "action_items", label: "Action Items", icon: CheckSquare },
                    { id: "processing_jobs", label: "Background work", icon: Cpu },
                    { id: "audit_events", label: "Account changes", icon: Shield },
                    { id: "assistant_messages", label: "AI conversations", icon: MessageSquare },
                    { id: "sync_checkpoints", label: "Mail update history", icon: RefreshCw },
                  ].map((tbl) => {
                    const TblIcon = tbl.icon;
                    return (
                      <button
                        key={tbl.id}
                        type="button"
                        onClick={() => {
                          setSelectedTable(tbl.id);
                          setTableOffset(0);
                          fetchTableRecords(tbl.id, 0, tableSearch);
                        }}
                        className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-all cursor-pointer ${
                          selectedTable === tbl.id
                            ? "bg-card text-primary shadow-xs font-bold border border-border"
                            : "text-muted-foreground hover:text-foreground"
                        }`}
                      >
                        <TblIcon className="w-3.5 h-3.5 shrink-0" />
                        <span>{tbl.label}</span>
                        {dbOverview?.tables?.[tbl.id] !== undefined && (
                          <span className="ml-0.5 text-[10px] opacity-75 font-mono">
                            ({dbOverview.tables[tbl.id]})
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Records Table View */}
              <div className="border border-border rounded-xl overflow-hidden shadow-2xs">
                <div className="overflow-x-auto max-h-[460px]">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-muted/70 border-b border-border text-muted-foreground font-mono sticky top-0 z-10 backdrop-blur-md">
                      {selectedTable === "emails" ? (
                        <tr>
                          <th className="py-2.5 px-3.5 font-semibold text-[11px] w-[38%]">SUBJECT &amp; PREVIEW</th>
                          <th className="py-2.5 px-3 font-semibold text-[11px] w-[22%]">SENDER</th>
                          <th className="py-2.5 px-3 font-semibold text-[11px] w-[15%]">DATE &amp; TIME</th>
                          <th className="py-2.5 px-3 font-semibold text-[11px] w-[13%]">CATEGORY</th>
                          <th className="py-2.5 px-3 font-semibold text-[11px] w-[7%]">STATUS</th>
                          <th className="py-2.5 px-3 font-semibold text-[11px] text-right w-[5%]">ACTION</th>
                        </tr>
                      ) : selectedTable === "gmail_accounts" ? (
                        <tr>
                          <th className="py-2.5 px-3.5 font-semibold text-[11px]">EMAIL ADDRESS</th>
                          <th className="py-2.5 px-3 font-semibold text-[11px]">STATUS</th>
                          <th className="py-2.5 px-3 font-semibold text-[11px]">LAST CHECKED</th>
                          <th className="py-2.5 px-3 font-semibold text-[11px]">REFERENCE</th>
                          <th className="py-2.5 px-3 font-semibold text-[11px] text-right">ACTION</th>
                        </tr>
                      ) : selectedTable === "action_items" ? (
                        <tr>
                          <th className="py-2.5 px-3.5 font-semibold text-[11px]">ACTION ITEM</th>
                          <th className="py-2.5 px-3 font-semibold text-[11px]">DUE DATE</th>
                          <th className="py-2.5 px-3 font-semibold text-[11px]">STATUS</th>
                          <th className="py-2.5 px-3 font-semibold text-[11px]">MATCH</th>
                          <th className="py-2.5 px-3 font-semibold text-[11px] text-right">ACTION</th>
                        </tr>
                      ) : selectedTable === "email_threads" ? (
                        <tr>
                          <th className="py-2.5 px-3.5 font-semibold text-[11px]">THREAD SUBJECT</th>
                          <th className="py-2.5 px-3 font-semibold text-[11px]">MESSAGES</th>
                          <th className="py-2.5 px-3 font-semibold text-[11px]">LAST ACTIVITY</th>
                          <th className="py-2.5 px-3 font-semibold text-[11px]">SNIPPET</th>
                          <th className="py-2.5 px-3 font-semibold text-[11px] text-right">ACTION</th>
                        </tr>
                      ) : (
                        <tr>
                          {tableRecords?.columns?.slice(0, 5).map((col) => (
                            <th key={col} className="py-2.5 px-3 font-semibold uppercase tracking-wider text-[11px]">
                              {col}
                            </th>
                          ))}
                          <th className="py-2.5 px-3 font-semibold uppercase tracking-wider text-[11px] text-right">
                            ACTION
                          </th>
                        </tr>
                      )}
                    </thead>

                    <tbody className="divide-y divide-border bg-card">
                      {isLoadingRecords ? (
                        <tr>
                          <td colSpan={6} className="py-12 text-center text-muted-foreground">
                            <div className="flex items-center justify-center gap-2">
                              <RefreshCw className="w-4 h-4 animate-spin text-primary" />
                              <span>Loading saved details…</span>
                            </div>
                          </td>
                        </tr>
                      ) : tableRecords?.records && tableRecords.records.length > 0 ? (
                        tableRecords.records.map((rec, rIdx) => {
                          if (selectedTable === "emails") {
                            return (
                              <tr
                                key={rIdx}
                                onClick={() => setInspectedRecord(rec)}
                                className="hover:bg-muted/40 transition-colors cursor-pointer group"
                              >
                                <td className="py-2.5 px-3.5">
                                  <div className="font-semibold text-foreground text-xs truncate max-w-sm">
                                    {rec.subject || "(No Subject)"}
                                  </div>
                                  <div className="text-[11px] text-muted-foreground truncate max-w-sm mt-0.5">
                                    {rec.snippet || "No preview"}
                                  </div>
                                </td>
                                <td className="py-2.5 px-3">
                                  <div className="flex items-center gap-2 min-w-0">
                                    <div className="w-5 h-5 rounded-full bg-primary/10 text-primary font-bold text-[10px] flex items-center justify-center shrink-0">
                                      {(rec.from_name?.[0] || rec.from_address?.[0] || "U").toUpperCase()}
                                    </div>
                                    <div className="truncate">
                                      <div className="font-medium text-foreground text-xs truncate">
                                        {rec.from_name || rec.from_address}
                                      </div>
                                      {rec.from_name && (
                                        <div className="text-[10px] text-muted-foreground font-mono truncate">
                                          {rec.from_address}
                                        </div>
                                      )}
                                    </div>
                                  </div>
                                </td>
                                <td className="py-2.5 px-3 text-muted-foreground text-[11px] font-mono whitespace-nowrap">
                                  {rec.received_at ? formatFullDateTime(rec.received_at) : "Not available"}
                                </td>
                                <td className="py-2.5 px-3">
                                  <span className="text-[10px] px-2 py-0.5 rounded-full font-bold bg-primary/10 text-primary border border-primary/20">
                                    {rec.category || "General"}
                                  </span>
                                </td>
                                <td className="py-2.5 px-3">
                                  <span
                                    className={`text-[10px] px-2 py-0.5 rounded-full font-semibold ${
                                      !rec.is_read
                                        ? "bg-blue-500/10 text-blue-600 dark:text-blue-400 font-bold"
                                        : "bg-muted text-muted-foreground"
                                    }`}
                                  >
                                    {!rec.is_read ? "Unread" : "Read"}
                                  </span>
                                </td>
                                <td className="py-2.5 px-3 text-right">
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setInspectedRecord(rec);
                                    }}
                                    className="p-1 rounded-lg hover:bg-primary/10 text-muted-foreground group-hover:text-primary transition-colors"
                                    title="Inspect Full Record"
                                  >
                                    <Eye className="w-3.5 h-3.5" />
                                  </button>
                                </td>
                              </tr>
                            );
                          }

                          if (selectedTable === "gmail_accounts") {
                            return (
                              <tr
                                key={rIdx}
                                onClick={() => setInspectedRecord(rec)}
                                className="hover:bg-muted/40 transition-colors cursor-pointer group"
                              >
                                <td className="py-2.5 px-3.5">
                                  <div className="font-semibold text-foreground text-xs flex items-center gap-2">
                                    <Mail className="w-3.5 h-3.5 text-primary" />
                                    <span>{rec.email_address}</span>
                                  </div>
                                </td>
                                <td className="py-2.5 px-3">
                                  <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 font-bold border border-emerald-500/20">
                                    {rec.status?.toUpperCase() || "ACTIVE"}
                                  </span>
                                </td>
                                <td className="py-2.5 px-3 font-mono text-[11px] text-muted-foreground">
                                  {rec.last_synced_at ? formatFullDateTime(rec.last_synced_at) : "Not available"}
                                </td>
                                <td className="py-2.5 px-3 font-mono text-[10px] text-muted-foreground truncate max-w-[140px]">
                                  {rec.id}
                                </td>
                                <td className="py-2.5 px-3 text-right">
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setInspectedRecord(rec);
                                    }}
                                    className="p-1 rounded-lg hover:bg-primary/10 text-muted-foreground group-hover:text-primary transition-colors"
                                  >
                                    <Eye className="w-3.5 h-3.5" />
                                  </button>
                                </td>
                              </tr>
                            );
                          }

                          if (selectedTable === "action_items") {
                            return (
                              <tr
                                key={rIdx}
                                onClick={() => setInspectedRecord(rec)}
                                className="hover:bg-muted/40 transition-colors cursor-pointer group"
                              >
                                <td className="py-2.5 px-3.5">
                                  <div className="font-semibold text-foreground text-xs">
                                    {rec.title}
                                  </div>
                                </td>
                                <td className="py-2.5 px-3 font-mono text-[11px] text-muted-foreground">
                                  {rec.due_date ? formatFullDateTime(rec.due_date) : "No deadline"}
                                </td>
                                <td className="py-2.5 px-3">
                                  <span
                                    className={`text-[10px] px-2 py-0.5 rounded-full font-bold ${
                                      rec.status === "completed"
                                        ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20"
                                        : "bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20"
                                    }`}
                                  >
                                    {rec.status?.toUpperCase() || "PENDING"}
                                  </span>
                                </td>
                                <td className="py-2.5 px-3 font-mono text-[11px] text-primary font-bold">
                                  {rec.confidence_score ? `${Math.round(rec.confidence_score * 100)}%` : "Not available"}
                                </td>
                                <td className="py-2.5 px-3 text-right">
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setInspectedRecord(rec);
                                    }}
                                    className="p-1 rounded-lg hover:bg-primary/10 text-muted-foreground group-hover:text-primary transition-colors"
                                  >
                                    <Eye className="w-3.5 h-3.5" />
                                  </button>
                                </td>
                              </tr>
                            );
                          }

                          if (selectedTable === "email_threads") {
                            return (
                              <tr
                                key={rIdx}
                                onClick={() => setInspectedRecord(rec)}
                                className="hover:bg-muted/40 transition-colors cursor-pointer group"
                              >
                                <td className="py-2.5 px-3.5">
                                  <div className="font-semibold text-foreground text-xs truncate max-w-sm">
                                    {rec.subject || "(No Subject)"}
                                  </div>
                                </td>
                                <td className="py-2.5 px-3 font-mono text-[11px] font-bold text-primary">
                                  {rec.message_count ?? 1} msgs
                                </td>
                                <td className="py-2.5 px-3 font-mono text-[11px] text-muted-foreground">
                                  {rec.last_message_at ? formatFullDateTime(rec.last_message_at) : "Not available"}
                                </td>
                                <td className="py-2.5 px-3 text-muted-foreground text-[11px] truncate max-w-[200px]">
                                  {rec.snippet || "No preview"}
                                </td>
                                <td className="py-2.5 px-3 text-right">
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setInspectedRecord(rec);
                                    }}
                                    className="p-1 rounded-lg hover:bg-primary/10 text-muted-foreground group-hover:text-primary transition-colors"
                                  >
                                    <Eye className="w-3.5 h-3.5" />
                                  </button>
                                </td>
                              </tr>
                            );
                          }

                          return (
                            <tr
                              key={rIdx}
                              onClick={() => setInspectedRecord(rec)}
                              className="hover:bg-muted/40 transition-colors cursor-pointer group"
                            >
                              {tableRecords.columns.slice(0, 5).map((col) => (
                                <td
                                  key={col}
                                  className="py-2.5 px-3 text-foreground font-mono text-[11px] max-w-[200px] truncate"
                                >
                                  {rec[col] !== null && rec[col] !== undefined
                                    ? typeof rec[col] === "object"
                                      ? JSON.stringify(rec[col])
                                      : String(rec[col])
                                    : "Not available"}
                                </td>
                              ))}
                              <td className="py-2.5 px-3 text-right">
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setInspectedRecord(rec);
                                  }}
                                  className="p-1 rounded-lg hover:bg-primary/10 text-muted-foreground group-hover:text-primary transition-colors"
                                >
                                  <Eye className="w-3.5 h-3.5" />
                                </button>
                              </td>
                            </tr>
                          );
                        })
                      ) : (
                        <tr>
                          <td colSpan={6} className="py-8 text-center text-muted-foreground">
                            {tableSearch
                              ? `No records found matching "${tableSearch}".`
                              : "No records found in this table."}
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>

                {/* Pagination Toolbar */}
                <div className="p-3 bg-muted/40 border-t border-border flex items-center justify-between text-xs text-muted-foreground">
                  <span>
                    Showing {tableRecords?.total_count ? tableOffset + 1 : 0}–
                    {Math.min(tableOffset + 15, tableRecords?.total_count || 0)} of{" "}
                    {tableRecords?.total_count || 0} records
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={tableOffset === 0}
                      onClick={() => {
                        const newOff = Math.max(0, tableOffset - 15);
                        setTableOffset(newOff);
                        fetchTableRecords(selectedTable, newOff, tableSearch);
                      }}
                      className="px-2.5 py-1 rounded-lg border border-border bg-card hover:bg-muted text-xs disabled:opacity-40 transition-colors cursor-pointer"
                    >
                      Previous
                    </button>
                    <button
                      type="button"
                      disabled={!tableRecords || tableOffset + 15 >= tableRecords.total_count}
                      onClick={() => {
                        const newOff = tableOffset + 15;
                        setTableOffset(newOff);
                        fetchTableRecords(selectedTable, newOff, tableSearch);
                      }}
                      className="px-2.5 py-1 rounded-lg border border-border bg-card hover:bg-muted text-xs disabled:opacity-40 transition-colors cursor-pointer"
                    >
                      Next
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ===================================================================== */}
        {/* SECTION 5: SYNC & ACTIVITY ENGINE (MEANINGFUL & STRUCTURED)           */}
        {/* ===================================================================== */}
        {activeSection === "activity" && (
          <div className="space-y-6 max-w-5xl animate-in fade-in duration-150">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-xl font-bold tracking-tight text-foreground flex items-center gap-2">
                  <RefreshCw className="w-5 h-5 text-primary" />
                  <span>Mail updates</span>
                </h2>
                <p className="text-xs text-muted-foreground mt-0.5">
                  See when each account was last checked and whether new messages were found.
                </p>
              </div>

              {onManualSync && (
                <button
                  type="button"
                  onClick={onManualSync}
                  disabled={isSyncing}
                  className="px-4 py-2 rounded-xl bg-primary text-primary-foreground font-semibold text-xs flex items-center gap-2 hover:opacity-90 disabled:opacity-50 transition-all shadow-xs cursor-pointer"
                >
                  <RefreshCw className={`w-4 h-4 ${isSyncing ? "animate-spin" : ""}`} />
                  <span>{isSyncing ? "Checking your mail…" : "Check all accounts now"}</span>
                </button>
              )}
            </div>

            {/* Top Sync Health KPI Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="p-4 rounded-2xl bg-card border border-border shadow-2xs">
                <span className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider flex items-center gap-1.5">
                  <span className={`w-2 h-2 rounded-full ${data?.account_metrics?.some((account) => account.last_error_code) ? "bg-red-500" : "bg-emerald-500"}`} />
                  Mail check status
                </span>
                <div className="text-base font-bold text-foreground mt-1">
                  {isSyncing
                    ? "Checking for new mail…"
                    : data?.account_metrics?.some((account) => account.last_error_code)
                      ? "A mail check needs attention"
                      : "Automatic checks are on"}
                </div>
                <span className="text-[10px] text-muted-foreground">Zeny checks connected mail about every 5 minutes. Summaries follow Everyday settings.</span>
              </div>

              <div className="p-4 rounded-2xl bg-card border border-border shadow-2xs">
                <span className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider flex items-center gap-1.5">
                  <Inbox className="w-3.5 h-3.5 text-primary" />
                  Messages found today
                </span>
                <div className="text-xl font-mono font-bold text-primary mt-1">
                  {data?.sync_summary?.total_ingested_today ?? 0} messages
                </div>
                <span className="text-[10px] text-muted-foreground">Messages received today</span>
              </div>

              <div className="p-4 rounded-2xl bg-card border border-border shadow-2xs">
                <span className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5 text-foreground" />
                  Last mail check
                </span>
                <div className="text-base font-mono font-bold text-foreground mt-1 truncate">
                  {data?.sync_summary?.last_check_time
                    ? formatTimestamp(data.sync_summary.last_check_time)
                    : "Not available"}
                </div>
                <span className="text-[10px] text-muted-foreground">Most recent check</span>
              </div>

            </div>

            {/* Per-Account Live Synchronization Status */}
            <div className="p-6 rounded-2xl bg-card border border-border shadow-2xs space-y-3">
              <div className="flex items-center justify-between border-b border-border pb-3">
                <div>
                  <h3 className="text-sm font-bold text-foreground">Account status</h3>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    Check one account or all your accounts for new mail.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
                {(data?.account_metrics && data.account_metrics.length > 0
                  ? data.account_metrics.map((account) => ({
                      id: account.account_id,
                      email_address: account.email_address,
                      email_count: account.email_count,
                      last_synced_at: account.last_synced_at,
                      last_attempt_at: account.last_attempt_at,
                      last_error_code: account.last_error_code,
                    }))
                  : (credsData?.accounts || []).filter((account) => account.status !== "disconnected").map((account) => ({
                      id: account.id,
                      email_address: account.email_address,
                      email_count: 0,
                      last_synced_at: null,
                      last_attempt_at: null,
                      last_error_code: null,
                    }))
                ).map((acc) => {
                  const acctId = acc.id;
                  const email = acc.email_address;
                  const isAccountSyncing = syncingAccountId === acctId;

                  return (
                    <div
                      key={acctId}
                      className="p-3.5 rounded-xl bg-muted/40 border border-border flex items-center justify-between gap-3"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="w-8 h-8 rounded-full bg-primary text-primary-foreground font-bold text-xs flex items-center justify-center shrink-0 shadow-2xs">
                          {(email?.[0] || "U").toUpperCase()}
                        </div>
                        <div className="min-w-0">
                          <div className="font-bold text-xs text-foreground truncate">{email}</div>
                          <div className="text-[10px] text-muted-foreground font-mono flex items-center gap-1.5 mt-0.5">
                            <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${acc.last_error_code ? "bg-red-500" : "bg-emerald-500"}`} />
                            <span>{acc.email_count ?? 0} saved messages</span>
                            {acc.last_synced_at && (
                              <span>• {formatTimestamp(acc.last_synced_at)}</span>
                            )}
                          </div>
                          {acc.last_error_code && (
                            <p className="mt-1 text-[10px] font-medium text-red-600 dark:text-red-300">{syncFailureLabel(acc.last_error_code)}</p>
                          )}
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => handleSyncAccount(acctId)}
                        disabled={isAccountSyncing}
                        className="px-3 py-1.5 rounded-xl bg-card border border-border hover:bg-muted text-xs font-semibold text-foreground flex items-center gap-1.5 shrink-0 transition-all cursor-pointer shadow-2xs disabled:opacity-50"
                      >
                        <RefreshCw className={`w-3 h-3 ${isAccountSyncing ? "animate-spin text-primary" : ""}`} />
                        <span>{isAccountSyncing ? "Checking…" : "Check now"}</span>
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Smart Chronological Activity Timeline */}
            <div className="p-6 rounded-2xl bg-card border border-border shadow-2xs space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-border pb-3">
                <div>
                  <h3 className="text-sm font-bold text-foreground">Recent mail checks</h3>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    Chronological activity feed distinguishing major imports from routine health checks
                  </p>
                </div>

                {/* Filter Pills */}
                <div className="flex items-center gap-1 bg-muted/50 p-1 rounded-xl border border-border text-xs">
                  <button
                    type="button"
                    onClick={() => setActivityFilter("all")}
                    className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                      activityFilter === "all"
                        ? "bg-card text-primary shadow-xs font-bold"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    All Events
                  </button>
                  <button
                    type="button"
                    onClick={() => setActivityFilter("ingestions")}
                    className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                      activityFilter === "ingestions"
                        ? "bg-card text-primary shadow-xs font-bold"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    📥 Ingestions Only
                  </button>
                  <button
                    type="button"
                    onClick={() => setActivityFilter("heartbeats")}
                    className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                      activityFilter === "heartbeats"
                        ? "bg-card text-primary shadow-xs font-bold"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    ✓ Routine Checks
                  </button>
                </div>
              </div>

              {/* Feed Items */}
              <div className="space-y-2.5 max-h-[480px] overflow-y-auto pr-1">
                {(() => {
                  const filteredJobs = (data?.recent_jobs || []).filter((job) => {
                    if (activityFilter === "ingestions") {
                      return (job.emails_fetched ?? 0) > 0;
                    }
                    if (activityFilter === "heartbeats") {
                      return (job.emails_fetched ?? 0) === 0;
                    }
                    return true;
                  });

                  if (filteredJobs.length === 0) {
                    return (
                      <div className="p-8 text-center text-muted-foreground text-xs space-y-1">
                        <CheckCircle2 className="w-6 h-6 text-emerald-500 mx-auto" />
                        <div className="font-semibold text-foreground">No recent mail checks to show</div>
                        <div>Your accounts will appear here after Zeny checks for new messages.</div>
                      </div>
                    );
                  }

                  return filteredJobs.map((job) => {
                    const hasNewEmails = (job.emails_fetched ?? 0) > 0;

                    if (hasNewEmails) {
                      return (
                        <div
                          key={job.id}
                          className="p-3.5 rounded-xl bg-card border-2 border-primary/30 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:border-primary/50 transition-all"
                        >
                          <div className="flex items-start gap-3 min-w-0">
                            <div className="w-8 h-8 rounded-xl bg-primary/10 text-primary border border-primary/20 flex items-center justify-center shrink-0 mt-0.5">
                              <Inbox className="w-4 h-4" />
                            </div>
                            <div className="min-w-0">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="font-bold text-xs text-foreground">
                                  {job.title || `Mailbox Ingest: +${job.emails_fetched} new messages`}
                                </span>
                                <span className="text-[10px] px-2 py-0.2 rounded-full font-bold bg-primary text-primary-foreground font-mono">
                                  +{job.emails_fetched} emails
                                </span>
                              </div>
                              <p className="text-[11px] text-muted-foreground mt-0.5 truncate">
                                {job.summary || `Checked ${job.account_email} for new messages.`}
                              </p>
                              <div className="text-[10px] text-muted-foreground font-mono mt-1 flex items-center gap-2">
                                <span className="text-foreground font-semibold">{job.account_email}</span>
                                {job.duration_ms ? <span>• {job.duration_ms}ms</span> : null}
                              </div>
                            </div>
                          </div>

                          <div className="flex sm:flex-col items-center sm:items-end justify-between sm:justify-center gap-1 shrink-0">
                            <span className="text-[10px] px-2 py-0.5 rounded-full font-bold bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
                              COMPLETED
                            </span>
                            <span className="text-[10px] font-mono text-muted-foreground">
                              {formatTimestamp(job.created_at)}
                            </span>
                          </div>
                        </div>
                      );
                    }

                    return (
                      <div
                        key={job.id}
                        className="p-2.5 rounded-xl bg-muted/30 border border-border/70 flex items-center justify-between gap-3 hover:bg-muted/50 transition-colors"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                          <div className="min-w-0">
                            <div className="text-xs font-medium text-foreground truncate">
                              Routine Mailbox Check • <span className="font-mono text-muted-foreground">{job.account_email}</span>
                            </div>
                            <div className="text-[10px] text-muted-foreground">
                              Up to date • No new messages found
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-3 shrink-0">
                          {job.duration_ms ? (
                            <span className="text-[10px] font-mono text-muted-foreground hidden sm:inline">
                              {job.duration_ms}ms
                            </span>
                          ) : null}
                          <span className="text-[10px] font-mono text-muted-foreground">
                            {formatTimestamp(job.created_at)}
                          </span>
                        </div>
                      </div>
                    );
                  });
                })()}
              </div>
            </div>
          </div>
        )}

        {/* ===================================================================== */}
        {/* SECTION 6: PRIVACY & SECURITY (EXECUTIVE VAULT REDESIGN)               */}
        {/* ===================================================================== */}
        {activeSection === "privacy" && (
          <div className="space-y-6 max-w-5xl animate-in fade-in duration-150">
            <div>
              <h2 className="text-xl font-bold tracking-tight text-foreground flex items-center gap-2">
                <ShieldCheck className="w-5 h-5 text-emerald-500" />
                <span>Privacy &amp; safety</span>
              </h2>
              <p className="text-xs text-muted-foreground mt-0.5">
                  See where your messages are kept and how your sign-in details are protected.
              </p>
            </div>

            {/* 4 Architectural Security Pillar Cards */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="p-5 rounded-2xl bg-card border border-border shadow-2xs space-y-2">
                <div className="flex items-center justify-between">
                  <div className="p-2 rounded-xl bg-emerald-500/10 text-emerald-500 border border-emerald-500/20">
                    <HardDrive className="w-4 h-4" />
                  </div>
                  <span className="text-[10px] px-2 py-0.5 rounded-full font-bold bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
                    Saved on this laptop
                  </span>
                </div>
                <h3 className="text-sm font-bold text-foreground">Your mail stays on this laptop</h3>
                <p className="text-xs text-muted-foreground leading-relaxed">
                  Your saved messages stay on this laptop. {data?.privacy_mode === "cloud_allowed" && data.ai_governance.gemini_api_key_configured
                    ? "Online AI is available when you choose an online model for a request."
                    : "AI requests use models on this laptop; online models are not set up."}
                </p>
              </div>

              <div className="p-5 rounded-2xl bg-card border border-border shadow-2xs space-y-2">
                <div className="flex items-center justify-between">
                  <div className="p-2 rounded-xl bg-blue-500/10 text-blue-500 border border-blue-500/20">
                    <Lock className="w-4 h-4" />
                  </div>
                  <span className="text-[10px] px-2 py-0.5 rounded-full font-bold bg-blue-500/10 text-blue-600 dark:text-blue-400 border border-blue-500/20">
                    Protected for your Windows account
                  </span>
                </div>
                <h3 className="text-sm font-bold text-foreground">Sign-in details are protected</h3>
                <p className="text-xs text-muted-foreground leading-relaxed">
                  Your Google sign-in details are protected using Windows security and are available only to your Windows account.
                </p>
              </div>

              <div className="p-5 rounded-2xl bg-card border border-border shadow-2xs space-y-2 md:col-span-2">
                <div className="flex items-center justify-between">
                  <div className="p-2 rounded-xl bg-amber-500/10 text-amber-500 border border-amber-500/20">
                    <Shield className="w-4 h-4" />
                  </div>
                  <span className="text-[10px] px-2 py-0.5 rounded-full font-bold bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20">
                    Private on this laptop
                  </span>
                </div>
                <h3 className="text-sm font-bold text-foreground">Zeny’s local connection is private</h3>
                <p className="text-xs text-muted-foreground leading-relaxed">
                  Zeny’s parts communicate on this laptop through a private connection. Other devices on your network cannot use that connection.
                </p>
              </div>
            </div>

            <section className="rounded-2xl border border-border bg-card p-5">
              <div>
                <h3 className="text-sm font-bold text-foreground">Manage access and check this laptop</h3>
                <p className="mt-1 text-xs text-muted-foreground">Disconnecting a Gmail account removes its saved sign-in. Messages already saved on this laptop stay here.</p>
              </div>
              <div className="mt-4 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setActiveSection("accounts")}
                  className="rounded-xl border border-border px-3 py-2 text-xs font-semibold text-foreground hover:bg-muted focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                >
                  Manage Gmail access
                </button>
                <button
                  type="button"
                  onClick={() => void runSystemAction("ping_db", "Saved mail")}
                  disabled={runningSystemAction !== null}
                  className="rounded-xl border border-border px-3 py-2 text-xs font-semibold text-foreground hover:bg-muted disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                >
                  {runningSystemAction === "ping_db" ? "Checking saved mail…" : "Check saved mail"}
                </button>
                <button
                  type="button"
                  onClick={() => void runSystemAction("probe_ollama", "On-device AI")}
                  disabled={runningSystemAction !== null}
                  className="rounded-xl border border-border px-3 py-2 text-xs font-semibold text-foreground hover:bg-muted disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                >
                  {runningSystemAction === "probe_ollama" ? "Checking AI…" : "Check on-device AI"}
                </button>
              </div>
            </section>
          </div>
        )}

          </div>
        )}
      </main>

      {accountToDisconnect && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" role="presentation">
          <section
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="disconnect-title"
            aria-describedby="disconnect-description"
            className="w-full max-w-md rounded-2xl border border-border bg-card p-5 shadow-2xl"
          >
            <h2 id="disconnect-title" className="text-base font-bold text-foreground">Disconnect this Gmail account?</h2>
            <p id="disconnect-description" className="mt-2 text-sm leading-relaxed text-muted-foreground">
              Zeny will remove its saved sign-in for {accountToDisconnect.email_address}. Messages already saved on this laptop will stay here.
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setAccountToDisconnect(null)}
                disabled={disconnectingAccountId !== null}
                className="rounded-xl border border-border px-3 py-2 text-xs font-semibold text-foreground hover:bg-muted disabled:opacity-50"
              >
                Keep account
              </button>
              <button
                type="button"
                onClick={() => void handleDisconnectAccount()}
                disabled={disconnectingAccountId !== null}
                className="rounded-xl bg-destructive px-3 py-2 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-50"
              >
                {disconnectingAccountId ? "Disconnecting…" : "Disconnect account"}
              </button>
            </div>
          </section>
        </div>
      )}

      {/* ========================================================================= */}
      {/* RECORD DETAIL INSPECTOR MODAL                                             */}
      {/* ========================================================================= */}
      {inspectedRecord && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in duration-150">
          <div className="bg-card border border-border rounded-2xl shadow-2xl max-w-2xl w-full max-h-[85vh] flex flex-col overflow-hidden animate-in zoom-in-95 duration-150">
            {/* Modal Header */}
            <div className="p-4 border-b border-border flex items-center justify-between bg-muted/30">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-xl bg-primary/10 text-primary">
                  <Database className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="font-bold text-sm text-foreground">
                    Saved details &bull; <span className="font-mono text-primary">{selectedTable}</span>
                  </h3>
                  <div className="flex items-center gap-2 mt-0.5">
                    <span className="text-[10px] text-muted-foreground font-mono truncate max-w-xs">
                      ID: {inspectedRecord.id || "N/A"}
                    </span>
                    {inspectedRecord.id && (
                      <button
                        type="button"
                        onClick={() => handleCopyRecordId(String(inspectedRecord.id))}
                        className="text-[10px] text-primary hover:underline flex items-center gap-1 font-semibold cursor-pointer"
                      >
                        {copiedRecordId ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
                        <span>{copiedRecordId ? "Copied" : "Copy ID"}</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2">
                {/* Tabs switcher */}
                <div className="flex items-center bg-muted/60 p-0.5 rounded-lg border border-border text-xs">
                  <button
                    type="button"
                    onClick={() => setRecordModalTab("formatted")}
                    className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-all cursor-pointer ${
                      recordModalTab === "formatted"
                        ? "bg-card text-foreground shadow-2xs font-bold"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    Fields
                  </button>
                  <button
                    type="button"
                    onClick={() => setRecordModalTab("raw")}
                    className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-all cursor-pointer ${
                      recordModalTab === "raw"
                        ? "bg-card text-foreground shadow-2xs font-bold"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    All details
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => setInspectedRecord(null)}
                  className="p-1.5 rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted transition-colors cursor-pointer"
                  title="Close Modal"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Modal Body */}
            <div className="p-4 overflow-y-auto flex-1 text-xs">
              {recordModalTab === "formatted" ? (
                <div className="divide-y divide-border border border-border rounded-xl overflow-hidden bg-card">
                  {Object.entries(inspectedRecord).map(([key, val]) => (
                    <div key={key} className="grid grid-cols-3 p-2.5 hover:bg-muted/30 transition-colors">
                      <div className="font-mono font-semibold text-muted-foreground text-[11px] truncate">
                        {key}
                      </div>
                      <div className="col-span-2 text-foreground font-mono text-[11px] break-all select-all">
                        {val === null || val === undefined ? (
                          <span className="text-muted-foreground italic">null</span>
                        ) : typeof val === "object" ? (
                          <pre className="p-1.5 rounded-lg bg-muted text-[10px] whitespace-pre-wrap max-h-36 overflow-y-auto">
                            {JSON.stringify(val, null, 2)}
                          </pre>
                        ) : typeof val === "boolean" ? (
                          <span className={val ? "text-emerald-500 font-bold" : "text-muted-foreground"}>
                            {String(val)}
                          </span>
                        ) : (
                          String(val)
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="space-y-2">
                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={() => handleCopyJson(inspectedRecord)}
                      className="px-2.5 py-1 rounded-lg border border-border bg-card hover:bg-muted text-xs font-semibold text-foreground flex items-center gap-1.5 cursor-pointer shadow-2xs"
                    >
                      {copiedJson ? (
                        <>
                          <Check className="w-3 h-3 text-emerald-500" />
                          <span>Copied details</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3 h-3" />
                          <span>Copy details</span>
                        </>
                      )}
                    </button>
                  </div>
                  <pre className="p-3.5 rounded-xl bg-muted/60 border border-border text-foreground font-mono text-[11px] whitespace-pre-wrap overflow-x-auto max-h-[50vh] select-all">
                    {JSON.stringify(inspectedRecord, null, 2)}
                  </pre>
                </div>
              )}
            </div>

            {/* Modal Footer */}
            <div className="p-3 bg-muted/30 border-t border-border flex justify-end">
              <button
                type="button"
                onClick={() => setInspectedRecord(null)}
                className="px-4 py-1.5 rounded-xl bg-card border border-border hover:bg-muted text-xs font-semibold text-foreground cursor-pointer shadow-2xs transition-colors"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
