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
  const [activeTab, setActiveTab] = useState<"accounts" | "sync_storage" | "privacy">("accounts");
  const [data, setData] = useState<BrainStatusData | null>(null);
  const [credData, setCredData] = useState<CredentialsStatusData | null>(null);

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

  return (
    <div className="flex flex-col h-full w-full bg-[#F8FAFD] dark:bg-[#0B0F19] text-[#1F1F1F] dark:text-slate-100 overflow-hidden font-sans transition-colors duration-200">
      {/* Top Header */}
      <div className="h-16 px-6 border-b border-[#E0E2EC] dark:border-slate-800 flex items-center justify-between bg-white dark:bg-[#0F1422] shrink-0 shadow-2xs">
        <div className="flex items-center gap-4">
          <button
            onClick={onBackToMail}
            className="p-2 rounded-xl hover:bg-[#F0F4F9] dark:hover:bg-slate-800 text-[#444746] dark:text-slate-300 transition-colors"
            title="Back to Mailbox"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div>
            <div className="flex items-center gap-2">
              <img src="/zeny-icon.png" alt="Zeny" className="w-6 h-6 object-contain" />
              <h1 className="text-base font-bold text-[#1F1F1F] dark:text-white tracking-tight">
                Settings &amp; Preferences
              </h1>
            </div>
            <p className="text-xs text-[#747775] dark:text-slate-400">
              Manage accounts, sync settings, theme &amp; privacy controls
            </p>
          </div>
        </div>

        {/* Executive Tab Switcher */}
        <div className="flex items-center gap-1 bg-[#F0F4F9] dark:bg-slate-800/80 p-1 rounded-xl border border-transparent dark:border-slate-700/60">
          <button
            onClick={() => setActiveTab("accounts")}
            className={`flex items-center gap-2 px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-all ${
              activeTab === "accounts"
                ? "bg-white dark:bg-slate-900 text-[#0B57D0] dark:text-blue-400 shadow-2xs font-bold"
                : "text-[#444746] dark:text-slate-400 hover:text-[#1F1F1F] dark:hover:text-slate-200"
            }`}
          >
            <UserCheck className="w-4 h-4" />
            <span>Accounts &amp; Sign-In</span>
          </button>

          <button
            onClick={() => setActiveTab("sync_storage")}
            className={`flex items-center gap-2 px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-all ${
              activeTab === "sync_storage"
                ? "bg-white dark:bg-slate-900 text-[#0B57D0] dark:text-blue-400 shadow-2xs font-bold"
                : "text-[#444746] dark:text-slate-400 hover:text-[#1F1F1F] dark:hover:text-slate-200"
            }`}
          >
            <RefreshCw className="w-4 h-4" />
            <span>Sync &amp; Storage</span>
          </button>

          <button
            onClick={() => setActiveTab("privacy")}
            className={`flex items-center gap-2 px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-all ${
              activeTab === "privacy"
                ? "bg-white dark:bg-slate-900 text-[#0B57D0] dark:text-blue-400 shadow-2xs font-bold"
                : "text-[#444746] dark:text-slate-400 hover:text-[#1F1F1F] dark:hover:text-slate-200"
            }`}
          >
            <ShieldCheck className="w-4 h-4" />
            <span>Privacy &amp; Security</span>
          </button>
        </div>

        {/* Right Info: Status Badge & Theme Quick Switch */}
        <div className="flex items-center gap-3 text-xs text-[#444746] dark:text-slate-300">
          <span className="hidden md:flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#E6F4EA] dark:bg-emerald-950/70 border border-[#CEEAD6] dark:border-emerald-800 text-[#137333] dark:text-emerald-400 font-medium">
            <span className="w-2 h-2 rounded-full bg-[#137333] dark:bg-emerald-400 animate-pulse" />
            <span>Connected &amp; Ready</span>
          </span>

          {onToggleTheme && (
            <button
              onClick={onToggleTheme}
              className="p-2 rounded-xl hover:bg-[#F0F4F9] dark:hover:bg-slate-800 text-[#444746] dark:text-slate-300 transition-colors"
              title={theme === "dark" ? "Switch to Light Theme" : "Switch to Dark Theme"}
            >
              {theme === "dark" ? (
                <Sun className="w-4 h-4 text-amber-400" />
              ) : (
                <Moon className="w-4 h-4 text-indigo-600" />
              )}
            </button>
          )}

          <button
            onClick={loadData}
            className="p-2 rounded-xl hover:bg-[#F0F4F9] dark:hover:bg-slate-800 text-[#444746] dark:text-slate-300 transition-colors"
            title="Refresh status data"
          >
            <RefreshCw className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Global Status Banner */}
      {statusMessage && (
        <div
          className={`px-6 py-2.5 text-xs font-medium flex items-center gap-2 transition-all shrink-0 ${
            statusMessage.type === "success"
              ? "bg-[#E6F4EA] dark:bg-emerald-950/80 text-[#137333] dark:text-emerald-300 border-b border-[#CEEAD6] dark:border-emerald-800"
              : "bg-[#FCE8E6] dark:bg-red-950/80 text-[#C5221F] dark:text-red-300 border-b border-[#FAD2CF] dark:border-red-900"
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
                <div className="p-6 bg-white dark:bg-[#0F1422] rounded-2xl border border-[#E0E2EC] dark:border-slate-800 shadow-2xs flex flex-col gap-5">
                  <div className="flex items-center justify-between border-b border-[#F0F4F9] dark:border-slate-800 pb-4">
                    <div className="flex items-center gap-2.5">
                      <div className="w-8 h-8 rounded-xl bg-[#E8F0FE] dark:bg-blue-950/80 text-[#0B57D0] dark:text-blue-400 flex items-center justify-center">
                        <Mail className="w-4 h-4" />
                      </div>
                      <div>
                        <h3 className="text-sm font-bold text-[#1F1F1F] dark:text-slate-100">Connected Google Accounts</h3>
                        <p className="text-xs text-[#747775] dark:text-slate-400">
                          Accounts synchronized into your secure local workspace
                        </p>
                      </div>
                    </div>
                    <span className="text-xs font-bold px-2.5 py-1 rounded-full bg-[#E8F0FE] dark:bg-blue-950/80 text-[#0B57D0] dark:text-blue-300">
                      {credData?.accounts_count ?? 0} Connected
                    </span>
                  </div>

                  {/* Accounts List */}
                  <div className="space-y-2.5 max-h-60 overflow-y-auto">
                    {credData?.accounts && credData.accounts.length > 0 ? (
                      credData.accounts.map((acc) => (
                        <div
                          key={acc.id}
                          className="flex items-center justify-between p-3.5 rounded-xl border border-[#E0E2EC] dark:border-slate-800 bg-[#F8FAFD] dark:bg-slate-900/60 hover:bg-[#F2F6FC] dark:hover:bg-slate-800/80 transition-colors"
                        >
                          <div className="flex items-center gap-3">
                            <div className="w-9 h-9 rounded-full bg-gradient-to-tr from-[#0B57D0] to-blue-500 text-white flex items-center justify-center font-bold text-xs shadow-2xs">
                              {acc.email_address[0].toUpperCase()}
                            </div>
                            <div>
                              <div className="text-xs font-bold text-[#1F1F1F] dark:text-slate-100">{acc.email_address}</div>
                              <div className="text-[10px] text-[#747775] dark:text-slate-400 flex items-center gap-2">
                                <span>Read-Only Access</span>
                                <span>•</span>
                                <span className="text-[#137333] dark:text-emerald-400 font-medium">Ready</span>
                              </div>
                            </div>
                          </div>
                          <div className="flex items-center gap-2">
                            {acc.has_oauth_token ? (
                              <span className="text-[10px] px-2.5 py-0.5 rounded-full bg-[#E6F4EA] dark:bg-emerald-950/80 text-[#137333] dark:text-emerald-300 font-bold flex items-center gap-1">
                                <CheckCircle2 className="w-3 h-3" />
                                ACTIVE
                              </span>
                            ) : (
                              <button
                                onClick={handleAuthorizeOAuth}
                                disabled={isBusy}
                                className="text-[10px] px-2.5 py-1 rounded-xl bg-[#0B57D0] text-white font-bold hover:bg-[#0842A0] transition-colors flex items-center gap-1 shadow-2xs"
                                title="Sign in with your Google account"
                              >
                                <Key className="w-3 h-3" />
                                Sign In With Google
                              </button>
                            )}
                            <button
                              onClick={() => handleDisconnectAccount(acc.id)}
                              className="p-1.5 rounded-xl text-[#747775] dark:text-slate-400 hover:text-[#B3261E] dark:hover:text-red-400 hover:bg-black/5 dark:hover:bg-white/10 transition-colors"
                              title="Disconnect account"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                      ))
                    ) : (
                      <div className="p-6 rounded-xl bg-[#F8FAFD] dark:bg-slate-900/60 border border-dashed border-[#C4C7C5] dark:border-slate-700 text-center flex flex-col items-center gap-2">
                        <Mail className="w-6 h-6 text-[#747775] dark:text-slate-400" />
                        <span className="text-xs font-semibold text-[#1F1F1F] dark:text-slate-200">No Google account connected</span>
                        <span className="text-[11px] text-[#747775] dark:text-slate-400">Connect an account below to view your emails and follow-ups.</span>
                      </div>
                    )}
                  </div>

                  {/* Add New Account Form */}
                  <div className="p-4 rounded-xl bg-[#F0F4F9]/70 dark:bg-slate-900/40 border border-[#E0E2EC] dark:border-slate-800 space-y-3">
                    <div className="text-xs font-bold text-[#1F1F1F] dark:text-slate-200 flex items-center gap-2">
                      <Plus className="w-3.5 h-3.5 text-[#0B57D0] dark:text-blue-400" />
                      <span>Connect Another Google Account</span>
                    </div>

                    <button
                      type="button"
                      onClick={handleAuthorizeOAuth}
                      disabled={isBusy}
                      className="w-full py-2.5 rounded-xl bg-[#0B57D0] hover:bg-[#0842A0] text-white text-xs font-semibold disabled:opacity-50 transition-all flex items-center justify-center gap-2 shadow-2xs"
                    >
                      <Key className="w-4 h-4" />
                      <span>Connect With Google</span>
                    </button>
                  </div>
                </div>
              </div>

              {/* Right: Google OAuth Credentials (5 cols) */}
              <div className="lg:col-span-5 flex flex-col gap-6">
                <div className="p-6 bg-white dark:bg-[#0F1422] rounded-2xl border border-[#E0E2EC] dark:border-slate-800 shadow-2xs flex flex-col gap-5">
                  <div className="flex items-center justify-between border-b border-[#F0F4F9] dark:border-slate-800 pb-4">
                    <div className="flex items-center gap-2.5">
                      <div className="w-8 h-8 rounded-xl bg-[#E8F0FE] dark:bg-blue-950/80 text-[#0B57D0] dark:text-blue-400 flex items-center justify-center">
                        <Key className="w-4 h-4" />
                      </div>
                      <div>
                        <h3 className="text-sm font-bold text-[#1F1F1F] dark:text-slate-100">Sign-In Configuration</h3>
                        <p className="text-xs text-[#747775] dark:text-slate-400">Desktop client credentials</p>
                      </div>
                    </div>
                    <span
                      className={`text-[10px] px-2.5 py-1 rounded-full font-bold uppercase tracking-wider ${
                        credData?.google_oauth_configured
                          ? "bg-[#E6F4EA] dark:bg-emerald-950/80 text-[#137333] dark:text-emerald-300"
                          : "bg-[#FEF7E0] dark:bg-amber-950/80 text-[#B06000] dark:text-amber-300"
                      }`}
                    >
                      {credData?.google_oauth_configured ? "Ready" : "Config Needed"}
                    </span>
                  </div>

                  <div className="space-y-4 text-xs">
                    {/* Client ID */}
                    <div className="p-3.5 rounded-xl bg-[#F8FAFD] dark:bg-slate-900/60 border border-[#E0E2EC] dark:border-slate-800 flex flex-col gap-1.5">
                      <div className="flex items-center justify-between">
                        <span className="text-[10px] uppercase font-bold text-[#747775] dark:text-slate-400">Client Identifier</span>
                        {credData?.client_id && (
                          <button
                            type="button"
                            onClick={handleCopyClientId}
                            className="text-[10px] text-[#0B57D0] dark:text-blue-400 flex items-center gap-1 hover:underline font-medium"
                          >
                            {copiedClientId ? <Check className="w-3 h-3 text-[#137333] dark:text-emerald-400" /> : <Copy className="w-3 h-3" />}
                            <span>{copiedClientId ? "Copied" : "Copy"}</span>
                          </button>
                        )}
                      </div>
                      <span className="font-mono text-[#1F1F1F] dark:text-slate-200 font-semibold break-all text-[11px] bg-white dark:bg-slate-800 p-2 rounded-lg border border-[#E0E2EC] dark:border-slate-700">
                        {credData?.client_id || "Configured in application secure storage"}
                      </span>
                    </div>

                    {/* Credentials JSON Path */}
                    <div className="flex flex-col gap-2 pt-2 border-t border-[#F0F4F9] dark:border-slate-800">
                      <div className="flex items-center justify-between">
                        <label className="text-xs font-bold text-[#1F1F1F] dark:text-slate-200">Credentials File Path</label>
                        <span className="text-[10px] text-[#747775] dark:text-slate-400">Optional</span>
                      </div>
                      <div className="flex gap-2">
                        <div className="relative flex-1">
                          <input
                            type="text"
                            value={configPathInput}
                            onChange={(e) => setConfigPathInput(e.target.value)}
                            placeholder="e.g. C:/secrets/credentials.json"
                            className="w-full px-3 py-2 rounded-xl border border-[#E0E2EC] dark:border-slate-700 text-xs font-mono bg-white dark:bg-slate-800 text-[#1F1F1F] dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#0B57D0]/20 focus:border-[#0B57D0]"
                          />
                        </div>
                        <button
                          type="button"
                          onClick={handleUpdateConfigPath}
                          disabled={isBusy || !configPathInput.trim()}
                          className="px-4 py-2 rounded-xl bg-[#0B57D0] hover:bg-[#0842A0] text-white text-xs font-semibold disabled:opacity-50 transition-all shrink-0 shadow-2xs"
                        >
                          Save
                        </button>
                      </div>
                      {credData?.google_oauth_configured ? (
                        <p className="text-[11px] text-[#137333] dark:text-emerald-400 font-medium flex items-center gap-1">
                          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                          Built-in credentials are ready. No custom configuration is required.
                        </p>
                      ) : (
                        <p className="text-[11px] text-[#747775] dark:text-slate-400">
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
        {/* TAB 2: SYNC & STORAGE                                                     */}
        {/* ========================================================================= */}
        {activeTab === "sync_storage" && (
          <div className="space-y-6 animate-in fade-in duration-200">
            {/* Row 1: Sync Controls & Mailbox Stats */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              {/* Mailbox Sync Controls (6 cols) */}
              <div className="lg:col-span-6 p-6 bg-white dark:bg-[#0F1422] rounded-2xl border border-[#E0E2EC] dark:border-slate-800 shadow-2xs flex flex-col gap-4">
                <div className="border-b border-[#F0F4F9] dark:border-slate-800 pb-3">
                  <h3 className="text-sm font-bold text-[#1F1F1F] dark:text-slate-100">Mailbox Sync Controls</h3>
                  <p className="text-xs text-[#747775] dark:text-slate-400 mt-0.5">
                    Sync your inbox on demand across all connected Google accounts
                  </p>
                </div>

                <div className="space-y-3">
                  <button
                    onClick={onManualSync}
                    disabled={isSyncing}
                    className="w-full p-4 rounded-2xl border border-[#E0E2EC] dark:border-slate-800 hover:border-[#0B57D0] dark:hover:border-blue-500 bg-[#F8FAFD] dark:bg-slate-900/60 hover:bg-[#F2F6FC] dark:hover:bg-slate-800/80 transition-all flex items-center justify-between text-left group"
                  >
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-xl bg-[#E8F0FE] dark:bg-blue-950/80 flex items-center justify-center text-[#0B57D0] dark:text-blue-400">
                        <RefreshCw className={`w-5 h-5 ${isSyncing ? "animate-spin" : ""}`} />
                      </div>
                      <div>
                        <div className="text-sm font-bold text-[#1F1F1F] dark:text-slate-100 group-hover:text-[#0B57D0] dark:group-hover:text-blue-400">
                          {isSyncing ? "Checking for new mail..." : "Check All Accounts Now"}
                        </div>
                        <div className="text-xs text-[#747775] dark:text-slate-400">
                          Fetches newest emails and refreshes smart action items
                        </div>
                      </div>
                    </div>
                    <span className="text-xs px-3 py-1.5 rounded-xl bg-[#E8F0FE] dark:bg-blue-950/80 text-[#0B57D0] dark:text-blue-300 font-semibold shadow-2xs">
                      Sync
                    </span>
                  </button>

                  <button
                    onClick={onManualImport}
                    className="w-full p-4 rounded-2xl border border-[#E0E2EC] dark:border-slate-800 hover:border-[#0B57D0] dark:hover:border-blue-500 bg-[#F8FAFD] dark:bg-slate-900/60 hover:bg-[#F2F6FC] dark:hover:bg-slate-800/80 transition-all flex items-center justify-between text-left group"
                  >
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-xl bg-[#E8F0FE] dark:bg-blue-950/80 flex items-center justify-center text-[#0B57D0] dark:text-blue-400">
                        <Download className="w-5 h-5" />
                      </div>
                      <div>
                        <div className="text-sm font-bold text-[#1F1F1F] dark:text-slate-100 group-hover:text-[#0B57D0] dark:group-hover:text-blue-400">
                          Review Action Items
                        </div>
                        <div className="text-xs text-[#747775] dark:text-slate-400">
                          Inspect detected follow-up tasks and email commitments
                        </div>
                      </div>
                    </div>
                    <span className="text-xs px-3 py-1.5 rounded-xl bg-[#E8F0FE] dark:bg-blue-950/80 text-[#0B57D0] dark:text-blue-300 font-semibold shadow-2xs">
                      View
                    </span>
                  </button>
                </div>
              </div>

              {/* Local Storage Entity Counters (6 cols) */}
              <div className="lg:col-span-6 p-6 bg-white dark:bg-[#0F1422] rounded-2xl border border-[#E0E2EC] dark:border-slate-800 shadow-2xs flex flex-col gap-4">
                <div className="border-b border-[#F0F4F9] dark:border-slate-800 pb-3 flex items-center justify-between">
                  <div>
                    <h3 className="text-sm font-bold text-[#1F1F1F] dark:text-slate-100">Mailbox Statistics</h3>
                    <p className="text-xs text-[#747775] dark:text-slate-400 mt-0.5">Encrypted local storage on your device</p>
                  </div>
                  <Database className="w-4 h-4 text-[#0B57D0] dark:text-blue-400" />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="p-4 rounded-xl bg-[#F8FAFD] dark:bg-slate-900/60 border border-[#E0E2EC] dark:border-slate-800">
                    <div className="text-xs font-semibold text-[#747775] dark:text-slate-400 uppercase tracking-wider">Total Emails</div>
                    <div className="text-2xl font-bold text-[#1F1F1F] dark:text-slate-100 mt-1">
                      {data?.database_stats.emails_count ?? 0}
                    </div>
                  </div>
                  <div className="p-4 rounded-xl bg-[#F8FAFD] dark:bg-slate-900/60 border border-[#E0E2EC] dark:border-slate-800">
                    <div className="text-xs font-semibold text-[#747775] dark:text-slate-400 uppercase tracking-wider">Threads</div>
                    <div className="text-2xl font-bold text-[#1F1F1F] dark:text-slate-100 mt-1">
                      {data?.database_stats.threads_count ?? 0}
                    </div>
                  </div>
                  <div className="p-4 rounded-xl bg-[#F8FAFD] dark:bg-slate-900/60 border border-[#E0E2EC] dark:border-slate-800">
                    <div className="text-xs font-semibold text-[#747775] dark:text-slate-400 uppercase tracking-wider">Action Items</div>
                    <div className="text-2xl font-bold text-[#137333] dark:text-emerald-400 mt-1">
                      {data?.database_stats.tasks_count ?? 0}
                    </div>
                  </div>
                  <div className="p-4 rounded-xl bg-[#F8FAFD] dark:bg-slate-900/60 border border-[#E0E2EC] dark:border-slate-800">
                    <div className="text-xs font-semibold text-[#747775] dark:text-slate-400 uppercase tracking-wider">Search Entries</div>
                    <div className="text-2xl font-bold text-[#0B57D0] dark:text-blue-400 mt-1">
                      {data?.database_stats.embeddings_count ?? 0}
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Appearance Preference Card */}
            <div className="p-6 bg-white dark:bg-[#0F1422] rounded-2xl border border-[#E0E2EC] dark:border-slate-800 shadow-2xs flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-[#1F1F1F] dark:text-slate-100">Appearance &amp; Theme</h3>
                <p className="text-xs text-[#747775] dark:text-slate-400 mt-0.5">
                  Choose between comfortable light mode and high-contrast dark mode
                </p>
              </div>

              <div className="flex items-center gap-2 bg-[#F0F4F9] dark:bg-slate-800/80 p-1 rounded-xl border border-transparent dark:border-slate-700/60">
                <button
                  type="button"
                  onClick={() => theme === "dark" && onToggleTheme?.()}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                    theme === "light"
                      ? "bg-white text-[#0B57D0] shadow-xs font-bold"
                      : "text-[#747775] dark:text-slate-400 hover:text-[#1F1F1F] dark:hover:text-slate-200"
                  }`}
                >
                  <Sun className="w-3.5 h-3.5 text-amber-500" />
                  <span>Light Theme</span>
                </button>
                <button
                  type="button"
                  onClick={() => theme === "light" && onToggleTheme?.()}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                    theme === "dark"
                      ? "bg-slate-900 text-blue-400 shadow-xs font-bold"
                      : "text-[#747775] dark:text-slate-400 hover:text-[#1F1F1F] dark:hover:text-slate-200"
                  }`}
                >
                  <Moon className="w-3.5 h-3.5 text-indigo-400" />
                  <span>Dark Theme</span>
                </button>
              </div>
            </div>

            {/* Recent Activity Table */}
            <div className="p-6 bg-white dark:bg-[#0F1422] rounded-2xl border border-[#E0E2EC] dark:border-slate-800 shadow-2xs flex flex-col gap-4">
              <div className="border-b border-[#F0F4F9] dark:border-slate-800 pb-3">
                <h3 className="text-sm font-bold text-[#1F1F1F] dark:text-slate-100">Recent Sync &amp; Index Activity</h3>
                <p className="text-xs text-[#747775] dark:text-slate-400 mt-0.5">
                  Recent synchronization runs and background updates
                </p>
              </div>

              <div className="border border-[#E0E2EC] dark:border-slate-800 rounded-xl overflow-hidden">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#F8FAFD] dark:bg-slate-900/60 border-b border-[#E0E2EC] dark:border-slate-800 text-[#444746] dark:text-slate-400">
                    <tr>
                      <th className="py-3 px-4 font-semibold">OPERATION</th>
                      <th className="py-3 px-4 font-semibold">STATUS</th>
                      <th className="py-3 px-4 font-semibold">PROGRESS</th>
                      <th className="py-3 px-4 font-semibold">TIMESTAMP</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E0E2EC] dark:divide-slate-800 bg-white dark:bg-[#0F1422]">
                    {data?.recent_jobs && data.recent_jobs.length > 0 ? (
                      data.recent_jobs.map((job) => (
                        <tr key={job.id} className="hover:bg-[#F8FAFD] dark:hover:bg-slate-900/40 transition-colors">
                          <td className="py-3 px-4 font-semibold text-[#1F1F1F] dark:text-slate-100">{job.type}</td>
                          <td className="py-3 px-4">
                            <span
                              className={`text-[10px] px-2.5 py-0.5 rounded-full font-bold ${
                                job.status === "completed"
                                  ? "bg-[#E6F4EA] dark:bg-emerald-950/80 text-[#137333] dark:text-emerald-300"
                                  : job.status === "running"
                                  ? "bg-[#E8F0FE] dark:bg-blue-950/80 text-[#0B57D0] dark:text-blue-300"
                                  : "bg-[#FEF7E0] dark:bg-amber-950/80 text-[#B06000] dark:text-amber-300"
                              }`}
                            >
                              {job.status.toUpperCase()}
                            </span>
                          </td>
                          <td className="py-3 px-4 font-mono text-muted-foreground dark:text-slate-400">{job.progress}</td>
                          <td className="py-3 px-4 text-[#747775] dark:text-slate-400">
                            {new Date(job.created_at).toLocaleTimeString()}
                          </td>
                        </tr>
                      ))
                    ) : (
                      <tr>
                        <td colSpan={4} className="py-6 text-center text-[#747775] dark:text-slate-400">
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
            <div className="p-6 bg-gradient-to-r from-emerald-50 to-teal-50 dark:from-emerald-950/40 dark:to-teal-950/30 rounded-2xl border border-emerald-200 dark:border-emerald-800 shadow-2xs flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-emerald-100 dark:bg-emerald-900/60 text-emerald-700 dark:text-emerald-300 flex items-center justify-center shrink-0">
                  <Lock className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-emerald-900 dark:text-emerald-200">On-Device Privacy Guarantee</h3>
                  <p className="text-xs text-emerald-700 dark:text-emerald-300/80 mt-0.5">
                    Your emails, search indexes, and tokens are stored locally on your device.
                  </p>
                </div>
              </div>
              <span className="text-xs px-3 py-1.5 rounded-full bg-emerald-600 text-white font-semibold shadow-2xs">
                Private &amp; Secure
              </span>
            </div>

            {/* Smart Search & AI Features */}
            <div className="p-6 bg-white dark:bg-[#0F1422] rounded-2xl border border-[#E0E2EC] dark:border-slate-800 shadow-2xs flex flex-col gap-5">
              <div className="border-b border-[#F0F4F9] dark:border-slate-800 pb-4 flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-xl bg-[#F3E8FD] dark:bg-purple-950/80 text-[#9333EA] dark:text-purple-400 flex items-center justify-center">
                    <Sparkles className="w-4 h-4" />
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-[#1F1F1F] dark:text-slate-100">Smart Features &amp; Privacy</h3>
                    <p className="text-xs text-[#747775] dark:text-slate-400">
                      Local on-device processing handles search and categorization
                    </p>
                  </div>
                </div>
              </div>

              {/* Roles Table */}
              <div className="border border-[#E0E2EC] dark:border-slate-800 rounded-xl overflow-hidden">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#F8FAFD] dark:bg-slate-900/60 border-b border-[#E0E2EC] dark:border-slate-800 text-[#444746] dark:text-slate-400">
                    <tr>
                      <th className="py-3 px-4 font-semibold">CAPABILITY</th>
                      <th className="py-3 px-4 font-semibold">PROCESSING ENGINE</th>
                      <th className="py-3 px-4 font-semibold">LOCATION</th>
                      <th className="py-3 px-4 font-semibold">STATUS</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E0E2EC] dark:divide-slate-800 bg-white dark:bg-[#0F1422]">
                    {data?.ai_governance.assigned_models && data.ai_governance.assigned_models.length > 0 ? (
                      data.ai_governance.assigned_models.map((m, idx) => (
                        <tr key={idx} className="hover:bg-[#F8FAFD] dark:hover:bg-slate-900/40 transition-colors">
                          <td className="py-3 px-4 font-semibold text-[#1F1F1F] dark:text-slate-100">{m.task_name}</td>
                          <td className="py-3 px-4 font-medium text-[#0B57D0] dark:text-blue-400">{m.assigned_model}</td>
                          <td className="py-3 px-4">
                            <span
                              className={`text-[10px] px-2.5 py-0.5 rounded-full font-semibold ${
                                m.provider.toLowerCase().includes("local") || m.provider.toLowerCase().includes("ollama")
                                  ? "bg-[#F3E8FD] dark:bg-purple-950/80 text-[#9333EA] dark:text-purple-300"
                                  : "bg-[#E8F0FE] dark:bg-blue-950/80 text-[#0B57D0] dark:text-blue-300"
                              }`}
                            >
                              {m.provider.toLowerCase().includes("local") || m.provider.toLowerCase().includes("ollama") ? "On-Device" : "Cloud"}
                            </span>
                          </td>
                          <td className="py-3 px-4">
                            <span className="text-[10px] px-2.5 py-0.5 rounded-full bg-[#E6F4EA] dark:bg-emerald-950/80 text-[#137333] dark:text-emerald-300 font-bold">
                              ACTIVE
                            </span>
                          </td>
                        </tr>
                      ))
                    ) : (
                      <tr>
                        <td colSpan={4} className="py-6 text-center text-[#747775] dark:text-slate-400">
                          All smart capabilities active and running locally.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Security Audit Trail */}
            <div className="p-6 bg-white dark:bg-[#0F1422] rounded-2xl border border-[#E0E2EC] dark:border-slate-800 shadow-2xs flex flex-col gap-4">
              <div className="border-b border-[#F0F4F9] dark:border-slate-800 pb-3 flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-xl bg-[#E6F4EA] dark:bg-emerald-950/80 text-[#137333] dark:text-emerald-400 flex items-center justify-center">
                    <ShieldCheck className="w-4 h-4" />
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-[#1F1F1F] dark:text-slate-100">Security &amp; Access Log</h3>
                    <p className="text-xs text-[#747775] dark:text-slate-400">
                      Transparent log of local database syncs and sign-in operations
                    </p>
                  </div>
                </div>
              </div>

              <div className="border border-[#E0E2EC] dark:border-slate-800 rounded-xl overflow-hidden">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#F8FAFD] dark:bg-slate-900/60 border-b border-[#E0E2EC] dark:border-slate-800 text-[#444746] dark:text-slate-400">
                    <tr>
                      <th className="py-3 px-4 font-semibold">TIME</th>
                      <th className="py-3 px-4 font-semibold">ACTION</th>
                      <th className="py-3 px-4 font-semibold">RESOURCE</th>
                      <th className="py-3 px-4 font-semibold">RESULT</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E0E2EC] dark:divide-slate-800 bg-white dark:bg-[#0F1422]">
                    {data?.recent_audit_events && data.recent_audit_events.length > 0 ? (
                      data.recent_audit_events.map((evt) => (
                        <tr key={evt.id} className="hover:bg-[#F8FAFD] dark:hover:bg-slate-900/40 transition-colors">
                          <td className="py-3 px-4 text-[#747775] dark:text-slate-400 font-mono">
                            {new Date(evt.created_at).toLocaleTimeString()}
                          </td>
                          <td className="py-3 px-4 font-semibold text-[#1F1F1F] dark:text-slate-100">{evt.action}</td>
                          <td className="py-3 px-4 text-[#444746] dark:text-slate-300 font-mono">{evt.target}</td>
                          <td className="py-3 px-4">
                            <span className="text-[10px] px-2.5 py-0.5 rounded-full bg-[#E6F4EA] dark:bg-emerald-950/80 text-[#137333] dark:text-emerald-300 font-bold">
                              {evt.result}
                            </span>
                          </td>
                        </tr>
                      ))
                    ) : (
                      <tr>
                        <td colSpan={4} className="py-6 text-center text-[#747775] dark:text-slate-400">
                          Security log initialized. Operations will appear here as they execute.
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
