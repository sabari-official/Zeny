import { invoke } from "@tauri-apps/api/core";
import { isPermissionGranted, sendNotification } from "@tauri-apps/plugin-notification";
import { secureFetch } from "./apiClient";
import { isTauriEnvironment } from "./desktopService";

export const EMAIL_ALERTS_ENABLED_KEY = "zeny_email_alerts_enabled";
export const EMAIL_STARTUP_SUMMARY_ENABLED_KEY = "zeny_startup_email_summary_enabled";
export const EMAIL_PRIORITY_ALERTS_ENABLED_KEY = "zeny_priority_email_alerts_enabled";
export const EMAIL_ALERTS_PREVIEW_KEY = "zeny_email_alerts_preview";
export const EMAIL_ALERTS_INTERVAL_KEY = "zeny_email_alerts_interval_hours";
export const NOTIFICATION_STYLE_KEY = "zeny_notification_design_style";
export const NOTIFICATION_ACCENT_KEY = "zeny_notification_accent";
export const NOTIFICATION_AUTO_HIDE_KEY = "zeny_notification_auto_hide_seconds";

export const PRIORITY_POLL_INTERVAL_MS = 5 * 60 * 1000;
export const PRESET_INTERVAL_HOURS = [1, 2, 3, 4, 6, 8, 12, 24] as const;

const NOTIFIED_EMAIL_IDS_KEY = "zeny_notified_email_ids";
const PRIORITY_NOTIFIED_EMAIL_IDS_KEY = "zeny_priority_notified_email_ids";
const LAST_SUMMARY_SENT_KEY = "zeny_email_summary_last_sent";
const LAST_PRIORITY_DIGEST_KEY = "zeny_priority_digest_last_sent";
const MAX_TRACKED_EMAIL_IDS = 500;
const MAX_PRIORITY_DETAILS_PER_LEVEL = 5;
const MAX_REGULAR_DETAILS = 4;
const MAX_CARD_ITEMS = 20;

export type NotificationDesignStyle = "detailed" | "compact";
export type NotificationAccentTheme = "zeny" | "urgent" | "minimal";
export type NotificationAutoHideOption = "smart" | "0" | "10" | "15" | "30";
export type NotificationMode = "startup_summary" | "priority_digest" | "preview";
export type NotificationItemSeverity = "urgent" | "needs_reply" | "important" | "normal";

export interface NotificationEmail {
  id: string;
  gmail_account_id?: string;
  from_name: string | null;
  from_address: string;
  subject: string | null;
  snippet: string | null;
  internal_date: string;
  is_unread?: boolean;
  ai_summary?: string | null;
  ai_intent?: string | null;
  ai_priority?: "critical" | "high" | "normal" | "low" | null;
  is_urgent?: boolean;
  needs_reply_soon?: boolean;
  is_action_required?: boolean;
}

export interface NotificationCardItem {
  id: string;
  accountId?: string;
  sender: string;
  subject: string;
  severity: NotificationItemSeverity;
  explanation: string;
  receivedAt: string;
  excerpt?: string;
}

export interface NotificationCardDesign {
  style: NotificationDesignStyle;
  accent: NotificationAccentTheme;
  autoHideSeconds: number;
  theme: "light" | "dark";
}

export interface NotificationCardPayload {
  mode: NotificationMode;
  title: string;
  subtitle: string;
  generatedAt: string;
  counts: {
    total: number;
    urgent: number;
    important: number;
    actionRequired: number;
    regular: number;
  };
  items: NotificationCardItem[];
  design: NotificationCardDesign;
}

export function getNotificationIntervalHours(): number {
  const saved = Number(localStorage.getItem(EMAIL_ALERTS_INTERVAL_KEY) || 2);
  if (Number.isFinite(saved) && saved >= 0.5 && saved <= 24) {
    return Math.round(saved * 10) / 10;
  }
  return 2;
}

