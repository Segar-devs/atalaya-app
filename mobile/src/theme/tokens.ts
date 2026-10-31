import { Platform } from 'react-native';

/**
 * Sistema visual de Atalaya.
 * Dirección: editorial, serena, precisa. Papel de archivo, tinta y latón.
 * Material 3 como estructura; identidad propia en color y tipografía.
 */

export const fonts = {
  serif: Platform.select({ android: 'serif', ios: 'Georgia', default: 'serif' }) as string,
  sans: Platform.select({ android: 'sans-serif', default: 'System' }) as string,
  mono: Platform.select({ android: 'monospace', default: 'monospace' }) as string,
} as const;

export const darkColors = {
  primary: '#D9B26F',
  onPrimary: '#241A0A',
  primaryContainer: '#4A3A1E',
  onPrimaryContainer: '#F3DDB4',
  secondary: '#A8C3BC',
  onSecondary: '#0B211D',
  secondaryContainer: '#243B36',
  onSecondaryContainer: '#C6E3DB',
  tertiary: '#B9C4D6',
  onTertiary: '#141C26',
  error: '#F2B8B5',
  onError: '#3B0908',
  errorContainer: '#5C1A1A',
  onErrorContainer: '#F9DEDC',
  background: '#0E1113',
  onBackground: '#E9E5DC',
  surface: '#0E1113',
  onSurface: '#E9E5DC',
  surfaceLowest: '#0A0C0D',
  surfaceLow: '#14181A',
  surfaceContainer: '#191E20',
  surfaceHigh: '#1F2528',
  surfaceHighest: '#262D30',
  onSurfaceVariant: '#B4B0A6',
  outline: '#6E6A61',
  outlineVariant: '#3A3733',
  success: '#8FC7B4',
  overlay: 'rgba(217, 178, 111, 0.12)',
} as const;

export const lightColors = {
  primary: '#7A5A20',
  onPrimary: '#FFFFFF',
  primaryContainer: '#F5E3BE',
  onPrimaryContainer: '#2A1F08',
  secondary: '#3F6B62',
  onSecondary: '#FFFFFF',
  secondaryContainer: '#C9E6DF',
  onSecondaryContainer: '#0B211D',
  tertiary: '#465468',
  onTertiary: '#FFFFFF',
  error: '#8C1D18',
  onError: '#FFFFFF',
  errorContainer: '#F9DEDC',
  onErrorContainer: '#410E0B',
  background: '#FBF8F1',
  onBackground: '#1B1A17',
  surface: '#FBF8F1',
  onSurface: '#1B1A17',
  surfaceLowest: '#FFFFFF',
  surfaceLow: '#F5F1E8',
  surfaceContainer: '#EFEAE0',
  surfaceHigh: '#E7E1D5',
  surfaceHighest: '#DFD8CA',
  onSurfaceVariant: '#5E5A51',
  outline: '#8A8478',
  outlineVariant: '#D8D1C4',
  success: '#2F6B57',
  overlay: 'rgba(122, 90, 32, 0.10)',
} as const;

export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  base: 16,
  lg: 24,
  xl: 32,
  xxl: 40,
  huge: 48,
} as const;

export const radius = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 28,
  full: 999,
} as const;

export const typography = {
  display: { fontFamily: fonts.serif, fontSize: 36, lineHeight: 44, letterSpacing: -0.6 },
  displaySmall: { fontFamily: fonts.serif, fontSize: 30, lineHeight: 37, letterSpacing: -0.4 },
  h1: { fontFamily: fonts.serif, fontSize: 28, lineHeight: 36, letterSpacing: -0.3 },
  h2: { fontFamily: fonts.serif, fontSize: 24, lineHeight: 32 },
  title: { fontFamily: fonts.sans, fontSize: 20, lineHeight: 28, fontWeight: '600' as const },
  subtitle: { fontFamily: fonts.sans, fontSize: 16, lineHeight: 24, fontWeight: '600' as const },
  body: { fontFamily: fonts.sans, fontSize: 16, lineHeight: 25 },
  bodySmall: { fontFamily: fonts.sans, fontSize: 14, lineHeight: 21 },
  label: { fontFamily: fonts.sans, fontSize: 13, lineHeight: 18, fontWeight: '600' as const },
  caption: { fontFamily: fonts.sans, fontSize: 12, lineHeight: 16 },
  kicker: {
    fontFamily: fonts.sans,
    fontSize: 11,
    lineHeight: 16,
    fontWeight: '700' as const,
    letterSpacing: 1.4,
  },
  mono: { fontFamily: fonts.mono, fontSize: 13, lineHeight: 19 },
} as const;

export const motion = { fast: 150, base: 220, slow: 300 } as const;

export const layout = { maxWidth: 720, screenPadding: 16 } as const;
