import Constants from 'expo-constants';
import * as SecureStore from 'expo-secure-store';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type PropsWithChildren,
} from 'react';

import type { Language, Mode } from './types';

const STORAGE_KEY = 'atalaya.settings.v1';

export type Provider = 'direct' | 'backend';

export interface AppSettings {
  provider: Provider;
  deepseekKey: string;
  dailyBudgetUsd: number;
  apiUrl: string;
  token: string;
  language: Language;
  defaultMode: Mode;
}

function guessApiUrl(): string {
  const fromEnv = process.env.EXPO_PUBLIC_API_URL;
  if (fromEnv) {
    return fromEnv.replace(/\/+$/, '');
  }
  // En Expo Go, hostUri es la IP del PC en la red local (p. ej. 192.168.1.10:8081).
  const host = Constants.expoConfig?.hostUri?.split(':')[0];
  if (host) {
    return `http://${host}:8000`;
  }
  // Emulador Android sin Expo Go.
  return 'http://10.0.2.2:8000';
}

const defaults: AppSettings = {
  provider: 'direct',
  deepseekKey: '',
  dailyBudgetUsd: 2,
  apiUrl: guessApiUrl(),
  token: '',
  language: 'es',
  defaultMode: 'deep',
};

export const defaultSettings: AppSettings = defaults;

interface SettingsContextValue {
  ready: boolean;
  settings: AppSettings;
  update: (patch: Partial<AppSettings>) => Promise<void>;
  reset: () => Promise<void>;
}

const SettingsContext = createContext<SettingsContextValue | null>(null);

export function SettingsProvider({ children }: PropsWithChildren) {
  const [settings, setSettings] = useState<AppSettings>(defaults);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const raw = await SecureStore.getItemAsync(STORAGE_KEY);
        if (raw && mounted) {
          const parsed = JSON.parse(raw) as Partial<AppSettings>;
          setSettings({
            ...defaults,
            ...parsed,
            // El modo PC se retiró de la app: si un ajuste antiguo lo tenía
            // guardado, se migra al motor directo sin pedir nada al usuario.
            provider: 'direct',
            apiUrl: (parsed.apiUrl || defaults.apiUrl).replace(/\/+$/, ''),
          });
        }
      } catch {
        // Si el almacén seguro falla, seguimos con los valores por defecto.
      } finally {
        if (mounted) {
          setReady(true);
        }
      }
    })();
    return () => {
      mounted = false;
    };
  }, []);

  const persist = useCallback(async (next: AppSettings) => {
    try {
      await SecureStore.setItemAsync(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Sin persistencia, pero la sesión sigue funcionando.
    }
  }, []);

  const update = useCallback(
    async (patch: Partial<AppSettings>) => {
      const next = { ...settings, ...patch, provider: 'direct' as const };
      let url = next.apiUrl.trim().replace(/\/+$/, '');
      if (url && !/^https?:\/\//i.test(url)) {
        url = `http://${url}`;
      }
      next.apiUrl = url;
      next.token = next.token.trim();
      next.deepseekKey = next.deepseekKey.trim();
      next.dailyBudgetUsd = Math.max(0, Number(next.dailyBudgetUsd) || 0);
      setSettings(next);
      await persist(next);
    },
    [persist, settings],
  );

  const reset = useCallback(async () => {
    setSettings(defaults);
    await persist(defaults);
  }, [persist]);

  const value = useMemo(
    () => ({ ready, settings, update, reset }),
    [ready, settings, update, reset],
  );

  return <SettingsContext.Provider value={value}>{children}</SettingsContext.Provider>;
}

export function useSettings(): SettingsContextValue {
  const context = useContext(SettingsContext);
  if (!context) {
    throw new Error('useSettings debe usarse dentro de SettingsProvider');
  }
  return context;
}
