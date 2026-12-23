import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { User } from '@paliato/shared-types';
import { queryClient } from '../lib/queryClient';

interface UserStore {
  user: User | null;
  token: string | null;
  isAuthenticated: boolean;
  onboardingComplete: boolean;
  setUser: (user: User, token: string) => void;
  setOnboardingComplete: (v: boolean) => void;
  logout: () => void;
}

/** Keys that hold per-person data in this browser; all are cleared on sign-out. */
const PERSONAL_KEYS = ['paliato-genome', 'paliato-onboarding-draft', 'paliato-recipe', 'paliato-subscription', 'paliato-fridge'];

export const useUserStore = create<UserStore>()(
  persist(
    (set) => ({
      user: null,
      token: null,
      isAuthenticated: false,
      onboardingComplete: false,
      setUser: (user, token) => {
        queryClient.clear();
        set({ user, token, isAuthenticated: true, onboardingComplete: user.onboardingComplete ?? false });
      },
      setOnboardingComplete: (v) => set((s) => ({ onboardingComplete: v, user: s.user ? { ...s.user, onboardingComplete: v } : null })),
      logout: () => {
        queryClient.clear();
        for (const k of PERSONAL_KEYS) localStorage.removeItem(k);
        set({ user: null, token: null, isAuthenticated: false, onboardingComplete: false });
      },
    }),
    { name: 'paliato-user' }
  )
);
