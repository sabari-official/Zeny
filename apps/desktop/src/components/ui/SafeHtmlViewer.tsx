import React, { useState, useRef, useEffect } from "react";
import { Code, Eye, Shield } from "lucide-react";

export interface SafeHtmlViewerProps {
  htmlContent?: string | null;
  plainText?: string | null;
  className?: string;
  defaultMode?: "formatted" | "plain";
  hideToolbar?: boolean;
}

/**
 * Strips leaked raw CSS definitions that were inadvertently emitted as visible text.
 */
const cleanLeakedCss = (raw: string): string => {
  if (!raw) return "";
  let cleaned = raw;
  while (/^\s*(?:body|table|img|a|div|p|h[1-6]|span|\.[a-zA-Z0-9_-]+|\#[a-zA-Z0-9_-]+)\s*\{[^}]*\}/i.test(cleaned)) {
    cleaned = cleaned.replace(/^\s*(?:body|table|img|a|div|p|h[1-6]|span|\.[a-zA-Z0-9_-]+|\#[a-zA-Z0-9_-]+)\s*\{[^}]*\}/i, "").trim();
  }
  return cleaned;
};

export const SafeHtmlViewer: React.FC<SafeHtmlViewerProps> = ({
  htmlContent,
  plainText,
  className = "",
  defaultMode = "plain",
  hideToolbar = false,
}) => {
  const cleanedHtml = cleanLeakedCss(htmlContent || "");
  const cleanedText = cleanLeakedCss(plainText || "");
  const hasHtml = Boolean(cleanedHtml && cleanedHtml.trim().length > 0);
  const hasRemoteImages = Boolean(hasHtml && /<img[^>]+src=["']https?:\/\//i.test(cleanedHtml));
  const [viewMode, setViewMode] = useState<"formatted" | "plain">(defaultMode);
  const [allowRemoteImages, setAllowRemoteImages] = useState<boolean>(false);
  const [iframeHeight, setIframeHeight] = useState<number>(300);
  const iframeRef = useRef<HTMLIFrameElement>(null);

  const fallbackText = cleanedText || cleanedHtml || "No message content available.";

  const imgSrcPolicy = allowRemoteImages
    ? "img-src data: blob: cid: https: http:;"
    : "img-src data: blob: cid:;";

  const srcDoc = hasHtml
    ? `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline' https: http:; ${imgSrcPolicy} font-src data: https:; script-src 'none'; connect-src 'none'; object-src 'none'; frame-src 'none'; base-uri 'none'; form-action 'none';">
  <base target="_blank" rel="noopener noreferrer">
  <style>
    *, *::before, *::after { box-sizing: border-box; }
    body {
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
      font-size: 14px;
      line-height: 1.6;
      color: #1F1F1F;
      margin: 0;
      padding: 16px;
      word-wrap: break-word;
      overflow-wrap: break-word;
      background: #FFFFFF;
    }
    img { max-width: 100%; height: auto; }
    a { color: #2563eb; text-decoration: underline; }
    blockquote {
      margin: 8px 0;
      padding-left: 12px;
      border-left: 3px solid #DADCE0;
      color: #5F6368;
    }
    pre, code {
      font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
      font-size: 13px;
      background: #F8FAFD;
      padding: 2px 4px;
      border-radius: 4px;
    }
    table { border-collapse: collapse; max-width: 100%; }
    th, td { padding: 6px 10px; border: 1px solid #E0E2EC; }
  </style>
</head>
<body>
  ${cleanedHtml}
</body>
</html>`
    : "";

  const handleIframeLoad = () => {
    try {
      const doc = iframeRef.current?.contentDocument;
      if (doc?.body) {
        const height = Math.max(doc.body.scrollHeight + 32, 250);
        setIframeHeight((prev) => (Math.abs(prev - height) > 5 ? height : prev));
      }
    } catch {
      // Sandboxed access caught safely
    }
  };

  useEffect(() => {
    if (viewMode === "formatted") {
      const timer = setTimeout(handleIframeLoad, 50);
      return () => clearTimeout(timer);
    }
  }, [srcDoc, viewMode]);

  return (
    <div className={`flex flex-col ${className}`}>
      {/* Mode Switcher toolbar only rendered if hideToolbar is false */}
      {!hideToolbar && hasHtml && (
        <div className="flex items-center justify-between pb-2 border-b border-border select-none text-xs mb-2">
          <div className="flex items-center gap-1 bg-muted p-0.5 rounded-xl border border-border">
            <button
              type="button"
              onClick={() => setViewMode("formatted")}
              className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg font-medium transition-colors ${
                viewMode === "formatted"
                  ? "bg-card text-primary shadow-2xs font-semibold"
                  : "text-muted-foreground hover:text-foreground"
              }`}
              title="View formatted HTML message inside sandboxed frame"
            >
              <Eye className="w-3.5 h-3.5" />
              <span>Formatted</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode("plain")}
              className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg font-medium transition-colors ${
                viewMode === "plain"
                  ? "bg-card text-primary shadow-2xs font-semibold"
                  : "text-muted-foreground hover:text-foreground"
              }`}
              title="View safe plain text only"
            >
              <Code className="w-3.5 h-3.5" />
              <span>Plain Text</span>
            </button>
          </div>
        </div>
      )}

      {/* Remote image privacy opt-in notice */}
      {viewMode === "formatted" && hasRemoteImages && (
        <div className="flex items-center justify-between px-3.5 py-2 bg-muted/60 border border-border/70 rounded-xl text-xs text-foreground mb-3 shadow-2xs">
          <span className="flex items-center gap-2 font-medium">
            <Shield className="w-3.5 h-3.5 text-primary shrink-0" />
            {allowRemoteImages
              ? "Remote images displayed for this message."
              : "External images hidden to protect your privacy."}
          </span>
          <button
            type="button"
            onClick={() => setAllowRemoteImages(!allowRemoteImages)}
            className="text-xs font-semibold text-primary hover:underline focus:outline-hidden"
            data-testid="toggle-remote-images"
          >
            {allowRemoteImages ? "Block images" : "Load images"}
          </button>
        </div>
      )}

      {/* Render View: Original HTML message in formatted mode, otherwise literal plain text */}
      {viewMode === "formatted" && hasHtml ? (
        <iframe
          ref={iframeRef}
          srcDoc={srcDoc}
          title="Email Message Content"
          sandbox="allow-same-origin"
          onLoad={handleIframeLoad}
          className="w-full border-0 rounded-xl transition-all shadow-2xs bg-white"
          style={{ height: `${iframeHeight}px`, minHeight: "250px" }}
          data-testid="safe-email-iframe"
        />
      ) : (
        <div
          className="whitespace-pre-wrap break-words text-sm leading-relaxed text-foreground/90 p-4 font-sans bg-card rounded-xl border border-border/50"
          data-testid="safe-email-text"
        >
          {fallbackText}
        </div>
      )}
    </div>
  );
};
