import { createContext, useContext, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from '../lib/api';
import { configureFormat } from '../lib/format';
import type { Settings } from '../lib/types';

const Ctx = createContext<{ settings: Settings | undefined; isLoading: boolean; isError: boolean } | null>(null);

export function SettingsProvider({ children }: { children: ReactNode }) {
  const q = useQuery({
    queryKey: ['public-settings'],
    queryFn: async () => {
      const s = await api.get<Settings>('/public/settings');
      configureFormat(s.general.currency, s.general.locale);
      return s;
    },
    staleTime: 60_000,
  });
  return <Ctx.Provider value={{ settings: q.data, isLoading: q.isLoading, isError: q.isError }}>{children}</Ctx.Provider>;
}

export function useSettings() {
  const c = useContext(Ctx);
  if (!c) throw new Error('useSettings outside provider');
  return c;
}
