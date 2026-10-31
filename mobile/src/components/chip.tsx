import { StyleSheet } from 'react-native';

import { useTheme } from '@/theme';
import { AppText } from './app-text';
import { PressableScale } from './motion';

interface ChipProps {
  label: string;
  selected?: boolean;
  onPress?: () => void;
  disabled?: boolean;
}

export function Chip({ label, selected, onPress, disabled }: ChipProps) {
  const theme = useTheme();

  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityState={{ selected }}
      disabled={disabled}
      onPress={onPress}
      style={[
        styles.chip,
        {
          backgroundColor: selected
            ? theme.colors.secondaryContainer
            : theme.colors.surfaceContainer,
          borderColor: selected
            ? theme.colors.secondaryContainer
            : theme.colors.outlineVariant,
        },
      ]}
    >
      <AppText
        variant="label"
        style={{
          color: selected
            ? theme.colors.onSecondaryContainer
            : theme.colors.onSurfaceVariant,
        }}
      >
        {label}
      </AppText>
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  chip: {
    minHeight: 36,
    paddingHorizontal: 14,
    borderRadius: 999,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
