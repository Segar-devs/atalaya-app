import { StyleSheet, View } from 'react-native';

import { useTheme } from '@/theme';
import { AppText } from './app-text';

export type StatusTone = 'ok' | 'warn' | 'bad' | 'idle';

interface StatusPillProps {
  tone: StatusTone;
  label: string;
}

/**
 * Estado real del motor, no decorativo. Solo informa: la acción para
 * completar la configuración vive en el aviso de debajo.
 */
export function StatusPill({ tone, label }: StatusPillProps) {
  const theme = useTheme();

  const color = {
    ok: theme.colors.secondary,
    warn: theme.colors.primary,
    bad: theme.colors.error,
    idle: theme.colors.outline,
  }[tone];

  return (
    <View
      accessibilityRole="text"
      accessibilityLabel={label}
      style={[styles.pill, { borderColor: theme.colors.outlineVariant }]}
    >
      <View style={[styles.dot, { backgroundColor: color }]} />
      <AppText variant="caption" muted>
        {label}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    height: 28,
    paddingHorizontal: 10,
    borderRadius: 999,
    borderWidth: 1,
  },
  dot: { width: 6, height: 6, borderRadius: 3 },
});
