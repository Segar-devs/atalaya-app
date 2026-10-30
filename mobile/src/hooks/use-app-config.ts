import { useCallback, useEffect, useState } from 'react';

import { getConfig } from '@/lib/api';
import type { AppSettings } from '@/lib/settings';
import type { AppConfig } from '@/lib/types';

export function useAppConfig(settings: AppSettings) {
  const [config, setConfig] = useState<AppConfig | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    getConfig(settings)
      .then((next) => {
        if (active) {
          setConfig(next);
          setError(null);
        }
      })
      .catch((err: Error) => {
        if (active) {
          setError(err.message);
        }
      })
      .finally(() => {
        if (active) {
          setLoading(false);
        }
      });
    return () => {
      active = false;
    };
  }, [settings]);

  const reload = useCallback(() => {
    setLoading(true);
    setError(null);
    getConfig(settings)
      .then((next) => {
        setConfig(next);
        setError(null);
      })
      .catch((err: Error) => setError(err.message))
      .finally(() => setLoading(false));
  }, [settings]);

  return { config, loading, error, reload };
}
