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
    { id: "urgent", label: "🚨 Important", desc: "High priority & critical emails" },
    { id: "reply_soon", label: "💬 Needs Reply", desc: "Awaiting your response" },
    { id: "action_req", label: "⚡ To-Do Items", desc: "Tasks requiring action" },
    { id: "career", label: "💼 Work & Career", desc: "Professional & project updates" },
    { id: "security", label: "🔒 Security & Alerts", desc: "Authentication & alerts" },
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
    <header
      data-tauri-drag-region
      className="relative z-50 h-14 shrink-0 px-4 flex items-center justify-between gap-4 bg-background/95 backdrop-blur-md border-b border-border select-none text-foreground transition-colors duration-200"
    >
      {/* Left: Sidebar Toggle + Brand Identity */}
      <div className="flex items-center gap-3 min-w-[200px] shrink-0">
        <button
          type="button"
          onClick={onToggleSidebar}
          className="p-2 rounded-xl hover:bg-muted text-muted-foreground hover:text-foreground active:scale-95 transition-all"
          title="Toggle sidebar"
          aria-label="Toggle navigation drawer"
        >
          <Menu className="w-5 h-5" />
        </button>

        <div className="flex items-center gap-2.5">
          <div className="w-10 h-10 rounded-xl bg-card border border-border shadow-2xs flex items-center justify-center p-1">
            <img
              src="/zeny-icon.png"
              alt="ZENY"
              className="w-8 h-8 object-contain select-none"
            />
          </div>
          <div className="flex flex-col">
            <span className="text-base font-black tracking-tight text-foreground font-sans leading-none">
              ZENY
            </span>
            <span className="text-[10px] font-medium text-muted-foreground tracking-wide">
              Your email, in order
            </span>
          </div>
        </div>
      </div>

      {/* Center: Command Palette Styled Search Bar */}
      <div className="flex-1 max-w-xl mx-auto flex items-center justify-center relative">
        <div className="relative flex items-center w-full bg-card hover:bg-card/90 focus-within:ring-2 focus-within:ring-primary/25 focus-within:border-primary rounded-2xl px-3.5 py-2 transition-all border border-border shadow-2xs">
          <Search className="w-4 h-4 text-muted-foreground shrink-0 mr-2.5" />

          {/* Active Filter Pill inside Search Bar */}
          {isCustomFilterActive && (
            <div className="flex items-center gap-1 bg-primary text-primary-foreground text-[10px] font-bold px-2 py-0.5 rounded-lg mr-2 shrink-0 shadow-2xs">
              <span>{activeFilterObj?.label}</span>
              <button
                type="button"
                onClick={() => onSelectFilter?.("all")}
                className="hover:opacity-75 rounded-full ml-0.5"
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
            placeholder="Search email and reminders… (Ctrl+K)"
            className="w-full bg-transparent border-none outline-none text-xs text-foreground placeholder:text-muted-foreground/80 font-normal"
            aria-label="Search unified mail"
          />

          <div className="flex items-center gap-1.5 shrink-0 ml-2">
            {searchQuery && (
              <button
                type="button"
                onClick={() => onSearchChange("")}
                className="p-1 rounded-md hover:bg-muted text-muted-foreground hover:text-foreground transition-colors"
                title="Clear search query"
                aria-label="Clear search query"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}

            <kbd className="hidden sm:inline-flex items-center px-1.5 py-0.5 rounded-md bg-muted text-[10px] font-mono text-muted-foreground border border-border shadow-2xs">
              Ctrl+K
            </kbd>

            {/* Quick Filter Menu Trigger */}
            <div className="relative" ref={filterDropdownRef}>
              <button
                type="button"
                onClick={() => setIsFilterMenuOpen(!isFilterMenuOpen)}
                className={`p-1.5 rounded-lg transition-all active:scale-95 relative ${
                  isCustomFilterActive
                    ? "bg-primary text-primary-foreground"
                    : "hover:bg-muted text-muted-foreground hover:text-foreground"
                }`}
                title="Filter options"
                aria-label="Filter options"
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                {isCustomFilterActive && (
                  <span className="absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full bg-emerald-500 ring-2 ring-card" />
                )}
              </button>

              {/* Filter Dropdown */}
              {isFilterMenuOpen && (
                <div className="absolute right-0 top-full mt-2 w-64 bg-card rounded-2xl shadow-elevation-3 border border-border py-2 z-50 animate-kinetic-scale">
                  <div className="px-3 py-1.5 border-b border-border text-[10px] font-bold text-muted-foreground uppercase tracking-wider">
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
                          className={`w-full px-3 py-2 text-left flex items-center justify-between text-xs hover:bg-muted/70 transition-colors ${
                            isSelected
                              ? "bg-primary/10 text-primary font-bold"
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

      {/* Right Controls: Theme Toggle + Shortcuts + AI Assistant + Tasks + Sync + Settings */}
      <div className="flex items-center gap-1.5 min-w-[200px] justify-end shrink-0" data-tauri-drag-region="false">
        {/* Theme Inversion Switcher */}
        <button
          type="button"
          onClick={onToggleTheme}
          className="p-2 rounded-xl hover:bg-muted text-muted-foreground hover:text-foreground active:scale-95 transition-all border border-transparent hover:border-border"
          title={theme === "dark" ? "Switch to light appearance" : "Switch to dark appearance"}
          aria-label={theme === "dark" ? "Switch to light appearance" : "Switch to dark appearance"}
          aria-pressed={theme === "dark"}
        >
          {theme === "dark" ? (
            <Sun className="w-4 h-4 text-amber-300 transition-transform duration-300 hover:rotate-45" />
          ) : (
            <Moon className="w-4 h-4 text-foreground transition-transform duration-300 hover:-rotate-12" />
          )}
        </button>

        {/* Keyboard Shortcuts Trigger */}
        {onOpenShortcuts && (
          <button
            type="button"
            onClick={onOpenShortcuts}
            className="p-2 rounded-xl hover:bg-muted text-muted-foreground hover:text-foreground active:scale-95 transition-all border border-transparent hover:border-border hidden md:inline-flex"
            title="Keyboard Shortcuts (?)"
            aria-label="Keyboard Shortcuts"
          >
            <Keyboard className="w-4 h-4" />
          </button>
        )}

        {/* Zendaya AI Assistant Button */}
        <button
          type="button"
          onClick={onOpenAssistant}
          className="px-2.5 py-1.5 rounded-xl bg-primary/10 hover:bg-primary/15 text-primary border border-primary/20 flex items-center gap-1.5 text-xs font-semibold active:scale-95 transition-all shadow-2xs"
          title="Open Zendaya AI Workspace"
          aria-label="Open Zendaya AI"
        >
          <Bot className="w-3.5 h-3.5" />
          <span className="hidden lg:inline">Zendaya</span>
        </button>

        {/* Action Items Trigger */}
        <button
          type="button"
          onClick={onToggleTasks}
          className="p-2 rounded-xl hover:bg-muted text-muted-foreground hover:text-foreground active:scale-95 transition-all relative border border-transparent hover:border-border"
          title="Action Items & Follow-ups"
          aria-label="Action Items"
        >
          <Sparkles className="w-4 h-4" />
          {pendingTasksCount > 0 && (
            <span className="absolute -top-0.5 -right-0.5 w-4 h-4 rounded-full bg-amber-500 text-white text-[9px] font-bold flex items-center justify-center shadow-xs">
              {pendingTasksCount}
            </span>
          )}
        </button>

        {/* Manual Mailbox Sync */}
        <button
          type="button"
          onClick={onManualSync}
          disabled={isSyncing}
          className="p-2 rounded-xl hover:bg-muted text-muted-foreground hover:text-foreground active:scale-95 transition-all disabled:opacity-50 border border-transparent hover:border-border"
          title="Sync Mailboxes Now"
          aria-label="Sync Mailboxes"
        >
          <RefreshCw className={`w-4 h-4 ${isSyncing ? "animate-spin text-primary" : ""}`} />
        </button>

        {/* In-Workspace Brain Console & Settings Trigger */}
        <button
          type="button"
          onClick={onOpenSettings}
          className="p-2 rounded-xl hover:bg-muted text-muted-foreground hover:text-foreground active:scale-95 transition-all border border-transparent hover:border-border"
          title="Settings"
          aria-label="Open settings"
        >
          <Settings className="w-4 h-4" />
        </button>
      </div>
    </header>
  );
};
