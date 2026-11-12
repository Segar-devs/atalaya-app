import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import {
  Keyboard,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';

import { AppText } from '@/components/app-text';
import { Banner } from '@/components/banner';
import { ModeSheet, type ModeOption } from '@/components/mode-sheet';
import { FadeIn, PressableScale } from '@/components/motion';
import { Screen } from '@/components/screen';
import { StatusPill } from '@/components/status-pill';
import { useAppConfig } from '@/hooks/use-app-config';
import { listResearches } from '@/lib/db';
import { formatDate, modeLabel, trimText } from '@/lib/format';
import { useSettings } from '@/lib/settings';
import type { Language, Mode, SavedResearch } from '@/lib/types';
import { useTheme } from '@/theme';

const SUGGESTIONS: Record<Language, string[]> = {
  es: [
    '¿Qué cambió en DeepSeek V4.1?',
    'Compara HTTP/3 con HTTP/2',
    '¿Qué evidencia hay sobre el ayuno intermitente?',
  ],
  en: [
    'What changed in DeepSeek V4.1?',
    'Compare HTTP/3 and HTTP/2',
    'What is the evidence on intermittent fasting?',
  ],
};

const FALLBACK_MODES: ModeOption[] = [
  { id: 'quick', label: 'Rápido' },
  { id: 'deep', label: 'Profundo' },
  { id: 'academic', label: 'Académico' },
  { id: 'news', label: 'Noticias' },
];

const MODE_SUMMARY: Record<Language, Record<string, string>> = {
  es: {
    quick: 'Una respuesta directa con las fuentes principales. Sin verificación.',
    deep: 'Busca, lee y verifica cada afirmación antes de responder.',
    academic: 'Prioriza papers, revisiones y fuentes primarias.',
    news: 'Prioriza lo publicado en los últimos días.',
  },
  en: {
    quick: 'A direct answer with the main sources. No verification.',
    deep: 'Searches, reads and verifies every claim before answering.',
    academic: 'Prioritises papers, reviews and primary sources.',
    news: 'Prioritises what was published in the last few days.',
  },
};

export default function HomeScreen() {
  const theme = useTheme();
  const { settings } = useSettings();
  const { config, error, loading, reload } = useAppConfig(settings);
  const [question, setQuestion] = useState('');
  const [modeOverride, setModeOverride] = useState<Mode | null>(null);
  const [modeSheet, setModeSheet] = useState(false);
  const [recent, setRecent] = useState<SavedResearch[]>([]);
  const [recentsLoaded, setRecentsLoaded] = useState(false);

  const language = settings.language;
  const mode = modeOverride ?? settings.defaultMode;

  useFocusEffect(
    useCallback(() => {
      listResearches('', 3)
        .then(setRecent)
        .catch(() => setRecent([]))
        .finally(() => setRecentsLoaded(true));
    }, []),
  );

  const modes: ModeOption[] = useMemo(() => {
    if (!config?.modes?.length) {
      return FALLBACK_MODES.map((item) => ({
        ...item,
        summary: MODE_SUMMARY[language][item.id],
      }));
    }
    return config.modes.map((item) => ({
      id: item.id,
      label: item.label,
      summary: item.summary || MODE_SUMMARY[language][item.id],
    }));
  }, [config, language]);

  const status = useMemo((): { tone: 'ok' | 'warn' | 'bad' | 'idle'; label: string } => {
    if (settings.provider === 'direct') {
      return settings.deepseekKey.trim()
        ? { tone: 'ok', label: language === 'es' ? 'Clave guardada' : 'Key saved' }
        : { tone: 'warn', label: language === 'es' ? 'Sin clave' : 'No key' };
    }
    if (!settings.token.trim()) {
      return { tone: 'warn', label: language === 'es' ? 'Sin token' : 'No token' };
    }
    if (error) {
      return { tone: 'bad', label: language === 'es' ? 'Sin conexión' : 'Offline' };
    }
    if (loading) {
      return { tone: 'idle', label: language === 'es' ? 'Conectando…' : 'Connecting…' };
    }
    return { tone: 'ok', label: language === 'es' ? 'PC conectado' : 'PC connected' };
  }, [settings, language, error, loading]);

  const canSubmit = question.trim().length >= 3;
  const firstRun = recentsLoaded && recent.length === 0;
  const selectedMode = modes.find((item) => item.id === mode);

  const submit = () => {
    if (!canSubmit) {
      return;
    }
    Keyboard.dismiss();
    const next = question.trim();
    setQuestion('');
    router.push({
      pathname: '/research',
      params: {
        q: next,
        mode,
        lang: language,
      },
    });
  };

  return (
    <Screen>
      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <FadeIn>
          <View style={styles.topBar}>
            <AppText variant="kicker" muted>
              ATALAYA
            </AppText>
            <StatusPill tone={status.tone} label={status.label} />
          </View>
        </FadeIn>

        <FadeIn delay={30}>
          <AppText variant="displaySmall" style={styles.headline}>
            {language === 'es' ? '¿Qué quieres\ninvestigar?' : 'What do you want\nto research?'}
          </AppText>
        </FadeIn>

        {firstRun ? (
          <FadeIn delay={50}>
            <AppText variant="body" muted style={styles.subhead}>
              {language === 'es'
                ? 'Busca, lee y verifica fuentes. Cada afirmación con su cita.'
                : 'Search, read and verify sources. Every claim with its citation.'}
            </AppText>
          </FadeIn>
        ) : null}

        <FadeIn delay={70}>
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
              placeholder={
                language === 'es' ? 'Escribe tu pregunta…' : 'Type your question…'
              }
              placeholderTextColor={theme.colors.onSurfaceVariant}
              multiline
              maxLength={500}
              style={[
                styles.input,
                { color: theme.colors.onSurface, fontFamily: theme.typography.body.fontFamily },
              ]}
            />
            <View style={styles.searchFooter}>
              <AppText variant="caption" muted>
                {question.length > 0 ? `${question.length}/500` : ''}
              </AppText>
              <PressableScale
                accessibilityRole="button"
                accessibilityLabel={language === 'es' ? 'Investigar' : 'Research'}
                disabled={!canSubmit}
                onPress={submit}
                style={[
                  styles.sendButton,
                  {
                    backgroundColor: canSubmit
                      ? theme.colors.primary
                      : theme.colors.surfaceHigh,
                  },
                ]}
              >
                <Ionicons
                  name="arrow-forward"
                  size={22}
                  color={canSubmit ? theme.colors.onPrimary : theme.colors.onSurfaceVariant}
                />
              </PressableScale>
            </View>
          </View>
        </FadeIn>

        <FadeIn delay={90}>
          <PressableScale
            accessibilityRole="button"
            accessibilityLabel={
              language === 'es' ? 'Cambiar modo de investigación' : 'Change research mode'
            }
            accessibilityHint={selectedMode?.summary}
            onPress={() => setModeSheet(true)}
            style={[
              styles.modeTrigger,
              {
                backgroundColor: theme.colors.surfaceLow,
                borderColor: theme.colors.outlineVariant,
              },
            ]}
          >
            <AppText variant="caption" muted>
              {language === 'es' ? 'MODO' : 'MODE'}
            </AppText>
            <AppText variant="label">{selectedMode?.label ?? modeLabel(mode, language)}</AppText>
            <Ionicons name="chevron-down" size={14} color={theme.colors.onSurfaceVariant} />
          </PressableScale>
        </FadeIn>

        <FadeIn delay={100}>
          <PressableScale
            accessibilityRole="button"
            accessibilityLabel={
              language === 'es' ? 'Escribir un informe largo' : 'Write a long report'
            }
            accessibilityHint={
              language === 'es'
                ? 'Elige 10, 30 o 60 páginas con índice y bibliografía'
                : 'Choose 10, 30 or 60 pages with table of contents and bibliography'
            }
            onPress={() =>
              router.push({
                pathname: '/report',
                params: {
                  ...(question.trim() ? { q: question.trim() } : {}),
                  lang: language,
                },
              })
            }
            style={[
              styles.reportCard,
              {
                backgroundColor: theme.colors.surfaceContainer,
                borderColor: theme.colors.outlineVariant,
              },
            ]}
          >
            <View
              style={[
                styles.reportIcon,
                { backgroundColor: theme.colors.primaryContainer },
              ]}
            >
              <Ionicons
                name="book-outline"
                size={20}
                color={theme.colors.onPrimaryContainer}
              />
            </View>
            <View style={{ flex: 1, gap: 2 }}>
              <AppText variant="subtitle">
                {language === 'es' ? 'Informe largo' : 'Long report'}
              </AppText>
              <AppText variant="caption" muted>
                {language === 'es'
                  ? '10, 30 o 60 páginas con índice y bibliografía'
                  : '10, 30 or 60 pages with contents and bibliography'}
              </AppText>
            </View>
            <Ionicons
              name="chevron-forward"
              size={16}
              color={theme.colors.onSurfaceVariant}
            />
          </PressableScale>
        </FadeIn>

        {settings.provider === 'direct' && !settings.deepseekKey.trim() ? (
          <FadeIn delay={110}>
            <Banner
              tone="info"
              title={
                language === 'es' ? 'Paso 1 de 1 · Conecta tu clave' : 'Step 1 of 1 · Add your key'
              }
              message={
                language === 'es'
                  ? 'Atalaya investiga directamente con DeepSeek. La clave se guarda cifrada en este teléfono.'
                  : 'Atalaya researches directly with DeepSeek. The key is stored encrypted on this phone.'
              }
              actionLabel={language === 'es' ? 'Añadir clave' : 'Add key'}
              onAction={() => router.push('/settings')}
            />
          </FadeIn>
        ) : null}

        {settings.provider === 'backend' && !settings.token.trim() ? (
          <FadeIn delay={110}>
            <Banner
              tone="info"
              title={language === 'es' ? 'Falta el token del PC' : 'Missing PC token'}
              message={
                language === 'es'
                  ? 'El backend exige la cabecera X-Atalaya-Token. Está en backend/.env.'
                  : 'The backend requires the X-Atalaya-Token header. It lives in backend/.env.'
              }
              actionLabel="Ajustes"
              onAction={() => router.push('/settings')}
            />
          </FadeIn>
        ) : null}

        {error ? (
          <FadeIn delay={130}>
            <Banner
              tone="error"
              title={language === 'es' ? 'No se pudo conectar con el PC' : 'Could not reach the PC'}
              message={trimText(error, 160)}
              actionLabel={loading ? '…' : language === 'es' ? 'Reintentar' : 'Retry'}
              onAction={reload}
            />
          </FadeIn>
        ) : null}

        {recent.length > 0 && !question ? (
          <FadeIn delay={150}>
            <View style={styles.section}>
              <AppText variant="label" muted>
                {language === 'es' ? 'RECIENTES' : 'RECENT'}
              </AppText>
              {recent.map((item) => (
                <Pressable
                  key={item.id}
                  onPress={() =>
                    router.push({ pathname: '/saved/[id]', params: { id: item.id } })
                  }
                  style={({ pressed }) => [
                    styles.recentRow,
                    {
                      borderColor: theme.colors.outlineVariant,
                      backgroundColor: pressed ? theme.colors.surfaceContainer : 'transparent',
                    },
                  ]}
                >
                  <View style={{ flex: 1, gap: 4 }}>
                    <AppText variant="bodySmall" numberOfLines={2}>
                      {item.question}
                    </AppText>
                    <AppText variant="caption" muted>
                      {modeLabel(item.mode, language)} · {formatDate(item.createdAt, language)}
                    </AppText>
                  </View>
                  <Ionicons name="chevron-forward" size={16} color={theme.colors.outline} />
                </Pressable>
              ))}
            </View>
          </FadeIn>
        ) : null}

        {firstRun && !question ? (
          <FadeIn delay={150}>
            <View style={styles.section}>
              <AppText variant="label" muted>
                {language === 'es' ? 'PRUEBA CON' : 'TRY WITH'}
              </AppText>
              {SUGGESTIONS[language].map((item) => (
                <Pressable
                  key={item}
                  onPress={() => setQuestion(item)}
                  style={({ pressed }) => [
                    styles.suggestion,
                    {
                      borderColor: theme.colors.outlineVariant,
                      opacity: pressed ? 0.7 : 1,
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
          </FadeIn>
        ) : null}
      </ScrollView>

      <ModeSheet
        visible={modeSheet}
        options={modes}
        value={mode}
        language={language}
        onSelect={setModeOverride}
        onClose={() => setModeSheet(false)}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { paddingBottom: 120, gap: 16 },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 8,
    minHeight: 44,
  },
  headline: { marginTop: 4 },
  subhead: { marginTop: -4 },
  searchCard: { borderRadius: 16, borderWidth: 1, padding: 14, gap: 8 },
  input: { minHeight: 76, fontSize: 16, lineHeight: 24, textAlignVertical: 'top' },
  searchFooter: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  sendButton: {
    width: 48,
    height: 48,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modeTrigger: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 8,
    minHeight: 44,
    paddingHorizontal: 14,
    borderRadius: 999,
    borderWidth: 1,
  },
  reportCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 64,
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  reportIcon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  section: { gap: 8, marginTop: 8 },
  recentRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 12,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderRadius: 12,
  },
  suggestion: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minHeight: 48,
    paddingVertical: 12,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderRadius: 12,
  },
});
