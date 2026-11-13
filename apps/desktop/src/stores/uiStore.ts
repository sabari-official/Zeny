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
  setAssistantPrivacyMode: (mode: "local_only" | "cloud_allowed") => void;
  setIsBrainConsoleOpen: (open: boolean) => void;
  setSyncNotice: (notice: { kind: "success" | "error"; message: string } | null) => void;
  setMailLoadErrors: (errors: string[]) => void;
  setComposeState: (state: ComposeState | ((prev: ComposeState) => ComposeState)) => void;
}

export const useUIStore = create<UIState>((set) => ({
  theme: (localStorage.getItem("zeny_theme") as "light" | "dark") || "light",
  isSidebarCollapsed: false,
  isTasksOpen: false,
  isAssistantOpen: false,
  assistantPrivacyMode: "local_only",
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
    set((state) => ({
      isTasksOpen: typeof open === "function" ? open(state.isTasksOpen) : open,
    })),
  setIsAssistantOpen: (open) =>
    set((state) => ({
      isAssistantOpen: typeof open === "function" ? open(state.isAssistantOpen) : open,
    })),
  setAssistantPrivacyMode: (mode) => set({ assistantPrivacyMode: mode }),
  setIsBrainConsoleOpen: (open) => set({ isBrainConsoleOpen: open }),
  setSyncNotice: (notice) => set({ syncNotice: notice }),
  setMailLoadErrors: (errors) => set({ mailLoadErrors: errors }),
  setComposeState: (compose) =>
    set((state) => ({
      composeState: typeof compose === "function" ? compose(state.composeState) : compose,
    })),
}));

