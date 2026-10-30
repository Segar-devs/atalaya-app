import { Text, type TextProps, type TextStyle } from 'react-native';

import { useTheme, type Theme } from '@/theme';
import type { typography } from '@/theme/tokens';

type Variant = keyof typeof typography;

interface AppTextProps extends TextProps {
  variant?: Variant;
  color?: keyof Theme['colors'];
  muted?: boolean;
  bold?: boolean;
  center?: boolean;
}

export function AppText({
  variant = 'body',
  color,
  muted,
  bold,
  center,
  style,
  ...rest
}: AppTextProps) {
  const theme = useTheme();
  const variantStyle = theme.typography[variant] as TextStyle;

  return (
    <Text
      {...rest}
      style={[
        variantStyle,
        {
          color: color
            ? theme.colors[color]
            : muted
              ? theme.colors.onSurfaceVariant
              : theme.colors.onSurface,
        },
        bold && { fontWeight: '700' },
        center && { textAlign: 'center' },
        style,
      ]}
    />
  );
}
