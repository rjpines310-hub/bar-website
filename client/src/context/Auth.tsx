import { createContext, useCallback, useContext, useEffect, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ApiError } from '../lib/api';
import type { AuthUser } from '../lib/types';

interface AuthCtx {
  user: AuthUser | null;
  isLoading: boolean;
  can: (...perms: string[]) => boolean;
  login: (email: string, password: string) => Promise<AuthUser>;
  demoLogin: (email: string) => Promise<AuthUser>;
  logout: () => Promise<void>;
}

const Ctx = createContext<AuthCtx | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const qc = useQueryClient();
  const me = useQuery({
    queryKey: ['auth', 'me'],
    queryFn: async () => {
      try {
        return (await api.get<{ user: AuthUser }>('/auth/me')).user;
      } catch (e) {
        if (e instanceof ApiError && e.status === 401) return null;
        throw e;
      }
    },
    staleTime: 5 * 60_000,
    retry: false,
  });

  useEffect(() => {
    const onExpired = () => qc.setQueryData(['auth', 'me'], null);
    window.addEventListener('auth:expired', onExpired);
    return () => window.removeEventListener('auth:expired', onExpired);
  }, [qc]);

  const login = useCallback(
    async (email: string, password: string) => {
      const { user } = await api.post<{ user: AuthUser }>('/auth/login', { email, password });
      qc.setQueryData(['auth', 'me'], user);
      return user;
    },
    [qc],
  );

  const demoLogin = useCallback(
    async (email: string) => {
      const { user } = await api.post<{ user: AuthUser }>('/auth/demo-login', { email });
      qc.setQueryData(['auth', 'me'], user);
      return user;
    },
    [qc],
  );

  const logout = useCallback(async () => {
    await api.post('/auth/logout').catch(() => undefined);
    qc.setQueryData(['auth', 'me'], null);
    qc.removeQueries({ predicate: (q) => q.queryKey[0] === 'admin' });
  }, [qc]);

  const user = me.data ?? null;
  const can = useCallback((...perms: string[]) => !!user && perms.some((p) => user.permissions.includes(p)), [user]);

  return <Ctx.Provider value={{ user, isLoading: me.isLoading, can, login, demoLogin, logout }}>{children}</Ctx.Provider>;
}

export function useAuth() {
  const c = useContext(Ctx);
  if (!c) throw new Error('useAuth outside provider');
  return c;
}
