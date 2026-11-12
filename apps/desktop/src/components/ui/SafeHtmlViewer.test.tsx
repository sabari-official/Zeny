import { describe, expect, it } from "vitest";
import { render, screen, fireEvent, act } from "@testing-library/react";
import { SafeHtmlViewer } from "./SafeHtmlViewer";

describe("SafeHtmlViewer", () => {
  it("renders untrusted markup as literal text in default plain mode", () => {
    const hostile = '<img src=x onerror=alert(1)><script>alert("x")</script>';
    const { container } = render(<SafeHtmlViewer htmlContent={hostile} />);

    expect(container.querySelector("img, script")).toBeNull();
    expect(screen.getByTestId("safe-email-text").textContent).toBe(hostile);
  });

  it("keeps external image URLs inert in plain mode", () => {
    const { container } = render(
      <SafeHtmlViewer htmlContent='<img src="https://tracker.example/pixel.png">' />
    );

    expect(container.querySelector("img")).toBeNull();
    expect(screen.getByTestId("safe-email-text").textContent).toContain(
      "https://tracker.example/pixel.png"
    );
  });

  it("renders sandboxed iframe with strict Content-Security-Policy in formatted mode", async () => {
    const richBody = "<div><p>Hello <b>World</b></p><script>alert(1)</script></div>";
    await act(async () => {
      render(
        <SafeHtmlViewer
          htmlContent={richBody}
          plainText="Hello World"
          defaultMode="formatted"
        />
      );
    });

    const iframe = screen.getByTestId("safe-email-iframe") as HTMLIFrameElement;
    expect(iframe).toBeDefined();
    expect(iframe.getAttribute("sandbox")).toBe("allow-same-origin");

    const srcDoc = iframe.getAttribute("srcDoc") || "";
    expect(srcDoc).toContain("Content-Security-Policy");
    expect(srcDoc).toContain("script-src 'none'");
    expect(srcDoc).toContain("connect-src 'none'");
    expect(srcDoc).toContain("frame-src 'none'");
    expect(srcDoc).toContain("Hello <b>World</b>");
  });

  it("toggles between formatted sandbox and plain text view", async () => {
    await act(async () => {
      render(
        <SafeHtmlViewer
          htmlContent="<p>Formatted Message</p>"
          plainText="Plain text representation"
          defaultMode="formatted"
        />
      );
    });

    expect(screen.getByTestId("safe-email-iframe")).toBeDefined();

    // Click Plain Text button
    const plainBtn = screen.getByRole("button", { name: /Plain Text/i });
    await act(async () => {
      fireEvent.click(plainBtn);
    });

    expect(screen.queryByTestId("safe-email-iframe")).toBeNull();
    expect(screen.getByTestId("safe-email-text").textContent).toBe(
      "Plain text representation"
    );

    // Click Formatted button
    const formattedBtn = screen.getByRole("button", { name: /Formatted/i });
    await act(async () => {
      fireEvent.click(formattedBtn);
    });

    expect(screen.getByTestId("safe-email-iframe")).toBeDefined();
  });

  it("blocks remote images by default in formatted mode and allows explicit opt-in", async () => {
    const remoteImageHtml = '<p>Check this image: <img src="https://images.example.com/logo.png"></p>';
    await act(async () => {
      render(
        <SafeHtmlViewer
          htmlContent={remoteImageHtml}
          plainText="Check this image"
          defaultMode="formatted"
        />
      );
    });

    const iframe = screen.getByTestId("safe-email-iframe") as HTMLIFrameElement;
    expect(iframe.getAttribute("srcDoc")).toContain("img-src data: blob: cid:;");
    expect(iframe.getAttribute("srcDoc")).not.toContain("img-src data: blob: cid: https: http:;");

    // Find and click 'Load images' button
    const loadImagesBtn = screen.getByTestId("toggle-remote-images");
    expect(loadImagesBtn.textContent).toBe("Load images");

    await act(async () => {
      fireEvent.click(loadImagesBtn);
    });

    expect(loadImagesBtn.textContent).toBe("Block images");
    const updatedIframe = screen.getByTestId("safe-email-iframe") as HTMLIFrameElement;
    expect(updatedIframe.getAttribute("srcDoc")).toContain("img-src data: blob: cid: https: http:;");
  });
});