export function getNotificationDesignSettings(): {
  style: NotificationDesignStyle;
  accent: NotificationAccentTheme;
  autoHide: NotificationAutoHideOption;
} {
  const rawStyle = localStorage.getItem(NOTIFICATION_STYLE_KEY);
  const style: NotificationDesignStyle = rawStyle === "compact" ? "compact" : "detailed";
  const rawAccent = localStorage.getItem(NOTIFICATION_ACCENT_KEY);
  const accent: NotificationAccentTheme =
    rawAccent === "urgent" || rawAccent === "minimal" ? rawAccent : "zeny";
  const rawHide = localStorage.getItem(NOTIFICATION_AUTO_HIDE_KEY);
  const autoHide: NotificationAutoHideOption =
    rawHide === "0" || rawHide === "10" || rawHide === "15" || rawHide === "30" ? rawHide : "smart";
  return { style, accent, autoHide };
}

export function resolveAutoHideSeconds(
  mode: NotificationMode,
  option: NotificationAutoHideOption,
): number {
  if (option === "smart") {
    return mode === "priority_digest" ? 0 : 15;
  }
  return Number(option) || 0;
}

export function selectNewNotificationEmails(
  emails: NotificationEmail[],
  knownIds: Set<string>,
  firstCheck: boolean,
  now = Date.now(),
  intervalHours = getNotificationIntervalHours(),
): NotificationEmail[] {
  const firstCheckCutoff = now - intervalHours * 60 * 60 * 1000;
  return emails
    .filter((email) => {
      if (!email.id || knownIds.has(email.id)) return false;
      if (!firstCheck) return true;
      const receivedAt = Date.parse(email.internal_date);
      return Number.isFinite(receivedAt) && receivedAt >= firstCheckCutoff;
    })
    .sort((left, right) => Date.parse(left.internal_date) - Date.parse(right.internal_date));
}

function cleanToastText(value: string, limit: number): string {
  const normalized = value.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim();
  return normalized.length > limit ? `${normalized.slice(0, limit - 1).trimEnd()}…` : normalized;
}

export function cleanPlainExplanationText(raw: string): string {
  let cleaned = raw
    .replace(/[\u0000-\u001f\u007f]/g, " ")
    .replace(/https?:\/\/\S+/gi, " ")
    .replace(
      /\b(?:view (?:web|online) version|view this email in your browser|unfortunately,?\s*your email client cannot display html[^.]*\.?|to view this email,?\s*please click[^.]*\.?|unsubscribe(?:\s+here)?|manage preferences|privacy policy)\b/gi,
      " ",
    )
    .replace(/^\s*(?:[-*•]+|\d+[.)])\s*/gm, " ")
    .replace(/\s+/g, " ")
    .trim();
  cleaned = cleaned.replace(/^[:;,.\-–—\s]+/, "").trim();
  return cleaned;
}

export function buildSimpleEmailExplanation(
  email: NotificationEmail,
  style: NotificationDesignStyle = "detailed",
): string {
  const maxLen = style === "compact" ? 96 : 175;
  const sender = cleanToastText(email.from_name || email.from_address || "this sender", 40);

  const summaryRaw = (email.ai_summary || "")
    .split(/\r?\n/)
    .map((line) => cleanPlainExplanationText(line))
    .filter((line) => line.length > 3)
    .join("; ");
  if (summaryRaw) {
    const normalized = /[.!?]$/.test(summaryRaw) ? summaryRaw : `${summaryRaw}.`;
    return cleanToastText(normalized, maxLen);
  }

  const intent = cleanPlainExplanationText(email.ai_intent || "");
  const snippet = cleanPlainExplanationText(email.snippet || "");
  const combined =
    intent && snippet && !snippet.toLowerCase().includes(intent.toLowerCase())
      ? `${intent} — ${snippet}`
      : intent || snippet;

  if (combined && combined.length >= 8) {
    const normalized = /[.!?]$/.test(combined) ? combined : `${combined}.`;
    return cleanToastText(normalized, maxLen);
  }

  if (email.needs_reply_soon) {
    return `Needs your reply — open this message from ${sender}.`;
  }
  if (email.is_urgent || email.ai_priority === "critical") {
    return `Marked urgent — review this message from ${sender}.`;
  }
  return `New message from ${sender}. Open Zeny to read details.`;
}

