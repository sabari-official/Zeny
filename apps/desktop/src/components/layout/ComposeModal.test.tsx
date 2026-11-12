import { render, screen, fireEvent } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ComposeModal } from "./ComposeModal";
import { AccountItem } from "../../types";

const mockAccounts: AccountItem[] = [
  {
    id: "acc-1",
    email_address: "user@example.com",
    status: "active",
    color: "#0B57D0",
  },
  {
    id: "acc-2",
    email_address: "work@example.com",
    status: "active",
    color: "#137333",
  },
];

describe("ComposeModal", () => {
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

  it("requires explicit user confirmation before sending", () => {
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
    expect(screen.getByText("Send to test@example.com?")).toBeTruthy();
    expect(screen.getByRole("button", { name: /Confirm & Send/i })).toBeTruthy();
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

