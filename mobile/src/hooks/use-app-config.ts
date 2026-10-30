import { useCallback, useEffect, useState } from 'react';

import { getConfig } from '@/lib/api';
import { LOCAL_CONFIG } from '@/lib/engine/config';
import type { AppSettings } from '@/lib/settings';
import type { AppConfig } from '@/lib/types';

export function useAppConfig(settings: AppSettings) {
  const [remoteConfig, setRemoteConfig] = useState<AppConfig | null>(null);
  const [loading, setLoading] = useState(true);
  const [remoteError, setRemoteError] = useState<string | null>(null);

  const direct = settings.provider === 'direct';

  useEffect(() => {
    if (direct) {
      return;
    }
    let active = true;
    getConfig(settings)
      .then((next) => {
        if (active) {
          setRemoteConfig(next);
          setRemoteError(null);
        }
      })
      .catch((err: Error) => {
        if (active) {
          setRemoteError(err.message);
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
  }, [settings, direct]);

  const reload = useCallback(() => {
    if (direct) {
      return;
    }
    setLoading(true);
    setRemoteError(null);
    getConfig(settings)
      .then((next) => {
        setRemoteConfig(next);
        setRemoteError(null);
      })
      .catch((err: Error) => setRemoteError(err.message))
      .finally(() => setLoading(false));
  }, [settings, direct]);

  return {
    config: direct ? LOCAL_CONFIG : remoteConfig,
    loading: direct ? false : loading,
    error: direct ? null : remoteError,
    reload,
  };
}
