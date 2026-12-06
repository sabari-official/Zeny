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
} from "lucide-react";
import { AccountItem, CategorySummaryItem } from "../../types";
import { CATEGORY_DEFINITIONS } from "../../services/classificationEngine";

interface SidebarProps {
  currentView: string;
  onSelectView: (viewId: string) => void;
  accounts: AccountItem[];
  selectedAccountId?: string | null;
  onSelectAccount?: (accountId: string) => void;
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
  accounts: _accounts,
  selectedAccountId: _selectedAccountId,
  onSelectAccount: _onSelectAccount,
  onOpenCompose,
  categories = [],
  unreadCount = 0,
  urgentCount = 0,
  replySoonCount = 0,
  actionReqCount = 0,
  isCollapsed = false,
}) => {
  const [sidebarWidth, setSidebarWidth] = useState<number>(() => {
    const saved = localStorage.getItem("zeny_sidebar_width");
    return saved ? Math.min(Math.max(parseInt(saved, 10), 190), 460) : 260;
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

  return (
    <aside
      style={isCollapsed ? undefined : { width: `${sidebarWidth}px` }}
      className={`h-full bg-background flex flex-col justify-between py-3 select-none transition-all duration-200 border-r border-border text-foreground relative shrink-0 ${isCollapsed ? "w-18 px-2" : "px-3"
        }`}
    >
      {/* Resizing Edge Handle */}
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
        {/* Floating High-Contrast Compose Pill */}
        {onOpenCompose && (
          <button
            type="button"
            onClick={onOpenCompose}
            className={`w-full flex items-center justify-center gap-2 rounded-2xl bg-primary hover:bg-primary/90 text-primary-foreground font-semibold text-xs shadow-elevation-2 active:scale-98 transition-all py-2.5 ${isCollapsed ? "px-2" : "px-4"
              }`}
            title="Compose message"
            aria-label="Compose new message"
          >
            <div className="w-5 h-5 rounded-full bg-primary-foreground/15 flex items-center justify-center shrink-0">
              <Plus className="w-3.5 h-3.5" />
            </div>
            {!isCollapsed && <span>New Message</span>}
          </button>
        )}

        {/* Scrollable Navigation Tree */}
        <div className="flex-1 overflow-y-auto pr-1 space-y-4">
          {/* Section 1: Executive Focus */}
          <div>
            {!isCollapsed && (
              <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground px-2.5 block mb-1">
                Your mail
              </span>
            )}
            <div className="space-y-0.5">
              <button
                type="button"
                onClick={() => onSelectView("stream:unread")}
                className={`w-full flex items-center justify-between px-3 py-1.5 rounded-xl text-xs font-medium transition-all ${currentView === "stream:unread"
                    ? "bg-primary text-primary-foreground font-bold shadow-2xs"
                    : "text-muted-foreground hover:text-foreground hover:bg-muted"
                  }`}
                title="Unread Stream"
              >
                <div className="flex items-center gap-2.5">
                  <Mail className="w-4 h-4 shrink-0" />
                  {!isCollapsed && <span>Unread messages</span>}
                </div>
                {!isCollapsed && unreadCount > 0 && (
                  <span
                    className={`text-[10px] font-bold px-1.5 py-0.5 rounded-full ${currentView === "stream:unread"
                        ? "bg-primary-foreground text-primary"
                        : "bg-primary text-primary-foreground"
                      }`}
                  >
                    {unreadCount}
                  </span>
                )}
              </button>
            </div>
          </div>

          {/* Section 2: Priorities & Actions */}
          <div>
            {!isCollapsed && (
              <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground px-2.5 block mb-1">
                Important and to do
              </span>
            )}
            <div className="space-y-0.5">
              <button
                type="button"
                onClick={() => onSelectView("action:urgent")}
                className={`w-full flex items-center justify-between px-3 py-1.5 rounded-xl text-xs font-medium transition-all ${currentView === "action:urgent"
                    ? "bg-red-500 text-white font-bold shadow-2xs"
                    : "text-muted-foreground hover:text-foreground hover:bg-muted"
                  }`}
                title="Important & Time Sensitive"
              >
                <div className="flex items-center gap-2.5">
                  <AlertTriangle className="w-4 h-4 text-red-500 shrink-0" />
                  {!isCollapsed && <span>Important</span>}
                </div>
                {!isCollapsed && urgentCount > 0 && (
                  <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-red-500 text-white">
                    {urgentCount}
                  </span>
                )}
              </button>

              <button
                type="button"
                onClick={() => onSelectView("action:reply_soon")}
                className={`w-full flex items-center justify-between px-3 py-1.5 rounded-xl text-xs font-medium transition-all ${currentView === "action:reply_soon"
                    ? "bg-blue-600 text-white font-bold shadow-2xs"
                    : "text-muted-foreground hover:text-foreground hover:bg-muted"
                  }`}
                title="Needs Reply Soon"
              >
                <div className="flex items-center gap-2.5">
                  <MessageSquareReply className="w-4 h-4 text-blue-500 shrink-0" />
                  {!isCollapsed && <span>Needs Reply</span>}
                </div>
                {!isCollapsed && replySoonCount > 0 && (
                  <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-blue-600 text-white">
                    {replySoonCount}
                  </span>
                )}
              </button>

              <button
                type="button"
                onClick={() => onSelectView("action:action_req")}
                className={`w-full flex items-center justify-between px-3 py-1.5 rounded-xl text-xs font-medium transition-all ${currentView === "action:action_req"
                    ? "bg-amber-600 text-white font-bold shadow-2xs"
                    : "text-muted-foreground hover:text-foreground hover:bg-muted"
                  }`}
                title="To-Do Items"
              >
                <div className="flex items-center gap-2.5">
                  <CheckCircle2 className="w-4 h-4 text-amber-500 shrink-0" />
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
                className={`w-full flex items-center justify-between px-3 py-1.5 rounded-xl text-xs font-medium transition-all ${currentView === "action:spam"
                    ? "bg-muted text-foreground font-bold shadow-2xs"
                    : "text-muted-foreground hover:text-foreground hover:bg-muted"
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

          {/* Section 3: Smart Categories */}
          {!isCollapsed && (
            <div>
              <div className="flex items-center justify-between px-2.5 mb-1">
                <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                  Categories
                </span>
              </div>
              <div className="space-y-0.5">
                {categories && categories.length > 0 ? (
                  categories.map((cat) => {
                    const isExpanded = Boolean(expandedCategories[cat.category]);
                    const isCatActive = currentView === `cat:${cat.category}`;
                    return (
                      <div key={cat.category} className="flex flex-col">
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => onSelectView(`cat:${cat.category}`)}
                            className={`min-w-0 flex-1 flex items-center justify-between px-2.5 py-1.5 rounded-xl text-xs transition-colors cursor-pointer ${isCatActive
                                ? "bg-primary text-primary-foreground font-bold shadow-2xs"
                                : "text-muted-foreground hover:text-foreground hover:bg-muted"
                              }`}
                          >
                            <span className="flex items-center gap-2 truncate">
                              <span className="text-sm shrink-0">{cat.emoji}</span>
                              <span className="truncate font-medium">{cat.label}</span>
                            </span>
                            <span className="text-[11px] font-semibold text-muted-foreground tabular-nums">
                              {cat.total_count}
                            </span>
                          </button>
                          <button
                            type="button"
                            aria-label={`${isExpanded ? "Collapse" : "Expand"} ${cat.label} specific categories`}
                            aria-expanded={isExpanded}
                            onClick={(event) => toggleCategory(cat.category, event)}
                            className="p-1 rounded-lg text-muted-foreground hover:bg-muted"
                          >
                            {isExpanded ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
                          </button>
                        </div>
                        {isExpanded && cat.subcategories.length > 0 && (
                          <div className="pl-6 py-0.5 space-y-0.5 border-l border-border ml-3 mt-0.5">
                            {cat.subcategories.map((subcategory) => {
                              const viewId = `subcat:${cat.category}:${subcategory.subcategory}`;
                              const isSubcategoryActive = currentView === viewId;
                              return (
                                <button
                                  key={subcategory.subcategory}
                                  type="button"
                                  onClick={() => onSelectView(viewId)}
                                  className={`w-full flex items-center justify-between text-left px-2 py-1 rounded-lg text-[11px] truncate transition-colors ${isSubcategoryActive
                                      ? "text-primary bg-primary/10 font-bold"
                                      : "text-muted-foreground hover:text-foreground hover:bg-muted/60"
                                    }`}
                                >
                                  <span className="truncate">{subcategory.label}</span>
                                  <span className="ml-2 shrink-0 tabular-nums">{subcategory.total_count}</span>
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </div>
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
                              ? "bg-primary text-primary-foreground font-bold shadow-2xs"
                              : "text-muted-foreground hover:text-foreground hover:bg-muted"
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
                              const subcategoryView = `subcat:${catKey}:${subKey}`;
                              const isSubActive = currentView === subcategoryView;
                              return (
                                <button
                                  key={subKey}
                                  type="button"
                                  onClick={() => onSelectView(subcategoryView)}
                                  className={`w-full text-left px-2 py-1 rounded-lg text-[11px] truncate block transition-colors ${isSubActive
                                      ? "text-primary bg-primary/10 font-bold"
                                      : "text-muted-foreground hover:text-foreground hover:bg-muted/60"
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

      {/* Bottom Footer: In-Workspace Brain Console Link + Profile Card */}
      <div className="pt-2 border-t border-border space-y-2">
        {/* Profile Identity Card */}
        {!isCollapsed ? (
          <div className="p-2 rounded-xl bg-card border border-border shadow-2xs flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-full bg-primary text-primary-foreground flex items-center justify-center font-bold text-xs shrink-0 shadow-xs">
              S
            </div>
            <div className="flex flex-col overflow-hidden">
              <span className="text-xs font-bold text-foreground truncate">SABARIVASAN E</span>
              <span className="text-[10px] text-muted-foreground truncate">Your account</span>
            </div>
          </div>
        ) : (
          <div
            className="w-8 h-8 rounded-full bg-primary text-primary-foreground flex items-center justify-center font-bold text-xs mx-auto shadow-xs"
            title="SABARIVASAN E"
          >
            S
          </div>
        )}
      </div>
    </aside>
  );
};
