// Configuración de Metro: shims solo para la plataforma web.
// Android/iOS no se ven afectados.
const { getDefaultConfig } = require('expo/metro-config');
const path = require('path');

const config = getDefaultConfig(__dirname);

config.resolver.resolveRequest = (context, moduleName, platform) => {
  if (platform === 'web') {
    const shims = {
      'expo-secure-store': path.resolve(__dirname, 'web-shims/secure-store.js'),
      'expo-sqlite': path.resolve(__dirname, 'web-shims/sqlite.js'),
      'react-native-pdf-jsi': path.resolve(__dirname, 'web-shims/pdf-jsi.js'),
      'react-native-background-actions': path.resolve(__dirname, 'web-shims/background-actions.js'),
    };
    if (shims[moduleName]) {
      return { filePath: shims[moduleName], type: 'sourceFile' };
    }
  }
  return context.resolveRequest(context, moduleName, platform);
};

module.exports = config;
