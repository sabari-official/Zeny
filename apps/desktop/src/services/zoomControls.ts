import { getCurrentWebview } from "@tauri-apps/api/webview";
import { isTauriEnvironment } from "./desktopService";

const ZOOM_STORAGE_KEY = "zeny_app_zoom";
export const DEFAULT_ZOOM = 1;
export const MIN_ZOOM = 0.8;
export const MAX_ZOOM = 2;
export const ZOOM_STEP = 0.1;

export function getZoomLevel(): number {
  const saved = Number(localStorage.getItem(ZOOM_STORAGE_KEY));
  return Number.isFinite(saved) && saved >= MIN_ZOOM && saved <= MAX_ZOOM ? saved : DEFAULT_ZOOM;
}

function applyCssZoomFallback(bounded: number): void {
  document.documentElement.style.zoom = String(bounded);
  document.documentElement.style.setProperty("--zeny-zoom", String(bounded));
}

export function setZoomLevel(level: number): number {
  const bounded = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Math.round(level * 10) / 10));
  localStorage.setItem(ZOOM_STORAGE_KEY, String(bounded));

  if (isTauriEnvironment()) {
    document.documentElement.style.zoom = "";
    document.documentElement.style.setProperty("--zeny-zoom", "1");
    void getCurrentWebview()
      .setZoom(bounded)
      .catch(() => {
        applyCssZoomFallback(bounded);
      });
  } else {
    applyCssZoomFallback(bounded);
  }

  window.dispatchEvent(new CustomEvent("zeny-zoom-changed", { detail: bounded }));
  return bounded;
}

export function installZoomControls(): void {
  setZoomLevel(getZoomLevel());
  window.addEventListener("keydown", (event) => {
    if (!(event.ctrlKey || event.metaKey)) return;
    const target = event.target as HTMLElement | null;
    if (target?.closest("input, textarea, select, [contenteditable='true']")) return;

    const key = event.key.toLowerCase();
    if (key === "0") {
      event.preventDefault();
      setZoomLevel(DEFAULT_ZOOM);
    } else if (key === "+" || key === "=" || key === "add") {
      event.preventDefault();
      setZoomLevel(getZoomLevel() + ZOOM_STEP);
    } else if (key === "-" || key === "subtract") {
      event.preventDefault();
      setZoomLevel(getZoomLevel() - ZOOM_STEP);
    }
  });
}
