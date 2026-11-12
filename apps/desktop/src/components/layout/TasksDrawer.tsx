import React from "react";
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
  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="AI Action Items and Follow-up Tasks"
      className="fixed inset-y-0 right-0 w-[420px] bg-white dark:bg-[#0B0F19] border-l border-[#E0E2EC] dark:border-slate-800 shadow-2xl z-50 flex flex-col animate-in slide-in-from-right duration-200 font-sans select-none text-[#1F1F1F] dark:text-slate-100"
    >
      {/* Header */}
      <div className="p-4 border-b border-[#E0E2EC] dark:border-slate-800 flex items-center justify-between bg-[#F8FAFD] dark:bg-slate-900/60">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-[#E8F0FE] dark:bg-blue-950/80 text-[#0B57D0] dark:text-blue-400 flex items-center justify-center">
            <Sparkles className="w-4 h-4" />
          </div>
          <div>
            <h2 className="text-sm font-bold text-[#1F1F1F] dark:text-white">To-Do &amp; Action Items</h2>
            <p className="text-[11px] text-[#747775] dark:text-slate-400">Important tasks and follow-ups from your emails</p>
          </div>
        </div>
        <button
          onClick={onClose}
          aria-label="Close tasks panel"
          className="p-1.5 rounded-xl text-[#444746] dark:text-slate-400 hover:bg-black/5 dark:hover:bg-white/10 transition-colors"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Task List */}
      <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-[#F8FAFD]/40 dark:bg-slate-950/40">
        {tasks.length === 0 ? (
          <div className="text-center py-16 text-[#747775] dark:text-slate-400 text-xs space-y-2">
            <CheckCircle2 className="w-8 h-8 mx-auto text-[#0B57D0]/40 dark:text-blue-500/40" />
            <div className="font-bold text-[#1F1F1F] dark:text-slate-200">No pending action items</div>
            <div className="text-[11px] max-w-xs mx-auto">
              Emails requesting replies, confirmations, or follow-ups will be detected and listed here.
            </div>
          </div>
        ) : (
          tasks.map((task) => (
            <div
              key={task.id}
              className={`p-4 rounded-2xl border transition-all ${
                task.status === "completed"
                  ? "bg-white/60 dark:bg-slate-900/40 border-[#E0E2EC] dark:border-slate-800 opacity-60"
                  : task.status === "accepted"
                  ? "bg-white dark:bg-slate-800/90 border-[#0B57D0]/40 dark:border-blue-500/40 shadow-xs ring-1 ring-[#0B57D0]/10"
                  : "bg-white dark:bg-slate-800/80 border-[#E0E2EC] dark:border-slate-700/80 hover:border-[#0B57D0]/30 shadow-2xs"
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <span
                  className={`text-xs font-bold text-[#1F1F1F] dark:text-slate-100 leading-snug ${
                    task.status === "completed" ? "line-through text-[#747775] dark:text-slate-500" : ""
                  }`}
                >
                  {task.title}
                </span>

                <span
                  className={`text-[10px] px-2 py-0.5 rounded-full uppercase tracking-wider font-bold shrink-0 ${
                    task.status === "accepted"
                      ? "bg-[#E8F0FE] dark:bg-blue-950/80 text-[#0B57D0] dark:text-blue-300"
                      : task.status === "completed"
                      ? "bg-[#E6F4EA] dark:bg-emerald-950/80 text-[#137333] dark:text-emerald-300"
                      : "bg-[#FEF7E0] dark:bg-amber-950/80 text-[#B06000] dark:text-amber-300"
                  }`}
                >
                  {task.status}
                </span>
              </div>

              {task.description && (
                <p className="text-xs text-[#444746] dark:text-slate-300 mt-1.5 leading-relaxed">{task.description}</p>
              )}

              {/* Quote / detected deadline */}
              {task.due_date_evidence && (
                <div className="mt-2.5 p-2.5 rounded-xl bg-[#F8FAFD] dark:bg-slate-900/60 border border-[#E0E2EC] dark:border-slate-700/80 text-[11px] text-[#444746] dark:text-slate-300 italic flex items-start gap-1.5">
                  <Clock className="w-3.5 h-3.5 shrink-0 text-[#0B57D0] dark:text-blue-400 mt-0.5 not-italic" />
                  <span>{task.due_date_evidence}</span>
                </div>
              )}

              {/* Task Controls */}
              <div className="mt-3.5 flex items-center justify-between pt-2.5 border-t border-[#F2F4F7] dark:border-slate-700/60">
                <div className="text-[10px] font-semibold text-[#747775] dark:text-slate-400">
                  {task.confidence ? `${Math.round(task.confidence * 100)}% confidence` : ""}
                </div>

                <div className="flex items-center gap-1.5">
                  {task.status === "suggested" && (
                    <>
                      <button
                        onClick={() => onDismissTask(task.id)}
                        className="px-2.5 py-1 text-xs text-[#747775] dark:text-slate-400 hover:text-[#B3261E] dark:hover:text-red-400 hover:bg-black/5 dark:hover:bg-white/5 rounded-xl flex items-center gap-1 transition-colors"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Dismiss</span>
                      </button>
                      <button
                        onClick={() => onAcceptTask(task.id)}
                        className="px-3 py-1 text-xs font-semibold bg-[#0B57D0] hover:bg-[#0842A0] text-white rounded-xl flex items-center gap-1 shadow-2xs transition-all"
                      >
                        <Check className="w-3.5 h-3.5" />
                        <span>Accept</span>
                      </button>
                    </>
                  )}

                  {task.status === "accepted" && (
                    <button
                      onClick={() => onCompleteTask(task.id)}
                      className="px-3 py-1 text-xs font-semibold bg-[#137333] hover:bg-[#0E5B28] text-white rounded-xl flex items-center gap-1 shadow-2xs transition-all"
                    >
                      <Check className="w-3.5 h-3.5" />
                      <span>Mark Complete</span>
                    </button>
                  )}
                </div>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
};
