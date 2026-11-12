import React, { useState } from "react";
import {
  Inbox,
  Mail,
  MailOpen,
  AlertTriangle,
  MessageSquareReply,
  CheckCircle2,
  ShieldAlert,
  Briefcase,
  GraduationCap,
  Code2,
  CreditCard,
  ShoppingBag,
  Users,
  Shield,
  ChevronDown,
  ChevronRight,
  Plus,
  Settings,
  Layers,
} from "lucide-react";
import { AccountItem } from "../../types";
import { CATEGORY_DEFINITIONS } from "../../services/classificationEngine";

interface SidebarProps {
  currentView: string;
  onSelectView: (viewId: string) => void;
  accounts: AccountItem[];
  selectedAccountId: string | "all";
  onSelectAccount: (accountId: string | "all") => void;
  onOpenSettings: () => void;
  onOpenCompose?: () => void;
  unreadCount?: number;
  urgentCount?: number;
  replySoonCount?: number;
  actionReqCount?: number;
  isCollapsed?: boolean;
}

export const Sidebar: React.FC<SidebarProps> = ({
  currentView,
  onSelectView,
  accounts,
  selectedAccountId,
  onSelectAccount,
  onOpenSettings,
  onOpenCompose,
  unreadCount = 0,
  urgentCount = 0,
  replySoonCount = 0,
  actionReqCount = 0,
  isCollapsed = false,
}) => {
  const [isAccountsMenuOpen, setIsAccountsMenuOpen] = useState(false);
  const [expandedCategories, setExpandedCategories] = useState<Record<string, boolean>>({
    career_and_professional: true,
    education_and_academics: false,
    development_and_projects: false,
    finance_and_billing: false,
    commerce_and_orders: false,
    personal_and_social: false,
    security_and_system: false,
  });

  const toggleCategory = (catKey: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setExpandedCategories((prev) => ({
      ...prev,
      [catKey]: !prev[catKey],
    }));
  };

  const selectedAccount =
    selectedAccountId === "all"
      ? null
      : accounts.find((a) => a.id === selectedAccountId);

  return (
    <aside
      className={`h-full bg-[#F8FAFD] dark:bg-[#0B0F19] flex flex-col justify-between py-3 select-none transition-all duration-200 border-r border-[#E0E2EC] dark:border-slate-800/80 ${
        isCollapsed ? "w-18 px-2" : "w-64 px-3"
      }`}
    >
      <div className="flex flex-col gap-3 overflow-hidden flex-1">
        {/* Account Scope Selector */}
        {!isCollapsed ? (
          <div className="relative">
            <button
              type="button"
              onClick={() => setIsAccountsMenuOpen(!isAccountsMenuOpen)}
              className="w-full flex items-center justify-between p-2.5 rounded-xl bg-white dark:bg-slate-800/80 border border-[#E0E2EC] dark:border-slate-700/60 hover:border-[#0B57D0] dark:hover:border-blue-500 shadow-2xs transition-all text-left"
            >
              <div className="flex items-center gap-2.5 overflow-hidden">
                <div
                  className="w-3 h-3 rounded-full shrink-0 ring-2 ring-white dark:ring-slate-800 shadow-xs"
                  style={{
                    backgroundColor: selectedAccount ? selectedAccount.color || "#0B57D0" : "#0B57D0",
                  }}
                />
                <div className="flex flex-col overflow-hidden">
                  <span className="text-xs font-bold text-[#1F1F1F] dark:text-slate-100 truncate">
                    {selectedAccountId === "all" ? "All Accounts" : selectedAccount?.email_address}
                  </span>
                  <span className="text-[10px] text-[#747775] dark:text-slate-400 truncate">
                    {selectedAccountId === "all"
                      ? `${accounts.length} Google Account${accounts.length === 1 ? "" : "s"} Connected`
                      : "Filtered Inbox"}
                  </span>
                </div>
              </div>
              <ChevronDown className="w-4 h-4 text-[#747775] dark:text-slate-400 shrink-0" />
            </button>

            {/* Account Switcher Dropdown */}
            {isAccountsMenuOpen && (
              <div className="absolute top-full left-0 right-0 mt-1.5 bg-white dark:bg-slate-900 border border-[#E0E2EC] dark:border-slate-800 rounded-xl shadow-xl z-50 py-1.5 max-h-60 overflow-y-auto">
                <button
                  type="button"
                  onClick={() => {
                    onSelectAccount("all");
                    setIsAccountsMenuOpen(false);
                  }}
                  className={`w-full flex items-center gap-2.5 px-3 py-2 text-xs font-semibold hover:bg-[#F2F6FC] dark:hover:bg-slate-800 transition-colors ${
                    selectedAccountId === "all"
                      ? "text-[#0B57D0] dark:text-blue-400 bg-[#E8F0FE]/60 dark:bg-blue-950/50 font-bold"
                      : "text-[#1F1F1F] dark:text-slate-200"
                  }`}
                >
                  <Layers className="w-4 h-4 text-[#0B57D0] dark:text-blue-400" />
                  <span>All Accounts (Unified Inbox)</span>
                </button>

                <div className="my-1 border-t border-[#F2F4F7] dark:border-slate-800" />

                {accounts.map((acc) => (
                  <button
                    key={acc.id}
                    type="button"
                    onClick={() => {
                      onSelectAccount(acc.id);
                      setIsAccountsMenuOpen(false);
                    }}
                    className={`w-full flex items-center justify-between px-3 py-2 text-xs hover:bg-[#F2F6FC] dark:hover:bg-slate-800 transition-colors ${
                      selectedAccountId === acc.id
                        ? "text-[#0B57D0] dark:text-blue-400 bg-[#E8F0FE]/60 dark:bg-blue-950/50 font-bold"
                        : "text-[#444746] dark:text-slate-300"
                    }`}
                  >
                    <div className="flex items-center gap-2 truncate">
                      <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: acc.color }} />
                      <span className="truncate">{acc.email_address}</span>
                    </div>
                  </button>
                ))}

                <div className="my-1 border-t border-[#F2F4F7] dark:border-slate-800" />

                <button
                  type="button"
                  onClick={() => {
                    setIsAccountsMenuOpen(false);
                    onOpenSettings();
                  }}
                  className="w-full flex items-center gap-2 px-3 py-2 text-xs text-[#0B57D0] dark:text-blue-400 font-semibold hover:bg-[#F2F6FC] dark:hover:bg-slate-800"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Connect Another Account</span>
                </button>
              </div>
            )}
          </div>
        ) : (
          <div className="flex justify-center p-2">
            <div className="w-3 h-3 rounded-full bg-[#0B57D0] dark:bg-blue-500 ring-2 ring-white dark:ring-slate-800 shadow-xs" title="All Accounts" />
          </div>
        )}

        {/* Compose New Message Button */}
        {onOpenCompose && (
          <button
            type="button"
            onClick={onOpenCompose}
            className={`w-full flex items-center justify-center gap-2 rounded-xl bg-[#0B57D0] hover:bg-[#0842A0] text-white font-semibold text-xs shadow-xs transition-colors py-2.5 ${
              isCollapsed ? "px-2" : "px-4"
            }`}
            title="Compose message"
          >
            <Plus className="w-4 h-4 shrink-0" />
            {!isCollapsed && <span>Compose</span>}
          </button>
        )}

        {/* Scrollable Navigation Tree */}
        <div className="flex-1 overflow-y-auto pr-1 space-y-4">
          {/* Section 1: Mailbox */}
          <div>
            {!isCollapsed && (
              <span className="text-[10px] font-bold uppercase tracking-wider text-[#747775] dark:text-slate-400 px-2 block mb-1">
                Mailbox
              </span>
            )}
            <div className="space-y-0.5">
              <button
                type="button"
                onClick={() => onSelectView("stream:all")}
                className={`w-full flex items-center justify-between px-3 py-1.5 rounded-xl text-xs font-medium transition-colors ${
                  currentView === "stream:all"
                    ? "bg-[#D3E3FD] dark:bg-blue-950/80 text-[#001D35] dark:text-blue-300 font-bold shadow-2xs"
                    : "text-[#444746] dark:text-slate-300 hover:bg-black/5 dark:hover:bg-white/5"
                }`}
                title="All Mail"
              >
                <div className="flex items-center gap-2.5">
                  <Inbox className="w-4 h-4 shrink-0" />
                  {!isCollapsed && <span>All Mail</span>}
                </div>
              </button>

              <button
                type="button"
                onClick={() => onSelectView("stream:unread")}
                className={`w-full flex items-center justify-between px-3 py-1.5 rounded-xl text-xs font-medium transition-colors ${
                  currentView === "stream:unread"
                    ? "bg-[#D3E3FD] dark:bg-blue-950/80 text-[#001D35] dark:text-blue-300 font-bold shadow-2xs"
                    : "text-[#444746] dark:text-slate-300 hover:bg-black/5 dark:hover:bg-white/5"
                }`}
                title="Unread"
              >
                <div className="flex items-center gap-2.5">
                  <Mail className="w-4 h-4 shrink-0" />
                  {!isCollapsed && <span>Unread</span>}
                </div>
                {!isCollapsed && unreadCount > 0 && (
                  <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-[#0B57D0] text-white">
                    {unreadCount}
                  </span>
                )}
              </button>

              <button
                type="button"
                onClick={() => onSelectView("stream:read")}
                className={`w-full flex items-center justify-between px-3 py-1.5 rounded-xl text-xs font-medium transition-colors ${
                  currentView === "stream:read"
                    ? "bg-[#D3E3FD] dark:bg-blue-950/80 text-[#001D35] dark:text-blue-300 font-bold shadow-2xs"
                    : "text-[#444746] dark:text-slate-300 hover:bg-black/5 dark:hover:bg-white/5"
                }`}
                title="Read"
              >
                <div className="flex items-center gap-2.5">
                  <MailOpen className="w-4 h-4 shrink-0" />
                  {!isCollapsed && <span>Read</span>}
                </div>
              </button>
            </div>
          </div>

          {/* Section 2: Priorities & Actions */}
          <div>
            {!isCollapsed && (
              <span className="text-[10px] font-bold uppercase tracking-wider text-[#747775] dark:text-slate-400 px-2 block mb-1">
                Priorities &amp; Actions
              </span>
            )}
            <div className="space-y-0.5">
              <button
                type="button"
                onClick={() => onSelectView("action:urgent")}
                className={`w-full flex items-center justify-between px-3 py-1.5 rounded-xl text-xs font-medium transition-colors ${
                  currentView === "action:urgent"
                    ? "bg-[#FCE8E6] dark:bg-red-950/60 text-[#B3261E] dark:text-red-300 font-bold shadow-2xs"
                    : "text-[#444746] dark:text-slate-300 hover:bg-black/5 dark:hover:bg-white/5"
                }`}
                title="Important"
              >
                <div className="flex items-center gap-2.5">
                  <AlertTriangle className="w-4 h-4 text-[#B3261E] dark:text-red-400 shrink-0" />
                  {!isCollapsed && <span>🚨 Important</span>}
                </div>
                {!isCollapsed && urgentCount > 0 && (
                  <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-[#B3261E] text-white">
                    {urgentCount}
                  </span>
                )}
              </button>

              <button
                type="button"
                onClick={() => onSelectView("action:reply_soon")}
                className={`w-full flex items-center justify-between px-3 py-1.5 rounded-xl text-xs font-medium transition-colors ${
                  currentView === "action:reply_soon"
                    ? "bg-[#F3E8FD] dark:bg-purple-950/60 text-[#6E2594] dark:text-purple-300 font-bold shadow-2xs"
                    : "text-[#444746] dark:text-slate-300 hover:bg-black/5 dark:hover:bg-white/5"
                }`}
                title="Needs Reply"
              >
                <div className="flex items-center gap-2.5">
                  <MessageSquareReply className="w-4 h-4 text-[#6E2594] dark:text-purple-400 shrink-0" />
                  {!isCollapsed && <span>💬 Needs Reply</span>}
                </div>
                {!isCollapsed && replySoonCount > 0 && (
                  <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-[#6E2594] text-white">
                    {replySoonCount}
                  </span>
                )}
              </button>

              <button
                type="button"
                onClick={() => onSelectView("action:action_req")}
                className={`w-full flex items-center justify-between px-3 py-1.5 rounded-xl text-xs font-medium transition-colors ${
                  currentView === "action:action_req"
                    ? "bg-[#FEF7E0] dark:bg-amber-950/60 text-[#B06000] dark:text-amber-300 font-bold shadow-2xs"
                    : "text-[#444746] dark:text-slate-300 hover:bg-black/5 dark:hover:bg-white/5"
                }`}
                title="To-Do Items"
              >
                <div className="flex items-center gap-2.5">
                  <CheckCircle2 className="w-4 h-4 text-[#B06000] dark:text-amber-400 shrink-0" />
                  {!isCollapsed && <span>⚡ To-Do Items</span>}
                </div>
                {!isCollapsed && actionReqCount > 0 && (
                  <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-[#B06000] text-white">
                    {actionReqCount}
                  </span>
                )}
              </button>

              <button
                type="button"
                onClick={() => onSelectView("action:spam")}
                className={`w-full flex items-center justify-between px-3 py-1.5 rounded-xl text-xs font-medium transition-colors ${
                  currentView === "action:spam"
                    ? "bg-[#F1F3F4] dark:bg-slate-800 text-[#444746] dark:text-slate-200 font-bold"
                    : "text-[#747775] dark:text-slate-400 hover:bg-black/5 dark:hover:bg-white/5"
                }`}
                title="Spam & Filtered"
              >
                <div className="flex items-center gap-2.5">
                  <ShieldAlert className="w-4 h-4 text-[#747775] dark:text-slate-400 shrink-0" />
                  {!isCollapsed && <span>🛡️ Spam &amp; Filtered</span>}
                </div>
              </button>
            </div>
          </div>

          {/* Section 3: Smart Categories */}
          {!isCollapsed && (
            <div>
              <span className="text-[10px] font-bold uppercase tracking-wider text-[#747775] dark:text-slate-400 px-2 block mb-1">
                Categories
              </span>
              <div className="space-y-1">
                {Object.entries(CATEGORY_DEFINITIONS).map(([catKey, catData]) => {
                  const isExpanded = Boolean(expandedCategories[catKey]);
                  const isCatActive = currentView.startsWith(`cat:${catKey}`);

                  let CatIcon = Briefcase;
                  if (catKey === "education_and_academics") CatIcon = GraduationCap;
                  else if (catKey === "development_and_projects") CatIcon = Code2;
                  else if (catKey === "finance_and_billing") CatIcon = CreditCard;
                  else if (catKey === "commerce_and_orders") CatIcon = ShoppingBag;
                  else if (catKey === "personal_and_social") CatIcon = Users;
                  else if (catKey === "security_and_system") CatIcon = Shield;

                  return (
                    <div key={catKey} className="flex flex-col">
                      <button
                        type="button"
                        onClick={() => onSelectView(`cat:${catKey}`)}
                        className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-xl text-xs transition-colors ${
                          isCatActive && currentView === `cat:${catKey}`
                            ? "bg-[#D3E3FD] dark:bg-blue-950/80 text-[#001D35] dark:text-blue-300 font-bold shadow-2xs"
                            : "text-[#444746] dark:text-slate-300 hover:bg-black/5 dark:hover:bg-white/5"
                        }`}
                      >
                        <div className="flex items-center gap-2 truncate">
                          <CatIcon className="w-3.5 h-3.5 text-[#0B57D0] dark:text-blue-400 shrink-0" />
                          <span className="truncate font-medium">{catData.label}</span>
                        </div>
                        <div
                          onClick={(e) => toggleCategory(catKey, e)}
                          className="p-1 hover:bg-black/5 dark:hover:bg-white/10 rounded-lg text-[#747775] dark:text-slate-400"
                        >
                          {isExpanded ? (
                            <ChevronDown className="w-3.5 h-3.5" />
                          ) : (
                            <ChevronRight className="w-3.5 h-3.5" />
                          )}
                        </div>
                      </button>

                      {/* Subcategories */}
                      {isExpanded && (
                        <div className="pl-6 py-0.5 space-y-0.5 border-l border-[#E0E2EC] dark:border-slate-800 ml-3 mt-0.5">
                          {Object.entries(catData.subcategories).map(([subKey, subLabel]) => {
                            const isSubActive = currentView === `subcat:${subKey}`;
                            return (
                              <button
                                key={subKey}
                                type="button"
                                onClick={() => onSelectView(`subcat:${subKey}`)}
                                className={`w-full text-left px-2 py-1 rounded-lg text-[11px] truncate block transition-colors ${
                                  isSubActive
                                    ? "text-[#0B57D0] dark:text-blue-300 bg-[#E8F0FE] dark:bg-blue-950/70 font-bold"
                                    : "text-[#747775] dark:text-slate-400 hover:text-[#1F1F1F] dark:hover:text-slate-200 hover:bg-black/[0.03] dark:hover:bg-white/[0.03]"
                                }`}
                              >
                                {subLabel}
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Bottom Profile & Storage Card */}
      <div className="pt-2 border-t border-[#E0E2EC] dark:border-slate-800/80">
        {!isCollapsed ? (
          <div className="p-2.5 rounded-xl bg-white dark:bg-slate-800/80 border border-[#E0E2EC] dark:border-slate-700/60 shadow-2xs flex items-center justify-between">
            <div className="flex items-center gap-2.5 overflow-hidden">
              <div className="w-8 h-8 rounded-full bg-gradient-to-tr from-[#0B57D0] to-blue-500 text-white flex items-center justify-center font-bold text-xs shrink-0 shadow-xs">
                S
              </div>
              <div className="flex flex-col overflow-hidden">
                <span className="text-xs font-bold text-[#1F1F1F] dark:text-slate-100 truncate">SABARIVASAN E</span>
                <span className="text-[10px] text-[#137333] dark:text-emerald-400 font-medium truncate flex items-center gap-1">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#137333] dark:bg-emerald-400 animate-pulse" />
                  Encrypted Local Storage
                </span>
              </div>
            </div>
            <button
              type="button"
              onClick={onOpenSettings}
              className="p-1.5 rounded-lg hover:bg-[#F2F6FC] dark:hover:bg-slate-700 text-[#444746] dark:text-slate-300 transition-colors"
              title="Open Settings & Preferences"
            >
              <Settings className="w-4 h-4" />
            </button>
          </div>
        ) : (
          <div
            onClick={onOpenSettings}
            className="w-8 h-8 rounded-full bg-gradient-to-tr from-[#0B57D0] to-blue-500 text-white flex items-center justify-center font-bold text-xs mx-auto cursor-pointer shadow-xs hover:scale-105 transition-transform"
            title="SABARIVASAN E (Settings)"
          >
            S
          </div>
        )}
      </div>
    </aside>
  );
};
