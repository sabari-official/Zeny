import { invoke } from "@tauri-apps/api/core";

export const isTauriEnvironment = (): boolean =>
  typeof window !== "undefined" &&
  Boolean((window as unknown as { __TAURI_INTERNALS__?: unknown }).__TAURI_INTERNALS__);

export async function getDesktopLaunchMode(): Promise<"dispatch_only" | "normal"> {
  if (!isTauriEnvironment()) {
    // Check URL query param for easy browser dev testing: ?dispatch=true
    if (typeof window !== "undefined" && window.location.search.includes("dispatch=true")) {
      return "dispatch_only";
    }
    return "normal";
  }
  try {
    const mode = await invoke<string>("get_launch_mode");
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

export async function setStartupDispatchConfig(enable: boolean): Promise<boolean> {
  if (!isTauriEnvironment()) {
    localStorage.setItem("zeny_startup_dispatch_web", enable ? "true" : "false");
    return enable;
  }
  try {
    return await invoke<boolean>("set_startup_dispatch", { enable });
  } catch {
    return false;
  }
}