function readStoredIds(key: string): string[] {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(key) || "[]");
    return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === "string") : [];
  } catch {
    return [];
  }
}

export function isPriorityEmail(email: NotificationEmail): boolean {
  return Boolean(
    email.is_urgent ||
    email.ai_priority === "critical" ||
    email.ai_priority === "high" ||
    email.needs_reply_soon ||
    email.is_action_required
  );
}

function getEmailSeverity(email: NotificationEmail): NotificationItemSeverity {
  if (email.is_urgent || email.ai_priority === "critical") return "urgent";
  if (email.needs_reply_soon) return "needs_reply";
  if (email.ai_priority === "high" || email.is_action_required) return "important";
  return "normal";
}

function resolveCurrentTheme(): "light" | "dark" {
  try {
    if (document.documentElement.classList.contains("dark")) return "dark";
    if (localStorage.getItem("zeny_theme") === "dark") return "dark";
  } catch {
    // Fallback to light in non-DOM test environments
  }
  return "light";
}

export function buildNotificationCardPayload(
  emails: NotificationEmail[],
  options: {
    mode: NotificationMode;
    intervalHours?: number;
    showPreview?: boolean;
    style?: NotificationDesignStyle;
    accent?: NotificationAccentTheme;
    autoHide?: NotificationAutoHideOption;
    theme?: "light" | "dark";
  },
): NotificationCardPayload | null {
  if (emails.length === 0) return null;

  const settings = getNotificationDesignSettings();
  const style = options.style ?? settings.style;
  const accent = options.accent ?? settings.accent;
  const autoHideOption = options.autoHide ?? settings.autoHide;
  const showPreview = options.showPreview ?? localStorage.getItem(EMAIL_ALERTS_PREVIEW_KEY) === "true";
  const intervalHours = options.intervalHours ?? getNotificationIntervalHours();

  const severityRank: Record<NotificationItemSeverity, number> = {
    urgent: 0,
    needs_reply: 1,
    important: 2,
    normal: 3,
  };
  const sorted = [...emails].sort((left, right) => {
    const sevDiff = severityRank[getEmailSeverity(left)] - severityRank[getEmailSeverity(right)];
    if (sevDiff !== 0) return sevDiff;
    return Date.parse(right.internal_date) - Date.parse(left.internal_date);
  });

  const urgentCount = sorted.filter((e) => getEmailSeverity(e) === "urgent").length;
  const importantCount = sorted.filter((e) => {
    const sev = getEmailSeverity(e);
    return sev === "important" || sev === "needs_reply";
  }).length;
  const actionRequiredCount = sorted.filter((e) => Boolean(e.is_action_required || e.needs_reply_soon)).length;
  const regularCount = Math.max(0, sorted.length - urgentCount - importantCount);

  let title = `${sorted.length} new email${sorted.length === 1 ? "" : "s"}`;
  let subtitle = `${urgentCount} urgent · ${importantCount} important · Summary ready`;
  if (options.mode === "priority_digest") {
    title = `${sorted.length} priority email${sorted.length === 1 ? "" : "s"}`;
    subtitle = `Checked every ${intervalHours} hour${intervalHours === 1 ? "" : "s"} · ${urgentCount} urgent, ${importantCount} important`;
  } else if (options.mode === "preview") {
    title = `${sorted.length} email alert preview`;
    subtitle = "Custom Zeny card · Live design preview";
  }

  const items: NotificationCardItem[] = sorted.slice(0, MAX_CARD_ITEMS).map((email) => {
    const explanation = buildSimpleEmailExplanation(email, style);
    const cleanedSnippet = email.snippet ? cleanPlainExplanationText(email.snippet) : "";
    const includeExcerpt =
      showPreview &&
      cleanedSnippet.length > 0 &&
      !explanation.toLowerCase().includes(cleanedSnippet.slice(0, 32).toLowerCase());
    return {
      id: email.id,
      accountId: email.gmail_account_id,
      sender: cleanToastText(email.from_name || email.from_address || "Unknown sender", 48),
      subject: cleanToastText(email.subject || "(No subject)", 88),
      severity: getEmailSeverity(email),
      explanation,
      receivedAt: email.internal_date,
      excerpt: includeExcerpt ? cleanToastText(cleanedSnippet, 110) : undefined,
    };
  });

  return {
    mode: options.mode,
    title,
    subtitle,
    generatedAt: new Date().toISOString(),
    counts: {
      total: sorted.length,
      urgent: urgentCount,
      important: importantCount,
      actionRequired: actionRequiredCount,
      regular: regularCount,
    },
    items,
    design: {
      style,
      accent,
      autoHideSeconds: resolveAutoHideSeconds(options.mode, autoHideOption),
      theme: options.theme ?? resolveCurrentTheme(),
    },
  };
}

