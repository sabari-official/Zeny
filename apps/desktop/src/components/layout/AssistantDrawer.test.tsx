import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AssistantDrawer } from "./AssistantDrawer";
import { secureFetch } from "../../services/apiClient";

vi.mock("../../services/apiClient", () => ({
  secureFetch: vi.fn(),
}));

describe("AssistantDrawer source navigation", () => {
  beforeEach(() => {
    vi.mocked(secureFetch).mockReset();
  });

  it("opens the account-scoped source selected by the user", async () => {
    const onOpenSource = vi.fn();
    vi.mocked(secureFetch).mockResolvedValue({
      ok: true,
      status: 200,
      data: {
        answer: "The delivery is due Friday.",
        sources: [
          {
            email_id: "email-123",
            thread_id: "thread-123",
            account_id: "account-456",
            subject: "Delivery schedule",
            excerpt: "Please deliver by Friday.",
          },
        ],
        model_identifier: "local-model",
        uncertainty_flag: true,
      },
    });

    render(
      <AssistantDrawer
        isOpen
        onClose={vi.fn()}
        selectedEmail={null}
        accountIds={["account-456"]}
        privacyMode="local_only"
        onOpenSource={onOpenSource}
      />
    );

    fireEvent.change(screen.getByRole("textbox", { name: "Ask the email assistant" }), {
      target: { value: "When is the delivery due?" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Send query" }));

    fireEvent.click(await screen.findByRole("button", { name: "Open email: Delivery schedule" }));
    expect(onOpenSource).toHaveBeenCalledWith({
      account_id: "account-456",
      email_id: "email-123",
    });
  });

  it("allows switching inference engine between Local and Cloud", () => {
    const onPrivacyModeChange = vi.fn();
    render(
      <AssistantDrawer
        isOpen
        onClose={vi.fn()}
        selectedEmail={null}
        accountIds={["account-456"]}
        privacyMode="local_only"
        onPrivacyModeChange={onPrivacyModeChange}
        onOpenSource={vi.fn()}
      />
    );

    const cloudBtn = screen.getByRole("button", { name: /Cloud \(Gemini\)/i });
    fireEvent.click(cloudBtn);
    expect(onPrivacyModeChange).toHaveBeenCalledWith("cloud_allowed");
  });
});
