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
          <span className="flex items-center gap-1 text-xs text-blue-600 font-medium">
            <Activity className="h-3.5 w-3.5 animate-spin" /> Running
          </span>
        );
      case "completed":
        return (
          <span className="flex items-center gap-1 text-xs text-green-600 font-medium">
            <CheckCircle2 className="h-3.5 w-3.5" /> Completed
          </span>
        );
      case "interrupted":
        return (
          <span className="flex items-center gap-1 text-xs text-amber-600 font-medium">
            <AlertCircle className="h-3.5 w-3.5" /> Interrupted (Shutdown)
          </span>
        );
      case "cancelled":
        return (
          <span className="flex items-center gap-1 text-xs text-muted-foreground font-medium">
            <XCircle className="h-3.5 w-3.5" /> Cancelled
          </span>
        );
      case "failed":
        return (
          <span className="flex items-center gap-1 text-xs text-destructive font-medium">
            <AlertCircle className="h-3.5 w-3.5" /> Failed
          </span>
        );
      default:
        return (
          <span className="flex items-center gap-1 text-xs text-muted-foreground font-medium">
            <Clock className="h-3.5 w-3.5" /> Queued
          </span>
        );
    }
  };

  return (
    <div
      className="fixed inset-y-0 right-0 w-96 bg-background border-l border-border shadow-2xl z-30 flex flex-col select-none"
      role="dialog"
      aria-modal="true"
      aria-label="Job Center"
    >
      <div className="p-4 border-b border-border flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Activity className="h-5 w-5 text-primary" />
          <h2 className="font-semibold text-sm">Job Center &amp; Progress</h2>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="p-1 rounded-lg hover:bg-muted text-muted-foreground hover:text-foreground"
          aria-label="Close Job Center"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="p-3 bg-muted/40 text-xs text-muted-foreground border-b border-border">
        Policy: All jobs originate from manual user action. Interrupted jobs never auto-resume.
      </div>

      <div className="flex-1 overflow-y-auto p-4 space-y-3">
        {jobs.length === 0 ? (
          <div className="text-center py-12 text-sm text-muted-foreground">
            No active or recent jobs.
          </div>
        ) : (
          jobs.map((job) => (
            <div
              key={job.id}
              className="p-3 rounded-xl border border-border bg-card space-y-2 text-xs"
            >
              <div className="flex items-center justify-between">
                <span className="font-semibold text-foreground uppercase tracking-wider text-[11px]">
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
                  <div className="flex justify-between text-[10px] text-muted-foreground">
                    <span>Progress</span>
                    <span>{job.progress_current} / {job.progress_total}</span>
                  </div>
                </div>
              )}

              {job.safe_error_message && (
                <p className="text-[11px] text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/30 p-2 rounded">
                  {job.safe_error_message}
                </p>
              )}

              <div className="flex items-center justify-end gap-2 pt-1">
                {job.status === "running" && (
                  <button
                    type="button"
                    onClick={() => onCancelJob(job.id)}
                    className="px-2 py-1 rounded bg-muted hover:bg-destructive/10 text-destructive text-[11px] font-medium"
                  >
                    Cancel
                  </button>
                )}
                {job.status === "interrupted" && (
                  <button
                    type="button"
                    onClick={() => onResumeJob(job.id)}
                    className="flex items-center gap-1 px-2.5 py-1 rounded bg-primary text-primary-foreground text-[11px] font-medium hover:opacity-90"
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
