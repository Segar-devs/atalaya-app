import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import {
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
import { FadeIn } from '@/components/motion';
import { Screen } from '@/components/screen';
import { StageTimeline } from '@/components/stage-timeline';
import { useLongReport } from '@/hooks/use-report';
import { documentFromResult } from '@/lib/export';
import { formatUsd } from '@/lib/format';
import { useSettings } from '@/lib/settings';
import type { ApiSource, Language } from '@/lib/types';
import { useTheme } from '@/theme';

import type { ReportPages } from '@/lib/engine/report';

const PAGE_OPTIONS: { value: ReportPages; meta: string }[] = [
  { value: 10, meta: '~6.900 palabras · 5–8 min · $0,04' },
  { value: 30, meta: '~20.700 palabras · 14–20 min · $0,12' },
  { value: 60, meta: '~41.400 palabras · 28–40 min · $0,22' },
];

function first(value: string | string[] | undefined): string {
  return typeof value === 'string' ? value : '';
}

export default function ReportScreen() {
  const theme = useTheme();
  const { settings } = useSettings();
  const params = useLocalSearchParams<{ q?: string; lang?: string }>();
  const language = (first(params.lang) || settings.language) as Language;

  const [question, setQuestion] = useState(first(params.q));
  const [pages, setPages] = useState<ReportPages>(10);
  const [exportOpen, setExportOpen] = useState(false);

  const report = useLongReport();
  const streaming = report.status === 'streaming';
  const canStart =
    question.trim().length >= 3 &&
    settings.deepseekKey.trim().length > 0 &&
    !streaming;

  const start = () => {
    if (!canStart) {
      return;
    }
    Keyboard.dismiss();
    setExportOpen(false);
    report.start(question, pages, language);
    setQuestion('');
  };

  const close = () => {
    if (streaming) {
      Alert.alert(
        'Informe en curso',
        'Puedes seguir usando la app y volver aquí para ver el progreso, o cancelar el informe.',
        [
          {
            text: 'Cancelar informe',
            style: 'destructive',
            onPress: () => {
              report.cancel();
              router.back();
            },
          },
          { text: 'Seguir en pantalla', style: 'cancel' },
          { text: 'Dejar en segundo plano', onPress: () => router.back() },
        ],
      );
      return;
    }
    router.back();
  };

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
      const source = report.result?.sources.find((item) => item.n === n);
      if (source) {
        openSource(source);
      }
    },
    [report.result, openSource],
  );

  const exportDocument =
    report.result && report.result.audit?.verdict !== 'abstain'
      ? documentFromResult(report.result, language)
      : null;
  const progress =
    report.total > 0 ? Math.min(1, report.current / report.total) : 0;

  return (
    <Screen edges={['top', 'bottom', 'left', 'right']}>
      <View style={styles.header}>
        <Pressable accessibilityLabel="Volver" onPress={close} style={styles.headerButton}>
          <Ionicons name="arrow-back" size={22} color={theme.colors.onSurface} />
        </Pressable>
        <AppText variant="label" muted style={{ flex: 1, textAlign: 'center' }}>
          Informe largo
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

      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <FadeIn>
          <AppText variant="kicker" muted>
            ATALAYA · INFORME
          </AppText>
          <AppText variant="h1" style={{ marginTop: 4 }}>
            Un informe de verdad
          </AppText>
          <AppText variant="body" muted style={{ marginTop: 6 }}>
            Índice propio, fuentes citadas y verificación sección a sección. Tarda
            más que una investigación normal y gasta más saldo.
          </AppText>
        </FadeIn>

        <View
          style={[
            styles.inputCard,
            {
              backgroundColor: theme.colors.surfaceContainer,
              borderColor: theme.colors.outlineVariant,
            },
          ]}
        >
          <TextInput
            value={question}
            onChangeText={setQuestion}
            editable={!streaming}
            placeholder="¿Sobre qué quieres el informe?"
            placeholderTextColor={theme.colors.onSurfaceVariant}
            multiline
            maxLength={500}
            accessibilityLabel="Pregunta del informe"
            style={[
              styles.input,
              {
                color: theme.colors.onSurface,
                fontFamily: theme.typography.body.fontFamily,
              },
            ]}
          />
          <AppText variant="caption" muted>
            {question.length > 0 ? `${question.length}/500` : ''}
          </AppText>
        </View>

        <View style={{ gap: 8 }}>
          <AppText variant="label" muted>
            EXTENSIÓN
          </AppText>
          {PAGE_OPTIONS.map((option) => {
            const selected = pages === option.value;
            return (
              <Pressable
                key={option.value}
                accessibilityRole="radio"
                accessibilityState={{ selected, disabled: streaming }}
                accessibilityLabel={`${option.value} páginas`}
                disabled={streaming}
                onPress={() => setPages(option.value)}
                style={({ pressed }) => [
                  styles.pageRow,
                  {
                    backgroundColor: selected
                      ? theme.colors.primaryContainer
                      : theme.colors.surfaceLow,
                    borderColor: selected
                      ? theme.colors.primary
                      : theme.colors.outlineVariant,
                    opacity: pressed ? 0.85 : 1,
                  },
                ]}
              >
                <View
                  style={[
                    styles.radio,
                    {
                      borderColor: selected
                        ? theme.colors.primary
                        : theme.colors.outline,
                    },
                  ]}
                >
                  {selected ? (
                    <View
                      style={[
                        styles.radioDot,
                        { backgroundColor: theme.colors.primary },
                      ]}
                    />
                  ) : null}
                </View>
                <View style={{ flex: 1 }}>
                  <AppText variant="subtitle">{option.value} páginas</AppText>
                  <AppText variant="caption" muted>
                    {option.meta}
                  </AppText>
                </View>
              </Pressable>
            );
          })}
          <AppText variant="caption" muted>
            La extensión es un objetivo: la portada, el índice y la bibliografía
            añaden páginas. Un informe de 30 o 60 páginas tarda varios minutos.
          </AppText>
        </View>

        {report.status === 'idle' && report.unfinished.length > 0 ? (
          <View style={{ gap: 8 }}>
            <AppText variant="label" muted>
              INFORME A MEDIAS
            </AppText>
            {report.unfinished.map((item) => (
              <View
                key={item.id}
                style={[
                  styles.pageRow,
                  {
                    backgroundColor: theme.colors.surfaceLow,
                    borderColor: theme.colors.outlineVariant,
                  },
                ]}
              >
                <View style={{ flex: 1, gap: 2 }}>
                  <AppText variant="subtitle">{item.pages} páginas</AppText>
                  <AppText variant="caption" muted numberOfLines={2}>
                    {item.question}
                  </AppText>
                </View>
                <Button
                  label="Reanudar"
                  compact
                  onPress={() => {
                    void report.resume(item.id, language);
                  }}
                />
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Descartar informe"
                  onPress={() => {
                    void report.discard(item.id);
                  }}
                  hitSlop={8}
                >
                  <AppText variant="caption" color="primary">
                    Descartar
                  </AppText>
                </Pressable>
              </View>
            ))}
          </View>
        ) : null}

        {!settings.deepseekKey.trim() ? (
          <Banner
            tone="info"
            title="Falta la clave de DeepSeek"
            message="El informe necesita la clave para planificar y redactar."
            actionLabel="Ajustes"
            onAction={() => router.push('/settings')}
          />
        ) : null}

        {!streaming && report.status !== 'done' ? (
          <Button
            label="Escribir informe"
            onPress={start}
            disabled={!canStart}
            icon={
              <Ionicons
                name="book-outline"
                size={18}
                color={theme.colors.onPrimary}
              />
            }
          />
        ) : null}

        {report.status === 'streaming' ? (
          <View style={{ gap: theme.spacing.md }}>
            <StageTimeline
              stage={report.stage}
              mode="report"
              done={false}
              cached={false}
            />

            {report.outline ? (
              <View style={{ gap: 4 }}>
                <AppText variant="subtitle">{report.outline.title}</AppText>
                <AppText variant="caption" muted>
                  {report.outline.sections.length} secciones planificadas ·{' '}
                  {report.sources.length} fuentes
                </AppText>
              </View>
            ) : null}

            <View style={{ gap: 6 }}>
              <View style={styles.progressRow}>
                <AppText variant="caption" muted>
                  {report.current > 0
                    ? `Sección ${report.current} de ${report.total}`
                    : 'Preparando el índice…'}
                </AppText>
                <AppText variant="caption" muted>
                  {Math.round(progress * 100)}%
                </AppText>
              </View>
              <View
                style={[
                  styles.progressTrack,
                  { backgroundColor: theme.colors.surfaceHigh },
                ]}
              >
                <View
                  style={[
                    styles.progressFill,
                    {
                      width: `${Math.max(4, progress * 100)}%`,
                      backgroundColor: theme.colors.primary,
                    },
                  ]}
                />
              </View>
              <AppText variant="bodySmall" muted>
                {report.currentLabel || report.detail}
                {report.thinkingChars > 0 ? ` · ${report.thinkingChars}` : ''}
              </AppText>
            </View>

            {report.completed.length > 0 ? (
              <View style={{ gap: 6 }}>
                <AppText variant="label" muted>
                  SECCIONES CERRADAS
                </AppText>
                {report.completed.map((section, index) => (
                  <View key={`done-${index}`} style={styles.doneRow}>
                    <Ionicons
                      name={section.empty ? 'alert-circle-outline' : 'checkmark-circle-outline'}
                      size={16}
                      color={
                        section.empty
                          ? theme.colors.error
                          : theme.colors.secondary
                      }
                    />
                    <AppText variant="bodySmall" style={{ flex: 1 }} numberOfLines={2}>
                      {section.title}
                    </AppText>
                    <AppText variant="caption" muted>
                      {section.words} pal.
                    </AppText>
                  </View>
                ))}
              </View>
            ) : null}

            <Button label="Cancelar informe" variant="ghost" onPress={report.cancel} />
          </View>
        ) : null}

        {report.status === 'error' && report.error ? (
          <View style={{ gap: 10 }}>
            <Banner
              tone="error"
              title="El informe falló"
              message={report.error.message}
            />
            <Button label="Reintentar" onPress={() => report.retry(language)} />
          </View>
        ) : null}

        {report.status === 'aborted' ? (
          <View style={{ gap: 10 }}>
            <Banner
              tone="info"
              title="Informe detenido"
              message="Lo escrito quedó guardado. Puedes reanudarlo o descartarlo."
            />
            <View style={styles.actions}>
              <Button label="Reanudar" onPress={() => report.retry(language)} />
              <Button
                label="Descartar"
                variant="secondary"
                onPress={() => {
                  void report.discard();
                  setQuestion('');
                }}
              />
            </View>
          </View>
        ) : null}

        {report.status === 'done' && report.result ? (
          <FadeIn>
            <View style={{ gap: 12 }}>
              <View
                style={[styles.rule, { backgroundColor: theme.colors.outlineVariant }]}
              />

              <AppText variant="bodySmall" muted>
                {report.result.sources.length} fuentes ·{' '}
                {report.result.answer.markdown.split(/\s+/).filter(Boolean).length}{' '}
                palabras · {Math.round(report.result.elapsed_ms / 1000)} s ·{' '}
                {formatUsd(report.result.usage.estimated_cost_usd, language)}
                {report.savedId ? ' · guardado en Biblioteca' : ''}
              </AppText>

              <AnswerView
                markdown={report.result.answer.markdown}
                sources={report.result.sources}
                language={language}
                mode="report"
                confidence={report.result.answer.confidence}
                limitations={report.result.answer.limitations}
                audit={report.result.audit}
                onCitation={openCitation}
                onSourcePress={openSource}
              />

              <View style={styles.actions}>
                {exportDocument ? (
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
                ) : null}
                <Button
                  label="Otro informe"
                  variant="secondary"
                  onPress={() => {
                    report.reset();
                    setQuestion('');
                  }}
                />
              </View>
            </View>
          </FadeIn>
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
  header: { flexDirection: 'row', alignItems: 'center', paddingVertical: 4 },
  headerButton: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  content: { gap: 16, paddingBottom: 64 },
  inputCard: { borderRadius: 16, borderWidth: 1, padding: 14, gap: 6 },
  input: { minHeight: 76, fontSize: 16, lineHeight: 24, textAlignVertical: 'top' },
  pageRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 64,
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  radio: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioDot: { width: 10, height: 10, borderRadius: 5 },
  progressRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  progressTrack: { height: 6, borderRadius: 3, overflow: 'hidden' },
  progressFill: { height: 6, borderRadius: 3 },
  doneRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  rule: { height: StyleSheet.hairlineWidth },
  actions: { flexDirection: 'row', gap: 10, flexWrap: 'wrap', paddingTop: 4 },
});
