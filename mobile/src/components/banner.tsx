import { Ionicons } from '@expo/vector-icons';
import { Pressable, StyleSheet, View } from 'react-native';

import { useTheme } from '@/theme';
import { AppText } from './app-text';

type Tone = 'info' | 'error' | 'success';

interface BannerProps {
  tone?: Tone;
  title: string;
  message?: string;
  actionLabel?: string;
  onAction?: () => void;
}

export function Banner({ tone = 'info', title, message, actionLabel, onAction }: BannerProps) {
  const theme = useTheme();
  const palette = {
    info: {
      background: theme.colors.surfaceContainer,
      border: theme.colors.outlineVariant,
      text: theme.colors.onSurface,
      icon: theme.colors.primary,
      iconName: 'information-circle-outline' as const,
    },
    error: {
      background: theme.colors.errorContainer,
      border: theme.colors.errorContainer,
      text: theme.colors.onErrorContainer,
      icon: theme.colors.onErrorContainer,
      iconName: 'alert-circle-outline' as const,
    },
    success: {
      background: theme.colors.surfaceContainer,
      border: theme.colors.secondaryContainer,
      text: theme.colors.onSurface,
      icon: theme.colors.secondary,
      iconName: 'checkmark-circle-outline' as const,
    },
  }[tone];

  return (
    <View
      style={[
        styles.banner,
        { backgroundColor: palette.background, borderColor: palette.border },
      ]}
    >
      <Ionicons name={palette.iconName} size={20} color={palette.icon} />
      <View style={styles.body}>
        <AppText variant="label" style={{ color: palette.text }}>
          {title}
        </AppText>
        {message ? (
          <AppText variant="bodySmall" style={{ color: palette.text, opacity: 0.85 }}>
            {message}
          </AppText>
        ) : null}
      </View>
      {actionLabel && onAction ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={actionLabel}
          onPress={onAction}
          hitSlop={{ top: 2, bottom: 2, left: 2, right: 2 }}
          style={styles.action}
        >
          <AppText variant="label" style={{ color: palette.icon }}>
            {actionLabel}
          </AppText>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    padding: 14,
    borderRadius: 12,
    borderWidth: 1,
  },
  body: { flex: 1, gap: 2 },
  action: {
    minHeight: 44,
    justifyContent: 'center',
    alignSelf: 'center',
    paddingHorizontal: 6,
  },
});
