import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';

import { AppText } from '@/components/app-text';
import { Chip } from '@/components/chip';
import { FadeIn } from '@/components/motion';
import { Screen } from '@/components/screen';
import { countResearches, deleteResearch, listResearches } from '@/lib/db';
import { confidenceShort, formatDate, modeLabel } from '@/lib/format';
import { useSettings } from '@/lib/settings';
import type { Confidence, SavedResearch } from '@/lib/types';
import { useTheme } from '@/theme';

type Filter = 'all' | Confidence;

const STARTERS = [
  '¿Qué cambió en DeepSeek V4.1?',
  'Compara HTTP/3 con HTTP/2',
  '¿Qué evidencia hay sobre el ayuno intermitente?',
];

export default function LibraryScreen() {
  const theme = useTheme();
  const { settings } = useSettings();
  const [items, setItems] = useState<SavedResearch[]>([]);
  const [total, setTotal] = useState(0);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('all');

  const load = useCallback((term: string) => {
    listResearches(term, 60)
      .then(setItems)
      .catch(() => setItems([]));
    countResearches()
      .then(setTotal)
      .catch(() => undefined);
  }, []);

  useFocusEffect(
    useCallback(() => {
      load(query);
    }, [load, query]),
  );

  useEffect(() => {
    const timer = setTimeout(() => load(query), 180);
    return () => clearTimeout(timer);
  }, [query, load]);

  const visible = useMemo(
    () => (filter === 'all' ? items : items.filter((item) => item.confidence === filter)),
    [items, filter],
  );

  const language = settings.language;
  const hasContent = total > 0;

  const start = (question: string) => {
    router.push({
      pathname: '/research',
      params: { q: question, mode: settings.defaultMode, lang: language },
    });
  };

  const confirmDelete = (item: SavedResearch) => {
    Alert.alert(
      'Borrar investigación',
      'Se eliminará de este teléfono. No se puede deshacer.',
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Borrar',
          style: 'destructive',
          onPress: async () => {
            await deleteResearch(item.id);
            load(query);
          },
        },
      ],
    );
  };

  return (
    <Screen>
      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.header}>
          <View style={{ flex: 1 }}>
            <AppText variant="kicker" muted>
              BIBLIOTECA
            </AppText>
            <AppText variant="h1" style={{ marginTop: 4 }}>
              {hasContent
                ? `${total} ${total === 1 ? 'investigación' : 'investigaciones'}`
                : 'Tu archivo'}
            </AppText>
          </View>
        </View>

        {hasContent ? (
          <>
            <View
              style={[
                styles.search,
                {
                  backgroundColor: theme.colors.surfaceContainer,
                  borderColor: theme.colors.outlineVariant,
                },
              ]}
            >
              <Ionicons
                name="search-outline"
                size={18}
                color={theme.colors.onSurfaceVariant}
              />
              <TextInput
                value={query}
                onChangeText={setQuery}
                placeholder={language === 'es' ? 'Buscar…' : 'Search…'}
                placeholderTextColor={theme.colors.onSurfaceVariant}
                style={[styles.input, { color: theme.colors.onSurface }]}
                autoCorrect={false}
              />
              {query ? (
                <Pressable
                  accessibilityLabel={language === 'es' ? 'Borrar búsqueda' : 'Clear search'}
                  onPress={() => setQuery('')}
                  hitSlop={12}
                >
                  <Ionicons
                    name="close-circle"
                    size={18}
                    color={theme.colors.onSurfaceVariant}
                  />
                </Pressable>
              ) : null}
            </View>

            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.filters}
            >
              {(['all', 'alta', 'media', 'baja'] as Filter[]).map((value) => (
                <Chip
                  key={value}
                  label={
                    value === 'all'
                      ? language === 'es'
                        ? 'Todas'
                        : 'All'
                      : confidenceShort(value, language)
                  }
                  selected={filter === value}
                  onPress={() => setFilter(value)}
                />
              ))}
            </ScrollView>
          </>
        ) : null}

        {visible.length === 0 ? (
          <FadeIn style={styles.emptyWrap}>
            <View style={styles.empty}>
              <Ionicons
                name={hasContent ? 'search-outline' : 'library-outline'}
                size={40}
                color={theme.colors.outline}
              />
              <AppText variant="subtitle">
                {hasContent
                  ? 'Nada con ese filtro'
                  : language === 'es'
                    ? 'Tu archivo está vacío'
                    : 'Your archive is empty'}
              </AppText>
              <AppText variant="bodySmall" muted center>
                {hasContent
                  ? 'Cambia el filtro o la búsqueda para ver otras investigaciones.'
                  : language === 'es'
                    ? 'Cada investigación que termines se guarda aquí con sus fuentes. Puedes empezar con una de estas:'
                    : 'Every research you finish is saved here with its sources. Start with one of these:'}
              </AppText>

              {hasContent ? (
                <Pressable
                  accessibilityRole="button"
                  onPress={() => {
                    setQuery('');
                    setFilter('all');
                  }}
                  hitSlop={8}
                >
                  <AppText variant="label" color="primary">
                    Quitar filtros
                  </AppText>
                </Pressable>
              ) : (
                <View style={styles.starters}>
                  {STARTERS.map((item) => (
                    <Pressable
                      key={item}
                      accessibilityRole="button"
                      onPress={() => start(item)}
                      style={({ pressed }) => [
                        styles.starter,
                        {
                          borderColor: theme.colors.outlineVariant,
                          backgroundColor: pressed
                            ? theme.colors.surfaceContainer
                            : 'transparent',
                        },
                      ]}
                    >
                      <AppText variant="bodySmall" style={{ flex: 1 }}>
                        {item}
                      </AppText>
                      <Ionicons name="arrow-forward" size={15} color={theme.colors.primary} />
                    </Pressable>
                  ))}
                </View>
              )}
            </View>
          </FadeIn>
        ) : (
          <View style={{ gap: 8 }}>
            {visible.map((item, index) => (
              <FadeIn key={item.id} delay={Math.min(index, 8) * 30}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`${item.question}. ${confidenceShort(item.confidence, language)}`}
                  accessibilityHint="Mantén pulsado para borrar"
                  onPress={() =>
                    router.push({ pathname: '/saved/[id]', params: { id: item.id } })
                  }
                  onLongPress={() => confirmDelete(item)}
                  delayLongPress={400}
                  style={({ pressed }) => [
                    styles.row,
                    {
                      backgroundColor: pressed
                        ? theme.colors.surfaceContainer
                        : theme.colors.surfaceLow,
                      borderColor: theme.colors.outlineVariant,
                    },
                  ]}
                >
                  <View style={{ flex: 1, gap: 6 }}>
                    <AppText variant="bodySmall" numberOfLines={2}>
                      {item.question}
                    </AppText>
                    <View style={styles.metaRow}>
                      <AppText variant="caption" muted>
                        {modeLabel(item.mode, item.language)} ·{' '}
                        {formatDate(item.createdAt, item.language)}
                      </AppText>
                      <View style={styles.confidence}>
                        <View
                          style={[
                            styles.confidenceDot,
                            {
                              backgroundColor:
                                item.confidence === 'alta'
                                  ? theme.colors.secondary
                                  : item.confidence === 'baja'
                                    ? theme.colors.error
                                    : theme.colors.primary,
                            },
                          ]}
                        />
                        <AppText variant="caption" muted>
                          {confidenceShort(item.confidence, item.language)}
                        </AppText>
                      </View>
                    </View>
                  </View>
                  <Ionicons name="chevron-forward" size={16} color={theme.colors.outline} />
                </Pressable>
              </FadeIn>
            ))}
          </View>
        )}

        {visible.length > 0 ? (
          <AppText variant="caption" muted style={styles.hint}>
            Mantén pulsada una investigación para borrarla.
          </AppText>
        ) : null}
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { gap: 16, paddingTop: 8, paddingBottom: 120, flexGrow: 1 },
  header: { flexDirection: 'row', alignItems: 'flex-start' },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 14,
    height: 48,
  },
  input: { flex: 1, fontSize: 15 },
  filters: { gap: 8, paddingVertical: 2 },
  emptyWrap: { flex: 1, justifyContent: 'center' },
  empty: { alignItems: 'center', gap: 12, paddingVertical: 32, paddingHorizontal: 8 },
  starters: { alignSelf: 'stretch', gap: 8, marginTop: 4 },
  starter: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minHeight: 48,
    paddingVertical: 12,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderRadius: 12,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderWidth: 1,
    borderRadius: 12,
    padding: 14,
  },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  confidence: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  confidenceDot: { width: 6, height: 6, borderRadius: 3 },
  hint: { textAlign: 'center', marginTop: 8 },
});
