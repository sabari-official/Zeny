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
} from "lucide-react";

interface HeaderProps {
  searchQuery: string;
  onSearchChange: (q: string) => void;
  activeFilter?: string;
  onSelectFilter?: (filter: string) => void;
  onToggleSidebar?: () => void;
  onOpenSettings?: () => void;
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
    <header className="h-16 px-4 flex items-center justify-between gap-4 bg-[#F8FAFD] dark:bg-[#0B0F19] border-b border-[#E0E2EC] dark:border-slate-800/80 select-none text-[#1F1F1F] dark:text-slate-100 transition-colors duration-200">
      {/* Left: Navigation Toggle & Brand */}
      <div className="flex items-center gap-3 min-w-[240px] shrink-0">
        <button
          type="button"
          onClick={onToggleSidebar}
          className="p-2 rounded-xl hover:bg-black/5 dark:hover:bg-white/10 text-[#444746] dark:text-slate-300 transition-colors"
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
              <span className="text-lg font-bold tracking-tight text-[#1F1F1F] dark:text-white font-sans">
                Zeny
              </span>
              <span className="text-[10px] px-1.5 py-0.5 rounded-md bg-[#E8F0FE] dark:bg-blue-950/80 text-[#0B57D0] dark:text-blue-400 font-semibold tracking-wider uppercase font-mono border border-blue-200 dark:border-blue-900/50">
                AI
              </span>
            </div>
            <span className="text-[10px] text-[#747775] dark:text-slate-400 font-medium -mt-0.5">
              Smart Workspace
            </span>
          </div>
        </div>
      </div>

      {/* Center: ONE Clean, Spacious Search Bar */}
      <div className="flex-1 max-w-2xl mx-auto flex items-center justify-center relative">
        <div className="relative flex items-center w-full bg-[#EDF2FA] dark:bg-slate-800/70 hover:bg-[#E5EDF9] dark:hover:bg-slate-800 focus-within:bg-white dark:focus-within:bg-slate-900 focus-within:ring-2 focus-within:ring-[#0B57D0]/20 dark:focus-within:ring-blue-500/30 focus-within:border-[#0B57D0] dark:focus-within:border-blue-500 focus-within:shadow-md rounded-full px-4 py-2.5 transition-all border border-transparent dark:border-slate-700/50">
          <Search className="w-4 h-4 text-[#444746] dark:text-slate-400 shrink-0 mr-3" />

