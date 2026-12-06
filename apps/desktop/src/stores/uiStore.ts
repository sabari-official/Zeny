import { create } from "zustand";

interface ComposeState {
  isOpen: boolean;
  initialTo?: string;
  initialSubject?: string;
  initialBody?: string;
  contextEmailId?: string;
  accountId?: string;
}

interface UIState {
  theme: "light" | "dark";
  isSidebarCollapsed: boolean;
  isTasksOpen: boolean;
  isAssistantOpen: boolean;
  rightPanelWidth: number;
  assistantPrivacyMode: "local_only" | "cloud_allowed";
  isBrainConsoleOpen: boolean;
  syncNotice: { kind: "success" | "error"; message: string } | null;
  mailLoadErrors: string[];
  composeState: ComposeState;

  toggleTheme: () => void;
  setTheme: (theme: "light" | "dark") => void;
  setIsSidebarCollapsed: (collapsed: boolean | ((prev: boolean) => boolean)) => void;
  setIsTasksOpen: (open: boolean | ((prev: boolean) => boolean)) => void;
  setIsAssistantOpen: (open: boolean | ((prev: boolean) => boolean)) => void;
  setRightPanelWidth: (width: number) => void;
  setAssistantPrivacyMode: (mode: "local_only" | "cloud_allowed") => void;
  setIsBrainConsoleOpen: (open: boolean) => void;
  setSyncNotice: (notice: { kind: "success" | "error"; message: string } | null) => void;
  setMailLoadErrors: (errors: string[]) => void;
  setComposeState: (state: ComposeState | ((prev: ComposeState) => ComposeState)) => void;
}

const savedTheme = localStorage.getItem("zeny_theme");
const initialTheme: UIState["theme"] = savedTheme === "dark" ? "dark" : "light";
document.documentElement.classList.toggle("dark", initialTheme === "dark");

export const useUIStore = create<UIState>((set) => ({
  theme: initialTheme,
  isSidebarCollapsed: false,
  isTasksOpen: false,
  isAssistantOpen: false,
  rightPanelWidth: (() => {
    const saved = localStorage.getItem("zeny_right_panel_width");
    return saved ? Number(saved) : 420;
  })(),
  assistantPrivacyMode: localStorage.getItem("zeny_ai_privacy_mode") === "cloud_allowed" ? "cloud_allowed" : "local_only",
  isBrainConsoleOpen: false,
  syncNotice: null,
  mailLoadErrors: [],
  composeState: { isOpen: false },

  toggleTheme: () =>
    set((state) => {
      const next = state.theme === "light" ? "dark" : "light";
      localStorage.setItem("zeny_theme", next);
      document.documentElement.classList.toggle("dark", next === "dark");
      return { theme: next };
    }),
  setTheme: (theme) => {
    localStorage.setItem("zeny_theme", theme);
    document.documentElement.classList.toggle("dark", theme === "dark");
    set({ theme });
  },
  setIsSidebarCollapsed: (collapsed) =>
    set((state) => ({
      isSidebarCollapsed: typeof collapsed === "function" ? collapsed(state.isSidebarCollapsed) : collapsed,
    })),
  setIsTasksOpen: (open) =>
    set((state) => {
      const next = typeof open === "function" ? open(state.isTasksOpen) : open;
      return {
        isTasksOpen: next,
        ...(next ? { isAssistantOpen: false } : {}),
      };
    }),
  setIsAssistantOpen: (open) =>
    set((state) => {
      const next = typeof open === "function" ? open(state.isAssistantOpen) : open;
      return {
        isAssistantOpen: next,
        ...(next ? { isTasksOpen: false } : {}),
      };
    }),
  setRightPanelWidth: (width) => {
    localStorage.setItem("zeny_right_panel_width", String(width));
    set({ rightPanelWidth: width });
  },
  setAssistantPrivacyMode: (mode) => {
    localStorage.setItem("zeny_ai_privacy_mode", mode);
    set({ assistantPrivacyMode: mode });
  },
  setIsBrainConsoleOpen: (open) => set({ isBrainConsoleOpen: open }),
  setSyncNotice: (notice) => set({ syncNotice: notice }),
  setMailLoadErrors: (errors) => set({ mailLoadErrors: errors }),
  setComposeState: (compose) =>
    set((state) => ({
      composeState: typeof compose === "function" ? compose(state.composeState) : compose,
    })),
}));

