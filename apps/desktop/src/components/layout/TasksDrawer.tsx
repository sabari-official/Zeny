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
}

export const TasksDrawer: React.FC<TasksDrawerProps> = ({
  isOpen,
  onClose,
  tasks,
  onAcceptTask,
  onDismissTask,
  onCompleteTask,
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
        className="fixed inset-y-0 right-0 w-full max-w-[420px] bg-card border-l border-border shadow-2xl z-50 flex flex-col animate-in slide-in-from-right duration-200 font-sans select-none text-foreground"
      >
        {/* Header */}
        <div className="p-4 border-b border-border flex items-center justify-between bg-background/90">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-primary text-primary-foreground flex items-center justify-center font-bold shadow-2xs">
              <Sparkles className="w-4 h-4" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-xs font-black uppercase tracking-wider text-foreground font-mono">
                  Commitment Inspector
                </h2>
                <span className="text-[10px] font-mono font-bold px-1.5 py-0.5 rounded bg-primary/10 text-primary border border-primary/20">
                  {String(tasks.length).padStart(2, "0")} ACTIVE
                </span>
              </div>
              <p className="text-[11px] text-muted-foreground font-mono mt-0.5">
                Extracted commitments requiring executive resolution
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            aria-label="Close tasks panel"
            className="p-1.5 rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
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