          {/* Active Filter Pill inside Search Bar if active */}
          {isCustomFilterActive && (
            <div className="flex items-center gap-1 bg-[#E8F0FE] dark:bg-blue-950/80 text-[#0B57D0] dark:text-blue-300 text-[11px] font-semibold px-2 py-0.5 rounded-full mr-2 shrink-0 border border-[#D2E3FC] dark:border-blue-800">
              <span>{activeFilterObj?.label}</span>
              <button
                type="button"
                onClick={() => onSelectFilter?.("all")}
                className="hover:text-[#B3261E] dark:hover:text-red-400 rounded-full"
                title="Remove filter"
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
            className="w-full bg-transparent border-none outline-none text-xs text-[#1F1F1F] dark:text-slate-100 placeholder-[#747775] dark:placeholder-slate-400"
            aria-label="Search unified mail"
          />

          <div className="flex items-center gap-1.5 shrink-0 ml-2">
            {searchQuery && (
              <button
                type="button"
                onClick={() => onSearchChange("")}
                className="p-1 rounded-full hover:bg-black/10 dark:hover:bg-white/10 text-[#444746] dark:text-slate-300 transition-colors"
                title="Clear search query"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}

            {/* Ctrl+K shortcut badge */}
            <span className="hidden sm:inline-flex items-center px-1.5 py-0.5 rounded bg-white/70 dark:bg-slate-700/60 border border-[#D0D4DC] dark:border-slate-600 text-[10px] font-mono text-[#747775] dark:text-slate-300">
              Ctrl+K
            </span>

            {/* Filter Toggle Button */}
            <div className="relative" ref={filterDropdownRef}>
              <button
                type="button"
                onClick={() => setIsFilterMenuOpen(!isFilterMenuOpen)}
                className={`p-1.5 rounded-full transition-colors relative ${
                  isCustomFilterActive
                    ? "bg-[#0B57D0] text-white hover:bg-[#0842A0]"
                    : "hover:bg-black/10 dark:hover:bg-white/10 text-[#444746] dark:text-slate-300"
                }`}
                title="Filter options"
                aria-label="Filter options"
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                {isCustomFilterActive && (
                  <span className="absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full bg-emerald-500 border border-white dark:border-slate-900" />
                )}
              </button>

              {/* Filter Options Dropdown Popover */}
              {isFilterMenuOpen && (
                <div className="absolute right-0 top-full mt-2 w-64 bg-white dark:bg-slate-900 rounded-xl shadow-xl border border-[#E0E2EC] dark:border-slate-800 py-2 z-50 animate-in fade-in slide-in-from-top-1 duration-150">
                  <div className="px-3 py-1.5 border-b border-[#F0F4F9] dark:border-slate-800 text-[11px] font-bold text-[#747775] dark:text-slate-400 uppercase tracking-wider">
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
                          className={`w-full px-3 py-2 text-left flex items-center justify-between text-xs hover:bg-[#F2F6FC] dark:hover:bg-slate-800 transition-colors ${
                            isSelected
                              ? "bg-[#E8F0FE] dark:bg-blue-950/70 text-[#0B57D0] dark:text-blue-300 font-semibold"
                              : "text-[#1F1F1F] dark:text-slate-200"
                          }`}
                        >
                          <div className="flex flex-col">
                            <span className="font-medium">{qf.label}</span>
                            <span className="text-[10px] text-[#747775] dark:text-slate-400">{qf.desc}</span>
                          </div>
                          {isSelected && <Check className="w-4 h-4 text-[#0B57D0] dark:text-blue-400" />}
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
        <div className="hidden lg:flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#E6F4EA] dark:bg-emerald-950/60 border border-[#CEEAD6] dark:border-emerald-800/80 text-[11px] font-medium text-[#137333] dark:text-emerald-400 shadow-2xs">
          <span className="w-2 h-2 rounded-full bg-[#137333] dark:bg-emerald-400 animate-pulse" />
          <span>Active &amp; Secure</span>
        </div>

        {/* 🌓 Theme Toggle */}
        <button
          type="button"
          onClick={onToggleTheme}
          className="p-2 rounded-xl hover:bg-black/5 dark:hover:bg-white/10 text-[#444746] dark:text-slate-300 transition-all"
          title={theme === "dark" ? "Switch to Light Theme" : "Switch to Dark Theme"}
          aria-label={theme === "dark" ? "Switch to Light Theme" : "Switch to Dark Theme"}
        >
          {theme === "dark" ? (
            <Sun className="w-5 h-5 text-amber-400 rotate-0 transition-transform duration-300 hover:rotate-45" />
          ) : (
            <Moon className="w-5 h-5 text-indigo-600 rotate-0 transition-transform duration-300 hover:-rotate-12" />
          )}
        </button>

        {/* 🤖 AI Assistant */}
        <button
          type="button"
          onClick={onOpenAssistant}
          className="p-2 rounded-xl hover:bg-[#E8F0FE] dark:hover:bg-blue-950/70 text-[#0B57D0] dark:text-blue-400 transition-colors"
          title="Ask AI Assistant about emails"
          aria-label="Open email assistant"
        >
          <Bot className="w-5 h-5" />
        </button>

        {/* ✦ Action Items */}
        <button
          type="button"
          onClick={onToggleTasks}
          className="p-2 rounded-xl hover:bg-[#E8F0FE] dark:hover:bg-blue-950/70 text-[#0B57D0] dark:text-blue-400 transition-colors relative"
          title="Action Items & Follow-ups"
          aria-label="AI Action Items"
        >
          <Sparkles className="w-5 h-5 text-[#0B57D0] dark:text-blue-400" />
          {pendingTasksCount > 0 && (
            <span className="absolute -top-0.5 -right-0.5 w-4 h-4 rounded-full bg-[#B3261E] text-white text-[9px] font-bold flex items-center justify-center shadow-xs">
              {pendingTasksCount}
            </span>
          )}
        </button>

        {/* 🔄 Sync Now */}
        <button
          type="button"
          onClick={onManualSync}
          disabled={isSyncing}
          className="p-2 rounded-xl hover:bg-black/5 dark:hover:bg-white/10 text-[#444746] dark:text-slate-300 transition-colors disabled:opacity-50"
          title="Check for New Mail Now"
          aria-label="Sync Now"
        >
          <RefreshCw className={`w-4 h-4 ${isSyncing ? "animate-spin text-[#0B57D0] dark:text-blue-400" : ""}`} />
        </button>

        {/* ⚙️ Settings */}
        <button
          type="button"
          onClick={onOpenSettings}
          className="p-2 rounded-xl hover:bg-black/5 dark:hover:bg-white/10 text-[#444746] dark:text-slate-300 transition-colors"
          title="Settings & Accounts"
          aria-label="Open Settings"
        >
          <Settings className="w-5 h-5" />
        </button>
      </div>
    </header>
  );
};
