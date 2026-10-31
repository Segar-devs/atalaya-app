import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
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
import { Chip } from '@/components/chip';
import { FadeIn } from '@/components/motion';
import { Screen } from '@/components/screen';
import { useAppConfig } from '@/hooks/use-app-config';
import { listResearches } from '@/lib/db';
import { formatDate, modeLabel, trimText } from '@/lib/format';
import { useSettings } from '@/lib/settings';
import type { Mode, SavedResearch } from '@/lib/types';
import { useTheme } from '@/theme';

const SUGGESTIONS: Record<'es' | 'en', string[]> = {
  es: [
    '¿Qué cambió en DeepSeek V4.1?',
    'Compara HTTP/3 con HTTP/2',
    '¿Qué evidencia hay sobre el ayuno intermitente?',
    'Últimas noticias sobre IA en Europa',
  ],
  en: [
    'What changed in DeepSeek V4.1?',
    'Compare HTTP/3 and HTTP/2',
    'What is the evidence on intermittent fasting?',
    'Latest AI news in Europe',
  ],
};

const FALLBACK_MODES: { id: Mode; label: string }[] = [
  { id: 'quick', label: 'Rápido' },
  { id: 'deep', label: 'Profundo' },
  { id: 'academic', label: 'Académico' },
  { id: 'news', label: 'Noticias' },
];

