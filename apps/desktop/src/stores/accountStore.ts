import { create } from "zustand";
import { AccountItem } from "../types";

interface AccountState {
  accounts: AccountItem[];
  selectedAccountId: string | "all";

  setAccounts: (accounts: AccountItem[]) => void;
  setSelectedAccountId: (id: string | "all") => void;
}

export const useAccountStore = create<AccountState>((set) => ({
  accounts: [],
  selectedAccountId: "all",

  setAccounts: (accounts) => set({ accounts }),
  setSelectedAccountId: (id) => set({ selectedAccountId: id }),
}));

