import React from "react";
import {
  CreditCard,
  Code2,
  GraduationCap,
  Users,
  ShoppingBag,
  BookOpen,
  ShieldAlert,
  ArrowRight,
  Filter,
} from "lucide-react";
import { CategorySummaryItem } from "../../types";

interface CategoryCommandHubProps {
  categories: CategorySummaryItem[];
  currentView: string;
  onSelectCategory: (categoryKey: string) => void;
  totalEmailsCount: number;
}

const CATEGORY_META: Record<
  string,
  {
    icon: React.ComponentType<{ className?: string }>;
    accentColor: string;
    badgeBg: string;
    borderActive: string;
    description: string;
  }
> = {
  finance_and_billing: {
    icon: CreditCard,
    accentColor: "text-emerald-500",
    badgeBg: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20",
    borderActive: "border-emerald-500 ring-2 ring-emerald-500/20 bg-emerald-500/5",
    description: "Invoices, banking statements, OTPs & payment alerts",
  },
  development_and_projects: {
    icon: Code2,
    accentColor: "text-cyan-500",
    badgeBg: "bg-cyan-500/10 text-cyan-600 dark:text-cyan-400 border-cyan-500/20",
    borderActive: "border-cyan-500 ring-2 ring-cyan-500/20 bg-cyan-500/5",
    description: "AWS, GitHub, Vercel & cloud infrastructure notifications",
  },
  career_and_professional: {
    icon: GraduationCap,
    accentColor: "text-blue-500",
    badgeBg: "bg-blue-500/10 text-blue-600 dark:text-blue-400 border-blue-500/20",
    borderActive: "border-blue-500 ring-2 ring-blue-500/20 bg-blue-500/5",
    description: "Job offers, recruiter outreach, interviews & applications",
  },
  personal_and_social: {
    icon: Users,
    accentColor: "text-violet-500",
    badgeBg: "bg-violet-500/10 text-violet-600 dark:text-violet-400 border-violet-500/20",
    borderActive: "border-violet-500 ring-2 ring-violet-500/20 bg-violet-500/5",
    description: "Direct interpersonal messages & community updates",
  },
  commerce_and_orders: {
    icon: ShoppingBag,
    accentColor: "text-amber-500",
    badgeBg: "bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/20",
    borderActive: "border-amber-500 ring-2 ring-amber-500/20 bg-amber-500/5",
    description: "Deliveries, Amazon purchases & order confirmations",
  },
  education_and_academics: {
    icon: BookOpen,
    accentColor: "text-indigo-500",
    badgeBg: "bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border-indigo-500/20",
    borderActive: "border-indigo-500 ring-2 ring-indigo-500/20 bg-indigo-500/5",
    description: "NPTEL, campus certifications, courses & learning",
  },
  security_and_system: {
    icon: ShieldAlert,
    accentColor: "text-red-500",
    badgeBg: "bg-red-500/10 text-red-600 dark:text-red-400 border-red-500/20",
    borderActive: "border-red-500 ring-2 ring-red-500/20 bg-red-500/5",
    description: "Sign-in alerts, 2FA codes & critical security warnings",
  },
};

export const CategoryCommandHub: React.FC<CategoryCommandHubProps> = ({
  categories,
  currentView,
  onSelectCategory,
  totalEmailsCount,
}) => {
  const isAllMail = currentView === "all";
  const activeCategoryKey = currentView.startsWith("cat:") ? currentView.replace("cat:", "") : null;

  return (
    <div className="px-4 py-2.5 bg-card border-b border-border select-none animate-kinetic-fade">
      {/* Category Filter Chips Ribbon */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1.5 scrollbar-none">
        <button
          type="button"
          onClick={() => onSelectCategory("all")}
          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold shrink-0 active:scale-95 transition-all cursor-pointer ${
            isAllMail
              ? "bg-primary text-primary-foreground shadow-elevation-1 font-bold"
              : "bg-muted/60 hover:bg-muted text-muted-foreground hover:text-foreground border border-border"
          }`}
        >
          <Filter className="w-3 h-3" />
          <span>All Messages</span>
          <span className="text-[10px] opacity-80 tabular-nums font-mono">({totalEmailsCount})</span>
        </button>

        {categories.map((cat) => {
          const isSelected = activeCategoryKey === cat.category;
          const meta = CATEGORY_META[cat.category] || {
            icon: CreditCard,
            accentColor: "text-primary",
            badgeBg: "bg-primary/10 text-primary border-primary/20",
            borderActive: "border-primary ring-2 ring-primary/20",
            description: "",
          };

          return (
            <button
              key={cat.category}
              type="button"
              onClick={() => onSelectCategory(`cat:${cat.category}`)}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium shrink-0 active:scale-95 transition-all cursor-pointer border ${
                isSelected
                  ? "bg-primary text-primary-foreground border-primary shadow-elevation-1 font-bold"
                  : "bg-card hover:bg-muted text-foreground border-border hover:border-border/80"
              }`}
              title={meta.description}
            >
              <span className="text-sm shrink-0">{cat.emoji}</span>
              <span className="font-semibold">{cat.label}</span>
              <span
                className={`text-[10px] px-1.5 py-0.2 rounded-full tabular-nums font-mono font-bold ${
                  isSelected ? "bg-white/20 text-white" : "bg-muted text-muted-foreground"
                }`}
              >
                {cat.total_count}
              </span>
              {cat.urgent_count > 0 && !isSelected && (
                <span className="w-1.5 h-1.5 rounded-full bg-red-500 shrink-0" title={`${cat.urgent_count} urgent`} />
              )}
            </button>
          );
        })}
      </div>

      {/* When browsing "All Mail", display the Category Intelligence Bento */}
      {isAllMail && (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-7 gap-2 pt-2">
          {categories.map((cat) => {
            return (
              <div
                key={cat.category}
                role="button"
                tabIndex={0}
                onClick={() => onSelectCategory(`cat:${cat.category}`)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    onSelectCategory(`cat:${cat.category}`);
                  }
                }}
                className="group relative p-2.5 rounded-2xl bg-card hover:bg-muted/60 border border-border hover:border-primary/50 transition-all cursor-pointer flex flex-col justify-between shadow-2xs hover:shadow-xs hover:scale-[1.02]"
              >
                <div className="flex items-center justify-between gap-1 mb-1.5">
                  <span className="text-base">{cat.emoji}</span>
                  <div className="flex items-center gap-1">
                    {cat.urgent_count > 0 && (
                      <span className="text-[9px] font-bold px-1.5 py-0.2 rounded-full bg-red-500/10 text-red-600 dark:text-red-400 border border-red-500/20 font-mono">
                        {cat.urgent_count} urgent
                      </span>
                    )}
                    <span className="text-xs font-mono font-bold text-foreground tabular-nums">
                      {cat.total_count}
                    </span>
                  </div>
                </div>

                <div className="flex flex-col">
                  <span className="text-xs font-bold text-foreground group-hover:text-primary transition-colors truncate">
                    {cat.label}
                  </span>
                  <span className="text-[10px] text-muted-foreground truncate leading-tight">
                    {cat.unread_count > 0 ? `${cat.unread_count} unread` : "All read"}
                  </span>
                </div>

                <div className="mt-2 flex items-center justify-between text-[10px] text-muted-foreground group-hover:text-primary transition-colors pt-1 border-t border-border/40">
                  <span className="font-medium">Open View</span>
                  <ArrowRight className="w-3 h-3 transition-transform group-hover:translate-x-0.5" />
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
