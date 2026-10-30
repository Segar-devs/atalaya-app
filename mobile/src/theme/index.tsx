import { createContext, useContext, type PropsWithChildren } from 'react';

import { darkColors, layout, lightColors, motion, radius, spacing, typography } from './tokens';

export type ThemeMode = 'dark' | 'light';

export interface Theme {
  mode: ThemeMode;
  dark: boolean;
  colors: typeof darkColors;
  spacing: typeof spacing;
  radius: typeof radius;
  typography: typeof typography;
  motion: typeof motion;
  layout: typeof layout;
}

const darkTheme: Theme = {
  mode: 'dark',
  dark: true,
  colors: darkColors,
  spacing,
  radius,
  typography,
  motion,
  layout,
};

const lightTheme: Theme = {
  mode: 'light',
  dark: false,
  colors: lightColors as unknown as typeof darkColors,
  spacing,
  radius,
  typography,
  motion,
  layout,
};

const ThemeContext = createContext<Theme>(darkTheme);

export function ThemeProvider({ children }: PropsWithChildren) {
  // La app se diseña para tema oscuro; el claro queda listo para más adelante.
  return <ThemeContext.Provider value={darkTheme}>{children}</ThemeContext.Provider>;
}

export function useTheme(): Theme {
  return useContext(ThemeContext);
}

export { darkTheme, lightTheme };
