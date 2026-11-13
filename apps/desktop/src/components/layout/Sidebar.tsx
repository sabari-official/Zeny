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
      className={`h-full bg-background flex flex-col justify-between py-3 select-none transition-all duration-200 border-r border-border text-foreground ${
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
              className="w-full flex items-center justify-between p-2.5 rounded-xl bg-card border border-border hover:border-primary shadow-2xs transition-all text-left"
              aria-expanded={isAccountsMenuOpen}
              aria-label="Select Google account scope"
            >
              <div className="flex items-center gap-2.5 overflow-hidden">
                <div
                  className="w-3 h-3 rounded-full shrink-0 ring-2 ring-background shadow-xs"
                  style={{
                    backgroundColor: selectedAccount ? selectedAccount.color || "#2563eb" : "#2563eb",
                  }}
                />
                <div className="flex flex-col overflow-hidden">
                  <span className="text-xs font-bold text-foreground truncate">
                    {selectedAccountId === "all" ? "All Accounts" : selectedAccount?.email_address}
                  </span>
                  <span className="text-[10px] text-muted-foreground truncate">
                    {selectedAccountId === "all"
                      ? `${accounts.length} Google Account${accounts.length === 1 ? "" : "s"} Connected`
                      : "Filtered Inbox"}
                  </span>
                </div>
              </div>
              <ChevronDown className="w-4 h-4 text-muted-foreground shrink-0" />
            </button>

            {/* Account Switcher Dropdown */}
            {isAccountsMenuOpen && (
              <div className="absolute top-full left-0 right-0 mt-1.5 bg-card border border-border rounded-xl shadow-xl z-50 py-1.5 max-h-60 overflow-y-auto">
                <button
                  type="button"
                  onClick={() => {
                    onSelectAccount("all");
                    setIsAccountsMenuOpen(false);
                  }}
                  className={`w-full flex items-center gap-2.5 px-3 py-2 text-xs font-semibold hover:bg-accent transition-colors ${
                    selectedAccountId === "all"
                      ? "text-primary bg-primary/10 font-bold"
                      : "text-foreground"
                  }`}
                >
                  <Layers className="w-4 h-4 text-primary" />
                  <span>All Accounts (Unified Inbox)</span>
                </button>

                <div className="my-1 border-t border-border" />

                {accounts.map((acc) => (
                  <button
                    key={acc.id}
                    type="button"
                    onClick={() => {
                      onSelectAccount(acc.id);
                      setIsAccountsMenuOpen(false);
                    }}
                    className={`w-full flex items-center justify-between px-3 py-2 text-xs hover:bg-accent transition-colors ${
                      selectedAccountId === acc.id
                        ? "text-primary bg-primary/10 font-bold"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    <div className="flex items-center gap-2 truncate">
                      <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: acc.color }} />
                      <span className="truncate">{acc.email_address}</span>
                    </div>
                  </button>
                ))}

                <div className="my-1 border-t border-border" />

                <button
                  type="button"
                  onClick={() => {
                    setIsAccountsMenuOpen(false);
                    onOpenSettings();
                  }}
                  className="w-full flex items-center gap-2 px-3 py-2 text-xs text-primary font-semibold hover:bg-accent"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Connect Another Account</span>
                </button>
              </div>
            )}
          </div>
        ) : (
          <div className="flex justify-center p-2">
            <div className="w-3 h-3 rounded-full bg-primary ring-2 ring-background shadow-xs" title="All Accounts" />
          </div>
        )}

        {/* Compose New Message Button */}
        {onOpenCompose && (
          <button
            type="button"
            onClick={onOpenCompose}
            className={`w-full flex items-center justify-center gap-2 rounded-xl bg-primary hover:bg-primary/90 text-primary-foreground font-semibold text-xs shadow-xs transition-colors py-2.5 ${
              isCollapsed ? "px-2" : "px-4"
            }`}
            title="Compose message"
            aria-label="Compose new message"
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
              <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground px-2 block mb-1">
                Mailbox
              </span>
            )}
            <div className="space-y-0.5">
              <button
                type="button"
                onClick={() => onSelectView("stream:all")}
                className={`w-full flex items-center justify-between px-3 py-1.5 rounded-xl text-xs font-medium transition-colors ${
                  currentView === "stream:all"
                    ? "bg-primary/10 text-primary font-bold shadow-2xs"
                    : "text-muted-foreground hover:text-foreground hover:bg-accent"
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
                    ? "bg-primary/10 text-primary font-bold shadow-2xs"
                    : "text-muted-foreground hover:text-foreground hover:bg-accent"
                }`}
                title="Unread"
              >
                <div className="flex items-center gap-2.5">
                  <Mail className="w-4 h-4 shrink-0" />
                  {!isCollapsed && <span>Unread</span>}
                </div>
                {!isCollapsed && unreadCount > 0 && (
                  <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-primary text-primary-foreground">
                    {unreadCount}
                  </span>
                )}
              </button>

              <button
                type="button"
                onClick={() => onSelectView("stream:read")}
                className={`w-full flex items-center justify-between px-3 py-1.5 rounded-xl text-xs font-medium transition-colors ${
                  currentView === "stream:read"
                    ? "bg-primary/10 text-primary font-bold shadow-2xs"
                    : "text-muted-foreground hover:text-foreground hover:bg-accent"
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
              <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground px-2 block mb-1">
                Priorities &amp; Actions
              </span>
            )}
            <div className="space-y-0.5">
              <button
                type="button"
                onClick={() => onSelectView("action:urgent")}
                className={`w-full flex items-center justify-between px-3 py-1.5 rounded-xl text-xs font-medium transition-colors ${
                  currentView === "action:urgent"
                    ? "bg-destructive/10 text-destructive font-bold shadow-2xs"
                    : "text-muted-foreground hover:text-foreground hover:bg-accent"
                }`}
                title="Important"
              >
                <div className="flex items-center gap-2.5">
                  <AlertTriangle className="w-4 h-4 text-destructive shrink-0" />
                  {!isCollapsed && <span>🚨 Important</span>}
                </div>
                {!isCollapsed && urgentCount > 0 && (
                  <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-destructive text-destructive-foreground">
                    {urgentCount}
                  </span>
                )}
              </button>

              <button
                type="button"
                onClick={() => onSelectView("action:reply_soon")}
                className={`w-full flex items-center justify-between px-3 py-1.5 rounded-xl text-xs font-medium transition-colors ${
                  currentView === "action:reply_soon"
                    ? "bg-primary/10 text-primary font-bold shadow-2xs"
                    : "text-muted-foreground hover:text-foreground hover:bg-accent"
                }`}
                title="Needs Reply"
              >
                <div className="flex items-center gap-2.5">
                  <MessageSquareReply className="w-4 h-4 text-primary shrink-0" />
                  {!isCollapsed && <span>💬 Needs Reply</span>}
                </div>
                {!isCollapsed && replySoonCount > 0 && (
                  <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-primary text-primary-foreground">
                    {replySoonCount}
                  </span>
                )}
              </button>

              <button
                type="button"
                onClick={() => onSelectView("action:action_req")}
                className={`w-full flex items-center justify-between px-3 py-1.5 rounded-xl text-xs font-medium transition-colors ${
                  currentView === "action:action_req"
                    ? "bg-amber-500/10 text-amber-600 dark:text-amber-400 font-bold shadow-2xs"
                    : "text-muted-foreground hover:text-foreground hover:bg-accent"
                }`}
                title="To-Do Items"
              >
                <div className="flex items-center gap-2.5">
                  <CheckCircle2 className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                  {!isCollapsed && <span>⚡ To-Do Items</span>}
                </div>
                {!isCollapsed && actionReqCount > 0 && (
                  <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-amber-600 text-white">
                    {actionReqCount}
                  </span>
                )}
              </button>

              <button
                type="button"
                onClick={() => onSelectView("action:spam")}
                className={`w-full flex items-center justify-between px-3 py-1.5 rounded-xl text-xs font-medium transition-colors ${
                  currentView === "action:spam"
                    ? "bg-muted text-foreground font-bold"
                    : "text-muted-foreground hover:text-foreground hover:bg-accent"
                }`}
                title="Spam & Filtered"
              >
                <div className="flex items-center gap-2.5">
                  <ShieldAlert className="w-4 h-4 text-muted-foreground shrink-0" />
                  {!isCollapsed && <span>🛡️ Spam &amp; Filtered</span>}
                </div>
              </button>
            </div>
          </div>

          {/* Section 3: Smart Categories */}
          {!isCollapsed && (
            <div>
              <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground px-2 block mb-1">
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
                            ? "bg-primary/10 text-primary font-bold shadow-2xs"
                            : "text-muted-foreground hover:text-foreground hover:bg-accent"
                        }`}
                      >
                        <div className="flex items-center gap-2 truncate">
                          <CatIcon className="w-3.5 h-3.5 text-primary shrink-0" />
                          <span className="truncate font-medium">{catData.label}</span>
                        </div>
                        <div
                          role="button"
                          aria-label={`Toggle ${catData.label} category`}
                          aria-expanded={isExpanded}
                          onClick={(e) => toggleCategory(catKey, e)}
                          className="p-1 hover:bg-black/5 dark:hover:bg-white/10 rounded-lg text-muted-foreground"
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
                        <div className="pl-6 py-0.5 space-y-0.5 border-l border-border ml-3 mt-0.5">
                          {Object.entries(catData.subcategories).map(([subKey, subLabel]) => {
                            const isSubActive = currentView === `subcat:${subKey}`;
                            return (
                              <button
                                key={subKey}
                                type="button"
                                onClick={() => onSelectView(`subcat:${subKey}`)}
                                className={`w-full text-left px-2 py-1 rounded-lg text-[11px] truncate block transition-colors ${
                                  isSubActive
                                    ? "text-primary bg-primary/10 font-bold"
                                    : "text-muted-foreground hover:text-foreground hover:bg-accent/50"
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
      <div className="pt-2 border-t border-border">
        {!isCollapsed ? (
          <div className="p-2.5 rounded-xl bg-card border border-border shadow-2xs flex items-center justify-between">
            <div className="flex items-center gap-2.5 overflow-hidden">
              <div className="w-8 h-8 rounded-full bg-primary text-primary-foreground flex items-center justify-center font-bold text-xs shrink-0 shadow-xs">
                S
              </div>
              <div className="flex flex-col overflow-hidden">
                <span className="text-xs font-bold text-foreground truncate">SABARIVASAN E</span>
                <span className="text-[10px] text-emerald-600 dark:text-emerald-400 font-medium truncate flex items-center gap-1">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                  Encrypted Local Storage
                </span>
              </div>
            </div>
            <button
              type="button"
              onClick={onOpenSettings}
              className="p-1.5 rounded-lg hover:bg-accent text-muted-foreground hover:text-foreground transition-colors"
              title="Open Settings & Preferences"
              aria-label="Open Settings and Preferences"
            >
              <Settings className="w-4 h-4" />
            </button>
          </div>
        ) : (
          <div
            role="button"
            aria-label="SABARIVASAN E Settings"
            onClick={onOpenSettings}
            className="w-8 h-8 rounded-full bg-primary text-primary-foreground flex items-center justify-center font-bold text-xs mx-auto cursor-pointer shadow-xs hover:scale-105 transition-transform"
            title="SABARIVASAN E (Settings)"
          >
            S
          </div>
        )}
      </div>
    </aside>
  );
};
