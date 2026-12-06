import { invoke } from "@tauri-apps/api/core";

interface NativeApiResponse<T> {
  status: number;
  body: T;
}

const isTauri = typeof window !== "undefined" && Boolean((window as unknown as { __TAURI_INTERNALS__?: unknown }).__TAURI_INTERNALS__);
const BROWSER_API_BASE = "http://127.0.0.1:8765";
const READ_REQUEST_TIMEOUT_MS = 40_000;
const AI_REQUEST_TIMEOUT_MS = 90_000;

function withRequestTimeout<T>(request: Promise<T>, timeoutMs: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timeout = window.setTimeout(() => reject(new Error("REQUEST_TIMEOUT")), timeoutMs);
    request.then(resolve, reject).finally(() => window.clearTimeout(timeout));
  });
}

export async function secureFetch<T = unknown>(
  endpoint: string,
  options: RequestInit = {}
): Promise<{ ok: boolean; status: number; data?: T; error?: { code: string; message: string } }> {
  let isAiRequest = false;
  try {
    const cleanEndpoint = endpoint.startsWith("/") ? endpoint : `/${endpoint}`;
    const apiPath = cleanEndpoint.startsWith("/api/v1/") ? cleanEndpoint : `/api/v1${cleanEndpoint}`;
    isAiRequest = /^\/api\/v1\/(?:assistant\/(?:query|briefing)|compose\/ai-draft)(?:[/?]|$)/.test(apiPath);
    const method = (options.method || "GET").toUpperCase();
    const timeoutMs = isAiRequest ? AI_REQUEST_TIMEOUT_MS : method === "GET" ? READ_REQUEST_TIMEOUT_MS : 0;

    let requestBody: unknown = undefined;
    if (typeof options.body === "string" && options.body.trim().length > 0) {
      try {
        requestBody = JSON.parse(options.body);
      } catch {
        requestBody = options.body;
      }
    } else if (options.body && typeof options.body === "object") {
      requestBody = options.body;
    }

    if (!isTauri) {
      const headers = new Headers(options.headers);
      if (!headers.has("Accept")) headers.set("Accept", "application/json");
      if (requestBody !== undefined && !headers.has("Content-Type")) {
        headers.set("Content-Type", "application/json");
      }
      const request = fetch(`${BROWSER_API_BASE}${apiPath}`, {
        ...options,
        headers,
        body: requestBody !== undefined ? JSON.stringify(requestBody) : undefined,
      });
      const response = timeoutMs > 0 ? await withRequestTimeout(request, timeoutMs) : await request;
      const data = (await response.json().catch(() => null)) as T;
      if (!response.ok) {
        return {
          ok: false,
          status: response.status,
          error: (data as { error?: { code: string; message: string } } | null)?.error || {
            code: "HTTP_ERROR",
            message: `HTTP error ${response.status}`,
          },
        };
      }
      return { ok: true, status: response.status, data };
    }

    const request = invoke<NativeApiResponse<T>>("api_request", {
      endpoint: apiPath,
      method: options.method || "GET",
      body: requestBody,
    });
    const result = timeoutMs > 0 ? await withRequestTimeout(request, timeoutMs) : await request;
    if (result.status < 200 || result.status >= 300) {
      return {
        ok: false,
        status: result.status,
        error: (result.body as { error?: { code: string; message: string } } | null)?.error || {
          code: "HTTP_ERROR",
          message: `HTTP error ${result.status}`,
        },
      };
    }
    return { ok: true, status: result.status, data: result.body };
  } catch (err) {
    const timedOut = err instanceof Error && err.message === "REQUEST_TIMEOUT";
    // Tauri invoke() rejections from Rust commands arrive as plain strings rather than Error objects.
    const rawErrorText =
      err instanceof Error ? err.message : typeof err === "string" ? err : String(err ?? "");
    const commandError = rawErrorText.toLowerCase();
    const backendStarting = commandError.includes("currently initializing");
    const backendUnavailable = commandError.includes("local backend is unavailable");
    return {
      ok: false,
      status: 0,
      error: {
        code: timedOut
          ? "REQUEST_TIMEOUT"
          : backendStarting
            ? "APP_SESSION_STARTING"
            : backendUnavailable
              ? "LOCAL_BACKEND_UNAVAILABLE"
              : "APP_SESSION_UNAVAILABLE",
        message: timedOut
          ? isAiRequest
            ? "The AI took too long to reply. Wait a moment, then try again."
            : "Zeny took too long to load this. Please try again."
          : backendStarting
            ? "Zeny is still getting ready. Try again in a moment."
            : backendUnavailable
              ? "Zeny couldn’t start its mail service. Close and reopen the app."
              : "Zeny couldn’t complete this request. Please try again.",
      },
    };
  }
}

export async function downloadAttachmentFile(
  endpoint: string,
  filename: string,
  mimeType: string = "application/octet-stream"
): Promise<{ ok: boolean; error?: string }> {
  try {
    const apiPath = endpoint.startsWith("/api/v1/") ? endpoint : `/api/v1${endpoint}`;

    if (!isTauri) {
      const res = await fetch(`${BROWSER_API_BASE}${apiPath}`);
      if (!res.ok) {
        return { ok: false, error: `Download failed with status ${res.status}` };
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      return { ok: true };
    }

    const bytes = await invoke<number[] | ArrayBuffer>("download_attachment", { endpoint: apiPath });
    const buffer = bytes instanceof ArrayBuffer ? bytes : new Uint8Array(bytes);
    const blob = new Blob([buffer], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    return { ok: true };
  } catch (err) {
    return { ok: false, error: String(err) };
  }
}
