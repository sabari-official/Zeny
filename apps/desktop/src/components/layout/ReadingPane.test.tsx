import { render, screen, fireEvent } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { EmailItem } from "../../types";
import { ReadingPane } from "./ReadingPane";

const email: EmailItem = {
  id: "email-1",
  account_id: "account-1",
  account_email: "me@example.com",
  account_color: "#0B57D0",
  thread_id: "thread-1",
  from_name: "Sender",
  from_address: "sender@example.com",
  subject: "Project update",
  snippet: "Status update",
  internal_date: "2026-11-09T10:00:00Z",
  is_unread: true,
  is_starred: false,
  provider_labels: ["INBOX"],
  body_text: "Message body",
  recipients: [{ type: "to", name: "Recipient", address: "recipient@example.com" }],
  attachments: [{ id: "attachment-1", filename: "report.pdf", mime_type: "application/pdf", size_bytes: 1024 }],
  summary: "Key update on Q4 milestones and delivery dates.",
  suggested_replies: ["Sounds good, thank you!", "I'll review shortly."],
  classification: {
    category: "development_and_projects",
    category_label: "Development & Projects",
    subcategory: "github_and_reviews",
    subcategory_label: "GitHub & Code Reviews",
    intent: "Project roadmap milestone review",
    priority: "high",
    action_status: "action_required",
    is_urgent: false,
    needs_reply_soon: true,
    is_action_required: true,
    is_spam_or_suspicious: false,
    confidence: 0.95,
  },
};

describe("ReadingPane", () => {
  it("renders recipient and attachment metadata", () => {
    render(<ReadingPane email={email} />);

    expect(screen.getByText("Recipient <recipient@example.com>")).toBeTruthy();
    expect(screen.getByText("report.pdf")).toBeTruthy();
    expect(screen.getByText(/application\/pdf/).textContent).toContain("1,024 bytes");
    expect(screen.getByText("Attachment content is not downloaded or opened by this app.")).toBeTruthy();
  });

  it("renders AI executive summary and suggested replies", () => {
    const handleReply = vi.fn();
    render(<ReadingPane email={email} onReplyWithDraft={handleReply} />);

    expect(screen.getByText("Executive Summary")).toBeTruthy();
    expect(screen.getByText("Key update on Q4 milestones and delivery dates.")).toBeTruthy();

    const replyChip = screen.getByText("Sounds good, thank you!");
    expect(replyChip).toBeTruthy();
    fireEvent.click(replyChip);
    expect(handleReply).toHaveBeenCalledWith(email, "Sounds good, thank you!");
  });

  it("fires action callbacks when user clicks star, read, archive, and trash", () => {
    const handleStar = vi.fn();
    const handleRead = vi.fn();
    const handleArchive = vi.fn();
    const handleTrash = vi.fn();

    render(
      <ReadingPane
        email={email}
        onToggleStar={handleStar}
        onToggleRead={handleRead}
        onArchive={handleArchive}
        onTrash={handleTrash}
      />
    );

    const starBtn = screen.getByTitle("Add Star");
    fireEvent.click(starBtn);
    expect(handleStar).toHaveBeenCalledWith(email);

    const readBtn = screen.getByTitle("Mark as Read");
    fireEvent.click(readBtn);
    expect(handleRead).toHaveBeenCalledWith(email);

    const archiveBtn = screen.getByTitle("Archive (remove from Inbox)");
    fireEvent.click(archiveBtn);
    expect(handleArchive).toHaveBeenCalledWith(email);

    const trashBtn = screen.getByTitle("Move to Trash");
    fireEvent.click(trashBtn);
    expect(handleTrash).toHaveBeenCalledWith(email);
  });
});
