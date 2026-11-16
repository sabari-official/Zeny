import { create } from "zustand";
import { AccountItem } from "../types";

interface AccountState {
  accounts: AccountItem[];
  selectedAccountId: string;

  setAccounts: (accounts: AccountItem[]) => void;
  setSelectedAccountId: (id: string) => void;
}

export const useAccountStore = create<AccountState>((set) => ({
  accounts: [],
  selectedAccountId: localStorage.getItem("zeny_selected_account_id") || "",

  setAccounts: (accounts) => set({ accounts }),
  setSelectedAccountId: (id) => {
    localStorage.setItem("zeny_selected_account_id", id);
    set({ selectedAccountId: id });
  },
}));

