import React, { useState, useRef } from "react";
import {
  Mail,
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
  Check,
} from "lucide-react";
import { AccountItem, CategorySummaryItem } from "../../types";
import { CATEGORY_DEFINITIONS } from "../../services/classificationEngine";

interface SidebarProps {
  currentView: string;
  onSelectView: (viewId: string) => void;
  accounts: AccountItem[];
  selectedAccountId: string;
  onSelectAccount: (accountId: string) => void;
  onOpenSettings: () => void;
  onOpenCompose?: () => void;
  categories?: CategorySummaryItem[];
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
  categories = [],
  unreadCount = 0,
  urgentCount = 0,
  replySoonCount = 0,
  actionReqCount = 0,
  isCollapsed = false,
}) => {
  const [isAccountsMenuOpen, setIsAccountsMenuOpen] = useState(false);
  const [sidebarWidth, setSidebarWidth] = useState<number>(() => {
    const saved = localStorage.getItem("zeny_sidebar_width");
    return saved ? Math.min(Math.max(parseInt(saved, 10), 190), 460) : 256;
  });
  const isResizingRef = useRef(false);

  const startResizing = (e: React.MouseEvent) => {
    e.preventDefault();
    isResizingRef.current = true;
    const onMouseMove = (moveEvent: MouseEvent) => {
      if (!isResizingRef.current) return;
      const newWidth = Math.min(Math.max(moveEvent.clientX, 190), 460);
      setSidebarWidth(newWidth);
    };
    const onMouseUp = () => {
      isResizingRef.current = false;
      window.removeEventListener("mousemove", onMouseMove);
      window.removeEventListener("mouseup", onMouseUp);
      setSidebarWidth((w) => {
        localStorage.setItem("zeny_sidebar_width", String(w));
        return w;
      });
    };
    window.addEventListener("mousemove", onMouseMove);
    window.addEventListener("mouseup", onMouseUp);
  };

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
    accounts.find((a) => a.id === selectedAccountId) || accounts[0];

  return (
    <aside
      style={isCollapsed ? undefined : { width: `${sidebarWidth}px` }}
      className={`h-full bg-background flex flex-col justify-between py-3 select-none transition-all duration-200 border-r border-border text-foreground relative shrink-0 ${isCollapsed ? "w-18 px-2" : "px-3"
        }`}
    >
      {!isCollapsed && (
        <div
          onMouseDown={startResizing}
          className="absolute top-0 -right-1.5 w-3 h-full cursor-col-resize hover:bg-primary/25 active:bg-primary/50 transition-all z-30 group flex items-center justify-center select-none"
          title="Drag to resize sidebar width"
        >
          <div className="w-1 h-12 rounded-full bg-border/80 group-hover:bg-primary group-active:bg-primary transition-all group-hover:scale-y-125 shadow-2xs" />
        </div>
      )}
      <div className="flex flex-col gap-3 overflow-hidden flex-1">
        {/* Account Scope Selector - Executive Redesign */}
        {!isCollapsed ? (
          <div className="relative">
            <button
              type="button"
              onClick={() => setIsAccountsMenuOpen(!isAccountsMenuOpen)}
              className="w-full flex items-center justify-between p-2 rounded-2xl bg-muted/40 hover:bg-muted/70 border border-border/80 hover:border-primary/40 shadow-xs transition-all text-left cursor-pointer group"
              aria-expanded={isAccountsMenuOpen}
              aria-label="Select Google account"
            >
              <div className="flex items-center gap-2.5 min-w-0 flex-1">
                {/* Account Avatar with status glow */}
                <div className="relative w-8 h-8 rounded-xl bg-card border border-border shadow-2xs flex items-center justify-center shrink-0">
                  <span className="text-xs font-black uppercase text-foreground">
                    {(selectedAccount?.email_address?.[0] || "U")}
                  </span>
                  <span
                    className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full border-2 border-card ring-1 ring-border"
                    style={{
                      backgroundColor: selectedAccount?.color || "#2563eb",
                    }}
                  />
                </div>

                <div className="flex flex-col min-w-0 flex-1">
                  <span className="text-xs font-black tracking-tight text-foreground truncate group-hover:text-primary transition-colors">
                    {selectedAccount?.email_address || "No Account"}
                  </span>
                  <span className="text-[10px] text-muted-foreground font-mono flex items-center gap-1 truncate">
                    Active Account
                  </span>
                </div>
              </div>

              <ChevronDown
                className={`w-3.5 h-3.5 text-muted-foreground shrink-0 transition-transform duration-200 ml-1 ${isAccountsMenuOpen ? "rotate-180 text-primary" : ""
                  }`}
              />
            </button>

            {/* Account Switcher Dropdown */}
            {isAccountsMenuOpen && (
              <div className="absolute top-full left-0 right-0 mt-2 bg-card/95 backdrop-blur-xl border border-border rounded-2xl shadow-2xl z-50 p-1.5 space-y-1 animate-in fade-in zoom-in-95 duration-150">
                <div className="px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                  Switch Account
                </div>

                <div className="space-y-0.5 max-h-48 overflow-y-auto">
                  {accounts.map((acc) => (
                    <button
                      key={acc.id}
                      type="button"
                      onClick={() => {
                        onSelectAccount(acc.id);
                        setIsAccountsMenuOpen(false);
                      }}
                      className={`w-full flex items-center justify-between px-2.5 py-2 rounded-xl text-xs transition-colors cursor-pointer ${selectedAccountId === acc.id
                        ? "text-primary bg-primary/10 font-bold"
                        : "text-muted-foreground hover:text-foreground hover:bg-muted"
                        }`}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className="w-2 h-2 rounded-full shrink-0"
                          style={{ backgroundColor: acc.color }}
                        />
                        <span className="truncate">{acc.email_address}</span>
                      </div>
                      {selectedAccountId === acc.id && (
                        <Check className="w-3.5 h-3.5 text-primary shrink-0 ml-1" />
                      )}
                    </button>
                  ))}
                </div>

                <div className="my-1 border-t border-border/60" />

                <button
                  type="button"
                  onClick={() => {
                    setIsAccountsMenuOpen(false);
                    onOpenSettings();
                  }}
                  className="w-full flex items-center gap-2 px-2.5 py-2 rounded-xl text-xs text-primary font-semibold hover:bg-primary/10 transition-colors cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Connect Another Account</span>
                </button>
              </div>
            )}
          </div>
        ) : (
          <div className="flex justify-center p-2">
            <button
              type="button"
              onClick={onOpenSettings}
              className="w-8 h-8 rounded-xl bg-card border border-border flex items-center justify-center text-xs font-bold text-foreground hover:border-primary transition-colors cursor-pointer"
              title={selectedAccount?.email_address || "Connected Account"}
            >
              {(selectedAccount?.email_address?.[0] || "U")}
            </button>
          </div>
        )}

        {/* Compose New Message Button */}
        {onOpenCompose && (
          <button
            type="button"
            onClick={onOpenCompose}
            className={`w-full flex items-center justify-center gap-2 rounded-xl bg-primary hover:bg-primary/90 text-primary-foreground font-semibold text-xs shadow-xs transition-colors py-2.5 ${isCollapsed ? "px-2" : "px-4"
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
          {/* Section 1: Executive Intelligence */}
          <div>
            {!isCollapsed && (
              <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground px-2 block mb-1">
                Executive Focus
              </span>
            )}
            <div className="space-y-0.5">
              <button
                type="button"
                onClick={() => onSelectView("stream:unread")}
                className={`w-full flex items-center justify-between px-3 py-1.5 rounded-xl text-xs font-medium transition-colors ${currentView === "stream:unread"
                  ? "bg-primary/10 text-primary font-bold shadow-2xs"
                  : "text-muted-foreground hover:text-foreground hover:bg-accent"
                  }`}
                title="Unread Messages"
              >
                <div className="flex items-center gap-2.5">
                  <Mail className="w-4 h-4 shrink-0" />
                  {!isCollapsed && <span>Unread Stream</span>}
                </div>
                {!isCollapsed && unreadCount > 0 && (
                  <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-primary text-primary-foreground">
                    {unreadCount}
                  </span>
                )}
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
                className={`w-full flex items-center justify-between px-3 py-1.5 rounded-xl text-xs font-medium transition-colors ${currentView === "action:urgent"
                  ? "bg-destructive/10 text-destructive font-bold shadow-2xs"
                  : "text-muted-foreground hover:text-foreground hover:bg-accent"
                  }`}
                title="Important"
              >
                <div className="flex items-center gap-2.5">
                  <AlertTriangle className="w-4 h-4 text-destructive shrink-0" />
                  {!isCollapsed && <span>Important</span>}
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
                className={`w-full flex items-center justify-between px-3 py-1.5 rounded-xl text-xs font-medium transition-colors ${currentView === "action:reply_soon"
                  ? "bg-primary/10 text-primary font-bold shadow-2xs"
                  : "text-muted-foreground hover:text-foreground hover:bg-accent"
                  }`}
                title="Needs Reply"
              >
                <div className="flex items-center gap-2.5">
                  <MessageSquareReply className="w-4 h-4 text-primary shrink-0" />
                  {!isCollapsed && <span>Needs Reply</span>}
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
                className={`w-full flex items-center justify-between px-3 py-1.5 rounded-xl text-xs font-medium transition-colors ${currentView === "action:action_req"
                  ? "bg-amber-500/10 text-amber-600 dark:text-amber-400 font-bold shadow-2xs"
                  : "text-muted-foreground hover:text-foreground hover:bg-accent"
                  }`}
                title="To-Do Items"
              >
                <div className="flex items-center gap-2.5">
                  <CheckCircle2 className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                  {!isCollapsed && <span>To-Do Items</span>}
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
                className={`w-full flex items-center justify-between px-3 py-1.5 rounded-xl text-xs font-medium transition-colors ${currentView === "action:spam"
                  ? "bg-muted text-foreground font-bold"
                  : "text-muted-foreground hover:text-foreground hover:bg-accent"
                  }`}
                title="Spam & Filtered"
              >
                <div className="flex items-center gap-2.5">
                  <ShieldAlert className="w-4 h-4 text-muted-foreground shrink-0" />
                  {!isCollapsed && <span>Spam &amp; Filtered</span>}
                </div>
              </button>
            </div>
          </div>

          {/* Section 3: Categories */}
          {!isCollapsed && (
            <div>
              <div className="flex items-center justify-between px-2 mb-1">
                <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                  Categories
                </span>
              </div>
              <div className="space-y-1">
                {categories && categories.length > 0 ? (
                  categories.map((cat) => {
                    const isCatActive = currentView === `cat:${cat.category}`;
                    return (
                      <button
                        key={cat.category}
                        type="button"
                        onClick={() => onSelectView(`cat:${cat.category}`)}
                        className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-xl text-xs transition-colors cursor-pointer ${isCatActive
                          ? "bg-primary/10 text-primary font-bold shadow-2xs"
                          : "text-muted-foreground hover:text-foreground hover:bg-accent"
                          }`}
                      >
                        <div className="flex items-center gap-2 truncate">
                          <span className="text-sm shrink-0">{cat.emoji}</span>
                          <span className="truncate font-medium">{cat.label}</span>
                        </div>
                        <div className="flex items-center gap-1.5">
                          {cat.unread_count > 0 && (
                            <span className="w-2 h-2 rounded-full bg-primary shrink-0" title={`${cat.unread_count} unread`} />
                          )}
                          <span className="text-[11px] font-semibold text-muted-foreground tabular-nums">
                            {cat.total_count}
                          </span>
                        </div>
                      </button>
                    );
                  })
                ) : (
                  Object.entries(CATEGORY_DEFINITIONS).map(([catKey, catData]) => {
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
                          className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-xl text-xs transition-colors ${isCatActive && currentView === `cat:${catKey}`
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
                                  className={`w-full text-left px-2 py-1 rounded-lg text-[11px] truncate block transition-colors ${isSubActive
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
                  })
                )}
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
                <span className="text-[10px] text-zinc-400 font-medium truncate flex items-center gap-1" />
              </div>
            </div>
          </div>
        ) : (
          <div
            role="button"
            aria-label="SABARIVASAN E"
            className="w-8 h-8 rounded-full bg-primary text-primary-foreground flex items-center justify-center font-bold text-xs mx-auto cursor-pointer shadow-xs hover:scale-105 transition-transform"
            title="SABARIVASAN E"
          >
            S
          </div>
        )}
      </div>
    </aside>
  );
};
