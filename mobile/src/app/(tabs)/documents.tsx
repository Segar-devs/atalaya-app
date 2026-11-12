import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import * as DocumentPicker from 'expo-document-picker';
import { File } from 'expo-file-system';
import { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Keyboard,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';

import { AnswerView } from '@/components/answer-view';
import { AppText } from '@/components/app-text';
import { Banner } from '@/components/banner';
import { Button } from '@/components/button';
import { ExportSheet } from '@/components/export-sheet';
import { FadeIn, PressableScale } from '@/components/motion';
import { Screen } from '@/components/screen';
import { StageTimeline } from '@/components/stage-timeline';
import { useDocsResearch } from '@/hooks/use-docs';
import { chunkPages } from '@/lib/chunk';
import {
  deleteDocument,
  docsIndexAvailable,
  listDocuments,
  saveDocument,
  type StoredDocument,
} from '@/lib/db';
import { documentFromResult } from '@/lib/export';
import { extractPdf, pdfAvailable } from '@/lib/pdf';
import { useSettings } from '@/lib/settings';
import type { ApiSource } from '@/lib/types';
import { useTheme } from '@/theme';

const MAX_DOCUMENTS = 20;
const MAX_FILE_MB = 25;

function message(error: unknown, fallback: string): string {
  return error instanceof Error && error.message ? error.message : fallback;
}

export default function DocumentsScreen() {
  const theme = useTheme();
  const { settings } = useSettings();
  const language = settings.language;

  const [docs, setDocs] = useState<StoredDocument[]>([]);
  const [loadingDocs, setLoadingDocs] = useState(true);
  const [indexReady, setIndexReady] = useState(true);
  const [attaching, setAttaching] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [question, setQuestion] = useState('');
  const [exportOpen, setExportOpen] = useState(false);

  const run = useDocsResearch({ settings, language });

  const reload = useCallback(async () => {
    try {
      const [list, ready] = await Promise.all([listDocuments(), docsIndexAvailable()]);
      setDocs(list);
      setIndexReady(ready);
      if (!ready) {
        setError(
          'La base de datos de documentos no está disponible en esta instalación. Reinstala el APK más reciente.',
        );
      }
    } catch (err) {
      setError(message(err, 'No se pudieron leer los documentos guardados.'));
    } finally {
      setLoadingDocs(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void reload();
    }, [reload]),
  );

  const atLimit = docs.length >= MAX_DOCUMENTS;
  const engineReady = settings.provider === 'direct';
  const canAttach = !atLimit && !attaching && indexReady && pdfAvailable();
  const canAsk =
    question.trim().length >= 3 &&
    docs.length > 0 &&
    engineReady &&
    settings.deepseekKey.trim().length > 0 &&
    run.status !== 'streaming';

  const pick = async () => {
    if (atLimit) {
      setError(
        `Has llegado al límite de ${MAX_DOCUMENTS} documentos. Borra uno para adjuntar otro.`,
      );
      return;
    }
    setError(null);
    setNotice(null);
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: ['application/pdf', 'text/plain'],
        copyToCacheDirectory: true,
        multiple: false,
      });
      if (result.canceled || !result.assets?.length) {
        return;
      }
      const asset = result.assets[0];
      if ((asset.size ?? 0) > MAX_FILE_MB * 1024 * 1024) {
        setError(
          `El archivo supera ${MAX_FILE_MB} MB. Divide el PDF o adjunta solo la parte que necesitas.`,
        );
        return;
      }

      setAttaching(true);
      const isPdf =
        asset.mimeType === 'application/pdf' ||
        asset.name.toLowerCase().endsWith('.pdf');

      let pages: { page: number; text: string }[] = [];
      let chars = 0;

      if (isPdf) {
        const extraction = await extractPdf(asset.uri);
        if (extraction.scanned) {
          setError(
            'El PDF parece escaneado: solo tiene imágenes y no se puede buscar en él. Haría falta OCR, que no está incluido.',
          );
          return;
        }
        pages = extraction.pages;
        chars = extraction.fullText.length;
      } else {
        const text = await new File(asset.uri).text();
        pages = [{ page: 1, text }];
        chars = text.length;
      }

      if (!pages.some((page) => page.text.trim().length > 0)) {
        setError('El archivo no contiene texto legible.');
        return;
      }

      const chunks = chunkPages(pages);
      if (chunks.length === 0) {
        setError('El documento tiene muy poco texto para poder buscar dentro de él.');
        return;
      }

      // El límite se vuelve a comprobar aquí: entre abrir el selector y
      // terminar de leer el archivo pudo cambiar la lista.
      const current = await listDocuments();
      if (current.length >= MAX_DOCUMENTS) {
        setError(
          `Has llegado al límite de ${MAX_DOCUMENTS} documentos. Borra uno para adjuntar otro.`,
        );
        return;
      }

      const id = `${Date.now().toString(36)}-${Math.random()
        .toString(36)
        .slice(2, 6)}`;
      await saveDocument({
        id,
        name: asset.name,
        pages: pages.length,
        chars,
        chunks,
      });
      setNotice(
        `Añadido «${asset.name}» · ${pages.length} página(s) · ${chunks.length} fragmento(s) indexados.`,
      );
      await reload();
    } catch (err) {
      setError(message(err, 'No se pudo leer el documento.'));
    } finally {
      setAttaching(false);
    }
  };

  const remove = (doc: StoredDocument) => {
    Alert.alert(
      'Borrar documento',
      `Se eliminará «${doc.name}» del teléfono, con su texto y su índice. Las respuestas ya guardadas no cambian.`,
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Borrar',
          style: 'destructive',
          onPress: () => {
            deleteDocument(doc.id)
              .then(() => {
                setNotice(`Borrado «${doc.name}».`);
                return reload();
              })
              .catch((err) =>
                setError(message(err, 'No se pudo borrar el documento.')),
              );
          },
        },
      ],
    );
  };

  const submit = () => {
    if (!canAsk) {
      return;
    }
    Keyboard.dismiss();
    setError(null);
    setExportOpen(false);
    run.start(question.trim());
    setQuestion('');
  };

  const openSource = useCallback((source: ApiSource) => {
    router.push({
      pathname: '/source',
      params: {
        id: source.id,
        url: source.url,
        title: source.title,
        pdf: '0',
      },
    });
  }, []);

  const selectedSources = run.result?.sources?.length
    ? run.result.sources
    : run.sources;

  const openCitation = useCallback(
    (n: number) => {
      const source = selectedSources.find((item) => item.n === n);
      if (source) {
        openSource(source);
      }
    },
    [selectedSources, openSource],
  );

  const openDocCitation = useCallback(
    (doc: number, page: number | null) => {
      const source =
        selectedSources.find(
          (item) => item.doc_index === doc && (page === null || item.page === page),
        ) ?? selectedSources.find((item) => item.doc_index === doc);
      if (source) {
        openSource(source);
      }
    },
    [selectedSources, openSource],
  );

  const exportDocument = run.result
    ? documentFromResult(run.result, language)
    : null;
  const streaming = run.status === 'streaming';

  return (
    <Screen>
      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <FadeIn>
          <View style={styles.topBar}>
            <View style={{ flex: 1, gap: 2 }}>
              <AppText variant="kicker" muted>
                ATALAYA
              </AppText>
              <AppText variant="h1">Documentos</AppText>
            </View>
            <View
              style={[
                styles.countPill,
                {
                  backgroundColor: theme.colors.surfaceContainer,
                  borderColor: theme.colors.outlineVariant,
                },
              ]}
            >
              <AppText variant="caption" muted>
                {docs.length} / {MAX_DOCUMENTS}
              </AppText>
            </View>
          </View>
        </FadeIn>

        <AppText variant="body" muted>
          {language === 'es'
            ? 'Adjunta PDF o TXT y pregúntales. El texto se extrae y se indexa en este teléfono; no se sube a ningún servidor.'
            : 'Attach PDF or TXT files and ask them. Text is extracted and indexed on this phone; it is never uploaded.'}
        </AppText>

        {!engineReady ? (
          <Banner
            tone="info"
            title="Modo PC no disponible"
            message="El módulo Documentos usa el motor directo. Cambia el proveedor en Ajustes para preguntar a tus archivos."
            actionLabel="Ajustes"
            onAction={() => router.push('/settings')}
          />
        ) : null}

        {engineReady && !settings.deepseekKey.trim() ? (
          <Banner
            tone="info"
            title="Falta la clave de DeepSeek"
            message="Sin clave no se puede redactar la respuesta, aunque los documentos ya estén indexados."
            actionLabel="Añadir clave"
            onAction={() => router.push('/settings')}
          />
        ) : null}

        {!pdfAvailable() ? (
          <Banner
            tone="error"
            title="Lector de PDF no disponible"
            message="Este APK no incluye el módulo nativo. Reinstala la versión más reciente."
          />
        ) : null}

        {atLimit ? (
          <Banner
            tone="info"
            title={`Límite de ${MAX_DOCUMENTS} documentos`}
            message="Borra uno de la lista para adjuntar otro."
          />
        ) : null}

        <Button
          label={
            attaching
              ? 'Leyendo el documento…'
              : atLimit
                ? `Límite de ${MAX_DOCUMENTS} alcanzado`
                : 'Adjuntar documento'
          }
          onPress={pick}
          loading={attaching}
          disabled={!canAttach}
          variant={docs.length === 0 ? 'primary' : 'secondary'}
          icon={
            <Ionicons
              name="document-attach-outline"
              size={18}
              color={docs.length === 0 ? theme.colors.onPrimary : theme.colors.onSurface}
            />
          }
        />

        {error ? <Banner tone="error" title="No se pudo completar" message={error} /> : null}
        {notice ? <Banner tone="success" title="Listo" message={notice} /> : null}

        {loadingDocs ? (
          <View style={styles.loading}>
            <ActivityIndicator color={theme.colors.primary} />
            <AppText variant="bodySmall" muted>
              Leyendo tus documentos…
            </AppText>
          </View>
        ) : docs.length === 0 ? (
          <FadeIn delay={40}>
            <View
              style={[
                styles.empty,
                {
                  backgroundColor: theme.colors.surfaceLow,
                  borderColor: theme.colors.outlineVariant,
                },
              ]}
            >
              <Ionicons
                name="documents-outline"
                size={34}
                color={theme.colors.outline}
              />
              <AppText variant="subtitle" center>
                Aún no hay documentos
              </AppText>
              <AppText variant="bodySmall" muted center>
                {language === 'es'
                  ? 'Adjunta hasta 20 archivos del mismo tema o de temas distintos. Después podrás preguntar por ellos y citaré el documento y la página.'
                  : 'Attach up to 20 files on one or several topics. Then ask about them; every answer cites the document and page.'}
              </AppText>
            </View>
          </FadeIn>
        ) : (
          <View style={{ gap: theme.spacing.sm }}>
            <AppText variant="label" muted>
              ADJUNTOS
            </AppText>
            {docs.map((doc) => (
              <View
                key={doc.id}
                style={[
                  styles.docRow,
                  {
                    backgroundColor: theme.colors.surfaceLow,
                    borderColor: theme.colors.outlineVariant,
                  },
                ]}
              >
                <View
                  style={[
                    styles.docIcon,
                    { backgroundColor: theme.colors.primaryContainer },
                  ]}
                >
                  <Ionicons
                    name={
                      doc.name.toLowerCase().endsWith('.pdf')
                        ? 'document-text-outline'
                        : 'document-outline'
                    }
                    size={18}
                    color={theme.colors.onPrimaryContainer}
                  />
                </View>
                <View style={{ flex: 1, gap: 2 }}>
                  <AppText variant="bodySmall" numberOfLines={2}>
                    {doc.name}
                  </AppText>
                  <AppText variant="caption" muted>
                    {doc.pages} pág. · {doc.chunks} fragmentos
                  </AppText>
                </View>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Borrar ${doc.name}`}
                  onPress={() => remove(doc)}
                  style={styles.deleteButton}
                >
                  <Ionicons
                    name="trash-outline"
                    size={18}
                    color={theme.colors.onSurfaceVariant}
                  />
                </Pressable>
              </View>
            ))}
          </View>
        )}

        <View style={styles.askSection}>
          <AppText variant="label" muted>
            PREGUNTAR
          </AppText>
          <AppText variant="bodySmall" muted>
            {language === 'es'
              ? 'Una sola pregunta puede pedir varios temas. Los responderé en el orden en que los pidas y diré cuál no aparece en los archivos.'
              : 'One question can ask about several topics. I answer them in order and say which one is missing from the files.'}
          </AppText>

          <View
            style={[
              styles.searchCard,
              {
                backgroundColor: theme.colors.surfaceContainer,
                borderColor: theme.colors.outlineVariant,
              },
            ]}
          >
            <TextInput
              value={question}
              onChangeText={setQuestion}
              editable={!streaming && docs.length > 0}
              accessibilityLabel="Pregunta sobre tus documentos"
              placeholder={
                docs.length === 0
                  ? 'Adjunta un documento para empezar'
                  : '¿Qué quieres saber de estos documentos?'
              }
              placeholderTextColor={theme.colors.onSurfaceVariant}
              multiline
              maxLength={500}
              style={[
                styles.input,
                {
                  color: theme.colors.onSurface,
                  fontFamily: theme.typography.body.fontFamily,
                },
              ]}
            />
            <View style={styles.searchFooter}>
              <AppText variant="caption" muted>
                {question.length > 0 ? `${question.length}/500` : ''}
              </AppText>
              <PressableScale
                accessibilityRole="button"
                accessibilityLabel="Preguntar a los documentos"
                disabled={!canAsk}
                onPress={submit}
                style={[
                  styles.sendButton,
                  {
                    backgroundColor: canAsk
                      ? theme.colors.primary
                      : theme.colors.surfaceHigh,
                  },
                ]}
              >
                {streaming ? (
                  <ActivityIndicator size="small" color={theme.colors.onPrimary} />
                ) : (
                  <Ionicons
                    name="arrow-forward"
                    size={22}
                    color={
                      canAsk
                        ? theme.colors.onPrimary
                        : theme.colors.onSurfaceVariant
                    }
                  />
                )}
              </PressableScale>
            </View>
          </View>
        </View>

        {run.question ? (
          <View style={{ gap: theme.spacing.md }}>
            <View
              style={[styles.rule, { backgroundColor: theme.colors.outlineVariant }]}
            />

            <AppText variant="h2">{run.question}</AppText>

            <StageTimeline
              stage={run.stage}
              mode="docs"
              done={run.status === 'done'}
              cached={false}
            />

            {run.plan && run.plan.queries.length > 1 ? (
              <View style={{ gap: 2 }}>
                <AppText variant="caption" muted>
                  {language === 'es' ? 'TEMAS' : 'TOPICS'}
                </AppText>
                {run.plan.queries.map((item, index) => (
                  <AppText key={`topic-${index}`} variant="caption" muted>
                    {index + 1}. {item.q}
                  </AppText>
                ))}
              </View>
            ) : null}

            {streaming && !run.text ? (
              <View style={styles.thinking}>
                <ActivityIndicator color={theme.colors.primary} />
                <AppText variant="bodySmall" muted>
                  {run.stage === 'planning'
                    ? 'Repartiendo la pregunta en temas…'
                    : run.stage === 'searching'
                      ? 'Buscando en tus documentos…'
                      : run.stage === 'reading'
                        ? `Leyendo ${run.sources.length} fragmento(s)…`
                        : 'Redactando la respuesta…'}
                  {run.thinkingChars > 0 ? ` · ${run.thinkingChars}` : ''}
                </AppText>
              </View>
            ) : null}

            {streaming ? (
              <Button
                label="Cancelar"
                variant="ghost"
                compact
                onPress={run.cancel}
              />
            ) : null}

            {run.status === 'error' && run.error ? (
              <View style={{ gap: 10 }}>
                <Banner
                  tone="error"
                  title="La consulta falló"
                  message={run.error.message}
                />
                <Button label="Reintentar" onPress={run.retry} />
              </View>
            ) : null}

            {run.status === 'aborted' ? (
              <View style={{ gap: 10 }}>
                <Banner
                  tone="info"
                  title="Consulta cancelada"
                  message="No se guardó ninguna respuesta."
                />
                <Button label="Empezar de nuevo" onPress={run.retry} />
              </View>
            ) : null}

            {run.text ? (
              <FadeIn key={run.question}>
                <AnswerView
                  markdown={run.text}
                  sources={selectedSources}
                  language={language}
                  mode="docs"
                  confidence={run.result?.answer.confidence ?? null}
                  limitations={run.result?.answer.limitations}
                  audit={run.audit}
                  onCitation={openCitation}
                  onDocCitation={openDocCitation}
                  onSourcePress={openSource}
                />
              </FadeIn>
            ) : null}

            {run.status === 'done' && exportDocument ? (
              <View style={styles.actions}>
                <Button
                  label="Exportar"
                  onPress={() => setExportOpen(true)}
                  icon={
                    <Ionicons
                      name="download-outline"
                      size={18}
                      color={theme.colors.onPrimary}
                    />
                  }
                />
                <Button
                  label="Nueva pregunta"
                  variant="secondary"
                  onPress={() => {
                    setQuestion('');
                    run.reset();
                  }}
                />
              </View>
            ) : null}
          </View>
        ) : null}
      </ScrollView>

      <ExportSheet
        visible={exportOpen}
        document={exportDocument}
        onClose={() => setExportOpen(false)}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { paddingBottom: 120, gap: 16 },
  topBar: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    paddingTop: 8,
    gap: 12,
  },
  countPill: {
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 6,
    marginBottom: 4,
  },
  loading: { alignItems: 'center', gap: 10, paddingVertical: 24 },
  empty: {
    borderWidth: 1,
    borderRadius: 16,
    padding: 20,
    gap: 10,
    alignItems: 'center',
  },
  docRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderWidth: 1,
    borderRadius: 14,
    paddingVertical: 10,
    paddingHorizontal: 12,
  },
  docIcon: {
    width: 36,
    height: 36,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  deleteButton: {
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  askSection: { gap: 8, marginTop: 4 },
  searchCard: { borderRadius: 16, borderWidth: 1, padding: 14, gap: 8 },
  input: { minHeight: 72, fontSize: 16, lineHeight: 24, textAlignVertical: 'top' },
  searchFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  sendButton: {
    width: 48,
    height: 48,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
  },
  thinking: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8 },
  rule: { height: StyleSheet.hairlineWidth, marginTop: 8 },
  actions: { flexDirection: 'row', gap: 10, flexWrap: 'wrap', paddingTop: 4 },
});
