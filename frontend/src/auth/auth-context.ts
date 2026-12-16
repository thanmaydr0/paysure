import { createContext, useContext } from 'react';
import type { AuthUser, LoginRequest, UserRole } from '@/types/api';

export type Capability = 'read' | 'write' | 'admin';

export interface AuthContextValue {
  user: AuthUser | null;
  isLoading: boolean;
  signIn: (payload: LoginRequest) => Promise<AuthUser>;
  signOut: () => void;
  refreshUser: () => Promise<void>;
}

export const AuthContext = createContext<AuthContextValue | null>(null);

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within AuthProvider');
  }
  return ctx;
}

export function canPerform(role: UserRole | undefined | null, capability: Capability): boolean {
  if (!role) return false;
  if (capability === 'read') return true;
  if (capability === 'write') return role === 'admin' || role === 'manager';
  return role === 'admin';
}

export function useCan(capability: Capability): boolean {
  const { user } = useAuth();
  return canPerform(user?.role, capability);
}
