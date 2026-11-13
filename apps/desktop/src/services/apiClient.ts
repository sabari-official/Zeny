import { invoke } from "@tauri-apps/api/core";

interface NativeApiResponse<T> {
  status: number;
  body: T;
}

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
