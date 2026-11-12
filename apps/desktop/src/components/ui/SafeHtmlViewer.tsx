import React, { useState, useRef, useEffect } from "react";
import { Code, Eye, Shield } from "lucide-react";

export interface SafeHtmlViewerProps {
  htmlContent?: string | null;
  plainText?: string | null;
  className?: string;
  defaultMode?: "formatted" | "plain";
}

/**
 * Renders untrusted email content with strict multi-layer defense:
 * 1. Formatted mode: isolated sandboxed <iframe> (no scripts, no forms, no popups, no navigation).
 *    Strict Content-Security-Policy blocks remote network fetches, external trackers, and script sinks.
 *    Remote images are blocked by default with explicit per-message opt-in.
 * 2. Plain-text mode: rendered as literal React text nodes (preventing any HTML interpretation).
 * 3. Toggle controls allow the user to inspect formatted layout or raw plain text.
 */
export const SafeHtmlViewer: React.FC<SafeHtmlViewerProps> = ({
  htmlContent,
  plainText,
  className = "",
  defaultMode = "plain",
}) => {
  const hasHtml = Boolean(htmlContent && htmlContent.trim().length > 0);
  const hasRemoteImages = Boolean(hasHtml && /<img[^>]+src=["']https?:\/\//i.test(htmlContent || ""));
  const [viewMode, setViewMode] = useState<"formatted" | "plain">(
    hasHtml && defaultMode === "formatted" ? "formatted" : "plain"
  );
  const [allowRemoteImages, setAllowRemoteImages] = useState<boolean>(false);
  const [iframeHeight, setIframeHeight] = useState<number>(200);
  const iframeRef = useRef<HTMLIFrameElement>(null);

  const fallbackText = plainText || htmlContent || "No content available.";

  // Generate safe HTML document with strict CSP
  const imgSrcPolicy = allowRemoteImages
    ? "img-src data: blob: cid: https: http:;"
    : "img-src data: blob: cid:;";

  const srcDoc = hasHtml
    ? `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; ${imgSrcPolicy} font-src data:; script-src 'none'; connect-src 'none'; object-src 'none'; frame-src 'none'; base-uri 'none'; form-action 'none';">
  <base target="_blank" rel="noopener noreferrer">
  <style>
    *, *::before, *::after { box-sizing: border-box; }
    body {
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
      font-size: 14px;
      line-height: 1.6;
      color: #1F1F1F;
      margin: 0;
      padding: 12px;
      word-wrap: break-word;
      overflow-wrap: break-word;
      background: #FFFFFF;
    }
    img { max-width: 100%; height: auto; }
    a { color: #0B57D0; text-decoration: underline; }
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
  ${htmlContent}
</body>
</html>`
    : "";

  const handleIframeLoad = () => {
    try {
      const doc = iframeRef.current?.contentDocument;
      if (doc?.body) {
        const height = Math.max(doc.body.scrollHeight + 24, 150);
        setIframeHeight((prev) => (Math.abs(prev - height) > 5 ? height : prev));
      }
    } catch {
      // In restricted sandboxes, reading contentDocument is safely caught
    }
  };

  useEffect(() => {
    if (viewMode === "formatted") {
      const timer = setTimeout(handleIframeLoad, 50);
      return () => clearTimeout(timer);
    }
  }, [srcDoc, viewMode]);

  return (
    <div className={`flex flex-col gap-2 ${className}`}>
      {/* Mode Switcher toolbar if both HTML and text views are possible */}
      {hasHtml && (
        <div className="flex items-center justify-between pb-2 border-b border-[#E0E2EC]/60 dark:border-slate-800 select-none text-xs">
          <div className="flex items-center gap-1 bg-[#F2F4F7] dark:bg-slate-800 p-0.5 rounded-xl border border-[#E0E2EC] dark:border-slate-700">
            <button
              type="button"
              onClick={() => setViewMode("formatted")}
              className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg font-medium transition-colors ${
                viewMode === "formatted"
                  ? "bg-white dark:bg-slate-900 text-[#0B57D0] dark:text-blue-400 shadow-2xs"
                  : "text-[#5F6368] dark:text-slate-400 hover:text-[#1F1F1F] dark:hover:text-slate-200"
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
                  ? "bg-white dark:bg-slate-900 text-[#0B57D0] dark:text-blue-400 shadow-2xs"
                  : "text-[#5F6368] dark:text-slate-400 hover:text-[#1F1F1F] dark:hover:text-slate-200"
              }`}
              title="View safe plain text only"
            >
              <Code className="w-3.5 h-3.5" />
              <span>Plain Text</span>
            </button>
          </div>

          <span className="text-[11px] text-[#747775] dark:text-slate-400 font-mono">
            {viewMode === "formatted" ? "Sandbox: scripts & trackers blocked" : "Text mode: literal"}
          </span>
        </div>
      )}

      {/* Remote image privacy opt-in notice */}
      {viewMode === "formatted" && hasRemoteImages && (
        <div className="flex items-center justify-between px-3 py-1.5 bg-[#F8FAFD] dark:bg-slate-800/80 border border-[#D3E3FD] dark:border-slate-700 rounded-xl text-xs text-[#041E49] dark:text-slate-200">
          <span className="flex items-center gap-1.5 font-medium">
            <Shield className="w-3.5 h-3.5 text-[#0B57D0] dark:text-blue-400" />
            {allowRemoteImages
              ? "Remote images enabled for this email."
              : "Remote images blocked to protect your privacy."}
          </span>
          <button
            type="button"
            onClick={() => setAllowRemoteImages(!allowRemoteImages)}
            className="font-semibold text-[#0B57D0] dark:text-blue-400 hover:underline focus:outline-none"
            data-testid="toggle-remote-images"
          >
            {allowRemoteImages ? "Block images" : "Load images"}
          </button>
        </div>
      )}

      {/* Render View */}
      {viewMode === "formatted" && hasHtml ? (
        <iframe
          ref={iframeRef}
          srcDoc={srcDoc}
          title="Safe Email Message Content"
          sandbox="allow-same-origin"
          onLoad={handleIframeLoad}
          className="w-full border-0 rounded-xl transition-all"
          style={{ height: `${iframeHeight}px`, minHeight: "150px" }}
          data-testid="safe-email-iframe"
        />
      ) : (
        <div
          className="whitespace-pre-wrap break-words text-sm leading-relaxed text-[#1F1F1F] dark:text-slate-100"
          data-testid="safe-email-text"
        >
          {fallbackText}
        </div>
      )}
    </div>
  );
};
