import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { secureFetchMock } = vi.hoisted(() => ({ secureFetchMock: vi.fn() }));
vi.mock("../../services/apiClient", () => ({ secureFetch: secureFetchMock }));

import { ComposeModal } from "./ComposeModal";
import { AccountItem } from "../../types";

const mockAccounts: AccountItem[] = [
  {
    id: "acc-1",
    email_address: "user@example.com",
    status: "active",
    color: "#0B57D0",
    granted_scopes: ["https://www.googleapis.com/auth/gmail.send"],
  },
  {
    id: "acc-2",
    email_address: "work@example.com",
    status: "active",
    color: "#137333",
  },
];

describe("ComposeModal", () => {
  beforeEach(() => secureFetchMock.mockReset());

  it("renders when open and displays recipient and subject fields", () => {
    render(
      <ComposeModal
        isOpen={true}
        onClose={vi.fn()}
        accounts={mockAccounts}
        initialTo="client@example.com"
        initialSubject="Follow-up Meeting"
        initialBody="Hello, checking in on the project."
      />
    );

    expect(screen.getByDisplayValue("client@example.com")).toBeTruthy();
    expect(screen.getByDisplayValue("Follow-up Meeting")).toBeTruthy();
    expect(screen.getByDisplayValue("Hello, checking in on the project.")).toBeTruthy();
  });

  it("does not render when isOpen is false", () => {
    const { container } = render(
      <ComposeModal
        isOpen={false}
        onClose={vi.fn()}
        accounts={mockAccounts}
      />
    );
    expect(container.firstChild).toBeNull();
  });

  it("stages, confirms, and sends the exact reviewed message", async () => {
    secureFetchMock
      .mockResolvedValueOnce({ ok: true, status: 201, data: { id: "approval-1" } })
      .mockResolvedValueOnce({ ok: true, status: 200, data: { id: "approval-1" } })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        data: { status: "sent", gmail_message_id: "gmail-message-1", recipient: "test@example.com" },
      });
    render(
      <ComposeModal
        isOpen={true}
        onClose={vi.fn()}
        accounts={mockAccounts}
        initialTo="test@example.com"
        initialSubject="Test"
        initialBody="Body message"
      />
    );

    const sendBtn = screen.getByRole("button", { name: /Send Email/i });
    fireEvent.click(sendBtn);

    // Confirmation barrier must appear
    expect(await screen.findByText("Review and send the exact message below.")).toBeTruthy();
    expect(secureFetchMock).toHaveBeenNthCalledWith(
      1,
      "/compose/send/approval",
      expect.objectContaining({ method: "POST" })
    );
    fireEvent.click(screen.getByRole("button", { name: /Confirm & Send/i }));

    await waitFor(() => expect(secureFetchMock).toHaveBeenCalledTimes(3));
    expect(secureFetchMock).toHaveBeenNthCalledWith(
      2,
      "/compose/send/approval/approval-1/confirm",
      expect.objectContaining({ method: "POST" })
    );
    expect(secureFetchMock).toHaveBeenNthCalledWith(
      3,
      "/compose/send",
      expect.objectContaining({ method: "POST" })
    );
  });

  it("shows an error when attempting to send without a recipient", () => {
    render(
      <ComposeModal
        isOpen={true}
        onClose={vi.fn()}
        accounts={mockAccounts}
        initialTo=""
        initialSubject="Test"
        initialBody="Body message"
      />
    );

    const sendBtn = screen.getByRole("button", { name: /Send Email/i });
    fireEvent.click(sendBtn);

    expect(screen.getByText("Please specify at least one recipient in the 'To' field.")).toBeTruthy();
  });
});