export function formatPriorityEmailToast(email: NotificationEmail): { title: string; body: string } {
  const urgent = email.is_urgent || email.ai_priority === "critical";
  const sender = cleanToastText(email.from_name || email.from_address || "Unknown sender", 56);
  const subject = cleanToastText(email.subject || "(No subject)", 72);
  const aiSummary = email.ai_summary?.trim() || email.ai_intent?.trim();
  const preview = email.snippet?.trim();
  const explanation = aiSummary
    ? `Summary: ${cleanToastText(aiSummary.replace(/\s+/g, " "), 150)}`
    : preview
      ? `Email preview: ${cleanToastText(preview, 130)}`
      : "Open Zeny to read this message.";
  const excerpt = localStorage.getItem(EMAIL_ALERTS_PREVIEW_KEY) === "true" && preview
    ? `\nExcerpt: ${cleanToastText(preview, 70)}`
    : "";
  return {
    title: `${urgent ? "Urgent" : "Important"} email · ${sender}`,
    body: `${subject}\n${explanation}${excerpt}`,
  };
}

export function formatEmailSummaryToast(
  emails: NotificationEmail[],
  showPreview: boolean,
  includeRegularDetails = false,
): { title: string; body: string } | null {
  if (emails.length === 0) return null;

  const newestFirst = (left: NotificationEmail, right: NotificationEmail) =>
    Date.parse(right.internal_date) - Date.parse(left.internal_date);
  const urgentEmails = emails
    .filter((email) => email.is_urgent || email.ai_priority === "critical")
    .sort(newestFirst);
  const importantEmails = emails.filter(
    (email) =>
      !email.is_urgent &&
      email.ai_priority !== "critical" &&
      (email.ai_priority === "high" || email.needs_reply_soon || email.is_action_required),
  ).sort(newestFirst);
  const regularEmails = emails
    .filter((email) => !isPriorityEmail(email))
    .sort(newestFirst);
  const priorityCount = urgentEmails.length + importantEmails.length;
  const highlights = [
    ...urgentEmails.slice(0, MAX_PRIORITY_DETAILS_PER_LEVEL),
    ...importantEmails.slice(0, MAX_PRIORITY_DETAILS_PER_LEVEL),
  ];
  const messageLine = (email: NotificationEmail, label: string): string => {
    const sender = cleanToastText(email.from_name || email.from_address || "Unknown sender", 32);
    const subject = cleanToastText(email.subject || "(No subject)", 48);
    let joinedSummary: string;
    if (email.ai_summary) {
      const summaryParts = email.ai_summary
        .split(/\r?\n/)
        .map((line) => line.replace(/^\s*(?:[-*•]|\d+[.)])\s*/, "").replace(/[.;,\s]+$/, "").trim())
        .filter(Boolean);
      joinedSummary = summaryParts.join("; ");
    } else {
      joinedSummary = cleanToastText(email.ai_intent || email.snippet || "Open Zeny to read this message.", 140);
    }
    const summary = joinedSummary && !/[.!?]$/.test(joinedSummary) ? `${joinedSummary}.` : joinedSummary;
    const content = cleanToastText(summary, 140);
    const preview = showPreview && email.snippet
      ? ` · Excerpt: ${cleanToastText(email.snippet, 48)}`
      : "";
    return `${label} · ${sender} — ${subject}: ${content}${preview}`;
  };
  const title = `${emails.length} new email${emails.length === 1 ? "" : "s"}`;
  const lines = [
    `${urgentEmails.length} urgent · ${importantEmails.length} important`,
    ...highlights.map((email) => messageLine(
      email,
      email.is_urgent || email.ai_priority === "critical" ? "URGENT" : "IMPORTANT",
    )),
    ...(includeRegularDetails
      ? regularEmails.slice(0, MAX_REGULAR_DETAILS).map((email) => messageLine(email, "NEW"))
      : []),
  ];
  const remainingUrgent = Math.max(0, urgentEmails.length - MAX_PRIORITY_DETAILS_PER_LEVEL);
  const remainingImportant = Math.max(0, importantEmails.length - MAX_PRIORITY_DETAILS_PER_LEVEL);
  if (remainingUrgent + remainingImportant > 0) {
    lines.push(`+${remainingUrgent + remainingImportant} more flagged · Open Zeny for details`);
  }
  if (includeRegularDetails && regularEmails.length > MAX_REGULAR_DETAILS) {
    lines.push(`+${regularEmails.length - MAX_REGULAR_DETAILS} other new emails · Open Zeny for details`);
  }
  if (priorityCount === 0) lines.push("No urgent or important messages flagged.");

  const body = lines.join("\n");
  return { title, body: body.length > 3200 ? `${body.slice(0, 3199).trimEnd()}…` : body };
}

