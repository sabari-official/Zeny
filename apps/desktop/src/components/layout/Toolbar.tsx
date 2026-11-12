import React from "react";
import { Eye, RotateCw, ArrowUpDown, ChevronLeft, ChevronRight } from "lucide-react";

interface ToolbarProps {
  totalCount: number;
  onRefresh: () => void;
  isRefreshing?: boolean;
  sortBy?: string;
  onSortChange?: (sort: string) => void;
  pageNumber?: number;
  hasPreviousPage?: boolean;
  hasNextPage?: boolean;
  onPreviousPage?: () => void;
  onNextPage?: () => void;
}

export const Toolbar: React.FC<ToolbarProps> = ({
  totalCount,
  onRefresh,
  isRefreshing = false,
  sortBy = "newest",
  onSortChange,
  pageNumber,
  hasPreviousPage = false,
  hasNextPage = false,
  onPreviousPage,
  onNextPage,
}) => (
  <div className="h-12 px-4 flex items-center justify-between bg-white dark:bg-[#0F1422] border-b border-[#E0E2EC] dark:border-slate-800 select-none text-[#444746] dark:text-slate-300 transition-colors duration-200">
    <div className="flex items-center gap-3">
      <button
        type="button"
        onClick={onRefresh}
        className="p-2 rounded-xl hover:bg-black/5 dark:hover:bg-white/10 text-[#444746] dark:text-slate-300 transition-colors"
        title="Check for New Messages"
        aria-label="Refresh mail"
      >
        <RotateCw className={`w-4 h-4 ${isRefreshing ? "animate-spin text-[#0B57D0] dark:text-blue-400" : ""}`} />
      </button>

      <span className="inline-flex items-center gap-1.5 rounded-full bg-[#E8F0FE] dark:bg-blue-950/60 border border-transparent dark:border-blue-900/50 px-2.5 py-1 text-[11px] font-medium text-[#174EA6] dark:text-blue-300">
        <Eye className="h-3.5 w-3.5" /> Safe Read-Only
      </span>

      {onSortChange && (
        <label className="flex items-center gap-1 bg-[#F8FAFD] dark:bg-slate-800/80 border border-[#E0E2EC] dark:border-slate-700/60 rounded-xl px-2.5 py-1 text-xs">
          <ArrowUpDown className="w-3.5 h-3.5 text-[#747775] dark:text-slate-400" />
          <span className="sr-only">Sort messages</span>
          <select
            value={sortBy}
            onChange={(event) => onSortChange(event.target.value)}
            className="bg-transparent text-xs text-[#1F1F1F] dark:text-slate-100 font-medium outline-none cursor-pointer"
          >
            <option value="newest" className="dark:bg-slate-800 dark:text-slate-100">Newest First</option>
            <option value="oldest" className="dark:bg-slate-800 dark:text-slate-100">Oldest First</option>
            <option value="priority" className="dark:bg-slate-800 dark:text-slate-100">Highest Priority</option>
            <option value="sender" className="dark:bg-slate-800 dark:text-slate-100">Sender (A-Z)</option>
          </select>
        </label>
      )}
    </div>

    <div className="flex items-center gap-2 text-xs text-[#444746] dark:text-slate-300 font-medium">
      <span>{totalCount.toLocaleString()} {totalCount === 1 ? "message" : "messages"}</span>
      {pageNumber !== undefined && (
        <>
          <span className="text-[#747775] dark:text-slate-400">• Page {pageNumber}</span>
          <button
            type="button"
            onClick={onPreviousPage}
            disabled={!hasPreviousPage}
            className="rounded-xl p-1.5 hover:bg-black/5 dark:hover:bg-white/10 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
            aria-label="Previous message page"
            title="Previous page"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={onNextPage}
            disabled={!hasNextPage}
            className="rounded-xl p-1.5 hover:bg-black/5 dark:hover:bg-white/10 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
            aria-label="Next message page"
            title="Next page"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </>
      )}
    </div>
  </div>
);
