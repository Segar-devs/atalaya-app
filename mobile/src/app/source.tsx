import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';

import { AppText } from '@/components/app-text';
import { Banner } from '@/components/banner';
import { Button } from '@/components/button';
import { Markdown } from '@/components/markdown';
import { Screen } from '@/components/screen';
import { getSource } from '@/lib/api';
import { getSourceContent } from '@/lib/db';
import { isProbablyPdf } from '@/lib/format';
import { openExternal } from '@/lib/linking';
import { useSettings } from '@/lib/settings';
import { useTheme } from '@/theme';

function first(value: string | string[] | undefined): string {
  return typeof value === 'string' ? value : '';
}

export default function SourceScreen() {
  const theme = useTheme();
  const { settings } = useSettings();
  const params = useLocalSearchParams<{
    id?: string;
    url?: string;
    title?: string;
    pdf?: string;
  }>();

  const sourceId = first(params.id);
  const url = first(params.url);
  const title = first(params.title);
  const isPdf = first(params.pdf) === '1' || isProbablyPdf(url);

  const [content, setContent] = useState('');
  const [loading, setLoading] = useState(!isPdf && Boolean(sourceId));
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (isPdf || !sourceId) {
      return;
    }
    let active = true;
    (async () => {
      try {
        const document =
          settings.provider === 'direct'
            ? await getSourceContent(sourceId)
            : await getSource(settings, sourceId);
        if (!document) {
          throw new Error('El texto de la fuente ya no está disponible.');
        }
        if (active) {
          setContent(document.content);
        }
      } catch (err) {
        if (active) {
          setError((err as Error).message);
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    })();
    return () => {
      active = false;
    };
  }, [sourceId, isPdf, settings]);

  return (
    <Screen edges={['top', 'bottom', 'left', 'right']}>
      <View style={styles.header}>
        <Pressable
          accessibilityLabel="Cerrar"
          onPress={() => router.back()}
          style={styles.headerButton}
        >
          <Ionicons name="close" size={22} color={theme.colors.onSurface} />
        </Pressable>
        <AppText variant="label" muted style={{ flex: 1, textAlign: 'center' }}>
          {isPdf ? 'PDF' : 'Fuente'}
        </AppText>
        <Pressable
          accessibilityLabel="Abrir original"
          onPress={() => openExternal(url)}
          style={styles.headerButton}
        >
          <Ionicons name="open-outline" size={20} color={theme.colors.primary} />
        </Pressable>
      </View>

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <AppText variant="h2">{title || url}</AppText>
        <AppText variant="caption" muted>
          {url}
        </AppText>

        {isPdf ? (
          <View style={{ gap: 12, marginTop: 8 }}>
            <Banner
              tone="info"
              title="Documento PDF"
              message="El extractor de texto no procesa PDFs. Descarga el original para leerlo completo."
            />
            <Button
              label="Descargar PDF"
              onPress={() => openExternal(url)}
              icon={<Ionicons name="download-outline" size={18} color={theme.colors.onPrimary} />}
            />
          </View>
        ) : loading ? (
          <View style={styles.loading}>
            <ActivityIndicator color={theme.colors.primary} />
            <AppText variant="bodySmall" muted>
              Cargando el texto de la fuente…
            </AppText>
          </View>
        ) : error || !content ? (
          <View style={{ gap: 12, marginTop: 8 }}>
            <Banner
              tone="info"
              title="El texto ya no está disponible"
              message="El backend guarda el contenido durante 24 horas. Puedes abrir la página original."
            />
            <Button label="Abrir original" onPress={() => openExternal(url)} />
          </View>
        ) : (
          <Markdown text={content} dense />
        )}
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', paddingVertical: 4 },
  headerButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  content: { gap: 12, paddingBottom: 48 },
  loading: { alignItems: 'center', gap: 10, paddingVertical: 40 },
});
