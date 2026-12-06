import { beforeEach, describe, expect, it, vi } from "vitest";

const invokeMock = vi.fn();

vi.mock("@tauri-apps/api/core", () => ({
  invoke: invokeMock,
}));

describe("secureFetch Tauri error classification", () => {
  beforeEach(() => {
    invokeMock.mockReset();
    (window as unknown as { __TAURI_INTERNALS__?: unknown }).__TAURI_INTERNALS__ = {};
  });

  it("classifies plain string Tauri initializing errors as APP_SESSION_STARTING", async () => {
    invokeMock.mockRejectedValueOnce(
      "The local backend is currently initializing. Please try again in a moment."
    );
    const { secureFetch } = await import("./apiClient");
    const result = await secureFetch("/accounts");

    expect(result.ok).toBe(false);
    expect(result.error?.code).toBe("APP_SESSION_STARTING");
    expect(result.error?.message).toBe("Zeny is still getting ready. Try again in a moment.");
  });

  it("classifies plain string Tauri unavailable errors as LOCAL_BACKEND_UNAVAILABLE", async () => {
    invokeMock.mockRejectedValueOnce(
      "The local backend is unavailable. Restart the application and try again."
    );
    const { secureFetch } = await import("./apiClient");
    const result = await secureFetch("/accounts");

    expect(result.ok).toBe(false);
    expect(result.error?.code).toBe("LOCAL_BACKEND_UNAVAILABLE");
  });
});
