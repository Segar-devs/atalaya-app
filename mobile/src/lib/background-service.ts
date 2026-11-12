import BackgroundService from 'react-native-background-actions';

/**
 * Mantiene un servicio en primer plano (`dataSync`) para que Android no mate el
 * proceso mientras el informe se escribe con la pantalla apagada o en otra app.
 *
 * El trabajo real sigue corriendo en el árbol principal (el runner de informes);
 * aquí solo se ancla el proceso y se actualiza la notificación de progreso.
 */

// Mantiene vivo el servicio. La promesa no se resuelve hasta que se llama a
// stop(), momento en que `isRunning()` pasa a false y el bucle termina.
const keepAliveTask = async (): Promise<void> => {
  await new Promise<void>((resolve) => {
    const check = () => {
      if (BackgroundService.isRunning()) {
        setTimeout(check, 1000);
      } else {
        resolve();
      }
    };
    check();
  });
};

export async function startForegroundReport(total: number): Promise<void> {
  try {
    if (BackgroundService.isRunning()) {
      return;
    }
    await BackgroundService.start(keepAliveTask, {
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
    // Sin servicio nativo (p. ej. entorno no soportado): el informe sigue en
    // primer plano y el checkpoint protege contra la muerte del proceso.
  }
}

export async function updateForegroundReport(
  current: number,
  total: number,
  label: string,
): Promise<void> {
  try {
    await BackgroundService.updateNotification({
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
  try {
    if (BackgroundService.isRunning()) {
      await BackgroundService.stop();
    }
  } catch {
    // no-op
  }
}
