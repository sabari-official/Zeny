import { invoke } from "@tauri-apps/api/core";

interface NativeApiResponse<T> {
  status: number;
  body: T;
}

const isTauri = typeof window !== "undefined" && Boolean((window as unknown as { __TAURI_INTERNALS__?: unknown }).__TAURI_INTERNALS__);
const BROWSER_API_BASE = "http://127.0.0.1:8765";

export async function secureFetch<T = unknown>(
  endpoint: string,
  options: RequestInit = {}
): Promise<{ ok: boolean; status: number; data?: T; error?: { code: string; message: string } }> {
  try {
    const cleanEndpoint = endpoint.startsWith("/") ? endpoint : `/${endpoint}`;
    const apiPath = cleanEndpoint.startsWith("/api/v1/") ? cleanEndpoint : `/api/v1${cleanEndpoint}`;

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
      const response = await fetch(`${BROWSER_API_BASE}${apiPath}`, {
        ...options,
        headers,
        body: requestBody !== undefined ? JSON.stringify(requestBody) : undefined,
      });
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

    const result = await invoke<NativeApiResponse<T>>("api_request", {
      endpoint: apiPath,
      method: options.method || "GET",
      body: requestBody,
    });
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
    return {
      ok: false,
      status: 0,
      error: { code: "APP_SESSION_UNAVAILABLE", message: String(err) },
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
