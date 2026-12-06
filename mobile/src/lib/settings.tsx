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

export interface AppSettings {
  deepseekKey: string;
  dailyBudgetUsd: number;
  language: Language;
  defaultMode: Mode;
}

const defaults: AppSettings = {
  deepseekKey: '',
  dailyBudgetUsd: 2,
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
          // Solo se conservan los ajustes vigentes: los campos del antiguo modo
          // PC (apiUrl, token, provider) se descartan al leer.
          setSettings({
            ...defaults,
            deepseekKey: parsed.deepseekKey ?? defaults.deepseekKey,
            dailyBudgetUsd: parsed.dailyBudgetUsd ?? defaults.dailyBudgetUsd,
            language: parsed.language ?? defaults.language,
            defaultMode: parsed.defaultMode ?? defaults.defaultMode,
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
      const next = { ...settings, ...patch };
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
