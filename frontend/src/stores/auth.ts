import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { User } from "@/lib/types";

interface AuthState {
  token: string | null;
  user: User | null;
  setUser: (user: User) => void;
}

export const useAuth = create<AuthState>()(
  persist((set) => ({ token: null, user: null, setUser: (user) => set({ user }) }), { name: "hollow-auth" })
);

/** The signed-in user. Only used inside the app, where there always is one. */
export const useUser = () => useAuth((s) => s.user!);
