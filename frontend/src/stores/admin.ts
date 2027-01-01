import { create } from "zustand";
import { persist } from "zustand/middleware";

interface AdminState {
  token: string | null;
  email: string | null;
  signIn: (token: string, email: string) => void;
  signOut: () => void;
}

export const useAdmin = create<AdminState>()(
  persist(
    (set) => ({
      token: null,
      email: null,
      signIn: (token, email) => set({ token, email }),
      signOut: () => set({ token: null, email: null }),
    }),
    { name: "hollow-admin" }
  )
);
