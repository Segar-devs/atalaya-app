import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState, type PropsWithChildren } from 'react';
import {
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';

import { AppText } from '@/components/app-text';
import { Banner } from '@/components/banner';
import { Button } from '@/components/button';
import { Chip } from '@/components/chip';
import { FadeIn } from '@/components/motion';
import { Screen } from '@/components/screen';
import { clearResearches, countResearches, getLocalStats } from '@/lib/db';
import { DeepSeekClient } from '@/lib/engine';
import { LOCAL_CONFIG } from '@/lib/engine/config';
import { formatUsd } from '@/lib/format';
import { openExternal } from '@/lib/linking';
import { defaultSettings, useSettings } from '@/lib/settings';
import type { Language, Mode, Stats } from '@/lib/types';
import { useTheme } from '@/theme';

const MODES: { id: Mode; label: string }[] = [
  { id: 'quick', label: 'Rápido' },
  { id: 'deep', label: 'Profundo' },
  { id: 'academic', label: 'Académico' },
  { id: 'news', label: 'Noticias' },
];

export default function SettingsScreen() {
  const theme = useTheme();
  const { settings, update, reset } = useSettings();

  const [deepseekKey, setDeepseekKey] = useState(settings.deepseekKey);
  const [dailyBudget, setDailyBudget] = useState(String(settings.dailyBudgetUsd));
  const [language, setLanguage] = useState<Language>(settings.language);
  const [defaultMode, setDefaultMode] = useState<Mode>(settings.defaultMode);
  const [showSecret, setShowSecret] = useState(false);
  const [savedMessage, setSavedMessage] = useState('');
  const [testing, setTesting] = useState(false);
  const [probe, setProbe] = useState<{ ok: boolean; text: string } | null>(null);
  const [stats, setStats] = useState<Stats | null>(null);
  const [historyCount, setHistoryCount] = useState(0);
  const [balance, setBalance] = useState<{ currency: string; total: string } | null>(null);

  const budgetNumber = Math.max(0, Number(dailyBudget.replace(',', '.')) || 0);

  useFocusEffect(
    useCallback(() => {
      countResearches()
        .then(setHistoryCount)
        .catch(() => setHistoryCount(0));
      getLocalStats(settings.dailyBudgetUsd)
        .then(setStats)
        .catch(() => setStats(null));
    }, [settings.dailyBudgetUsd]),
  );

  const testConnection = async () => {
    setTesting(true);
    setProbe(null);
    try {
      const client = new DeepSeekClient(deepseekKey);
      await client.checkKey();
      const nextBalance = await client.balance();
      setBalance(nextBalance);
      setStats(await getLocalStats(budgetNumber));
      setProbe({
        ok: true,
        text: nextBalance
          ? `${language === 'es' ? 'Saldo' : 'Balance'} ${formatUsd(
              Number(nextBalance.total),
              language,
            )}`
          : language === 'es'
            ? 'Clave válida.'
            : 'Key is valid.',
      });
    } catch (error) {
      setProbe({ ok: false, text: (error as Error).message });
    } finally {
      setTesting(false);
    }
  };

  const save = async () => {
    await update({
      deepseekKey,
      dailyBudgetUsd: budgetNumber,
      language,
      defaultMode,
    });
    setSavedMessage('Ajustes guardados.');
    setTimeout(() => setSavedMessage(''), 2500);
    await testConnection();
  };

  const removeHistory = () => {
    Alert.alert(
      'Borrar historial',
      `Se eliminarán ${historyCount} investigaciones guardadas en este teléfono.`,
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Borrar todo',
          style: 'destructive',
          onPress: async () => {
            await clearResearches();
            setHistoryCount(0);
          },
        },
      ],
    );
  };

  const restoreDefaults = async () => {
    await reset();
    setDeepseekKey(defaultSettings.deepseekKey);
    setDailyBudget(String(defaultSettings.dailyBudgetUsd));
    setLanguage(defaultSettings.language);
    setDefaultMode(defaultSettings.defaultMode);
    setProbe(null);
    setStats(null);
    setBalance(null);
    setSavedMessage('');
  };

  return (
    <Screen>
      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <View style={{ paddingTop: 8 }}>
          <AppText variant="kicker" muted>
            AJUSTES
          </AppText>
          <AppText variant="h1" style={{ marginTop: 4 }}>
            Motor y preferencias
          </AppText>
        </View>

        <Section title="Motor de investigación">
          <AppText variant="caption" muted>
            Atalaya investiga directamente con DeepSeek desde este teléfono.
            No hay backend ni PC de por medio.
          </AppText>

          <AppText variant="caption" muted>
            Clave de DeepSeek. Se guarda cifrada en el teléfono y nunca se
            incluye en el APK.
          </AppText>
          <View
            style={[
              styles.inputRow,
              {
                backgroundColor: theme.colors.surfaceContainer,
                borderColor: theme.colors.outlineVariant,
              },
            ]}
          >
            <TextInput
              value={deepseekKey}
              onChangeText={setDeepseekKey}
              placeholder="sk-…"
              placeholderTextColor={theme.colors.onSurfaceVariant}
              autoCapitalize="none"
              autoCorrect={false}
              secureTextEntry={!showSecret}
              style={[styles.inputInner, { color: theme.colors.onSurface }]}
            />
            <Pressable onPress={() => setShowSecret((value) => !value)} hitSlop={8}>
              <Ionicons
                name={showSecret ? 'eye-off-outline' : 'eye-outline'}
                size={18}
                color={theme.colors.onSurfaceVariant}
              />
            </Pressable>
          </View>
          <Pressable
            onPress={() => openExternal('https://platform.deepseek.com/api_keys')}
            hitSlop={8}
          >
            <AppText variant="caption" color="primary">
              Obtener una clave en platform.deepseek.com ↗
            </AppText>
          </Pressable>

          <AppText variant="caption" muted style={{ marginTop: 8 }}>
            Límite de gasto diario (USD). 0 significa sin límite.
          </AppText>
          <TextInput
            value={dailyBudget}
            onChangeText={setDailyBudget}
            placeholder="2.00"
            placeholderTextColor={theme.colors.onSurfaceVariant}
            keyboardType="decimal-pad"
            style={[
              styles.input,
              {
                backgroundColor: theme.colors.surfaceContainer,
                borderColor: theme.colors.outlineVariant,
                color: theme.colors.onSurface,
              },
            ]}
          />

          <View style={styles.actions}>
            <Button label="Guardar cambios" onPress={save} />
            <Button
              label="Probar conexión"
              variant="secondary"
              onPress={testConnection}
              loading={testing}
            />
          </View>

          {savedMessage ? (
            <AppText variant="caption" color="secondary">
              {savedMessage}
            </AppText>
          ) : null}

          {probe ? (
            <Banner
              tone={probe.ok ? 'success' : 'error'}
              title={probe.ok ? 'Conexión correcta' : 'No se pudo conectar'}
              message={probe.text}
            />
          ) : null}
        </Section>

        <Section title="Investigación">
          <AppText variant="label">Idioma de las respuestas</AppText>
          <View style={styles.chips}>
            <Chip
              label="Español"
              selected={language === 'es'}
              onPress={() => setLanguage('es')}
            />
            <Chip
              label="English"
              selected={language === 'en'}
              onPress={() => setLanguage('en')}
            />
          </View>
          <AppText variant="caption" muted>
            Por defecto, español. Se aplica a la respuesta y a las preguntas de
            seguimiento.
          </AppText>

          <AppText variant="label" style={{ marginTop: 8 }}>
            Modo por defecto
          </AppText>
          <View style={styles.chips}>
            {MODES.map((item) => (
              <Chip
                key={item.id}
                label={item.label}
                selected={defaultMode === item.id}
                onPress={() => setDefaultMode(item.id)}
              />
            ))}
          </View>
          <AppText variant="caption" muted>
            Profundo tarda 30–50 s y verifica cada afirmación. Rápido responde en
            7–10 s sin verificación.
          </AppText>
        </Section>

        <Section title="Uso">
          {stats ? (
            <View style={styles.statsGrid}>
              <Stat
                label={language === 'es' ? 'Gasto hoy' : 'Spent today'}
                value={formatUsd(stats.spend.spent_today_usd, language)}
              />
              <Stat
                label={language === 'es' ? 'Límite diario' : 'Daily limit'}
                value={
                  stats.spend.budget_enabled
                    ? formatUsd(stats.spend.daily_limit_usd, language)
                    : language === 'es'
                      ? 'sin límite'
                      : 'none'
                }
              />
              {balance ? (
                <Stat
                  label={language === 'es' ? 'Saldo' : 'Balance'}
                  value={formatUsd(Number(balance.total), language)}
                />
              ) : null}
              <Stat label="Feedback" value={`${stats.feedback.total}`} />
              <Stat label={language === 'es' ? 'Hilos' : 'Threads'} value={`${stats.threads}`} />
            </View>
          ) : (
            <AppText variant="caption" muted>
              {language === 'es'
                ? 'Pulsa «Probar conexión» para ver el saldo, el gasto del día y el uso.'
                : 'Tap “Test connection” to see balance, today’s spend and usage.'}
            </AppText>
          )}
        </Section>

        <Section title="Datos">
          <View style={styles.dataRow}>
            <View style={{ flex: 1 }}>
              <AppText variant="bodySmall">Historial local</AppText>
              <AppText variant="caption" muted>
                {historyCount} investigaciones guardadas
              </AppText>
            </View>
            <Button
              label="Borrar"
              variant="danger"
              compact
              onPress={removeHistory}
              disabled={historyCount === 0}
            />
          </View>
        </Section>

        <Section title="Acerca de">
          <AppText variant="bodySmall" muted>
            Atalaya es una app personal para investigar en la web con fuentes
            verificables. En modo directo, el teléfono habla con DeepSeek; no hay
            servidor ni PC de por medio.
          </AppText>
          <Pressable onPress={restoreDefaults} hitSlop={8}>
            <AppText variant="caption" color="primary">
              Restaurar valores por defecto
            </AppText>
          </Pressable>
        </Section>

        <View style={styles.footer}>
          <AppText variant="caption" muted center>
            Atalaya v{LOCAL_CONFIG.version} · DeepSeek · uso personal
          </AppText>
          <Pressable onPress={() => router.push('/')} hitSlop={8}>
            <AppText variant="caption" color="primary" center>
              Volver a investigar
            </AppText>
          </Pressable>
        </View>
      </ScrollView>
    </Screen>
  );
}

function Section({ title, children }: PropsWithChildren<{ title: string }>) {
  const theme = useTheme();
  return (
    <FadeIn duration={280} distance={6}>
      <View style={styles.section}>
        <AppText variant="label" muted>
          {title.toUpperCase()}
        </AppText>
        <View
          style={[
            styles.sectionBody,
            {
              backgroundColor: theme.colors.surfaceLow,
              borderColor: theme.colors.outlineVariant,
            },
          ]}
        >
          {children}
        </View>
      </View>
    </FadeIn>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.stat}>
      <AppText variant="title" color="primary">
        {value}
      </AppText>
      <AppText variant="caption" muted>
        {label}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  content: { gap: 20, paddingBottom: 120 },
  section: { gap: 8 },
  sectionBody: { borderWidth: 1, borderRadius: 16, padding: 14, gap: 8 },
  input: {
    height: 48,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    fontSize: 15,
  },
  inputRow: {
    height: 48,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  inputInner: { flex: 1, fontSize: 15 },
  actions: { flexDirection: 'row', gap: 10, flexWrap: 'wrap', marginTop: 4 },
  chips: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  statsGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 16 },
  stat: { minWidth: 90, gap: 2 },
  dataRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  footer: { gap: 8, paddingVertical: 8 },
});
