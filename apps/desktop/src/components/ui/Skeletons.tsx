import React from "react";

export const EmailListSkeleton: React.FC<{ count?: number }> = ({ count = 9 }) => {
  return (
    <div className="flex flex-col divide-y divide-border/60 overflow-hidden" role="status" aria-label="Loading emails">
      {Array.from({ length: count }).map((_, idx) => (
        <div
          key={idx}
          className="flex items-center gap-3 px-4 py-3 transition-colors select-none"
        >
          {/* Avatar / Status Dot */}
          <div className="w-8 h-8 rounded-full animate-skeleton shrink-0" />

          {/* Email Row Content */}
          <div className="flex-1 min-w-0 space-y-1.5">
            <div className="flex items-center justify-between gap-4">
              <div className="w-32 h-3.5 rounded-md animate-skeleton" />
              <div className="w-16 h-3 rounded-md animate-skeleton shrink-0" />
            </div>
            <div className="flex items-center gap-2">
              <div className="w-48 h-3.5 rounded-md animate-skeleton" />
              <div className="w-12 h-3 rounded-full animate-skeleton" />
            </div>
            <div className="w-3/4 h-3 rounded-md animate-skeleton" />
          </div>
        </div>
      ))}
    </div>
  );
};

export const ReadingPaneSkeleton: React.FC = () => {
  return (
    <div className="flex flex-col h-full p-6 space-y-6 overflow-hidden animate-kinetic-fade" role="status" aria-label="Loading email content">
      {/* Subject Line */}
      <div className="space-y-2">
        <div className="w-3/4 h-6 rounded-lg animate-skeleton" />
        <div className="flex items-center gap-2">
          <div className="w-20 h-4 rounded-full animate-skeleton" />
          <div className="w-24 h-4 rounded-full animate-skeleton" />
        </div>
      </div>

      {/* Sender Profile Bar */}
      <div className="flex items-center gap-3 py-3 border-y border-border/60">
        <div className="w-10 h-10 rounded-full animate-skeleton shrink-0" />
        <div className="space-y-1 flex-1">
          <div className="w-36 h-4 rounded-md animate-skeleton" />
          <div className="w-56 h-3 rounded-md animate-skeleton" />
        </div>
        <div className="w-24 h-4 rounded-md animate-skeleton shrink-0" />
      </div>

      {/* AI Summary Card Placeholder */}
      <div className="p-4 rounded-2xl border border-border/80 bg-muted/30 space-y-2">
        <div className="w-28 h-3 rounded-md animate-skeleton" />
        <div className="w-full h-3 rounded-md animate-skeleton" />
        <div className="w-5/6 h-3 rounded-md animate-skeleton" />
      </div>

      {/* Body Text Wireframe */}
      <div className="space-y-3 pt-2">
        <div className="w-full h-3.5 rounded-md animate-skeleton" />
        <div className="w-11/12 h-3.5 rounded-md animate-skeleton" />
        <div className="w-full h-3.5 rounded-md animate-skeleton" />
        <div className="w-4/5 h-3.5 rounded-md animate-skeleton" />
        <div className="w-2/3 h-3.5 rounded-md animate-skeleton" />
      </div>

      {/* Staggered Paragraph 2 */}
      <div className="space-y-3 pt-4">
        <div className="w-full h-3.5 rounded-md animate-skeleton" />
        <div className="w-5/6 h-3.5 rounded-md animate-skeleton" />
        <div className="w-3/4 h-3.5 rounded-md animate-skeleton" />
      </div>
    </div>
  );
};

export const ExecutiveBriefingSkeleton: React.FC = () => {
  return (
    <div className="p-4 mx-3 my-2 rounded-2xl border border-border/70 bg-card/60 backdrop-blur-xs space-y-3 animate-kinetic-fade" role="status" aria-label="Loading executive briefing">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <div className="w-5 h-5 rounded-md animate-skeleton" />
          <div className="w-36 h-4 rounded-md animate-skeleton" />
        </div>
        <div className="w-20 h-4 rounded-full animate-skeleton" />
      </div>
      <div className="w-4/5 h-3.5 rounded-md animate-skeleton" />
      <div className="grid grid-cols-3 gap-2.5 pt-1">
        <div className="h-16 rounded-xl animate-skeleton" />
        <div className="h-16 rounded-xl animate-skeleton" />
        <div className="h-16 rounded-xl animate-skeleton" />
      </div>
    </div>
  );
};

export const TasksSkeleton: React.FC<{ count?: number }> = ({ count = 5 }) => {
  return (
    <div className="space-y-2.5 p-4" role="status" aria-label="Loading tasks">
      {Array.from({ length: count }).map((_, idx) => (
        <div key={idx} className="p-3 rounded-xl border border-border/60 bg-card/50 flex items-start gap-3">
          <div className="w-4 h-4 rounded-md animate-skeleton shrink-0 mt-0.5" />
          <div className="flex-1 space-y-1.5">
            <div className="w-3/4 h-3.5 rounded-md animate-skeleton" />
            <div className="w-1/2 h-3 rounded-md animate-skeleton" />
          </div>
        </div>
      ))}
    </div>
  );
};

export const BrainConsoleSkeleton: React.FC = () => {
  return (
    <div className="p-6 space-y-6" role="status" aria-label="Loading settings">
      <div className="flex items-center justify-between border-b border-border/60 pb-4">
        <div className="w-48 h-6 rounded-lg animate-skeleton" />
        <div className="w-28 h-8 rounded-xl animate-skeleton" />
      </div>
      <div className="grid grid-cols-4 gap-4">
        {Array.from({ length: 4 }).map((_, idx) => (
          <div key={idx} className="h-24 rounded-2xl border border-border/60 p-4 space-y-2">
            <div className="w-20 h-3 rounded-md animate-skeleton" />
            <div className="w-12 h-6 rounded-md animate-skeleton" />
          </div>
        ))}
      </div>
      <div className="h-64 rounded-2xl border border-border/60 p-4 space-y-3">
        <div className="w-full h-8 rounded-lg animate-skeleton" />
        <div className="w-full h-10 rounded-lg animate-skeleton" />
        <div className="w-full h-10 rounded-lg animate-skeleton" />
        <div className="w-full h-10 rounded-lg animate-skeleton" />
      </div>
    </div>
  );
};
