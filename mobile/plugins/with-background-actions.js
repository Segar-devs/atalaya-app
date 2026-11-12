/**
 * Config plugin de Expo para `react-native-background-actions`.
 *
 * Añade los permisos y el servicio `dataSync` que Android 14+ exige para poder
 * mantener un servicio en primer plano mientras el informe se escribe en
 * segundo plano.
 */
const { withAndroidManifest } = require('@expo/config-plugins');

function addPermission(manifest, permission) {
  const root = manifest.manifest;
  const list = root['uses-permission'] || (root['uses-permission'] = []);
  const exists = list.some(
    (entry) => entry.$ && entry.$['android:name'] === permission,
  );
  if (!exists) {
    list.push({ $: { 'android:name': permission } });
  }
}

module.exports = function withBackgroundActions(config) {
  return withAndroidManifest(config, (config) => {
    const manifest = config.modResults;

    addPermission(manifest, 'android.permission.FOREGROUND_SERVICE');
    addPermission(manifest, 'android.permission.FOREGROUND_SERVICE_DATA_SYNC');
    addPermission(manifest, 'android.permission.WAKE_LOCK');
    addPermission(manifest, 'android.permission.POST_NOTIFICATIONS');

    const app = manifest.manifest.application && manifest.manifest.application[0];
    if (app) {
      const services = app.service || (app.service = []);
      const name = 'com.asterinet.react.bgactions.RNBackgroundActionsTask';
      let service = services.find(
        (entry) => entry.$ && entry.$['android:name'] === name,
      );
      if (!service) {
        service = {
          $: {
            'android:name': name,
            'android:foregroundServiceType': 'dataSync',
            'android:exported': 'false',
          },
        };
        services.push(service);
      } else {
        service.$['android:foregroundServiceType'] = 'dataSync';
      }
    }

    return config;
  });
};
