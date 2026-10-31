import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  View,
} from 'react-native';

import { AnswerView } from '@/components/answer-view';
import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { ExportSheet } from '@/components/export-sheet';
import { Screen } from '@/components/screen';
import { getResearch } from '@/lib/db';
import { documentFromSaved } from '@/lib/export';
import { formatDate, modeLabel } from '@/lib/format';
import type { ApiSource, SavedResearch } from '@/lib/types';
import { useTheme } from '@/theme';

function first(value: string | string[] | undefined): string {
  return typeof value === 'string' ? value : '';
}

export default function SavedResearchScreen() {
  const theme = useTheme();
  const params = useLocalSearchParams<{ id?: string }>();
  const id = first(params.id);

  const [item, setItem] = useState<SavedResearch | null>(null);
  const [loading, setLoading] = useState(Boolean(id));
  const [exportOpen, setExportOpen] = useState(false);

  const exportDocument = item ? documentFromSaved(item) : null;

  useEffect(() => {
    let active = true;
    if (!id) {
      return;
    }
    getResearch(id)
      .then((found) => {
        if (active) {
          setItem(found);
        }
      })
      .finally(() => {
        if (active) {
          setLoading(false);
        }
      });
    return () => {
      active = false;
    };
  }, [id]);

  const openSource = useCallback((source: ApiSource) => {
    router.push({
      pathname: '/source',
      params: {
        id: source.id,
        url: source.url,
        title: source.title,
        pdf: source.is_pdf ? '1' : '0',
      },
    });
  }, []);

  const openCitation = useCallback(
    (n: number) => {
      const source = item?.sources.find((entry) => entry.n === n);
      if (source) {
        openSource(source);
      }
    },
    [item, openSource],
  );

  const openDocCitation = useCallback(
    (doc: number, page: number | null) => {
      const source =
        item?.sources.find(
          (entry) =>
            entry.doc_index === doc && (page === null || entry.page === page),
        ) ?? item?.sources.find((entry) => entry.doc_index === doc);
      if (source) {
        openSource(source);
      }
    },
    [item, openSource],
  );

  const share = () => {
    if (!item) {
      return;
    }
    Share.share({
      message: `${item.question}\n\n${item.markdown}`.trim(),
      title: item.question,
    }).catch(() => undefined);
  };

  return (
    <Screen edges={['top', 'bottom', 'left', 'right']}>
      <View style={styles.header}>
        <Pressable
          accessibilityLabel="Volver"
          onPress={() => router.back()}
          style={styles.headerButton}
        >
          <Ionicons name="arrow-back" size={22} color={theme.colors.onSurface} />
        </Pressable>
        <AppText variant="label" muted style={{ flex: 1, textAlign: 'center' }}>
          Guardado
        </AppText>
        {exportDocument ? (
          <Pressable
            accessibilityLabel="Exportar"
            onPress={() => setExportOpen(true)}
            style={styles.headerButton}
          >
            <Ionicons name="share-outline" size={21} color={theme.colors.primary} />
          </Pressable>
        ) : (
          <View style={styles.headerButton} />
        )}
      </View>

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator color={theme.colors.primary} />
        </View>
      ) : !item ? (
        <View style={styles.center}>
          <Ionicons name="document-outline" size={36} color={theme.colors.outline} />
          <AppText variant="subtitle" center>
            Esta investigación ya no está en la biblioteca.
          </AppText>
          <Button
            label="Ver biblioteca"
            variant="secondary"
            onPress={() => router.replace('/library')}
          />
        </View>
      ) : (
        <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
          <AppText variant="caption" muted>
            {modeLabel(item.mode, item.language)} · {formatDate(item.createdAt, item.language)}
          </AppText>
          <AppText variant="h2">{item.question}</AppText>

          <AnswerView
            markdown={item.markdown}
            sources={item.sources}
            language={item.language}
            mode={item.mode}
            confidence={item.confidence}
            limitations={item.limitations}
            followups={item.followups}
            cachedAge={null}
            onCitation={openCitation}
            onDocCitation={openDocCitation}
            onSourcePress={openSource}
            onFollowup={(next) =>
              router.push({
                pathname: '/research',
                params: { q: next, mode: item.mode, lang: item.language },
              })
            }
          />

          <View style={styles.footerActions}>
            <Button
              label={item.language === 'es' ? 'Exportar' : 'Export'}
              onPress={() => setExportOpen(true)}
              icon={
                <Ionicons name="download-outline" size={18} color={theme.colors.onPrimary} />
              }
            />
            <Button
              label={item.language === 'es' ? 'Compartir' : 'Share'}
              variant="secondary"
              onPress={share}
              icon={
                <Ionicons name="share-outline" size={18} color={theme.colors.onSurface} />
              }
            />
          </View>
        </ScrollView>
      )}

      <ExportSheet
        visible={exportOpen}
        document={exportDocument}
        onClose={() => setExportOpen(false)}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', paddingVertical: 4 },
  headerButton: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  content: { gap: 14, paddingBottom: 48 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 12 },
  footerActions: { flexDirection: 'row', gap: 10, flexWrap: 'wrap', paddingTop: 4 },
});
