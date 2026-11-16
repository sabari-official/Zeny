import { create } from "zustand";
import { EmailItem } from "../types";

interface MailboxState {
  emails: EmailItem[];
  selectedEmail: EmailItem | null;
  currentView: string;
  activeQuickFilter: string;
  sortBy: string;
  searchQuery: string;
  emailSearchQuery: string;
  emailOffset: number;
  hasNextEmailPage: boolean;
  isLoading: boolean;
  isSyncing: boolean;

  setEmails: (emails: EmailItem[] | ((prev: EmailItem[]) => EmailItem[])) => void;
  setSelectedEmail: (email: EmailItem | null | ((prev: EmailItem | null) => EmailItem | null)) => void;
  setCurrentView: (view: string) => void;
  setActiveQuickFilter: (filter: string) => void;
  setSortBy: (sort: string) => void;
  setSearchQuery: (query: string) => void;
  setEmailSearchQuery: (query: string) => void;
  setEmailOffset: (offset: number | ((prev: number) => number)) => void;
  setHasNextEmailPage: (hasNext: boolean) => void;
  setIsLoading: (loading: boolean) => void;
  setIsSyncing: (syncing: boolean) => void;
}

export const useMailboxStore = create<MailboxState>((set) => ({
  emails: [],
  selectedEmail: null,
  currentView: "stream:unread",
  activeQuickFilter: "all",
  sortBy: "newest",
  searchQuery: "",
  emailSearchQuery: "",
  emailOffset: 0,
  hasNextEmailPage: false,
  isLoading: true,
  isSyncing: false,

  setEmails: (emails) =>
    set((state) => ({
      emails: typeof emails === "function" ? emails(state.emails) : emails,
    })),
  setSelectedEmail: (email) =>
    set((state) => ({
      selectedEmail: typeof email === "function" ? email(state.selectedEmail) : email,
    })),
  setCurrentView: (view) => set({ currentView: view }),
  setActiveQuickFilter: (filter) => set({ activeQuickFilter: filter }),
  setSortBy: (sort) => set({ sortBy: sort }),
  setSearchQuery: (query) => set({ searchQuery: query }),
  setEmailSearchQuery: (query) => set({ emailSearchQuery: query }),
  setEmailOffset: (offset) =>
    set((state) => ({
      emailOffset: typeof offset === "function" ? offset(state.emailOffset) : offset,
    })),
  setHasNextEmailPage: (hasNext) => set({ hasNextEmailPage: hasNext }),
  setIsLoading: (loading) => set({ isLoading: loading }),
  setIsSyncing: (syncing) => set({ isSyncing: syncing }),
}));

