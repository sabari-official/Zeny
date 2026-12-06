import React from "react";
import { WindowControls } from "./WindowControls";
import { Sparkles } from "lucide-react";

export const TitleBar: React.FC = () => {
  return (
    <header
      data-tauri-drag-region
      className="h-9 px-3.5 flex items-center justify-between bg-card/90 backdrop-blur-md border-b border-border select-none text-foreground shrink-0 z-50 text-xs font-medium transition-colors"
    >
      {/* Left: Branding & Status Badge */}
      <div className="flex items-center gap-2.5 pointer-events-none" data-tauri-drag-region>
        <div className="flex items-center gap-1.5 px-2 py-0.5 rounded-lg bg-primary/10 border border-primary/20 text-primary font-bold tracking-tight text-[11px] shadow-2xs">
          <Sparkles className="w-3 h-3 text-primary animate-pulse" />
          <span>ZENY</span>
        </div>
      </div>


      {/* Right: Window Management Buttons */}
      <div className="flex items-center" data-tauri-drag-region="false">
        <WindowControls />
      </div>
    </header>
  );
};
