import { useEffect } from "react";
import {
  checkForNewEmailNotifications,
  getNotificationIntervalHours,
} from "./emailNotifications";
import { isTauriEnvironment } from "./desktopService";

const SETTINGS_UPDATED_EVENT = "zeny-email-alert-settings-updated";
const POLL_TICK_MS = 60_000;
const RETRY_DELAY_MS = 60_000;
const SYNC_CHECK_MS = 15 * 60 * 1000;

export const EmailNotificationRunner: React.FC = () => {
  useEffect(() => {
    if (!isTauriEnvironment()) return;

    let busy = false;
    let startupHandled = false;

    const runCheck = async (isStartup = false) => {
      if (busy) return;
      busy = true;
      localStorage.setItem("zeny_email_alerts_last_attempt", String(Date.now()));
      try {
        const succeeded = await checkForNewEmailNotifications({
          forceSummary: isStartup,
          startupTrigger: isStartup,
        });
        if (succeeded && isStartup) {
          startupHandled = true;
        }
        localStorage.setItem("zeny_email_alerts_retry", succeeded ? "false" : "true");
      } catch {
        localStorage.setItem("zeny_email_alerts_retry", "true");
      } finally {
        busy = false;
      }
    };

    const startupTimer = window.setTimeout(() => {
      void runCheck(true);
    }, 6_000);

    const timer = window.setInterval(() => {
      const lastAttempt = Number(localStorage.getItem("zeny_email_alerts_last_attempt") || 0);
      const retrying = localStorage.getItem("zeny_email_alerts_retry") === "true";
      const intervalMs = Math.min(SYNC_CHECK_MS, getNotificationIntervalHours() * 60 * 60 * 1000);
      const dueWait = retrying ? RETRY_DELAY_MS : intervalMs;
      if (!lastAttempt || Date.now() - lastAttempt >= dueWait) {
        void runCheck(!startupHandled);
      }
    }, POLL_TICK_MS);

    const onSettingsChanged = () => {
      void runCheck(false);
    };
    window.addEventListener(SETTINGS_UPDATED_EVENT, onSettingsChanged);

    return () => {
      window.clearTimeout(startupTimer);
      window.clearInterval(timer);
      window.removeEventListener(SETTINGS_UPDATED_EVENT, onSettingsChanged);
    };
  }, []);

  return null;
};
