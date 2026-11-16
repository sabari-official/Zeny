import React from "react";
import { RotateCw, ArrowUpDown, ChevronLeft, ChevronRight, Download } from "lucide-react";

interface ToolbarProps {
  totalCount: number;
  onRefresh: () => void;
  isRefreshing?: boolean;
  onDeepSync?: () => void;
  isDeepSyncing?: boolean;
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
  onDeepSync,
  isDeepSyncing = false,
  sortBy = "newest",
  onSortChange,
  pageNumber,
  hasPreviousPage = false,
  hasNextPage = false,
  onPreviousPage,
  onNextPage,
}) => (
  <div className="h-12 px-4 flex items-center justify-between bg-card border-b border-border select-none text-muted-foreground transition-colors duration-200">
    <div className="flex items-center gap-2.5">
      <button
        type="button"
        onClick={onRefresh}
        className="p-2 rounded-xl hover:bg-accent text-muted-foreground hover:text-foreground transition-colors"
        title="Check for New Messages"
        aria-label="Refresh mail"
      >
        <RotateCw className={`w-4 h-4 ${isRefreshing ? "animate-spin text-primary" : ""}`} />
      </button>

      {onDeepSync && (
        <button
          type="button"
          onClick={onDeepSync}
          disabled={isDeepSyncing || isRefreshing}
          className="flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-primary/10 hover:bg-primary/20 text-primary text-xs font-semibold border border-primary/20 transition-all disabled:opacity-50 cursor-pointer shadow-2xs"
          title="Load more older emails into your inbox"
        >
          <Download className={`w-3.5 h-3.5 ${isDeepSyncing ? "animate-bounce" : ""}`} />
          <span>{isDeepSyncing ? "Loading..." : "Load Older Mail"}</span>
        </button>
      )}

      {onSortChange && (
        <label className="flex items-center gap-1 bg-muted/40 border border-border rounded-xl px-2.5 py-1 text-xs">
          <ArrowUpDown className="w-3.5 h-3.5 text-muted-foreground" />
          <span className="sr-only">Sort messages</span>
          <select
            value={sortBy}
            onChange={(event) => onSortChange(event.target.value)}
            className="bg-transparent text-xs text-foreground font-medium outline-none cursor-pointer"
          >
            <option value="newest" className="bg-card text-foreground">Newest First</option>
            <option value="oldest" className="bg-card text-foreground">Oldest First</option>
            <option value="priority" className="bg-card text-foreground">Highest Priority</option>
            <option value="sender" className="bg-card text-foreground">Sender (A-Z)</option>
          </select>
        </label>
      )}
    </div>

    <div className="flex items-center gap-2 text-xs text-muted-foreground font-medium">
      <span>{totalCount.toLocaleString()} {totalCount === 1 ? "message" : "messages"}</span>
      {pageNumber !== undefined && (
        <>
          <span className="text-muted-foreground">• Page {pageNumber}</span>
          <button
            type="button"
            onClick={onPreviousPage}
            disabled={!hasPreviousPage}
            className="rounded-xl p-1.5 hover:bg-accent hover:text-foreground disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
            aria-label="Previous message page"
            title="Previous page"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={onNextPage}
            disabled={!hasNextPage}
            className="rounded-xl p-1.5 hover:bg-accent hover:text-foreground disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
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