export default function HomeScreen() {
  const theme = useTheme();
  const { settings } = useSettings();
  const { config, error, loading, reload } = useAppConfig(settings);
  const [question, setQuestion] = useState('');
  const [modeOverride, setModeOverride] = useState<Mode | null>(null);
  const [recent, setRecent] = useState<SavedResearch[]>([]);

  const mode = modeOverride ?? settings.defaultMode;

  useFocusEffect(
    useCallback(() => {
      listResearches('', 3)
        .then(setRecent)
        .catch(() => setRecent([]));
    }, []),
  );

  const modes = config?.modes?.length
    ? config.modes.map((item) => ({ id: item.id, label: item.label }))
    : FALLBACK_MODES;

  const canSubmit = question.trim().length >= 3;

  const submit = () => {
    if (!canSubmit) {
      return;
    }
    Keyboard.dismiss();
    router.push({
      pathname: '/research',
      params: {
        q: question.trim(),
        mode,
        lang: settings.language,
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
            <Pressable
              accessibilityLabel="Ajustes"
              onPress={() => router.push('/settings')}
              style={styles.iconButton}
            >
              <Ionicons name="options-outline" size={20} color={theme.colors.onSurfaceVariant} />
            </Pressable>
          </View>
        </FadeIn>

        <FadeIn delay={50}>
          <AppText variant="display" style={styles.headline}>
            {settings.language === 'es'
              ? '¿Qué quieres\ninvestigar?'
              : 'What do you want\nto research?'}
          </AppText>
        </FadeIn>

        <FadeIn delay={90}>
          <AppText variant="body" muted style={styles.subhead}>
            {settings.language === 'es'
              ? 'Busca, lee y verifica fuentes. Cada afirmación con su cita.'
              : 'Search, read and verify sources. Every claim with its citation.'}
          </AppText>
        </FadeIn>

        <FadeIn delay={130}>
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
              settings.language === 'es'
                ? 'Escribe tu pregunta…'
                : 'Type your question…'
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
              {question.length}/500
            </AppText>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Investigar"
              disabled={!canSubmit}
              onPress={submit}
              style={({ pressed }) => [
                styles.sendButton,
                {
                  backgroundColor: canSubmit
                    ? theme.colors.primary
                    : theme.colors.surfaceHigh,
                  opacity: pressed ? 0.85 : 1,
                },
              ]}
            >
              <Ionicons
                name="arrow-forward"
                size={20}
                color={canSubmit ? theme.colors.onPrimary : theme.colors.onSurfaceVariant}
              />
            </Pressable>
          </View>
        </View>
        </FadeIn>

        <FadeIn delay={170}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.chips}
        >
          {modes.map((item) => (
            <Chip
              key={item.id}
              label={item.label}
              selected={mode === item.id}
              onPress={() => setModeOverride(item.id)}
            />
          ))}
        </ScrollView>
        </FadeIn>

        {config ? (
          <FadeIn delay={190}>
            <AppText variant="caption" muted style={styles.modeHint}>
              {config.modes.find((item) => item.id === mode)?.summary ?? ''}
            </AppText>
          </FadeIn>
        ) : null}

        {settings.provider === 'direct' && !settings.deepseekKey.trim() ? (
          <FadeIn delay={220}>
            <Banner
              tone="error"
              title="Falta tu clave de DeepSeek"
              message="La app investiga directamente con DeepSeek. Pega tu clave en Ajustes; se guarda cifrada en el teléfono."
              actionLabel="Ajustes"
              onAction={() => router.push('/settings')}
            />
          </FadeIn>
        ) : null}

        {settings.provider === 'backend' && !settings.token ? (
          <FadeIn delay={220}>
            <Banner
              tone="error"
              title="Falta el token de acceso"
              message="El backend exige la cabecera X-Atalaya-Token. Está en backend/.env."
              actionLabel="Ajustes"
              onAction={() => router.push('/settings')}
            />
          </FadeIn>
        ) : null}

        {error ? (
          <FadeIn delay={240}>
            <Banner
              tone="error"
              title="No se pudo conectar con el backend"
              message={trimText(error, 160)}
              actionLabel={loading ? 'Probando…' : 'Reintentar'}
              onAction={reload}
            />
          </FadeIn>
        ) : null}

        {recent.length > 0 && !question ? (
          <View style={styles.section}>
            <AppText variant="label" muted>
              RECIENTES
            </AppText>
            {recent.map((item) => (
              <Pressable
                key={item.id}
                onPress={() => router.push({ pathname: '/saved/[id]', params: { id: item.id } })}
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
                    {modeLabel(item.mode, settings.language)} ·{' '}
                    {formatDate(item.createdAt, settings.language)}
                  </AppText>
                </View>
                <Ionicons name="chevron-forward" size={16} color={theme.colors.outline} />
              </Pressable>
            ))}
          </View>
        ) : null}

        {!question && recent.length === 0 ? (
          <View style={styles.section}>
            <AppText variant="label" muted>
              {settings.language === 'es' ? 'PRUEBA CON' : 'TRY WITH'}
            </AppText>
            {SUGGESTIONS[settings.language].map((item) => (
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
                <Ionicons name="arrow-up-outline" size={15} color={theme.colors.primary} />
              </Pressable>
            ))}
          </View>
        ) : null}

        <View style={styles.connection}>
          <View
            style={[
              styles.dot,
              {
                backgroundColor: error
                  ? theme.colors.error
                  : config
                    ? theme.colors.secondary
                    : theme.colors.outline,
              },
            ]}
          />
          <AppText variant="caption" muted>
            {error
              ? settings.language === 'es'
                ? 'Sin conexión'
                : 'Offline'
              : config
                ? settings.provider === 'direct'
                  ? `DeepSeek directo · v${config.version}`
                  : `${config.mode === 'live' ? 'DeepSeek' : 'Simulado'} · v${config.version}`
                : loading
                  ? settings.language === 'es'
                    ? 'Conectando…'
                    : 'Connecting…'
                  : ''}
          </AppText>
        </View>
      </ScrollView>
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
  },
  iconButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  headline: { marginTop: 12 },
  subhead: { marginTop: -4 },
  searchCard: { borderRadius: 16, borderWidth: 1, padding: 14, gap: 8 },
  input: { minHeight: 76, fontSize: 16, lineHeight: 24, textAlignVertical: 'top' },
  searchFooter: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  sendButton: {
    width: 44,
    height: 44,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chips: { gap: 8, paddingVertical: 2 },
  modeHint: { marginTop: -8 },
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
    paddingVertical: 12,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderRadius: 12,
  },
  connection: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 8 },
  dot: { width: 7, height: 7, borderRadius: 4 },
});
