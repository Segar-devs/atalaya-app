import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';

import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { FadeIn } from '@/components/motion';
import { Screen } from '@/components/screen';
import { deleteResearch, listResearches } from '@/lib/db';
import { formatDate, modeLabel } from '@/lib/format';
import type { SavedResearch } from '@/lib/types';
import { useTheme } from '@/theme';

export default function LibraryScreen() {
  const theme = useTheme();
  const [items, setItems] = useState<SavedResearch[]>([]);
  const [query, setQuery] = useState('');

  const load = useCallback((term: string) => {
    listResearches(term, 60)
      .then(setItems)
      .catch(() => setItems([]));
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
              {items.length > 0 ? `${items.length} investigaciones` : 'Tu archivo'}
            </AppText>
          </View>
        </View>

        <View
          style={[
            styles.search,
            {
              backgroundColor: theme.colors.surfaceContainer,
              borderColor: theme.colors.outlineVariant,
            },
          ]}
        >
          <Ionicons name="search-outline" size={18} color={theme.colors.onSurfaceVariant} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="Buscar en tu biblioteca…"
            placeholderTextColor={theme.colors.onSurfaceVariant}
            style={[styles.input, { color: theme.colors.onSurface }]}
            autoCorrect={false}
          />
          {query ? (
            <Pressable onPress={() => setQuery('')} hitSlop={8}>
              <Ionicons name="close-circle" size={18} color={theme.colors.onSurfaceVariant} />
            </Pressable>
          ) : null}
        </View>

        {items.length === 0 ? (
          <FadeIn>
            <View style={styles.empty}>
              <Ionicons name="library-outline" size={40} color={theme.colors.outline} />
              <AppText variant="subtitle">
                {query ? 'Sin resultados' : 'Todavía no hay investigaciones'}
              </AppText>
              <AppText variant="bodySmall" muted center>
                {query
                  ? 'Prueba con otra palabra.'
                  : 'Cuando termines una investigación se guardará aquí automáticamente.'}
              </AppText>
              {!query ? (
                <Button
                  label="Investigar ahora"
                  onPress={() => router.push('/')}
                  variant="secondary"
                />
              ) : null}
            </View>
          </FadeIn>
        ) : (
          <View style={{ gap: 8 }}>
            {items.map((item, index) => (
              <FadeIn key={item.id} delay={Math.min(index, 8) * 40}>
                <Pressable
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
                    </View>
                  </View>
                  <Ionicons name="chevron-forward" size={16} color={theme.colors.outline} />
                </Pressable>
              </FadeIn>
            ))}
          </View>
        )}

        <AppText variant="caption" muted style={{ textAlign: 'center', marginTop: 8 }}>
          Mantén pulsada una investigación para borrarla.
        </AppText>
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { gap: 16, paddingTop: 8, paddingBottom: 120 },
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
  empty: { alignItems: 'center', gap: 12, paddingVertical: 48, paddingHorizontal: 24 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderWidth: 1,
    borderRadius: 12,
    padding: 14,
  },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  confidenceDot: { width: 6, height: 6, borderRadius: 3 },
});
