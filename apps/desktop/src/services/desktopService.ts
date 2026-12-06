import { invoke } from "@tauri-apps/api/core";
import { secureFetch } from "./apiClient";

export const isTauriEnvironment = (): boolean =>
  typeof window !== "undefined" &&
  Boolean((window as unknown as { __TAURI_INTERNALS__?: unknown }).__TAURI_INTERNALS__);

export async function getDesktopLaunchMode(): Promise<"dispatch_only" | "background" | "normal"> {
  if (!isTauriEnvironment()) {
    // Check URL query param for easy browser dev testing: ?dispatch=true
    if (typeof window !== "undefined" && window.location.search.includes("dispatch=true")) {
      return "dispatch_only";
    }
    return "normal";
  }
  try {
    const mode = await invoke<string>("get_launch_mode");
    if (mode === "background") return "background";
    return mode === "dispatch_only" ? "dispatch_only" : "normal";
  } catch {
    return "normal";
  }
}

export async function switchToDesktopDispatchMode(): Promise<void> {
  if (isTauriEnvironment()) {
    try {
      await invoke("switch_to_dispatch_mode");
    } catch {
      // Fallback
    }
  }
}

export async function expandToFullDesktopWorkspace(): Promise<void> {
  if (isTauriEnvironment()) {
    try {
      await invoke("expand_to_full_workspace");
    } catch {
      // Fallback
    }
  }
}

export async function dismissDesktopDispatch(): Promise<void> {
  if (isTauriEnvironment()) {
    try {
      await invoke("dismiss_dispatch");
    } catch {
      // Fallback
    }
  } else {
    window.close();
  }
}

export async function getStartupDispatchConfig(): Promise<boolean> {
  if (!isTauriEnvironment()) {
    return localStorage.getItem("zeny_startup_dispatch_web") === "true";
  }
  try {
    return await invoke<boolean>("get_startup_dispatch_status");
  } catch {
    return false;
  }
}

export async function setStartupDispatchConfig(
  enable: boolean,
): Promise<{ ok: boolean; enabled: boolean; error?: string }> {
  if (!isTauriEnvironment()) {
    localStorage.setItem("zeny_startup_dispatch_web", enable ? "true" : "false");
    return { ok: true, enabled: enable };
  }
  try {
    const enabled = await invoke<boolean>("set_startup_dispatch", { enable });
    return { ok: true, enabled };
  } catch (err) {
    return {
      ok: false,
      enabled: await getStartupDispatchConfig(),
      error: typeof err === "string" ? err : undefined,
    };
  }
}

export async function startGmailAccountAuthorization(): Promise<{
  ok: boolean;
  message: string;
}> {
  try {
    const res = await secureFetch<{ auth_url?: string; status?: string; email_address?: string }>(
      "/accounts/authorize_oauth",
      { method: "POST" },
    );
    if (res.ok && res.data?.auth_url) {
      window.open(res.data.auth_url, "_blank");
      return {
        ok: true,
        message: "Browser opened for Google Sign-In. Complete authorization to finish.",
      };
    }
    if (res.ok) {
      return {
        ok: true,
        message: res.data?.email_address
          ? `Connected ${res.data.email_address} successfully.`
          : "Gmail account connected successfully.",
      };
    }
    return {
      ok: false,
      message: res.error?.message || "Failed to start Google sign-in.",
    };
  } catch {
    return { ok: false, message: "Network error starting sign-in." };
  }
}
