import React, { useEffect } from "react";
import { X, Command } from "lucide-react";

interface ShortcutItem {
  keyCombo: string[];
  description: string;
}

interface ShortcutSection {
  title: string;
  shortcuts: ShortcutItem[];
}

interface KeyboardShortcutsModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const KeyboardShortcutsModal: React.FC<KeyboardShortcutsModalProps> = ({
  isOpen,
  onClose,
}) => {
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const sections: ShortcutSection[] = [
    {
      title: "Navigation & Stream",
      shortcuts: [
        { keyCombo: ["j", "↓"], description: "Next email in stream" },
        { keyCombo: ["k", "↑"], description: "Previous email in stream" },
        { keyCombo: ["Enter", "o"], description: "Open selected email" },
        { keyCombo: ["u", "Esc"], description: "Return to inbox stream" },
      ],
    },
    {
      title: "Triage & Actions",
      shortcuts: [
        { keyCombo: ["e"], description: "Archive conversation" },
        { keyCombo: ["#"], description: "Move conversation to Trash" },
        { keyCombo: ["s"], description: "Toggle Star on email" },
        { keyCombo: ["r"], description: "Reply to email" },
        { keyCombo: ["c"], description: "Compose new message" },
      ],
    },
    {
      title: "Intelligence & Navigation",
      shortcuts: [
        { keyCombo: ["Ctrl", "K"], description: "Focus omni-search bar" },
        { keyCombo: ["t"], description: "Toggle Action Items drawer" },
        { keyCombo: ["a"], description: "Toggle Zendaya Assistant" },
        { keyCombo: ["?"], description: "Open keyboard cheatsheet" },
      ],
    },
  ];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Keyboard Shortcuts Cheatsheet"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs select-none animate-kinetic-fade"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg rounded-3xl bg-card border border-border shadow-elevation-3 overflow-hidden text-foreground font-sans animate-kinetic-scale"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-border flex items-center justify-between bg-muted/30">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-primary text-primary-foreground flex items-center justify-center font-bold shadow-2xs">
              <Command className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-xs font-black uppercase tracking-wider font-mono text-foreground">
                Keyboard Shortcuts
              </h2>
              <p className="text-[11px] text-muted-foreground font-mono">
                High-velocity triage keys
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close shortcuts cheatsheet"
            className="p-1.5 rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted active:scale-95 transition-all cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Shortcuts Body */}
        <div className="p-5 space-y-4 max-h-[70vh] overflow-y-auto">
          {sections.map((section, sIdx) => (
            <div key={sIdx} className="space-y-2">
              <h3 className="text-[10px] font-mono font-bold uppercase tracking-widest text-primary">
                {section.title}
              </h3>
              <div className="grid grid-cols-1 divide-y divide-border/60 rounded-2xl bg-background border border-border overflow-hidden">
                {section.shortcuts.map((sc, scIdx) => (
                  <div
                    key={scIdx}
                    className="flex items-center justify-between px-3.5 py-2 text-xs"
                  >
                    <span className="text-muted-foreground font-medium">
                      {sc.description}
                    </span>
                    <div className="flex items-center gap-1 shrink-0">
                      {sc.keyCombo.map((k, kIdx) => (
                        <kbd
                          key={kIdx}
                          className="px-2 py-0.5 rounded-lg font-mono text-[11px] font-bold bg-muted border border-border text-foreground shadow-2xs"
                        >
                          {k}
                        </kbd>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>

        {/* Footer */}
        <div className="px-5 py-2.5 border-t border-border bg-muted/20 flex items-center justify-between text-[11px] text-muted-foreground font-mono">
          <span>
            Press <kbd className="px-1.5 py-0.5 rounded-md bg-muted border border-border text-foreground font-bold">Esc</kbd> or <kbd className="px-1.5 py-0.5 rounded-md bg-muted border border-border text-foreground font-bold">?</kbd> to dismiss
          </span>
          <span className="text-primary font-bold">Zeny Workstation</span>
        </div>
      </div>
    </div>
  );
};
