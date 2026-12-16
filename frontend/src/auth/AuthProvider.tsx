import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { authApi } from '@/api';
import { getAccessToken, setAccessToken, setUnauthorizedHandler } from '@/lib/api';
import { queryClient } from '@/lib/queryClient';
import type { AuthUser, LoginRequest } from '@/types/api';
import { AuthContext, type AuthContextValue } from './auth-context';

export function AuthProvider({ children }: { children: ReactNode }) {
  const navigate = useNavigate();
  const [user, setUser] = useState<AuthUser | null>(null);
  const [isLoading, setIsLoading] = useState(() => Boolean(getAccessToken()));

  const refreshUser = useCallback(async (signal?: AbortSignal) => {
    const token = getAccessToken();
    if (!token) {
      setUser(null);
      setIsLoading(false);
      return;
    }

    try {
      const response = await authApi.me(signal);
      setUser(response.data);
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') {
        return;
      }
      setAccessToken(null);
      setUser(null);
    } finally {
      if (!signal?.aborted) {
        setIsLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    const token = getAccessToken();
    if (!token) return;

    const controller = new AbortController();
    authApi
      .me(controller.signal)
      .then((response) => {
        setUser(response.data);
      })
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === 'AbortError') {
          return;
        }
        setAccessToken(null);
        setUser(null);
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setIsLoading(false);
        }
      });

    return () => controller.abort();
  }, []);

  useEffect(() => {
    setUnauthorizedHandler((returnTo: string) => {
      setUser(null);
      queryClient.clear();
      const target =
        returnTo && returnTo !== '/login'
          ? `/login?next=${encodeURIComponent(returnTo)}`
          : '/login';
      navigate(target, { replace: true });
    });
    return () => setUnauthorizedHandler(null);
  }, [navigate]);

  const signIn = useCallback(async (payload: LoginRequest): Promise<AuthUser> => {
    const response = await authApi.login(payload);
    setAccessToken(response.data.access_token);
    setUser(response.data.user);
    return response.data.user;
  }, []);

  const signOut = useCallback(() => {
    setAccessToken(null);
    setUser(null);
    queryClient.clear();
    navigate('/login', { replace: true });
  }, [navigate]);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      isLoading,
      signIn,
      signOut,
      refreshUser: () => refreshUser(),
    }),
    [user, isLoading, signIn, signOut, refreshUser],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
