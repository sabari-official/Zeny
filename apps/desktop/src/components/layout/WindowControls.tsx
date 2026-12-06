import React, { useState, useEffect } from "react";
import { Minus, Square, Copy, X } from "lucide-react";

export const WindowControls: React.FC = () => {
  const [isTauri, setIsTauri] = useState(false);
  const [isMaximized, setIsMaximized] = useState(false);

  useEffect(() => {
    const hasTauri =
      typeof window !== "undefined" &&
      (Boolean((window as unknown as { __TAURI_INTERNALS__?: unknown }).__TAURI_INTERNALS__) ||
        Boolean((window as unknown as { __TAURI__?: unknown }).__TAURI__));
    setIsTauri(hasTauri);

    if (hasTauri) {
      import("@tauri-apps/api/window")
        .then(({ getCurrentWindow }) => {
          const appWindow = getCurrentWindow();
          appWindow.isMaximized().then(setIsMaximized).catch(() => {});
          const unlisten = appWindow.onResized(() => {
            appWindow.isMaximized().then(setIsMaximized).catch(() => {});
          });
          return () => {
            unlisten.then((fn) => fn()).catch(() => {});
          };
        })
        .catch(() => {});
    }
  }, []);

  if (!isTauri) return null;

  const handleMinimize = async () => {
    try {
      const { getCurrentWindow } = await import("@tauri-apps/api/window");
      await getCurrentWindow().minimize();
    } catch {
      // Ignored
    }
  };

  const handleToggleMaximize = async () => {
    try {
      const { getCurrentWindow } = await import("@tauri-apps/api/window");
      await getCurrentWindow().toggleMaximize();
      const max = await getCurrentWindow().isMaximized();
      setIsMaximized(max);
    } catch {
      // Ignored
    }
  };

  const handleClose = async () => {
    try {
      const { getCurrentWindow } = await import("@tauri-apps/api/window");
      await getCurrentWindow().close();
    } catch {
      // Ignored
    }
  };

  return (
    <div className="flex items-center gap-1 shrink-0 ml-2 select-none" data-tauri-drag-region="false">
      <button
        type="button"
        onClick={handleMinimize}
        className="w-7 h-6 rounded-md flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-muted active:scale-95 transition-all"
        title="Minimize"
        aria-label="Minimize window"
      >
        <Minus className="w-3.5 h-3.5" />
      </button>

      <button
        type="button"
        onClick={handleToggleMaximize}
        className="w-7 h-6 rounded-md flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-muted active:scale-95 transition-all"
        title={isMaximized ? "Restore" : "Maximize"}
        aria-label={isMaximized ? "Restore window" : "Maximize window"}
      >
        {isMaximized ? (
          <Copy className="w-3 h-3 rotate-180" />
        ) : (
          <Square className="w-3 h-3" />
        )}
      </button>

      <button
        type="button"
        onClick={handleClose}
        className="w-7 h-6 rounded-md flex items-center justify-center text-muted-foreground hover:text-white hover:bg-red-500 active:scale-95 transition-all"
        title="Close"
        aria-label="Close window"
      >
        <X className="w-3.5 h-3.5" />
      </button>
    </div>
  );
};