async function deliverNotificationCard(
  payload: NotificationCardPayload,
  fallbackEmails: NotificationEmail[],
): Promise<boolean> {
  if (isTauriEnvironment()) {
    try {
      await invoke("show_email_notification_card", { payload });
      return true;
    } catch {
      // Fallback cleanly to OS toast if custom window fails for any reason.
    }
  }
  const permissionGranted = await isPermissionGranted().catch(() => false);
  if (!permissionGranted) return false;
  const fallbackToast = formatEmailSummaryToast(
    fallbackEmails,
    localStorage.getItem(EMAIL_ALERTS_PREVIEW_KEY) === "true",
    true,
  );
  if (!fallbackToast) return false;
  await sendNotification(fallbackToast);
  return true;
}

async function buildPreviewNotificationPayload(): Promise<NotificationCardPayload | null> {
  let sourceEmails: NotificationEmail[] = [];
  try {
    const mailbox = await secureFetch<NotificationEmail[]>("/emails/unified?limit=8&offset=0");
    if (mailbox.ok && Array.isArray(mailbox.data) && mailbox.data.length > 0) {
      sourceEmails = mailbox.data.slice(0, 5);
    }
  } catch {
    // Fall back to sample preview emails if mailbox is unavailable or empty.
  }

  if (sourceEmails.length === 0) {
    const nowIso = new Date().toISOString();
    sourceEmails = [
      {
        id: "preview-urgent",
        from_name: "University Placement Cell",
        from_address: "placements@example.edu",
        subject: "Action Required: Confirm Interview Slot Today",
        snippet: "Please confirm your interview slot before 5:00 PM today.",
        ai_summary: "Confirm your placement interview time slot before 5:00 PM today.",
        internal_date: nowIso,
        is_urgent: true,
        ai_priority: "critical",
        needs_reply_soon: true,
      },
      {
        id: "preview-important",
        from_name: "AWS Billing",
        from_address: "billing@aws.example.com",
        subject: "Upgrade your account by Dec 3",
        snippet: "Free tier expiration notice. Review your billing settings.",
        ai_summary: "Review your account plan before the deadline to avoid suspension.",
        internal_date: nowIso,
        ai_priority: "high",
        is_action_required: true,
      },
      {
        id: "preview-regular",
        from_name: "GitHub",
        from_address: "noreply@github.com",
        subject: "New security alert summary",
        snippet: "Weekly digest of repository activity and dependency updates.",
        internal_date: nowIso,
        ai_priority: "normal",
      },
    ];
  }

  return buildNotificationCardPayload(sourceEmails, { mode: "preview" });
}

