import React from "react";
import { X, Activity, AlertCircle, CheckCircle2, Clock, XCircle, RotateCcw } from "lucide-react";
import { ProcessingJobItem } from "../../types";

interface JobCenterDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  jobs: ProcessingJobItem[];
  onCancelJob: (jobId: string) => void;
  onResumeJob: (jobId: string) => void;
}

export const JobCenterDrawer: React.FC<JobCenterDrawerProps> = ({
  isOpen,
  onClose,
  jobs,
  onCancelJob,
  onResumeJob,
}) => {
  if (!isOpen) return null;

  const getStatusBadge = (status: ProcessingJobItem["status"]) => {
    switch (status) {
      case "running":
        return (
          <span className="flex items-center gap-1 text-[11px] text-blue-600 dark:text-blue-400 font-bold">
            <Activity className="h-3 w-3 animate-spin" /> Running
          </span>
        );
      case "completed":
        return (
          <span className="flex items-center gap-1 text-[11px] text-emerald-600 dark:text-emerald-400 font-bold">
            <CheckCircle2 className="h-3 w-3" /> Completed
          </span>
        );
      case "interrupted":
        return (
          <span className="flex items-center gap-1 text-[11px] text-amber-600 dark:text-amber-400 font-bold">
            <AlertCircle className="h-3 w-3" /> Interrupted
          </span>
        );
      case "cancelled":
        return (
          <span className="flex items-center gap-1 text-[11px] text-muted-foreground font-medium">
            <XCircle className="h-3 w-3" /> Cancelled
          </span>
        );
      case "failed":
        return (
          <span className="flex items-center gap-1 text-[11px] text-red-600 dark:text-red-400 font-bold">
            <AlertCircle className="h-3 w-3" /> Failed
          </span>
        );
      default:
        return (
          <span className="flex items-center gap-1 text-[11px] text-muted-foreground font-medium">
            <Clock className="h-3 w-3" /> Queued
          </span>
        );
    }
  };

  return (
    <div
      className="fixed inset-y-0 right-0 w-96 bg-card border-l border-border shadow-elevation-3 z-40 flex flex-col select-none animate-kinetic-fade text-foreground"
      role="dialog"
      aria-modal="true"
      aria-label="Job Center"
    >
      <div className="p-4 border-b border-border flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-primary/10 text-primary border border-primary/20 flex items-center justify-center font-bold shadow-2xs">
            <Activity className="h-4 w-4" />
          </div>
          <h2 className="font-bold text-sm tracking-tight text-foreground">Job Center &amp; Pipelines</h2>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="p-1.5 rounded-lg hover:bg-muted text-muted-foreground hover:text-foreground active:scale-95 transition-all"
          aria-label="Close Job Center"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="p-3 bg-muted/40 text-[11px] text-muted-foreground border-b border-border leading-relaxed">
        Policy: All background sync &amp; vector indexing jobs originate from manual user action.
      </div>

      <div className="flex-1 overflow-y-auto p-4 space-y-3">
        {jobs.length === 0 ? (
          <div className="text-center py-16 text-xs text-muted-foreground">
            No active background tasks or pipeline jobs.
          </div>
        ) : (
          jobs.map((job) => (
            <div
              key={job.id}
              className="p-3.5 rounded-2xl border border-border bg-card space-y-2.5 text-xs shadow-2xs"
            >
              <div className="flex items-center justify-between">
                <span className="font-bold text-foreground uppercase tracking-wider text-[11px]">
                  {job.job_type.replace("_", " ")}
                </span>
                {getStatusBadge(job.status)}
              </div>

              {job.status === "running" && (
                <div className="space-y-1">
                  <div className="h-1.5 w-full bg-muted rounded-full overflow-hidden">
                    <div
                      className="h-full bg-primary transition-all duration-300"
                      style={{
                        width: `${job.progress_total > 0 ? (job.progress_current / job.progress_total) * 100 : 40}%`,
                      }}
                    />
                  </div>
                  <div className="flex justify-between text-[10px] text-muted-foreground font-mono">
                    <span>Progress</span>
                    <span>{job.progress_current} / {job.progress_total}</span>
                  </div>
                </div>
              )}

              {job.safe_error_message && (
                <p className="text-[11px] text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/30 p-2 rounded-xl border border-amber-200 dark:border-amber-900/50">
                  {job.safe_error_message}
                </p>
              )}

              <div className="flex items-center justify-end gap-2 pt-1">
                {job.status === "running" && (
                  <button
                    type="button"
                    onClick={() => onCancelJob(job.id)}
                    className="px-2.5 py-1 rounded-lg bg-muted hover:bg-destructive/10 text-destructive text-[11px] font-semibold active:scale-95 transition-all"
                  >
                    Cancel
                  </button>
                )}
                {job.status === "interrupted" && (
                  <button
                    type="button"
                    onClick={() => onResumeJob(job.id)}
                    className="flex items-center gap-1 px-3 py-1 rounded-lg bg-primary text-primary-foreground text-[11px] font-semibold hover:opacity-90 active:scale-95 transition-all shadow-2xs"
                  >
                    <RotateCcw className="h-3 w-3" /> Resume
                  </button>
                )}
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
};
