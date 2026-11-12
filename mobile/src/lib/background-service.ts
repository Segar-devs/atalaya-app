/**
 * Mantiene un servicio en primer plano (`dataSync`) para que Android no mate el
 * proceso mientras el informe se escribe con la pantalla apagada o en otra app.
 *
 * El trabajo real sigue corriendo en el árbol principal (el runner de informes);
 * aquí solo se ancla el proceso y se actualiza la notificación de progreso.
 *
 * La importación es perezosa y con guarda: si el módulo nativo no está
 * disponible en este entorno, la app arranca igualmente y el servicio queda
 * desactivado (el checkpoint de informes sigue protegiendo contra la pérdida).
 */

interface BackgroundServiceApi {
  isRunning: () => boolean;
  start: (
    task: () => Promise<void>,
    options: Record<string, unknown>,
  ) => Promise<void>;
  updateNotification: (data: Record<string, unknown>) => Promise<void>;
  stop: () => Promise<void>;
}

/**
 * Android 13+ exige conceder POST_NOTIFICATIONS en tiempo de ejecución. Sin
 * ella el servicio en primer plano arranca igual, pero la notificación no se
 * muestra. El permiso ya está declarado en el manifiesto.
 */
async function ensureNotificationPermission(): Promise<void> {
  try {
    const { PermissionsAndroid, Platform } = await import('react-native');
    if (Platform.OS !== 'android' || Number(Platform.Version) < 33) {
      return;
    }
    const permission = PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS;
    if (!permission) {
      return;
    }
    const granted = await PermissionsAndroid.check(permission);
    if (!granted) {
      await PermissionsAndroid.request(permission);
    }
  } catch {
    // Sin permiso el informe sigue; solo no aparece la notificación.
  }
}

let servicePromise: Promise<BackgroundServiceApi | null> | undefined;

function getService(): Promise<BackgroundServiceApi | null> {
  if (!servicePromise) {
    servicePromise = import('react-native-background-actions')
      .then((mod) => (mod && (mod.default ?? mod)) as unknown as BackgroundServiceApi)
      .catch(() => null);
  }
  return servicePromise;
}

export async function startForegroundReport(total: number): Promise<void> {
  const service = await getService();
  if (!service) {
    return;
  }
  try {
    if (service.isRunning()) {
      return;
    }
    await ensureNotificationPermission();
    // Mantiene vivo el servicio: no se resuelve hasta que stop() hace que
    // isRunning() pase a false. El informe corre en el árbol principal.
    const keepAlive = async () => {
      await new Promise<void>((resolve) => {
        const check = () => {
          if (service.isRunning()) {
            setTimeout(check, 1000);
          } else {
            resolve();
          }
        };
        check();
      });
    };
    await service.start(keepAlive, {
      taskName: 'AtalayaInforme',
      taskTitle: 'Atalaya · informe',
      taskDesc: 'Preparando el informe…',
      taskIcon: { name: 'ic_launcher', type: 'mipmap' },
      color: '#7A5A20',
      linkingURI: 'atalaya://report',
      foregroundServiceType: ['dataSync'],
      progressBar: { max: Math.max(1, total), value: 0, indeterminate: true },
      parameters: {},
    });
  } catch {
    // sin servicio: el informe sigue en primer plano y el checkpoint protege
  }
}

export async function updateForegroundReport(
  current: number,
  total: number,
  label: string,
): Promise<void> {
  const service = await getService();
  if (!service) {
    return;
  }
  try {
    await service.updateNotification({
      taskDesc: label || 'Escribiendo el informe…',
      progressBar: {
        max: Math.max(1, total),
        value: Math.max(0, Math.min(total, current)),
        indeterminate: total <= 0,
      },
    });
  } catch {
    // no-op
  }
}

export async function stopForegroundReport(): Promise<void> {
  const service = await getService();
  if (!service) {
    return;
  }
  try {
    if (service.isRunning()) {
      await service.stop();
    }
  } catch {
    // no-op
  }
}
