import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { ErrorBoundary } from "./ErrorBoundary";

const ThrowingComponent = ({ shouldThrow }: { shouldThrow: boolean }) => {
  if (shouldThrow) {
    throw new Error("Simulated render failure");
  }
  return <div>Component rendered successfully</div>;
};

describe("ErrorBoundary", () => {
  it("renders children when no error occurs", () => {
    render(
      <ErrorBoundary>
        <ThrowingComponent shouldThrow={false} />
      </ErrorBoundary>
    );

    expect(screen.getByText("Component rendered successfully")).toBeDefined();
  });

  it("catches errors and renders fallback UI with retry button", () => {
    // Silence expected console.error during throwing test
    const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    render(
      <ErrorBoundary fallbackTitle="Custom error title">
        <ThrowingComponent shouldThrow={true} />
      </ErrorBoundary>
    );

    expect(screen.getByText("Custom error title")).toBeDefined();
    expect(screen.getByText("Simulated render failure")).toBeDefined();
    const reloadBtn = screen.getByRole("button", { name: /Reload Component/i });
    expect(reloadBtn).toBeDefined();
    fireEvent.click(reloadBtn);

    consoleSpy.mockRestore();
  });
});