export async function refreshOpenNotificationPreview(): Promise<void> {
  if (!isTauriEnvironment()) return;
  const payload = await buildPreviewNotificationPayload();
  if (!payload) return;
  try {
    await invoke("refresh_email_notification_card_if_open", { payload });
  } catch {
    // Ignore when notification window is closed or unavailable.
  }
}

export async function sendTestCustomNotification(): Promise<boolean> {
  const payload = await buildPreviewNotificationPayload();
  if (!payload) return false;
  const fallbackEmails: NotificationEmail[] = payload.items.map((item) => ({
    id: item.id,
    from_name: item.sender,
    from_address: "",
    subject: item.subject,
    snippet: item.explanation,
    internal_date: item.receivedAt,
    is_urgent: item.severity === "urgent",
    needs_reply_soon: item.severity === "needs_reply",
    is_action_required: item.severity === "important",
  }));
  return deliverNotificationCard(payload, fallbackEmails);
}

export async function checkForNewEmailNotifications(
  options: { forceSummary?: boolean; startupTrigger?: boolean } = {},
): Promise<boolean> {
  if (!isTauriEnvironment()) return true;

  const sync = await secureFetch<{ results: Array<{ status: string }> }>("/accounts/notifications_sync", {
    method: "POST",
  });
  const syncResults = sync.data?.results || [];
  if (!sync.ok) return false;
  const hasSyncedAccount = syncResults.some((result) => result.status === "synced");
  const partialFailure = syncResults.some((result) => result.status === "error");
  if (partialFailure && !hasSyncedAccount) return false;
  if (!hasSyncedAccount) {
    localStorage.setItem("zeny_email_alerts_last_check", String(Date.now()));
    return !partialFailure;
  }

  const alertsEnabled = localStorage.getItem(EMAIL_ALERTS_ENABLED_KEY) === "true";
  const startupSummaryEnabled = localStorage.getItem(EMAIL_STARTUP_SUMMARY_ENABLED_KEY) !== "false";
  const priorityAlertsEnabled = localStorage.getItem(EMAIL_PRIORITY_ALERTS_ENABLED_KEY) !== "false";
  if (!alertsEnabled || syncResults.length === 0) {
    localStorage.setItem("zeny_email_alerts_last_check", String(Date.now()));
    return !partialFailure;
  }

  const mailbox = await secureFetch<NotificationEmail[]>("/emails/unified?limit=500&offset=0");
  if (!mailbox.ok || !Array.isArray(mailbox.data)) return false;

  const priorIds = readStoredIds(NOTIFIED_EMAIL_IDS_KEY);
  const priorPriorityIds = readStoredIds(PRIORITY_NOTIFIED_EMAIL_IDS_KEY);
  const knownIds = new Set(priorIds);
  const firstCheck = localStorage.getItem(NOTIFIED_EMAIL_IDS_KEY) === null;
  const intervalMs = getNotificationIntervalHours() * 60 * 60 * 1000;
  const cutoff = Date.now() - intervalMs;
  const candidates = selectNewNotificationEmails(mailbox.data, knownIds, firstCheck);

  const unreadCandidates =
    options.startupTrigger && candidates.length === 0
      ? mailbox.data.filter((e) => e.is_unread && !knownIds.has(e.id))
      : candidates;

  const lastSummarySent = Number(localStorage.getItem(LAST_SUMMARY_SENT_KEY) || 0);
  const lastPrioritySent = Number(localStorage.getItem(LAST_PRIORITY_DIGEST_KEY) || 0);
  const summaryDue = Boolean(
    (options.startupTrigger || options.forceSummary) && startupSummaryEnabled && unreadCandidates.length > 0,
  );
  const priorityDue = Boolean(
    !summaryDue &&
      priorityAlertsEnabled &&
      (!lastPrioritySent || Date.now() - lastPrioritySent >= intervalMs),
  );

  let deliveredSummaryIds: string[] = [];
  let deliveredPriorityIds: string[] = [];

  if (summaryDue) {
    const payload = buildNotificationCardPayload(unreadCandidates, {
      mode: "startup_summary",
    });
    if (payload) {
      const sent = await deliverNotificationCard(payload, unreadCandidates);
      if (!sent) return false;
      deliveredSummaryIds = unreadCandidates.map((e) => e.id);
      deliveredPriorityIds = unreadCandidates.filter(isPriorityEmail).map((e) => e.id);
      localStorage.setItem(LAST_SUMMARY_SENT_KEY, String(Date.now()));
      if (!lastPrioritySent) {
        localStorage.setItem(LAST_PRIORITY_DIGEST_KEY, String(Date.now()));
      }
    }
  } else if (priorityDue) {
    const recentWindowPriority = mailbox.data.filter((email) => {
      if (!email.id || priorPriorityIds.includes(email.id) || !isPriorityEmail(email)) return false;
      const receivedAt = Date.parse(email.internal_date);
      return Number.isFinite(receivedAt) && receivedAt >= cutoff;
    });
    const priorityCandidates =
      candidates.filter((e) => isPriorityEmail(e) && !priorPriorityIds.includes(e.id)).length > 0
        ? candidates.filter((e) => isPriorityEmail(e) && !priorPriorityIds.includes(e.id))
        : recentWindowPriority;

    if (priorityCandidates.length > 0) {
      const payload = buildNotificationCardPayload(priorityCandidates, {
        mode: "priority_digest",
      });
      if (payload) {
        const sent = await deliverNotificationCard(payload, priorityCandidates);
        if (!sent) return false;
        deliveredPriorityIds = priorityCandidates.map((e) => e.id);
      }
    }
    localStorage.setItem(LAST_PRIORITY_DIGEST_KEY, String(Date.now()));
  }

  const baselineIds = firstCheck
    ? mailbox.data
        .filter((email) => {
          if (!email.id) return false;
          const receivedAt = Date.parse(email.internal_date);
          return !Number.isFinite(receivedAt) || receivedAt < cutoff;
        })
        .map((email) => email.id)
    : [];

  if (deliveredPriorityIds.length > 0) {
    localStorage.setItem(
      PRIORITY_NOTIFIED_EMAIL_IDS_KEY,
      JSON.stringify([...new Set([...priorPriorityIds, ...deliveredPriorityIds])].slice(-MAX_TRACKED_EMAIL_IDS)),
    );
  }
  localStorage.setItem(
    NOTIFIED_EMAIL_IDS_KEY,
    JSON.stringify([
      ...new Set([
        ...priorIds,
        ...baselineIds,
        ...deliveredSummaryIds,
      ]),
    ].slice(-MAX_TRACKED_EMAIL_IDS)),
  );
  if (options.forceSummary && !lastSummarySent) {
    localStorage.setItem(LAST_SUMMARY_SENT_KEY, String(Date.now()));
  }
  localStorage.setItem("zeny_email_alerts_last_check", String(Date.now()));
  return !partialFailure;
}
