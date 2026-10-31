import { Ionicons } from '@expo/vector-icons';
import { StyleSheet, View } from 'react-native';

import type { ApiSource } from '@/lib/types';
import { useTheme } from '@/theme';
import { AppText } from './app-text';
import { PressableScale } from './motion';

interface SourceCardProps {
  source: ApiSource;
  onPress: (source: ApiSource) => void;
  compact?: boolean;
}

export function SourceCard({ source, onPress, compact }: SourceCardProps) {
  const theme = useTheme();

  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel={`Fuente ${source.n}: ${source.title}`}
      onPress={() => onPress(source)}
      style={[
        styles.card,
        compact ? styles.compact : styles.full,
        {
          backgroundColor: theme.colors.surfaceLow,
          borderColor: theme.colors.outlineVariant,
        },
      ]}
    >
      <View style={styles.header}>
        <View
          style={[
            styles.number,
            { backgroundColor: theme.colors.primaryContainer },
          ]}
        >
          <AppText
            variant="caption"
            style={{ color: theme.colors.onPrimaryContainer, fontWeight: '700' }}
          >
            {source.doc_index ? `D${source.doc_index}` : source.n}
          </AppText>
        </View>
        {source.is_pdf ? (
          <View
            style={[
              styles.badge,
              { backgroundColor: theme.colors.secondaryContainer },
            ]}
          >
            <AppText
              variant="caption"
              style={{ color: theme.colors.onSecondaryContainer }}
            >
              PDF
            </AppText>
          </View>
        ) : null}
        <View style={{ flex: 1 }} />
        <Ionicons
          name={source.doc_index ? 'reader-outline' : 'open-outline'}
          size={14}
          color={theme.colors.onSurfaceVariant}
        />
      </View>

      <AppText variant="bodySmall" numberOfLines={compact ? 3 : 2} style={styles.title}>
        {source.title}
      </AppText>

      <AppText variant="caption" muted numberOfLines={1}>
        {source.doc_index
          ? `Documento propio · pág. ${source.page ?? '—'}`
          : `${source.domain}${source.published ? ` · ${source.published.slice(0, 10)}` : ''}`}
      </AppText>

      {!compact ? (
        <AppText
          variant="caption"
          muted
          numberOfLines={1}
          style={[styles.url, { color: theme.colors.tertiary }]}
        >
          {source.doc_index
            ? 'Fragmento extraído · toca para leerlo'
            : source.url.replace(/^https?:\/\//, '')}
        </AppText>
      ) : null}
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: 12,
    borderWidth: 1,
    padding: 12,
    gap: 8,
    justifyContent: 'space-between',
  },
  compact: { width: 236, minHeight: 128 },
  full: { width: '100%' },
  header: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  number: {
    width: 22,
    height: 22,
    borderRadius: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badge: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  title: { minHeight: 40 },
  url: { fontFamily: 'monospace', fontSize: 11 },
});
