import { Linking } from 'react-native';

/** Abre una URL fuera de la app. Los fallos se ignoran a propósito. */
export function openExternal(url: string): void {
  Linking.openURL(url).catch(() => undefined);
}
