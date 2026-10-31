import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  View,
} from 'react-native';

import { AnswerView } from '@/components/answer-view';
import { AppText } from '@/components/app-text';
import { Banner } from '@/components/banner';
import { Button } from '@/components/button';
import { ExportSheet } from '@/components/export-sheet';
import { FadeIn, Pulse } from '@/components/motion';
import { Screen } from '@/components/screen';
import { SourceCard } from '@/components/source-card';
import { StageTimeline } from '@/components/stage-timeline';
import { useResearchStream } from '@/hooks/use-research';
import { sendFeedback, type ApiError } from '@/lib/api';
import { saveLocalFeedback } from '@/lib/db';
import { documentFromResult } from '@/lib/export';
import { modeLabel } from '@/lib/format';
import { useSettings } from '@/lib/settings';
import type { ApiSource, Language, Mode } from '@/lib/types';
import { useTheme } from '@/theme';

function first(value: string | string[] | undefined): string {
  return typeof value === 'string' ? value : '';
}

/** Errores que no se arreglan reintentando: hay que ir a Ajustes. */
function describeError(
  error: ApiError,
  language: Language,
): { title: string; message: string; fixInSettings: boolean } {
  const es = language === 'es';
  switch (error.code) {
    case 'invalid_api_key':
      return {
        title: es ? 'La clave no es válida' : 'Invalid key',
        message: es
          ? 'DeepSeek rechazó la clave guardada. Revísala en Ajustes.'
          : 'DeepSeek rejected the saved key. Check it in Settings.',
        fixInSettings: true,
      };
    case 'insufficient_balance':
      return {
        title: es ? 'Saldo insuficiente' : 'Not enough balance',
        message: es
          ? 'Tu cuenta de DeepSeek no tiene saldo para esta consulta. Recarga en platform.deepseek.com.'
          : 'Your DeepSeek account has no balance for this query. Top up at platform.deepseek.com.',
        fixInSettings: true,
      };
    case 'unauthorized':
      return {
        title: es ? 'Token incorrecto' : 'Invalid token',
        message: es
          ? 'El backend rechazó X-Atalaya-Token. Cópialo de backend/.env.'
          : 'The backend rejected X-Atalaya-Token. Copy it from backend/.env.',
        fixInSettings: true,
      };
    case 'rate_limited':
      return {
        title: es ? 'DeepSeek está limitando las peticiones' : 'DeepSeek is rate limiting',
        message: es
          ? 'Espera unos segundos y vuelve a intentarlo.'
          : 'Wait a few seconds and try again.',
        fixInSettings: false,
      };
    case 'stream_closed':
      return {
        title: es ? 'La conexión se cortó' : 'Connection dropped',
        message: es
          ? 'La investigación se interrumpió antes de terminar. Puedes reintentarla.'
          : 'The research stopped before finishing. You can retry.',
        fixInSettings: false,
      };
    default:
      return {
        title: es ? 'La investigación falló' : 'Research failed',
        message: error.message,
        fixInSettings: false,
      };
  }
}

