import { describe, expect, it } from "vitest";
import {
  buildNotificationCardPayload,
  buildSimpleEmailExplanation,
  formatEmailSummaryToast,
  getNotificationIntervalHours,
  EMAIL_ALERTS_INTERVAL_KEY,
  selectNewNotificationEmails,
  type NotificationEmail,
} from "./emailNotifications";

const email = (id: string, receivedAt: string, overrides: Partial<NotificationEmail> = {}): NotificationEmail => ({
  id,
  from_name: "Avery Example",
  from_address: "avery@example.com",
  subject: "Project update",
  snippet: "The revised schedule is attached.",
  internal_date: receivedAt,
  ...overrides,
});

describe("email notification content", () => {
  it("sends one grouped summary and highlights urgent and important messages", () => {
    const summary = formatEmailSummaryToast(
      [
        email("1", "2026-11-28T10:00:00Z"),
        email("2", "2026-11-28T10:05:00Z", {
          from_name: "Morgan",
          subject: "Please review today",
          ai_summary: "- Review the revised schedule.\n- Send feedback by Friday.",
          ai_priority: "high",
          is_action_required: true,
        }),
        email("3", "2026-11-28T10:10:00Z", {
          from_name: "Casey",
          subject: "Deadline today",
          ai_summary: "- Contract expires Friday.\n- Sign by noon to keep coverage.",
          is_urgent: true,
          ai_priority: "critical",
        }),
      ],
      true,
    );

    expect(summary).toEqual({
      title: "3 new emails",
      body: "1 urgent · 1 important\nURGENT · Casey — Deadline today: Contract expires Friday; Sign by noon to keep coverage. · Excerpt: The revised schedule is attached.\nIMPORTANT · Morgan — Please review today: Review the revised schedule; Send feedback by Friday. · Excerpt: The revised schedule is attached.",
    });
  });

  it("omits the preview when the privacy setting is off", () => {
    expect(formatEmailSummaryToast([
      email("1", "2026-11-28T10:00:00Z", { is_urgent: true }),
    ], false)).toEqual({
      title: "1 new email",
      body: "1 urgent · 0 important\nURGENT · Avery Example — Project update: The revised schedule is attached.",
    });
  });

  it("limits the first check to recent messages and suppresses known IDs", () => {
    const now = Date.parse("2026-11-28T12:00:00Z");
    const messages = [
      email("old", "2026-11-27T08:00:00Z"),
      email("known", "2026-11-28T11:00:00Z"),
      email("new", "2026-11-28T11:30:00Z"),
    ];

    expect(selectNewNotificationEmails(messages, new Set(["known"]), true, now, 2).map((item) => item.id)).toEqual([
      "new",
    ]);
    expect(selectNewNotificationEmails(messages, new Set(["known"]), false, now, 2).map((item) => item.id)).toEqual([
      "old",
      "new",
    ]);
  });

  it("strips line breaks from untrusted notification content", () => {
    const formatted = formatEmailSummaryToast(
      [email("1", "2026-11-28T10:00:00Z", {
        from_name: "Avery\nInjected",
        snippet: "First\nSecond",
        is_urgent: true,
      })],
      true,
    );
    expect(formatted?.body).toContain("URGENT · Avery Injected — Project update: First Second. · Excerpt: First Second");
  });

  it("does not send a summary when there are no new messages", () => {
    expect(formatEmailSummaryToast([], true)).toBeNull();
  });

  it("strips newsletter boilerplate into simple explanations for notification cards", () => {
    const explanation = buildSimpleEmailExplanation(
      email("clean-1", "2026-12-03T10:00:00Z", {
        from_name: "Adobe Special Offers",
        subject: "Black Friday offer",
        snippet:
          "View web version: Unfortunately, your email client cannot display HTML. Save 40% on Creative Cloud before Friday https://track.example.com/abc",
      }),
      "detailed",
    );

    expect(explanation).not.toContain("View web version");
    expect(explanation).not.toContain("https://");
    expect(explanation).toContain("Save 40% on Creative Cloud before Friday");
  });

  it("builds structured custom notification payloads for startup summary and priority checks", () => {
    const messages = [
      email("regular", "2026-12-03T08:00:00Z"),
      email("important", "2026-12-03T09:00:00Z", {
        from_name: "Morgan",
        subject: "Needs action",
        ai_priority: "high",
        is_action_required: true,
      }),
      email("urgent", "2026-12-03T09:30:00Z", {
        from_name: "Casey",
        subject: "Urgent deadline",
        is_urgent: true,
        ai_priority: "critical",
      }),
    ];

    const startup = buildNotificationCardPayload(messages, {
      mode: "startup_summary",
      autoHide: "smart",
      style: "detailed",
      accent: "zeny",
      theme: "dark",
    });
    expect(startup?.title).toBe("3 new emails");
    expect(startup?.counts).toEqual({
      total: 3,
      urgent: 1,
      important: 1,
      actionRequired: 1,
      regular: 1,
    });
    expect(startup?.items.map((item) => item.id)).toEqual(["urgent", "important", "regular"]);
    expect(startup?.design.autoHideSeconds).toBe(15);

    const priority = buildNotificationCardPayload(messages.slice(1), {
      mode: "priority_digest",
      intervalHours: 3,
      autoHide: "smart",
      theme: "dark",
    });
    expect(priority?.title).toBe("2 priority emails");
    expect(priority?.subtitle).toContain("Every 3 hours".replace("E", "e"));
    expect(priority?.design.autoHideSeconds).toBe(0);
  });

  it("supports custom decimal or integer check intervals", () => {
    localStorage.setItem(EMAIL_ALERTS_INTERVAL_KEY, "3.5");
    expect(getNotificationIntervalHours()).toBe(3.5);
    localStorage.removeItem(EMAIL_ALERTS_INTERVAL_KEY);
  });
});
