import React from "react";
import { RotateCw, ArrowUpDown, ChevronLeft, ChevronRight, Download, Mail } from "lucide-react";
import { AccountItem } from "../../types";

interface ToolbarProps {
  totalCount: number;
  onRefresh: () => void;
  isRefreshing?: boolean;
  onDeepSync?: () => void;
  isDeepSyncing?: boolean;
  sortBy?: string;
  onSortChange?: (sort: string) => void;
  accounts?: AccountItem[];
  selectedAccountId?: string | null;
  onSelectAccount?: (accountId: string | null) => void;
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
  accounts = [],
  selectedAccountId = null,
  onSelectAccount,
  pageNumber,
  hasPreviousPage = false,
  hasNextPage = false,
  onPreviousPage,
  onNextPage,
}) => (
  <div className="h-11 px-4 flex items-center justify-between bg-card/95 border-b border-border select-none text-muted-foreground transition-colors duration-200">
    <div className="flex items-center gap-2">
      <button
        type="button"
        onClick={onRefresh}
        className="p-1.5 rounded-lg hover:bg-muted text-muted-foreground hover:text-foreground active:scale-95 transition-all"
        title="Check for New Messages"
        aria-label="Refresh mail"
      >
        <RotateCw className={`w-3.5 h-3.5 ${isRefreshing ? "animate-spin text-primary" : ""}`} />
      </button>

      {/* Account Filter Pill */}
      {accounts && accounts.length > 0 && onSelectAccount && (
        <label className="flex items-center gap-1.5 bg-muted/60 hover:bg-muted border border-border rounded-lg px-2 py-0.5 text-xs transition-colors cursor-pointer">
          <Mail className="w-3.5 h-3.5 text-muted-foreground" />
          <span className="sr-only">Filter by account</span>
          <select
            value={selectedAccountId || "all"}
            onChange={(event) =>
              onSelectAccount(event.target.value === "all" ? null : event.target.value)
            }
            className="bg-transparent text-xs text-foreground font-semibold outline-none cursor-pointer max-w-[170px] truncate"
          >
            <option value="all" className="bg-card text-foreground font-semibold">
              All Accounts ({accounts.length})
            </option>
            {accounts.map((acc) => (
              <option key={acc.id} value={acc.id} className="bg-card text-foreground">
                {acc.email_address}
              </option>
            ))}
          </select>
        </label>
      )}

      {onDeepSync && (
        <button
          type="button"
          onClick={onDeepSync}
          disabled={isDeepSyncing || isRefreshing}
          className="flex items-center gap-1.5 px-2 py-0.5 rounded-lg bg-primary/10 hover:bg-primary/20 text-primary text-xs font-semibold border border-primary/20 transition-all disabled:opacity-50 cursor-pointer shadow-2xs"
          title="Load more older emails into your inbox"
        >
          <Download className={`w-3 h-3 ${isDeepSyncing ? "animate-bounce" : ""}`} />
          <span>{isDeepSyncing ? "Loading…" : "Load older messages"}</span>
        </button>
      )}

      {onSortChange && (
        <label className="flex items-center gap-1 bg-muted/60 hover:bg-muted border border-border rounded-lg px-2 py-0.5 text-xs transition-colors cursor-pointer">
          <ArrowUpDown className="w-3 h-3 text-muted-foreground" />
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

    {/* Counter & Snappy Pagination */}
    <div className="flex items-center gap-2 text-xs font-medium">
      <span className="text-muted-foreground font-mono tabular-nums">
        {totalCount.toLocaleString()} {totalCount === 1 ? "email" : "emails"}
      </span>
      {pageNumber !== undefined && (
        <div className="flex items-center gap-1 pl-2 border-l border-border">
          <span className="text-[11px] text-muted-foreground">Page {pageNumber}</span>
          <button
            type="button"
            onClick={onPreviousPage}
            disabled={!hasPreviousPage}
            className="rounded-lg p-1 hover:bg-muted hover:text-foreground disabled:opacity-30 disabled:cursor-not-allowed active:scale-95 transition-all"
            aria-label="Previous message page"
            title="Previous page"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={onNextPage}
            disabled={!hasNextPage}
            className="rounded-lg p-1 hover:bg-muted hover:text-foreground disabled:opacity-30 disabled:cursor-not-allowed active:scale-95 transition-all"
            aria-label="Next message page"
            title="Next page"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      )}
    </div>
  </div>
);