export default function ResearchScreen() {
  const theme = useTheme();
  const { settings } = useSettings();
  const params = useLocalSearchParams<{ q?: string; mode?: string; lang?: string }>();
  const question = first(params.q);
  const language = (first(params.lang) || settings.language) as Language;
  const mode = (first(params.mode) || settings.defaultMode) as Mode;

  const stream = useResearchStream({ settings, question, mode, language });
  const [feedbackSent, setFeedbackSent] = useState(false);
  const [expandedQueries, setExpandedQueries] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);

  const exportDocument = stream.result
    ? documentFromResult(stream.result, language)
    : null;

  const close = () => {
    if (stream.status === 'streaming') {
      Alert.alert(
        language === 'es' ? '¿Cancelar la investigación?' : 'Cancel this research?',
        language === 'es'
          ? 'Se perderá el progreso actual.'
          : 'Current progress will be lost.',
        [
          { text: language === 'es' ? 'Seguir' : 'Keep going', style: 'cancel' },
          {
            text: language === 'es' ? 'Cancelar' : 'Cancel',
            style: 'destructive',
            onPress: () => {
              stream.cancel();
              router.back();
            },
          },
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
      const source = stream.sources.find((item) => item.n === n);
      if (source) {
        openSource(source);
      }
    },
    [stream.sources, openSource],
  );

  const followup = (next: string) => {
    router.push({
      pathname: '/research',
      params: { q: next, mode, lang: language },
    });
  };

  const retry = () => {
    setFeedbackSent(false);
    setExpandedQueries(false);
    stream.retry();
  };

  const rate = async (rating: 'up' | 'down') => {
    if (!stream.result) {
      return;
    }
    setFeedbackSent(true);
    try {
      if (settings.provider === 'direct') {
        await saveLocalFeedback({
          question,
          rating,
          mode,
          confidence: stream.result.answer.confidence,
        });
      } else {
        await sendFeedback(settings, {
          question,
          rating,
          thread_id: stream.result.thread_id,
          mode,
          confidence: stream.result.answer.confidence,
        });
      }
    } catch {
      setFeedbackSent(false);
    }
  };

  const showVerifying =
    stream.status === 'streaming' && stream.text.length > 0 && !stream.audit;

  const errorInfo = stream.error ? describeError(stream.error, language) : null;

  const shareAnswer = () => {
    const body = `${question}\n\n${stream.text}`.trim();
    if (!body) {
      return;
    }
    Share.share({ message: body, title: question }).catch(() => undefined);
  };

  return (
    <Screen edges={['top', 'bottom', 'left', 'right']}>
      <View style={styles.header}>
        <Pressable accessibilityLabel="Volver" onPress={close} style={styles.headerButton}>
          <Ionicons name="arrow-back" size={22} color={theme.colors.onSurface} />
        </Pressable>
        <View style={{ flex: 1, alignItems: 'center' }}>
          <AppText variant="label" muted>
            {modeLabel(mode, language)}
          </AppText>
        </View>
        {exportDocument ? (
          <Pressable
            accessibilityLabel={language === 'es' ? 'Exportar' : 'Export'}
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
        showsVerticalScrollIndicator={false}
      >
        <FadeIn>
          <AppText variant="h2">{question}</AppText>
        </FadeIn>

        <FadeIn delay={60}>
          <StageTimeline
            stage={stream.stage}
            mode={mode}
            done={stream.status === 'done'}
            cached={stream.cachedAge !== null}
          />
        </FadeIn>

        {stream.plan && stream.plan.caveats.length > 0 ? (
          <AppText variant="caption" muted>
            {stream.plan.caveats.join(' · ')}
          </AppText>
        ) : null}

        {stream.plan && stream.plan.queries.length > 0 && stream.status !== 'done' ? (
          <Pressable
            onPress={() => setExpandedQueries((value) => !value)}
            style={[styles.queries, { borderColor: theme.colors.outlineVariant }]}
          >
            <View style={styles.queriesHeader}>
              <Ionicons name="search-outline" size={14} color={theme.colors.primary} />
              <AppText variant="caption" muted style={{ flex: 1 }}>
                {stream.plan.queries.length}{' '}
                {language === 'es' ? 'búsquedas planificadas' : 'planned searches'}
              </AppText>
              <Ionicons
                name={expandedQueries ? 'chevron-up' : 'chevron-down'}
                size={14}
                color={theme.colors.onSurfaceVariant}
              />
            </View>
            {expandedQueries
              ? stream.plan.queries.map((item, index) => (
                  <AppText key={`q-${index}`} variant="caption" muted>
                    · {item.q}
                  </AppText>
                ))
              : null}
          </Pressable>
        ) : null}

        {stream.sources.length > 0 && stream.status === 'streaming' ? (
          <View style={styles.sourceSummary}>
            <Pulse color={theme.colors.secondary} size={8} />
            <AppText variant="caption" muted>
              {stream.sources.length} {language === 'es' ? 'fuentes leídas' : 'sources read'}
            </AppText>
          </View>
        ) : null}

        {stream.sources.length > 0 && stream.status !== 'streaming' ? (
          <View style={{ gap: 8 }}>
            <AppText variant="label" muted>
              {language === 'es' ? 'FUENTES' : 'SOURCES'} · {stream.sources.length}
            </AppText>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={{ gap: 10, paddingRight: 4 }}
            >
              {stream.sources.map((source) => (
                <SourceCard
                  key={source.id || source.url}
                  source={source}
                  onPress={openSource}
                  compact
                />
              ))}
            </ScrollView>
          </View>
        ) : null}

        {!stream.text && stream.status === 'streaming' ? (
          <FadeIn>
            <View style={styles.thinking}>
              <ActivityIndicator color={theme.colors.primary} />
              <AppText variant="bodySmall" muted>
                {stream.stage === 'reading'
                  ? language === 'es'
                    ? 'Leyendo las fuentes…'
                    : 'Reading the sources…'
                  : stream.stage === 'searching'
                    ? language === 'es'
                      ? 'Buscando en la web…'
                      : 'Searching the web…'
                    : language === 'es'
                      ? 'Analizando la pregunta…'
                      : 'Analysing the question…'}
                {stream.thinkingChars > 0 ? ` · ${stream.thinkingChars}` : ''}
              </AppText>
            </View>
          </FadeIn>
        ) : null}

        {showVerifying ? (
          <FadeIn>
            <Banner
              tone="info"
              title={language === 'es' ? 'Verificando fuentes…' : 'Verifying sources…'}
              message={
                language === 'es'
                  ? 'El texto es un borrador hasta que termine la comprobación.'
                  : 'The text is a draft until verification finishes.'
              }
            />
          </FadeIn>
        ) : null}

        {stream.status === 'error' && stream.error && errorInfo ? (
          <View style={{ gap: 10 }}>
            <Banner
              tone="error"
              title={errorInfo.title}
              message={errorInfo.message}
            />
            <View style={styles.actions}>
              {errorInfo.fixInSettings ? (
                <>
                  <Button
                    label={language === 'es' ? 'Abrir ajustes' : 'Open settings'}
                    onPress={() => router.push('/settings')}
                  />
                  <Button
                    label={language === 'es' ? 'Reintentar' : 'Retry'}
                    variant="secondary"
                    onPress={retry}
                  />
                </>
              ) : (
                <Button label={language === 'es' ? 'Reintentar' : 'Retry'} onPress={retry} />
              )}
            </View>
          </View>
        ) : null}

        {stream.status === 'aborted' ? (
          <View style={{ gap: 10 }}>
            <Banner
              tone="info"
              title={language === 'es' ? 'Investigación cancelada' : 'Research cancelled'}
            />
            <Button
              label={language === 'es' ? 'Empezar de nuevo' : 'Start again'}
              onPress={retry}
            />
          </View>
        ) : null}

        {stream.text || stream.status === 'done' ? (
          <FadeIn delay={40}>
            <AnswerView
              markdown={stream.text}
              sources={stream.sources}
              language={language}
              mode={mode}
              confidence={stream.result?.answer.confidence ?? null}
              limitations={stream.result?.answer.limitations}
              followups={stream.result?.answer.followups}
              audit={stream.audit}
              cachedAge={stream.cachedAge}
              hideSources
              onCitation={openCitation}
              onSourcePress={openSource}
              onFollowup={followup}
              onFeedback={stream.status === 'done' ? rate : undefined}
              feedbackSent={feedbackSent}
            />
          </FadeIn>
        ) : null}

        {stream.status === 'done' && exportDocument ? (
          <View style={styles.footerActions}>
            <Button
              label={language === 'es' ? 'Exportar' : 'Export'}
              onPress={() => setExportOpen(true)}
              icon={
                <Ionicons name="download-outline" size={18} color={theme.colors.onPrimary} />
              }
            />
            <Button
              label={language === 'es' ? 'Compartir' : 'Share'}
              variant="secondary"
              onPress={shareAnswer}
              icon={
                <Ionicons
                  name="share-outline"
                  size={18}
                  color={theme.colors.onSurface}
                />
              }
            />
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
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 4,
  },
  headerButton: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  content: { gap: 16, paddingBottom: 64 },
  queries: { borderWidth: 1, borderRadius: 12, padding: 12, gap: 6 },
  queriesHeader: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  thinking: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8 },
  sourceSummary: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 4 },
  actions: { flexDirection: 'row', gap: 10, flexWrap: 'wrap' },
  footerActions: { flexDirection: 'row', gap: 10, flexWrap: 'wrap', paddingTop: 4 },
});
