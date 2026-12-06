import React, { useState, useRef, useEffect, useCallback } from "react";
import { Code, Eye, Image as ImageIcon, Loader2, Shield } from "lucide-react";

export interface SafeHtmlViewerProps {
  htmlContent?: string | null;
  plainText?: string | null;
  className?: string;
  defaultMode?: "formatted" | "plain";
  hideToolbar?: boolean;
  autoLoadRemoteImages?: boolean;
  isLoadingLiveView?: boolean;
  liveImagesLoaded?: number;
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
  autoLoadRemoteImages = false,
  isLoadingLiveView = false,
  liveImagesLoaded = 0,
}) => {
  const cleanedHtml = cleanLeakedCss(htmlContent || "");
  const cleanedText = cleanLeakedCss(plainText || "");
  const hasHtml = Boolean(cleanedHtml && cleanedHtml.trim().length > 0);
  const hasRemoteImages = Boolean(hasHtml && /<img[^>]+src=["']https?:\/\//i.test(cleanedHtml));
  const [viewMode, setViewMode] = useState<"formatted" | "plain">(defaultMode);
  const [allowRemoteImages, setAllowRemoteImages] = useState<boolean>(autoLoadRemoteImages);
  const [iframeHeight, setIframeHeight] = useState<number>(320);
  const iframeRef = useRef<HTMLIFrameElement>(null);

  useEffect(() => {
    setAllowRemoteImages(autoLoadRemoteImages);
  }, [autoLoadRemoteImages]);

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
    html, body {
      margin: 0;
      padding: 0;
      background: #FFFFFF;
      color: #1F2328;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
      font-size: 14px;
      line-height: 1.65;
      word-wrap: break-word;
      overflow-wrap: anywhere;
    }
    body {
      padding: 20px 24px;
    }
    img { max-width: 100%; height: auto; border-radius: 4px; }
    a { color: #2563eb; text-decoration: underline; }
    blockquote {
      margin: 10px 0;
      padding-left: 14px;
      border-left: 3px solid #D0D7DE;
      color: #57606A;
    }
    pre, code {
      font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
      font-size: 13px;
      background: #F6F8FA;
      padding: 2px 5px;
      border-radius: 4px;
    }
    table { border-collapse: collapse; max-width: 100% !important; }
    td, th { overflow-wrap: anywhere; }
  </style>
</head>
<body>
  ${cleanedHtml}
</body>
</html>`
    : "";

  const measureIframeHeight = useCallback(() => {
    try {
      const doc = iframeRef.current?.contentDocument;
      if (doc?.body) {
        const measured = Math.max(doc.body.scrollHeight, doc.documentElement?.scrollHeight || 0);
        const height = Math.max(measured + 24, 240);
        setIframeHeight((prev) => (Math.abs(prev - height) > 4 ? height : prev));
      }
    } catch {
      // Sandboxed access caught safely
    }
  }, []);

  const handleIframeLoad = () => {
    measureIframeHeight();
    try {
      const doc = iframeRef.current?.contentDocument;
      if (doc) {
        doc.querySelectorAll("img").forEach((img) => {
          if (!img.complete) {
            img.addEventListener("load", measureIframeHeight, { once: true });
            img.addEventListener("error", measureIframeHeight, { once: true });
          }
        });
      }
    } catch {
      // Ignore cross-origin errors
    }
  };

  useEffect(() => {
    if (viewMode === "formatted") {
      const timer = setTimeout(measureIframeHeight, 60);
      return () => clearTimeout(timer);
    }
  }, [srcDoc, viewMode, measureIframeHeight]);

  const showLiveStatus = isLoadingLiveView || (liveImagesLoaded > 0 && viewMode === "formatted");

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
              title="View formatted message"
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
              title="View plain text"
            >
              <Code className="w-3.5 h-3.5" />
              <span>Plain Text</span>
            </button>
          </div>
        </div>
      )}

      {showLiveStatus && (
        <div className="flex items-center gap-2 text-[11px] text-muted-foreground mb-2.5">
          {isLoadingLiveView ? (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-muted/60 border border-border">
              <Loader2 className="w-3 h-3 animate-spin text-primary" />
              <span>Loading images in memory…</span>
            </span>
          ) : (
            <span
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/20"
              title="Displayed temporarily in memory without storing image files on disk"
            >
              <ImageIcon className="w-3 h-3" />
              <span>{liveImagesLoaded} image{liveImagesLoaded === 1 ? "" : "s"} loaded (not stored)</span>
            </span>
          )}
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
            className="text-xs font-semibold text-primary hover:underline focus:outline-hidden cursor-pointer"
            data-testid="toggle-remote-images"
          >
            {allowRemoteImages ? "Block images" : "Load images"}
          </button>
        </div>
      )}

      {/* Render View: Original HTML message in formatted mode, otherwise literal plain text */}
      {viewMode === "formatted" && hasHtml ? (
        <div className="rounded-2xl border border-border/80 bg-white shadow-xs overflow-hidden">
          <iframe
            ref={iframeRef}
            srcDoc={srcDoc}
            title="Message content"
            sandbox="allow-same-origin"
            onLoad={handleIframeLoad}
            className="w-full border-0 bg-white block"
            style={{ height: `${iframeHeight}px`, minHeight: "240px" }}
            data-testid="safe-email-iframe"
          />
        </div>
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
