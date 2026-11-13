import React, { useState, useRef, useEffect } from "react";
import {
  Menu,
  Search,
  Settings,
  Sparkles,
  Bot,
  RefreshCw,
  SlidersHorizontal,
  X,
  Check,
  Sun,
  Moon,
  Keyboard,
} from "lucide-react";

interface HeaderProps {
  searchQuery: string;
  onSearchChange: (q: string) => void;
  activeFilter?: string;
  onSelectFilter?: (filter: string) => void;
  onToggleSidebar?: () => void;
  onOpenSettings?: () => void;
  onOpenShortcuts?: () => void;
  onToggleTasks?: () => void;
  onOpenAssistant?: () => void;
  onManualSync?: () => void;
  isSyncing?: boolean;
  pendingTasksCount?: number;
  theme?: "light" | "dark";
  onToggleTheme?: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  searchQuery,
  onSearchChange,
  activeFilter = "all",
  onSelectFilter,
  onToggleSidebar,
  onOpenSettings,
  onOpenShortcuts,
  onToggleTasks,
  onOpenAssistant,
  onManualSync,
  isSyncing = false,
  pendingTasksCount = 0,
  theme = "light",
  onToggleTheme,
}) => {
  const [isFilterMenuOpen, setIsFilterMenuOpen] = useState(false);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const filterDropdownRef = useRef<HTMLDivElement>(null);

  const quickFilters = [
    { id: "all", label: "All Messages", desc: "Show complete inbox stream" },
    { id: "urgent", label: "🚨 Important", desc: "High priority & time-sensitive emails" },
    { id: "reply_soon", label: "💬 Needs Reply", desc: "Awaiting your response" },
    { id: "action_req", label: "⚡ To-Do Items", desc: "Emails requiring tasks or steps" },
    { id: "career", label: "💼 Work & Career", desc: "Recruiting, applications & updates" },
    { id: "security", label: "🔒 Security & Alerts", desc: "Sign-in, 2FA & account notices" },
  ];

  // Close filter dropdown on outside click
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (
        filterDropdownRef.current &&
        !filterDropdownRef.current.contains(event.target as Node)
      ) {
        setIsFilterMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  // Global Ctrl+K / Cmd+K search focus shortcut
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        searchInputRef.current?.focus();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  const activeFilterObj = quickFilters.find((f) => f.id === activeFilter);
  const isCustomFilterActive = activeFilter !== "all";

  return (
    <header className="h-16 px-4 flex items-center justify-between gap-4 bg-background border-b border-border select-none text-foreground transition-colors duration-200">
      {/* Left: Navigation Toggle & Brand */}
      <div className="flex items-center gap-3 min-w-[240px] shrink-0">
        <button
          type="button"
          onClick={onToggleSidebar}
          className="p-2 rounded-xl hover:bg-accent text-muted-foreground hover:text-foreground transition-colors"
          title="Toggle navigation sidebar"
          aria-label="Toggle navigation drawer"
        >
          <Menu className="w-5 h-5" />
        </button>

        {/* Zeny Brand Identity */}
        <div className="flex items-center gap-2.5">
          <img
            src="/zeny-icon.png"
            alt="Zeny"
            className="w-9 h-9 object-contain drop-shadow-xs"
          />
          <div className="flex flex-col">
            <div className="flex items-center gap-1.5">
              <span className="text-lg font-bold tracking-tight text-foreground font-sans">
                Zeny
              </span>
              <span className="text-[10px] px-1.5 py-0.5 rounded-md bg-primary/10 text-primary font-semibold tracking-wider uppercase font-mono border border-primary/20">
                AI
              </span>
            </div>
            <span className="text-[10px] text-muted-foreground font-medium -mt-0.5">
              Smart Workspace
            </span>
          </div>
        </div>
      </div>

      {/* Center: ONE Clean, Spacious Search Bar */}
      <div className="flex-1 max-w-2xl mx-auto flex items-center justify-center relative">
        <div className="relative flex items-center w-full bg-muted/40 hover:bg-muted/60 focus-within:bg-card focus-within:ring-2 focus-within:ring-primary/20 focus-within:border-primary focus-within:shadow-md rounded-full px-4 py-2.5 transition-all border border-border/80">
          <Search className="w-4 h-4 text-muted-foreground shrink-0 mr-3" />

          {/* Active Filter Pill inside Search Bar if active */}
          {isCustomFilterActive && (
            <div className="flex items-center gap-1 bg-primary/10 text-primary text-[11px] font-semibold px-2 py-0.5 rounded-full mr-2 shrink-0 border border-primary/20">
              <span>{activeFilterObj?.label}</span>
              <button
                type="button"
                onClick={() => onSelectFilter?.("all")}
                className="hover:text-destructive rounded-full"
                title="Remove filter"
                aria-label="Remove filter"
              >
                <X className="w-3 h-3" />
              </button>
            </div>
          )}

          <input
            ref={searchInputRef}
            id="global-search-input"
            type="text"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Search messages, topics, senders... (/ to search)"
            className="w-full bg-transparent border-none outline-none text-xs text-foreground placeholder:text-muted-foreground"
            aria-label="Search unified mail"
          />

          <div className="flex items-center gap-1.5 shrink-0 ml-2">
            {searchQuery && (
              <button
                type="button"
                onClick={() => onSearchChange("")}
                className="p-1 rounded-full hover:bg-accent text-muted-foreground hover:text-foreground transition-colors"
                title="Clear search query"
                aria-label="Clear search query"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}

            {/* Ctrl+K shortcut badge */}
            <span className="hidden sm:inline-flex items-center px-1.5 py-0.5 rounded bg-muted text-[10px] font-mono text-muted-foreground border border-border">
              Ctrl+K
            </span>

            {/* Filter Toggle Button */}
            <div className="relative" ref={filterDropdownRef}>
              <button
                type="button"
                onClick={() => setIsFilterMenuOpen(!isFilterMenuOpen)}
                className={`p-1.5 rounded-full transition-colors relative ${
                  isCustomFilterActive
                    ? "bg-primary text-primary-foreground hover:bg-primary/90"
                    : "hover:bg-accent text-muted-foreground hover:text-foreground"
                }`}
                title="Filter options"
                aria-label="Filter options"
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                {isCustomFilterActive && (
                  <span className="absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full bg-emerald-500 border border-card" />
                )}
              </button>

              {/* Filter Options Dropdown Popover */}
              {isFilterMenuOpen && (
                <div className="absolute right-0 top-full mt-2 w-64 bg-card rounded-xl shadow-xl border border-border py-2 z-50 animate-in fade-in slide-in-from-top-1 duration-150">
                  <div className="px-3 py-1.5 border-b border-border text-[11px] font-bold text-muted-foreground uppercase tracking-wider">
                    Quick Filter Messages
                  </div>
                  <div className="py-1">
                    {quickFilters.map((qf) => {
                      const isSelected = activeFilter === qf.id;
                      return (
                        <button
                          key={qf.id}
                          type="button"
                          onClick={() => {
                            onSelectFilter?.(qf.id);
                            setIsFilterMenuOpen(false);
                          }}
                          className={`w-full px-3 py-2 text-left flex items-center justify-between text-xs hover:bg-accent transition-colors ${
                            isSelected
                              ? "bg-primary/10 text-primary font-semibold"
                              : "text-foreground"
                          }`}
                        >
                          <div className="flex flex-col">
                            <span className="font-medium">{qf.label}</span>
                            <span className="text-[10px] text-muted-foreground">{qf.desc}</span>
                          </div>
                          {isSelected && <Check className="w-4 h-4 text-primary" />}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Right Controls: Status + Theme Toggle + AI Assistant + Tasks + Sync + Settings */}
      <div className="flex items-center gap-2 min-w-[240px] justify-end shrink-0">
        {/* Status Badge */}
        <div className="hidden lg:flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/20 text-[11px] font-medium text-emerald-600 dark:text-emerald-400 shadow-2xs">
          <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
          <span>Active &amp; Secure</span>
        </div>

        {/* 🌓 Theme Toggle */}
        <button
          type="button"
          onClick={onToggleTheme}
          className="p-2 rounded-xl hover:bg-accent text-muted-foreground hover:text-foreground transition-all"
          title={theme === "dark" ? "Switch to Light Theme" : "Switch to Dark Theme"}
          aria-label={theme === "dark" ? "Switch to Light Theme" : "Switch to Dark Theme"}
        >
          {theme === "dark" ? (
            <Sun className="w-5 h-5 text-amber-400 rotate-0 transition-transform duration-300 hover:rotate-45" />
          ) : (
            <Moon className="w-5 h-5 text-indigo-500 rotate-0 transition-transform duration-300 hover:-rotate-12" />
          )}
        </button>

        {/* 🤖 AI Assistant */}
        <button
          type="button"
          onClick={onOpenAssistant}
          className="p-2 rounded-xl hover:bg-primary/10 text-muted-foreground hover:text-primary transition-colors"
          title="Ask AI Assistant about emails"
          aria-label="Open email assistant"
        >
          <Bot className="w-5 h-5" />
        </button>

        {/* ✦ Action Items */}
        <button
          type="button"
          onClick={onToggleTasks}
          className="p-2 rounded-xl hover:bg-primary/10 text-muted-foreground hover:text-primary transition-colors relative"
          title="Action Items & Follow-ups"
          aria-label="AI Action Items"
        >
          <Sparkles className="w-5 h-5" />
          {pendingTasksCount > 0 && (
            <span className="absolute -top-0.5 -right-0.5 w-4 h-4 rounded-full bg-destructive text-destructive-foreground text-[9px] font-bold flex items-center justify-center shadow-xs">
              {pendingTasksCount}
            </span>
          )}
        </button>

        {/* 🔄 Sync Now */}
        <button
          type="button"
          onClick={onManualSync}
          disabled={isSyncing}
          className="p-2 rounded-xl hover:bg-accent text-muted-foreground hover:text-foreground transition-colors disabled:opacity-50"
          title="Check for New Mail Now"
          aria-label="Sync Now"
        >
          <RefreshCw className={`w-4 h-4 ${isSyncing ? "animate-spin text-primary" : ""}`} />
        </button>

        {/* ⌨️ Keyboard Shortcuts */}
        {onOpenShortcuts && (
          <button
            type="button"
            onClick={onOpenShortcuts}
            className="p-2 rounded-xl hover:bg-accent text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
            title="Keyboard Shortcuts (?)"
            aria-label="Keyboard Shortcuts"
          >
            <Keyboard className="w-5 h-5" />
          </button>
        )}

        {/* ⚙️ Settings */}
        <button
          type="button"
          onClick={onOpenSettings}
          className="p-2 rounded-xl hover:bg-accent text-muted-foreground hover:text-foreground transition-colors"
          title="Settings & Accounts"
          aria-label="Open Settings"
        >
          <Settings className="w-5 h-5" />
        </button>
      </div>
    </header>
  );
};
