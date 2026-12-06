import { useMemo } from 'react';

import { LOCAL_CONFIG } from '@/lib/engine/config';
import type { AppConfig } from '@/lib/types';

/**
 * Configuración de la app. El motor es local: la lista de modos y sus resúmenes
 * salen del propio teléfono, sin consultar ningún servidor.
 */
export function useAppConfig(): AppConfig {
  return useMemo(() => LOCAL_CONFIG, []);
}
