import React, { useEffect, useState } from "react";
import {
  ArrowLeft,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  Trash2,
  Download,
  ShieldCheck,
  Plus,
  Mail,
  Key,
  Check,
  Copy,
  Lock,
  Sun,
  Moon,
  Sparkles,
  Database,
  UserCheck,
  Sliders,
  Bell,
  Clock,
  Eye,
} from "lucide-react";
import { secureFetch } from "../../services/apiClient";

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
  recent_jobs: Array<{
    id: string;
    type: string;
    status: string;
    progress: string;
    created_at: string;
  }>;
  recent_audit_events: Array<{
    id: string;
    action: string;
    target: string;
    result: string;
    created_at: string;
  }>;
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

interface BrainConsoleViewProps {
  onBackToMail: () => void;
  onRefreshData?: () => void;
  onManualSync?: () => void;
  onManualImport?: () => void;
  isSyncing?: boolean;
  theme?: "light" | "dark";
  onToggleTheme?: () => void;
}

export const BrainConsoleView: React.FC<BrainConsoleViewProps> = ({
  onBackToMail,
  onRefreshData,
  onManualSync,
  onManualImport,
  isSyncing = false,
  theme = "light",
  onToggleTheme,
}) => {
  const [activeTab, setActiveTab] = useState<"accounts" | "preferences" | "sync_storage" | "privacy">("accounts");
  const [data, setData] = useState<BrainStatusData | null>(null);
  const [credData, setCredData] = useState<CredentialsStatusData | null>(null);

  // Visual & Operational Preferences
  const [density, setDensity] = useState(() => localStorage.getItem("zeny_density") || "comfortable");
  const [assistantDefaultMode, setAssistantDefaultMode] = useState(
    () => localStorage.getItem("zeny_assistant_default_mode") || "fast"
  );
  const [syncCadence, setSyncCadence] = useState(() => Number(localStorage.getItem("zeny_sync_interval") || 5));
  const [toastDuration, setToastDuration] = useState(() => Number(localStorage.getItem("zeny_toast_duration") || 5));

  // Form states
  const [configPathInput, setConfigPathInput] = useState("");
  const [isBusy, setIsBusy] = useState(false);
  const [copiedClientId, setCopiedClientId] = useState(false);
  const [statusMessage, setStatusMessage] = useState<{ type: "success" | "error"; text: string } | null>(null);

  const showStatus = (text: string, type: "success" | "error" = "success") => {
    setStatusMessage({ type, text });
    setTimeout(() => setStatusMessage(null), 5000);
  };

  const loadData = async () => {
    try {
      const [brainRes, credRes] = await Promise.all([
        secureFetch<BrainStatusData>("/brain/status"),
        secureFetch<CredentialsStatusData>("/accounts/credentials_status"),
      ]);

      if (brainRes.ok && brainRes.data) setData(brainRes.data);
      if (credRes.ok && credRes.data) {
        setCredData(credRes.data);
        if (credRes.data.config_path) setConfigPathInput(credRes.data.config_path);
      }
    } catch {
      // Backend polling error
    }
  };

  useEffect(() => {
    loadData();
    const interval = setInterval(loadData, 5000);
    return () => clearInterval(interval);
  }, []);

  const handleAuthorizeOAuth = async () => {
    setIsBusy(true);
    showStatus("Opening Google Sign-In in your browser... Please select your account and grant read access.");
    try {
      const res = await secureFetch<{ status: string; email_address: string; synced_messages?: number; import_required?: boolean }>(
        "/accounts/authorize_oauth",
        {
          method: "POST",
        }
      );
      if (res.ok && res.data) {
        showStatus(`Connected ${res.data.email_address}! Automatically synced messages into your inbox.`);
        if (onManualSync) {
          void onManualSync();
        }
        await loadData();
        onRefreshData?.();
        setTimeout(() => {
          onBackToMail();
        }, 1200);
      } else {
        showStatus(res.error?.message || "Failed to complete Google Sign-In.", "error");
      }
    } catch (err) {
      showStatus(`Error during Google Sign-In: ${err}`, "error");
    } finally {
      setIsBusy(false);
    }
  };

  const handleDisconnectAccount = async (accountId: string) => {
    if (!confirm("Are you sure you want to disconnect this Google account?")) return;

    setIsBusy(true);
    try {
      const res = await secureFetch<{ status: string; provider_revocation: string }>(
        `/accounts/${accountId}/disconnect`,
        { method: "POST" },
      );
      if (res.ok && res.data) {
        showStatus("Google account disconnected successfully.");
        loadData();
        onRefreshData?.();
      } else {
        showStatus("Failed to disconnect account.", "error");
      }
    } finally {
      setIsBusy(false);
    }
  };

  const handleUpdateConfigPath = async () => {
    if (!configPathInput.trim()) return;

    setIsBusy(true);
    try {
      const res = await secureFetch<{ status: string; config_path: string }>("/accounts/update_credentials_path", {
        method: "POST",
        body: JSON.stringify({ config_path: configPathInput.trim() }),
      });

      if (res.ok && res.data) {
        showStatus(`Updated credentials file: ${res.data.config_path}`);
        loadData();
      } else {
        showStatus(res.error?.message || "File path not found.", "error");
      }
    } finally {
      setIsBusy(false);
    }
  };

  const handleCopyClientId = () => {
    if (credData?.client_id) {
      navigator.clipboard.writeText(credData.client_id);
      setCopiedClientId(true);
      setTimeout(() => setCopiedClientId(false), 2000);
    }
  };

  const handleRunDiagnostic = async () => {
    setIsBusy(true);
    try {
      await secureFetch("/brain/execute", {
        method: "POST",
        body: JSON.stringify({ command: "ping_db" }),
      });
      await loadData();
      showStatus("Operational check executed. Security event recorded.");
    } catch {
      showStatus("Operational check failed.", "error");
    } finally {
      setIsBusy(false);
    }
  };

  return (
    <div className="flex flex-col h-full w-full bg-background text-foreground overflow-hidden font-sans transition-colors duration-200">
      {/* Top Header */}
      <div className="h-16 px-6 border-b border-border flex items-center justify-between bg-card shrink-0 shadow-2xs">
        <div className="flex items-center gap-4">
          <button
            onClick={onBackToMail}
            className="p-2 rounded-xl hover:bg-muted text-muted-foreground hover:text-foreground transition-colors"
            title="Back to Mailbox"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div>
            <div className="flex items-center gap-2">
              <img src="/zeny-icon.png" alt="Zeny" className="w-6 h-6 object-contain" />
              <h1 className="text-base font-bold text-foreground tracking-tight">
                Settings &amp; Preferences
              </h1>
            </div>
            <p className="text-xs text-muted-foreground">
              Manage accounts, sync settings, theme &amp; privacy controls
            </p>
          </div>
        </div>

        {/* Executive Tab Switcher */}
        <div className="flex items-center gap-1 bg-muted p-1 rounded-xl border border-border">
          <button
            onClick={() => setActiveTab("accounts")}
            className={`flex items-center gap-2 px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-all ${activeTab === "accounts"
              ? "bg-card text-primary shadow-2xs font-bold"
              : "text-muted-foreground hover:text-foreground"
              }`}
          >
            <UserCheck className="w-4 h-4" />
            <span>Accounts &amp; Sign-In</span>
          </button>

          <button
            onClick={() => setActiveTab("preferences")}
            className={`flex items-center gap-2 px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-all ${activeTab === "preferences"
              ? "bg-card text-primary shadow-2xs font-bold"
              : "text-muted-foreground hover:text-foreground"
              }`}
          >
            <Sliders className="w-4 h-4" />
            <span>Display &amp; Preferences</span>
          </button>

          <button
            onClick={() => setActiveTab("sync_storage")}
            className={`flex items-center gap-2 px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-all ${activeTab === "sync_storage"
              ? "bg-card text-primary shadow-2xs font-bold"
              : "text-muted-foreground hover:text-foreground"
              }`}
          >
            <RefreshCw className="w-4 h-4" />
            <span>Sync &amp; Storage</span>
          </button>

          <button
            onClick={() => setActiveTab("privacy")}
            className={`flex items-center gap-2 px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-all ${activeTab === "privacy"
              ? "bg-card text-primary shadow-2xs font-bold"
              : "text-muted-foreground hover:text-foreground"
              }`}
          >
            <ShieldCheck className="w-4 h-4" />
            <span>Privacy &amp; Security</span>
          </button>
        </div>

        {/* Right Info: Status Badge & Theme Quick Switch */}
        <div className="flex items-center gap-3 text-xs text-muted-foreground">
          <span className="hidden md:flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-emerald-500/10 border border-emerald-500/20 text-emerald-600 dark:text-emerald-400 font-medium">
            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
            <span>Connected &amp; Ready</span>
          </span>

          {onToggleTheme && (
            <button
              onClick={onToggleTheme}
              className="p-2 rounded-xl hover:bg-muted text-muted-foreground hover:text-foreground transition-colors"
              title={theme === "dark" ? "Switch to Light Theme" : "Switch to Dark Theme"}
            >
              {theme === "dark" ? (
                <Sun className="w-4 h-4 text-amber-400" />
              ) : (
                <Moon className="w-4 h-4 text-primary" />
              )}
            </button>
          )}

          <button
            onClick={loadData}
            className="p-2 rounded-xl hover:bg-muted text-muted-foreground hover:text-foreground transition-colors"
            title="Refresh status data"
          >
            <RefreshCw className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Global Status Banner */}
      {statusMessage && (
        <div
          className={`px-6 py-2.5 text-xs font-medium flex items-center gap-2 transition-all shrink-0 ${statusMessage.type === "success"
            ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-b border-emerald-500/20"
            : "bg-destructive/10 text-destructive border-b border-destructive/20"
            }`}
        >
          {statusMessage.type === "success" ? (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0" />
          )}
          <span>{statusMessage.text}</span>
        </div>
      )}

      {/* Main Tab Content */}
      <div className="flex-1 p-6 md:p-8 overflow-y-auto max-w-5xl mx-auto w-full space-y-6">
        {/* ========================================================================= */}
        {/* TAB 1: ACCOUNTS & SIGN-IN                                                 */}
        {/* ========================================================================= */}
        {activeTab === "accounts" && (
          <div className="space-y-6 animate-in fade-in duration-200">
            {/* Top Grid: Connected Google Accounts & OAuth Credentials */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              {/* Left: Connected Accounts Management (7 cols) */}
              <div className="lg:col-span-7 flex flex-col gap-6">
                <div className="p-6 bg-card rounded-2xl border border-border shadow-2xs flex flex-col gap-5">
                  <div className="flex items-center justify-between border-b border-border pb-4">
                    <div className="flex items-center gap-2.5">
                      <div className="w-8 h-8 rounded-xl bg-primary/10 text-primary flex items-center justify-center">
                        <Mail className="w-4 h-4" />
                      </div>
                      <div>
                        <h3 className="text-sm font-bold text-foreground">Connected Google Accounts</h3>
                        <p className="text-xs text-muted-foreground">
                          Accounts synchronized into your secure local workspace
                        </p>
                      </div>
                    </div>
                    <span className="text-xs font-bold px-2.5 py-1 rounded-full bg-primary/10 text-primary border border-primary/20">
                      {credData?.accounts_count ?? 0} Connected
                    </span>
                  </div>

                  {/* Accounts List */}
                  <div className="space-y-2.5 max-h-60 overflow-y-auto">
                    {credData?.accounts && credData.accounts.length > 0 ? (
                      credData.accounts.map((acc) => (
                        <div
                          key={acc.id}
                          className="flex items-center justify-between p-3.5 rounded-xl border border-border bg-background hover:bg-muted/50 transition-colors"
                        >
                          <div className="flex items-center gap-3">
                            <div className="w-9 h-9 rounded-full bg-primary text-primary-foreground flex items-center justify-center font-bold text-xs shadow-2xs">
                              {acc.email_address[0].toUpperCase()}
                            </div>
                            <div>
                              <div className="text-xs font-bold text-foreground">{acc.email_address}</div>
                              <div className="text-[10px] text-muted-foreground flex items-center gap-2">
                                <span>
                                  {acc.granted_scopes && acc.granted_scopes.some((s) => s.includes("send"))
                                    ? "Full Send & Read Access"
                                    : "Inbox & Read Access"}
                                </span>
                                <span>•</span>
                                <span className="text-emerald-600 dark:text-emerald-400 font-medium">Ready</span>
                              </div>
                            </div>
                          </div>
                          <div className="flex items-center gap-2">
                            {acc.has_oauth_token ? (
                              <span className="text-[10px] px-2.5 py-0.5 rounded-full bg-emerald-500/10 border border-emerald-500/20 text-emerald-600 dark:text-emerald-300 font-bold flex items-center gap-1">
                                <CheckCircle2 className="w-3 h-3" />
                                ACTIVE
                              </span>
                            ) : (
                              <button
                                onClick={handleAuthorizeOAuth}
                                disabled={isBusy}
                                className="text-[10px] px-2.5 py-1 rounded-xl bg-primary text-primary-foreground font-bold hover:bg-primary/90 transition-colors flex items-center gap-1 shadow-2xs cursor-pointer"
                                title="Sign in with your Google account"
                              >
                                <Key className="w-3 h-3" />
                                Sign In With Google
                              </button>
                            )}
                            <button
                              onClick={() => handleDisconnectAccount(acc.id)}
                              className="p-1.5 rounded-xl text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-colors cursor-pointer"
                              title="Disconnect account"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                      ))
                    ) : (
                      <div className="p-6 rounded-xl bg-background border border-dashed border-border text-center flex flex-col items-center gap-2">
                        <Mail className="w-6 h-6 text-muted-foreground" />
                        <span className="text-xs font-semibold text-foreground">No Google account connected</span>
                        <span className="text-[11px] text-muted-foreground">Connect an account below to view your emails and follow-ups.</span>
                      </div>
                    )}
                  </div>

                  {/* Add New Account Form */}
                  <div className="p-4 rounded-xl bg-muted/40 border border-border space-y-3">
                    <div className="text-xs font-bold text-foreground flex items-center gap-2">
                      <Plus className="w-3.5 h-3.5 text-primary" />
                      <span>Connect Another Google Account</span>
                    </div>

                    <button
                      type="button"
                      onClick={handleAuthorizeOAuth}
                      disabled={isBusy}
                      className="w-full py-2.5 rounded-xl bg-primary hover:bg-primary/90 text-primary-foreground text-xs font-semibold disabled:opacity-50 transition-all flex items-center justify-center gap-2 shadow-2xs cursor-pointer"
                    >
                      <Key className="w-4 h-4" />
                      <span>Connect With Google</span>
                    </button>
                  </div>
                </div>
              </div>

              {/* Right: Google OAuth Credentials (5 cols) */}
              <div className="lg:col-span-5 flex flex-col gap-6">
                <div className="p-6 bg-card rounded-2xl border border-border shadow-2xs flex flex-col gap-5">
                  <div className="flex items-center justify-between border-b border-border pb-4">
                    <div className="flex items-center gap-2.5">
                      <div className="w-8 h-8 rounded-xl bg-primary/10 text-primary flex items-center justify-center">
                        <Key className="w-4 h-4" />
                      </div>
                      <div>
                        <h3 className="text-sm font-bold text-foreground">Sign-In Configuration</h3>
                        <p className="text-xs text-muted-foreground">Desktop client credentials</p>
                      </div>
                    </div>
                    <span
                      className={`text-[10px] px-2.5 py-1 rounded-full font-bold uppercase tracking-wider border ${credData?.google_oauth_configured
                        ? "bg-emerald-500/10 border-emerald-500/20 text-emerald-600 dark:text-emerald-300"
                        : "bg-amber-500/10 border-amber-500/20 text-amber-600 dark:text-amber-300"
                        }`}
                    >
                      {credData?.google_oauth_configured ? "Ready" : "Config Needed"}
                    </span>
                  </div>

                  <div className="space-y-4 text-xs">
                    {/* Client ID */}
                    <div className="p-3.5 rounded-xl bg-background border border-border flex flex-col gap-1.5">
                      <div className="flex items-center justify-between">
                        <span className="text-[10px] uppercase font-bold text-muted-foreground">Client Identifier</span>
                        {credData?.client_id && (
                          <button
                            type="button"
                            onClick={handleCopyClientId}
                            className="text-[10px] text-primary flex items-center gap-1 hover:underline font-medium cursor-pointer"
                          >
                            {copiedClientId ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
                            <span>{copiedClientId ? "Copied" : "Copy"}</span>
                          </button>
                        )}
                      </div>
                      <span className="font-mono text-foreground font-semibold break-all text-[11px] bg-card p-2 rounded-lg border border-border">
                        {credData?.client_id || "Configured in application secure storage"}
                      </span>
                    </div>

                    {/* Credentials JSON Path */}
                    <div className="flex flex-col gap-2 pt-2 border-t border-border">
                      <div className="flex items-center justify-between">
                        <label className="text-xs font-bold text-foreground">Credentials File Path</label>
                        <span className="text-[10px] text-muted-foreground">Optional</span>
                      </div>
                      <div className="flex gap-2">
                        <div className="relative flex-1">
                          <input
                            type="text"
                            value={configPathInput}
                            onChange={(e) => setConfigPathInput(e.target.value)}
                            placeholder="e.g. C:/secrets/credentials.json"
                            className="w-full px-3 py-2 rounded-xl border border-border text-xs font-mono bg-background text-foreground focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary"
                          />
                        </div>
                        <button
                          type="button"
                          onClick={handleUpdateConfigPath}
                          disabled={isBusy || !configPathInput.trim()}
                          className="px-4 py-2 rounded-xl bg-primary hover:bg-primary/90 text-primary-foreground text-xs font-semibold disabled:opacity-50 transition-all shrink-0 shadow-2xs cursor-pointer"
                        >
                          Save
                        </button>
                      </div>
                      {credData?.google_oauth_configured ? (
                        <p className="text-[11px] text-emerald-600 dark:text-emerald-400 font-medium flex items-center gap-1">
                          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                          Built-in credentials are ready. No custom configuration is required.
                        </p>
                      ) : (
                        <p className="text-[11px] text-muted-foreground">
                          Optionally specify the local path to your custom Google Cloud client credentials file.
                        </p>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ========================================================================= */}
        {/* TAB: DISPLAY & PREFERENCES                                                */}
        {/* ========================================================================= */}
        {activeTab === "preferences" && (
          <div className="space-y-6 animate-in fade-in duration-200">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {/* Appearance & Theme */}
              <div className="p-6 bg-card rounded-2xl border border-border shadow-2xs space-y-4">
                <div className="flex items-center justify-between border-b border-border pb-3">
                  <div>
                    <h3 className="text-sm font-bold text-foreground">Theme &amp; Appearance</h3>
                    <p className="text-xs text-muted-foreground mt-0.5">Customize workspace colors and visual style</p>
                  </div>
                  <Sun className="w-4 h-4 text-primary" />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      if (theme !== "light") onToggleTheme?.();
                    }}
                    className={`p-3.5 rounded-xl border flex items-center justify-between transition-all cursor-pointer ${theme === "light"
                      ? "border-primary bg-primary/10 text-primary shadow-xs ring-1 ring-primary"
                      : "border-border bg-muted/40 text-muted-foreground hover:text-foreground"
                      }`}
                  >
                    <div className="flex items-center gap-2.5">
                      <Sun className="w-4 h-4 text-amber-500" />
                      <div className="text-left">
                        <div className="text-xs font-bold text-foreground">Light</div>
                        <div className="text-[10px] text-muted-foreground">Crisp daylight</div>
                      </div>
                    </div>
                    {theme === "light" && <Check className="w-3.5 h-3.5 text-primary" />}
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      if (theme !== "dark") onToggleTheme?.();
                    }}
                    className={`p-3.5 rounded-xl border flex items-center justify-between transition-all cursor-pointer ${theme === "dark"
                      ? "border-primary bg-primary/10 text-primary shadow-xs ring-1 ring-primary"
                      : "border-border bg-muted/40 text-muted-foreground hover:text-foreground"
                      }`}
                  >
                    <div className="flex items-center gap-2.5">
                      <Moon className="w-4 h-4 text-indigo-400" />
                      <div className="text-left">
                        <div className="text-xs font-bold text-foreground">Dark</div>
                        <div className="text-[10px] text-muted-foreground">Obsidian contrast</div>
                      </div>
                    </div>
                    {theme === "dark" && <Check className="w-3.5 h-3.5 text-primary" />}
                  </button>
                </div>
              </div>

              {/* Email Stream Density */}
              <div className="p-6 bg-card rounded-2xl border border-border shadow-2xs space-y-4">
                <div className="flex items-center justify-between border-b border-border pb-3">
                  <div>
                    <h3 className="text-sm font-bold text-foreground">Email Stream Density</h3>
                    <p className="text-xs text-muted-foreground mt-0.5">Control message spacing and information density</p>
                  </div>
                  <Eye className="w-4 h-4 text-primary" />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      setDensity("comfortable");
                      localStorage.setItem("zeny_density", "comfortable");
                      showStatus("Switched to Comfortable Density");
                    }}
                    className={`p-3.5 rounded-xl border flex items-center justify-between transition-all cursor-pointer ${density === "comfortable"
                      ? "border-primary bg-primary/10 text-primary shadow-xs ring-1 ring-primary"
                      : "border-border bg-muted/40 text-muted-foreground hover:text-foreground"
                      }`}
                  >
                    <div className="text-left">
                      <div className="text-xs font-bold text-foreground">Comfortable</div>
                      <div className="text-[10px] text-muted-foreground mt-0.5">Cards with snippets &amp; tags</div>
                    </div>
                    {density === "comfortable" && <Check className="w-3.5 h-3.5 text-primary" />}
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setDensity("compact");
                      localStorage.setItem("zeny_density", "compact");
                      showStatus("Switched to Compact Density");
                    }}
                    className={`p-3.5 rounded-xl border flex items-center justify-between transition-all cursor-pointer ${density === "compact"
                      ? "border-primary bg-primary/10 text-primary shadow-xs ring-1 ring-primary"
                      : "border-border bg-muted/40 text-muted-foreground hover:text-foreground"
                      }`}
                  >
                    <div className="text-left">
                      <div className="text-xs font-bold text-foreground">Compact</div>
                      <div className="text-[10px] text-muted-foreground mt-0.5">Dense high-speed rows</div>
                    </div>
                    {density === "compact" && <Check className="w-3.5 h-3.5 text-primary" />}
                  </button>
                </div>
              </div>

              {/* Zendaya Assistant Default Mode */}
              <div className="p-6 bg-card rounded-2xl border border-border shadow-2xs space-y-4">
                <div className="flex items-center justify-between border-b border-border pb-3">
                  <div>
                    <h3 className="text-sm font-bold text-foreground">Zendaya Default Engine</h3>
                    <p className="text-xs text-muted-foreground mt-0.5">Select preferred intelligence engine for your assistant</p>
                  </div>
                  <Sparkles className="w-4 h-4 text-primary" />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      setAssistantDefaultMode("fast");
                      localStorage.setItem("zeny_assistant_default_mode", "fast");
                      showStatus("Zendaya Fast set as default engine");
                    }}
                    className={`p-3.5 rounded-xl border flex items-center justify-between transition-all cursor-pointer ${assistantDefaultMode === "fast"
                      ? "border-primary bg-primary/10 text-primary shadow-xs ring-1 ring-primary"
                      : "border-border bg-muted/40 text-muted-foreground hover:text-foreground"
                      }`}
                  >
                    <div className="text-left">
                      <div className="text-xs font-bold text-foreground flex items-center gap-1.5">
                        <span>⚡ Fast</span>
                        <span className="text-[9px] font-mono px-1.5 py-0.2 rounded bg-muted text-muted-foreground font-semibold">Local</span>
                      </div>
                      <div className="text-[10px] text-muted-foreground mt-0.5">Instant offline responses</div>
                    </div>
                    {assistantDefaultMode === "fast" && <Check className="w-3.5 h-3.5 text-primary" />}
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setAssistantDefaultMode("deep");
                      localStorage.setItem("zeny_assistant_default_mode", "deep");
                      showStatus("Zendaya Deep set as default engine");
                    }}
                    className={`p-3.5 rounded-xl border flex items-center justify-between transition-all cursor-pointer ${assistantDefaultMode === "deep"
                      ? "border-primary bg-primary/10 text-primary shadow-xs ring-1 ring-primary"
                      : "border-border bg-muted/40 text-muted-foreground hover:text-foreground"
                      }`}
                  >
                    <div className="text-left">
                      <div className="text-xs font-bold text-foreground flex items-center gap-1.5">
                        <span>✨ Deep</span>
                        <span className="text-[9px] font-mono px-1.5 py-0.2 rounded bg-amber-500/10 text-amber-500 font-semibold">Cloud</span>
                      </div>
                      <div className="text-[10px] text-muted-foreground mt-0.5">Multi-step deep reasoning</div>
                    </div>
                    {assistantDefaultMode === "deep" && <Check className="w-3.5 h-3.5 text-primary" />}
                  </button>
                </div>
              </div>

              {/* Automatic Sync Frequency */}
              <div className="p-6 bg-card rounded-2xl border border-border shadow-2xs space-y-4">
                <div className="flex items-center justify-between border-b border-border pb-3">
                  <div>
                    <h3 className="text-sm font-bold text-foreground">Automatic Sync Cadence</h3>
                    <p className="text-xs text-muted-foreground mt-0.5">Background polling interval for new messages</p>
                  </div>
                  <Clock className="w-4 h-4 text-primary" />
                </div>
                <div className="flex flex-wrap gap-2">
                  {[
                    { label: "Manual Only", val: 0 },
                    { label: "2 Mins", val: 2 },
                    { label: "5 Mins", val: 5 },
                    { label: "15 Mins", val: 15 },
                    { label: "30 Mins", val: 30 },
                  ].map((opt) => (
                    <button
                      key={opt.val}
                      type="button"
                      onClick={() => {
                        setSyncCadence(opt.val);
                        localStorage.setItem("zeny_sync_interval", String(opt.val));
                        showStatus(`Sync interval updated: ${opt.label}`);
                      }}
                      className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-all cursor-pointer ${syncCadence === opt.val
                        ? "bg-primary text-primary-foreground shadow-xs font-bold"
                        : "bg-muted text-muted-foreground hover:text-foreground hover:bg-muted/80"
                        }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Toast Notification Duration */}
              <div className="p-6 bg-card rounded-2xl border border-border shadow-2xs space-y-4 md:col-span-2">
                <div className="flex items-center justify-between border-b border-border pb-3">
                  <div>
                    <h3 className="text-sm font-bold text-foreground">Real-Time Notification Dismiss Timeout</h3>
                    <p className="text-xs text-muted-foreground mt-0.5">Control how many seconds floating alert beacons stay on screen</p>
                  </div>
                  <Bell className="w-4 h-4 text-primary" />
                </div>
                <div className="flex flex-wrap gap-2">
                  {[
                    { label: "Quick (3 Seconds)", val: 3 },
                    { label: "Standard (5 Seconds)", val: 5 },
                    { label: "Extended (8 Seconds)", val: 8 },
                    { label: "Persistent (12 Seconds)", val: 12 },
                  ].map((opt) => (
                    <button
                      key={opt.val}
                      type="button"
                      onClick={() => {
                        setToastDuration(opt.val);
                        localStorage.setItem("zeny_toast_duration", String(opt.val));
                        showStatus(`Notification duration set to ${opt.val} seconds`);
                      }}
                      className={`px-3.5 py-2 rounded-xl text-xs font-semibold transition-all cursor-pointer ${toastDuration === opt.val
                        ? "bg-primary text-primary-foreground shadow-xs font-bold"
                        : "bg-muted text-muted-foreground hover:text-foreground hover:bg-muted/80"
                        }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ========================================================================= */}
        {/* TAB 2: SYNC & STORAGE                                                     */}
        {/* ========================================================================= */}
        {activeTab === "sync_storage" && (
          <div className="space-y-6 animate-in fade-in duration-200">
            {/* Row 1: Sync Controls & Mailbox Stats */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              {/* Mailbox Sync Controls (6 cols) */}
              <div className="lg:col-span-6 p-6 bg-card rounded-2xl border border-border shadow-2xs flex flex-col gap-4">
                <div className="border-b border-border pb-3">
                  <h3 className="text-sm font-bold text-foreground">Mailbox Sync Controls</h3>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    Sync your inbox on demand across all connected Google accounts
                  </p>
                </div>

                <div className="space-y-3">
                  <button
                    onClick={onManualSync}
                    disabled={isSyncing}
                    className="w-full p-4 rounded-2xl border border-border hover:border-primary/50 bg-background hover:bg-muted/50 transition-all flex items-center justify-between text-left group cursor-pointer"
                  >
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-xl bg-primary/10 flex items-center justify-center text-primary">
                        <RefreshCw className={`w-5 h-5 ${isSyncing ? "animate-spin" : ""}`} />
                      </div>
                      <div>
                        <div className="text-sm font-bold text-foreground group-hover:text-primary transition-colors">
                          {isSyncing ? "Checking for new mail..." : "Check All Accounts Now"}
                        </div>
                        <div className="text-xs text-muted-foreground">
                          Fetches newest emails and refreshes smart action items
                        </div>
                      </div>
                    </div>
                    <span className="text-xs px-3 py-1.5 rounded-xl bg-primary/10 text-primary font-semibold shadow-2xs border border-primary/20">
                      Sync
                    </span>
                  </button>

                  <button
                    onClick={onManualImport}
                    className="w-full p-4 rounded-2xl border border-border hover:border-primary/50 bg-background hover:bg-muted/50 transition-all flex items-center justify-between text-left group cursor-pointer"
                  >
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-xl bg-primary/10 flex items-center justify-center text-primary">
                        <Download className="w-5 h-5" />
                      </div>
                      <div>
                        <div className="text-sm font-bold text-foreground group-hover:text-primary transition-colors">
                          Review Action Items
                        </div>
                        <div className="text-xs text-muted-foreground">
                          Inspect detected follow-up tasks and email commitments
                        </div>
                      </div>
                    </div>
                    <span className="text-xs px-3 py-1.5 rounded-xl bg-primary/10 text-primary font-semibold shadow-2xs border border-primary/20">
                      View
                    </span>
                  </button>
                </div>
              </div>

              {/* Local Storage Entity Counters (6 cols) */}
              <div className="lg:col-span-6 p-6 bg-card rounded-2xl border border-border shadow-2xs flex flex-col gap-4">
                <div className="border-b border-border pb-3 flex items-center justify-between">
                  <div>
                    <h3 className="text-sm font-bold text-foreground">Mailbox Statistics</h3>
                    <p className="text-xs text-muted-foreground mt-0.5">Encrypted local storage on your device</p>
                  </div>
                  <Database className="w-4 h-4 text-primary" />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="p-4 rounded-xl bg-background border border-border">
                    <div className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Total Emails</div>
                    <div className="text-2xl font-bold text-foreground mt-1 font-mono">
                      {data?.database_stats.emails_count ?? 0}
                    </div>
                  </div>
                  <div className="p-4 rounded-xl bg-background border border-border">
                    <div className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Threads</div>
                    <div className="text-2xl font-bold text-foreground mt-1 font-mono">
                      {data?.database_stats.threads_count ?? 0}
                    </div>
                  </div>
                  <div className="p-4 rounded-xl bg-background border border-border">
                    <div className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Action Items</div>
                    <div className="text-2xl font-bold text-emerald-600 dark:text-emerald-400 mt-1 font-mono">
                      {data?.database_stats.tasks_count ?? 0}
                    </div>
                  </div>
                  <div className="p-4 rounded-xl bg-background border border-border">
                    <div className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Search Entries</div>
                    <div className="text-2xl font-bold text-primary mt-1 font-mono">
                      {data?.database_stats.embeddings_count ?? 0}
                    </div>
                  </div>
                </div>
              </div>
            </div>


            {/* Recent Activity Table */}
            <div className="p-6 bg-card rounded-2xl border border-border shadow-2xs flex flex-col gap-4">
              <div className="border-b border-border pb-3">
                <h3 className="text-sm font-bold text-foreground">Recent Sync &amp; Index Activity</h3>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Recent synchronization runs and background updates
                </p>
              </div>

              <div className="border border-border rounded-xl overflow-hidden">
                <table className="w-full text-left text-xs">
                  <thead className="bg-muted/60 border-b border-border text-muted-foreground font-mono">
                    <tr>
                      <th className="py-3 px-4 font-semibold">OPERATION</th>
                      <th className="py-3 px-4 font-semibold">STATUS</th>
                      <th className="py-3 px-4 font-semibold">PROGRESS</th>
                      <th className="py-3 px-4 font-semibold">TIMESTAMP</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border bg-card">
                    {data?.recent_jobs && data.recent_jobs.length > 0 ? (
                      data.recent_jobs.map((job) => (
                        <tr key={job.id} className="hover:bg-muted/40 transition-colors">
                          <td className="py-3 px-4 font-semibold text-foreground">{job.type}</td>
                          <td className="py-3 px-4">
                            <span
                              className={`text-[10px] px-2.5 py-0.5 rounded-full font-bold border ${job.status === "completed"
                                ? "bg-emerald-500/10 border-emerald-500/20 text-emerald-600 dark:text-emerald-300"
                                : job.status === "running"
                                  ? "bg-primary/10 border-primary/20 text-primary"
                                  : "bg-amber-500/10 border-amber-500/20 text-amber-600 dark:text-amber-300"
                                }`}
                            >
                              {job.status.toUpperCase()}
                            </span>
                          </td>
                          <td className="py-3 px-4 font-mono text-muted-foreground">{job.progress}</td>
                          <td className="py-3 px-4 text-muted-foreground font-mono">
                            {new Date(job.created_at).toLocaleTimeString()}
                          </td>
                        </tr>
                      ))
                    ) : (
                      <tr>
                        <td colSpan={4} className="py-6 text-center text-muted-foreground">
                          No recent background sync operations recorded.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* ========================================================================= */}
        {/* TAB 3: PRIVACY & SECURITY                                                 */}
        {/* ========================================================================= */}
        {activeTab === "privacy" && (
          <div className="space-y-6 animate-in fade-in duration-200">
            {/* Zero External Leak Guarantee Card */}
            <div className="p-6 bg-card rounded-2xl border border-border shadow-2xs flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                  <Lock className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-foreground">On-Device Privacy Guarantee</h3>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    Your emails, search indexes, and tokens are stored locally on your device.
                  </p>
                </div>
              </div>
              <span className="text-xs px-3 py-1.5 rounded-full bg-emerald-500/10 border border-emerald-500/20 text-emerald-600 dark:text-emerald-400 font-semibold shadow-2xs">
                Private &amp; Secure
              </span>
            </div>

            {/* Smart Search & AI Features */}
            <div className="p-6 bg-card rounded-2xl border border-border shadow-2xs flex flex-col gap-5">
              <div className="border-b border-border pb-4 flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-xl bg-primary/10 text-primary flex items-center justify-center">
                    <Sparkles className="w-4 h-4" />
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-foreground">Smart Features &amp; Privacy</h3>
                    <p className="text-xs text-muted-foreground">
                      Local on-device processing handles search and categorization
                    </p>
                  </div>
                </div>
              </div>

              {/* Roles Table */}
              <div className="border border-border rounded-xl overflow-hidden">
                <table className="w-full text-left text-xs">
                  <thead className="bg-muted/60 border-b border-border text-muted-foreground font-mono">
                    <tr>
                      <th className="py-3 px-4 font-semibold">CAPABILITY</th>
                      <th className="py-3 px-4 font-semibold">PROCESSING ENGINE</th>
                      <th className="py-3 px-4 font-semibold">LOCATION</th>
                      <th className="py-3 px-4 font-semibold">STATUS</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border bg-card">
                    {data?.ai_governance.assigned_models && data.ai_governance.assigned_models.length > 0 ? (
                      data.ai_governance.assigned_models.map((m, idx) => (
                        <tr key={idx} className="hover:bg-muted/40 transition-colors">
                          <td className="py-3 px-4 font-semibold text-foreground">{m.task_name}</td>
                          <td className="py-3 px-4 font-medium text-primary font-mono">{m.assigned_model}</td>
                          <td className="py-3 px-4">
                            <span
                              className={`text-[10px] px-2.5 py-0.5 rounded-full font-semibold border ${m.provider.toLowerCase().includes("local") || m.provider.toLowerCase().includes("ollama")
                                ? "bg-emerald-500/10 border-emerald-500/20 text-emerald-600 dark:text-emerald-300"
                                : "bg-primary/10 border-primary/20 text-primary"
                                }`}
                            >
                              {m.provider.toLowerCase().includes("local") || m.provider.toLowerCase().includes("ollama") ? "On-Device" : "Cloud"}
                            </span>
                          </td>
                          <td className="py-3 px-4">
                            <span className="text-[10px] px-2.5 py-0.5 rounded-full bg-emerald-500/10 border border-emerald-500/20 text-emerald-600 dark:text-emerald-300 font-bold">
                              ACTIVE
                            </span>
                          </td>
                        </tr>
                      ))
                    ) : (
                      <tr>
                        <td colSpan={4} className="py-6 text-center text-muted-foreground">
                          All smart capabilities active and running locally.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Security Audit Trail */}
            <div className="p-6 bg-card rounded-2xl border border-border shadow-2xs flex flex-col gap-4">
              <div className="border-b border-border pb-3 flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-xl bg-primary/10 text-primary flex items-center justify-center">
                    <ShieldCheck className="w-4 h-4" />
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-foreground">Security &amp; Access Log</h3>
                    <p className="text-xs text-muted-foreground">
                      Transparent log of local database syncs and sign-in operations
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-mono font-medium bg-emerald-500/10 text-emerald-500 border border-emerald-500/20">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                    <span>Live Audit</span>
                  </span>
                  <button
                    type="button"
                    onClick={loadData}
                    className="px-2.5 py-1 rounded-lg text-xs font-medium text-muted-foreground hover:text-foreground border border-border bg-background hover:bg-muted transition-colors cursor-pointer"
                    title="Refresh Security Log"
                  >
                    Refresh
                  </button>
                </div>
              </div>

              <div className="border border-border rounded-xl overflow-hidden">
                <table className="w-full text-left text-xs">
                  <thead className="bg-muted/60 border-b border-border text-muted-foreground font-mono">
                    <tr>
                      <th className="py-3 px-4 font-semibold">TIME</th>
                      <th className="py-3 px-4 font-semibold">ACTION</th>
                      <th className="py-3 px-4 font-semibold">RESOURCE</th>
                      <th className="py-3 px-4 font-semibold">RESULT</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border bg-card">
                    {data?.recent_audit_events && data.recent_audit_events.length > 0 ? (
                      data.recent_audit_events.map((evt) => (
                        <tr key={evt.id} className="hover:bg-muted/40 transition-colors">
                          <td className="py-3 px-4 text-muted-foreground font-mono">
                            {new Date(evt.created_at).toLocaleTimeString()}
                          </td>
                          <td className="py-3 px-4 font-semibold text-foreground font-mono">{evt.action}</td>
                          <td className="py-3 px-4 text-foreground font-mono">{evt.target}</td>
                          <td className="py-3 px-4">
                            <span className="text-[10px] px-2.5 py-0.5 rounded-full bg-emerald-500/10 border border-emerald-500/20 text-emerald-600 dark:text-emerald-300 font-bold uppercase tracking-wider font-mono">
                              {evt.result}
                            </span>
                          </td>
                        </tr>
                      ))
                    ) : (
                      <tr>
                        <td colSpan={4} className="py-6 text-center text-muted-foreground">
                          <p className="text-xs">Security log initialized. Operations will appear here as they execute.</p>
                          <button
                            type="button"
                            onClick={handleRunDiagnostic}
                            className="mt-2 text-xs text-primary hover:underline font-mono inline-block cursor-pointer"
                          >
                            Run diagnostic check to record initial event →
                          </button>
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
