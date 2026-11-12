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
    const apiPath = endpoint.startsWith("/api/v1/") ? endpoint : `/api/v1${endpoint}`;
    const requestBody = typeof options.body === "string" ? JSON.parse(options.body) : undefined;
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
