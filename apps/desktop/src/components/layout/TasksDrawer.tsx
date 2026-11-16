import React, { useEffect } from "react";
import { CheckCircle2, Clock, Trash2, Check, X, Sparkles } from "lucide-react";

export interface ActionItemUI {
  id: string;
  title: string;
  description?: string;
  due_at?: string;
  due_date_evidence?: string;
  status: "suggested" | "accepted" | "dismissed" | "completed";
  confidence?: number;
}

interface TasksDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  tasks: ActionItemUI[];
  onAcceptTask: (taskId: string) => void;
  onDismissTask: (taskId: string) => void;
  onCompleteTask: (taskId: string) => void;
  width?: number;
  onResize?: (width: number) => void;
  onSwitchToAssistant?: () => void;
}

export const TasksDrawer: React.FC<TasksDrawerProps> = ({
  isOpen,
  onClose,
  tasks,
  onAcceptTask,
  onDismissTask,
  onCompleteTask,
  width = 420,
  onResize,
  onSwitchToAssistant,
}) => {
  const isResizingRef = React.useRef(false);

  const handleStartResize = (e: React.MouseEvent) => {
    e.preventDefault();
    isResizingRef.current = true;
    const startX = e.clientX;
    const startWidth = width;

    const onMouseMove = (moveEvent: MouseEvent) => {
      if (!isResizingRef.current) return;
      const delta = startX - moveEvent.clientX;
      const newWidth = Math.min(Math.max(startWidth + delta, 340), 750);
      onResize?.(newWidth);
    };

    const onMouseUp = () => {
      isResizingRef.current = false;
      window.removeEventListener("mousemove", onMouseMove);
      window.removeEventListener("mouseup", onMouseUp);
      if (onResize) {
        localStorage.setItem("zeny_right_panel_width", String(width));
      }
    };

    window.addEventListener("mousemove", onMouseMove);
    window.addEventListener("mouseup", onMouseUp);
  };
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

  return (
    <>
      {/* Mobile/Narrow screen backdrop */}
      <div
        className="fixed inset-0 bg-black/40 backdrop-blur-xs z-40 lg:hidden"
        onClick={onClose}
        aria-hidden="true"
      />

      <div
        role="dialog"
        aria-modal="true"
        aria-label="AI Action Items and Follow-up Tasks"
        style={width ? { width: `${width}px` } : undefined}
        className="fixed lg:static inset-y-0 right-0 w-full lg:w-auto bg-card border-l border-border shadow-2xl lg:shadow-none z-40 flex flex-col h-full animate-in slide-in-from-right duration-200 font-sans select-none text-foreground shrink-0 relative"
      >
        {/* Left Drag Handle */}
        <div
          onMouseDown={handleStartResize}
          className="hidden lg:flex absolute top-0 -left-1.5 w-3 h-full cursor-col-resize hover:bg-primary/25 active:bg-primary/50 transition-all z-30 items-center justify-center select-none group"
          title="Drag to resize panel"
        >
          <div className="w-1 h-12 rounded-full bg-border/80 group-hover:bg-primary group-active:bg-primary transition-all group-hover:scale-y-125 shadow-2xs" />
        </div>

        {/* Header - Unified Tab Switcher */}
        <div className="p-3 border-b border-border flex items-center justify-between bg-card gap-2">
          <div className="flex items-center gap-1 bg-muted/60 p-0.5 rounded-xl border border-border">
            {onSwitchToAssistant && (
              <button
                type="button"
                onClick={onSwitchToAssistant}
                className="px-3 py-1 rounded-lg text-xs font-medium text-muted-foreground hover:text-foreground flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5 text-primary" />
                <span>Zendaya</span>
              </button>
            )}
            <button
              type="button"
              className="px-3 py-1 rounded-lg text-xs font-bold bg-card text-foreground shadow-xs flex items-center gap-1.5"
            >
              <CheckCircle2 className="w-3.5 h-3.5 text-primary" />
              <span>Action Items</span>
              <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-primary/10 text-primary font-bold">
                {tasks.length}
              </span>
            </button>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg hover:bg-accent text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
              title="Close Panel (Esc)"
              aria-label="Close Tasks"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Task List */}
        <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-muted/20">
          {tasks.length === 0 ? (
            <div className="text-center py-16 text-muted-foreground text-xs space-y-2">
              <CheckCircle2 className="w-8 h-8 mx-auto text-muted-foreground/50" />
              <div className="font-bold text-foreground">No pending action items</div>
              <div className="text-[11px] max-w-xs mx-auto">
                Emails requesting replies, confirmations, or follow-ups will be detected and listed here.
              </div>
            </div>
          ) : (
            tasks.map((task) => (
              <div
                key={task.id}
                className={`p-3.5 rounded-xl border transition-all ${
                  task.status === "completed"
                    ? "bg-card/60 border-border opacity-60"
                    : task.status === "accepted"
                    ? "bg-card border-primary/50 shadow-xs ring-1 ring-primary/20"
                    : "bg-card border-border hover:border-border/80 shadow-2xs"
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <span
                    className={`text-xs font-bold text-foreground leading-snug ${
                      task.status === "completed" ? "line-through text-muted-foreground" : ""
                    }`}
                  >
                    {task.title}
                  </span>

                  <span
                    className={`text-[9px] font-mono font-bold uppercase tracking-widest px-1.5 py-0.5 rounded shrink-0 border ${
                      task.status === "accepted"
                        ? "bg-primary/10 border-primary/20 text-primary"
                        : task.status === "completed"
                        ? "bg-emerald-500/10 border-emerald-500/20 text-emerald-600 dark:text-emerald-400"
                        : "bg-amber-500/10 border-amber-500/20 text-amber-600 dark:text-amber-400"
                    }`}
                  >
                    {task.status}
                  </span>
                </div>

                {task.description && (
                  <p className="text-xs text-muted-foreground mt-1.5 leading-relaxed font-sans">{task.description}</p>
                )}

                {/* Quote / detected deadline */}
                {task.due_date_evidence && (
                  <div className="mt-2 text-[11px] text-muted-foreground font-mono flex items-center gap-1.5">
                    <Clock className="w-3 h-3 shrink-0 text-primary" />
                    <span>{task.due_date_evidence}</span>
                  </div>
                )}

                {/* Task Controls */}
                <div className="mt-3.5 flex items-center justify-between pt-2.5 border-t border-border/60">
                  <div className="text-[10px] font-bold text-muted-foreground font-mono">
                    {task.confidence ? `CONF: ${Math.round(task.confidence * 100)}%` : ""}
                  </div>

                  <div className="flex items-center gap-1.5">
                    {task.status === "suggested" && (
                      <>
                        <button
                          onClick={() => onDismissTask(task.id)}
                          className="px-2.5 py-1 text-xs font-mono font-bold uppercase text-muted-foreground hover:text-destructive hover:bg-destructive/10 rounded-md flex items-center gap-1 transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Dismiss</span>
                        </button>
                        <button
                          onClick={() => onAcceptTask(task.id)}
                          className="px-3 py-1 text-xs font-mono font-bold uppercase bg-primary hover:bg-primary/90 text-primary-foreground rounded-md flex items-center gap-1 shadow-2xs transition-all cursor-pointer"
                        >
                          <Check className="w-3.5 h-3.5" />
                          <span>Accept</span>
                        </button>
                      </>
                    )}

                    {task.status === "accepted" && (
                      <button
                        onClick={() => onCompleteTask(task.id)}
                        className="px-3 py-1 text-xs font-mono font-bold uppercase bg-emerald-600 hover:bg-emerald-700 text-white rounded-md flex items-center gap-1 shadow-2xs transition-all cursor-pointer"
                      >
                        <Check className="w-3.5 h-3.5" />
                        <span>Complete</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </>
  );
};
