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
import { Screen } from '@/components/screen';
import { ApiError, getHealth, getStats } from '@/lib/api';
import { clearResearches, countResearches } from '@/lib/db';
import { defaultSettings, useSettings } from '@/lib/settings';
import type { Language, Mode, Stats } from '@/lib/types';
import { useTheme } from '@/theme';

const MODES: { id: Mode; es: string; en: string }[] = [
  { id: 'quick', es: 'Rápido', en: 'Quick' },
  { id: 'deep', es: 'Profundo', en: 'Deep' },
  { id: 'academic', es: 'Académico', en: 'Academic' },
  { id: 'news', es: 'Noticias', en: 'News' },
];

export default function SettingsScreen() {
  const theme = useTheme();
  const { settings, update, reset } = useSettings();

  const [apiUrl, setApiUrl] = useState(settings.apiUrl);
  const [token, setToken] = useState(settings.token);
  const [language, setLanguage] = useState<Language>(settings.language);
  const [defaultMode, setDefaultMode] = useState<Mode>(settings.defaultMode);
  const [showToken, setShowToken] = useState(false);
  const [savedMessage, setSavedMessage] = useState('');
  const [testing, setTesting] = useState(false);
  const [probe, setProbe] = useState<{ ok: boolean; text: string } | null>(null);
  const [stats, setStats] = useState<Stats | null>(null);
  const [historyCount, setHistoryCount] = useState(0);

  useFocusEffect(
    useCallback(() => {
      countResearches()
        .then(setHistoryCount)
        .catch(() => setHistoryCount(0));
    }, []),
  );

  const edited = {
    ...settings,
    apiUrl: apiUrl.trim().replace(/\/+$/, ''),
    token: token.trim(),
  };

  const testConnection = async () => {
    setTesting(true);
    setProbe(null);
    try {
      const health = await getHealth(edited);
      let note = '';
      if (!edited.token) {
        note = ' · sin token: las investigaciones darán 401';
      } else {
        try {
          const usage = await getStats(edited);
          setStats(usage);
        } catch (error) {
          if (error instanceof ApiError && error.code === 'unauthorized') {
            note = ' · token incorrecto';
          } else {
            throw error;
          }
        }
      }
      setProbe({
        ok: !note.includes('incorrecto'),
        text: `${health.mode === 'live' ? 'DeepSeek' : 'Simulado'} · v${health.version}${note}`,
      });
    } catch (error) {
      setProbe({ ok: false, text: (error as Error).message });
    } finally {
      setTesting(false);
    }
  };

  const save = async () => {
    await update({ apiUrl, token, language, defaultMode });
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
            Conexión y preferencias
          </AppText>
        </View>

        <Section title="Backend">
          <AppText variant="caption" muted>
            Dirección del servidor en tu red local. En el emulador suele ser
            10.0.2.2; en el teléfono, la IP del PC.
          </AppText>
          <TextInput
            value={apiUrl}
            onChangeText={setApiUrl}
            placeholder="http://192.168.1.10:8000"
            placeholderTextColor={theme.colors.onSurfaceVariant}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="url"
            style={[
              styles.input,
              {
                backgroundColor: theme.colors.surfaceContainer,
                borderColor: theme.colors.outlineVariant,
                color: theme.colors.onSurface,
              },
            ]}
          />

          <AppText variant="caption" muted style={{ marginTop: 6 }}>
            Token de acceso (cabecera X-Atalaya-Token). Está en backend/.env como
            ATALAYA_TOKEN.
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
              value={token}
              onChangeText={setToken}
              placeholder="atl_…"
              placeholderTextColor={theme.colors.onSurfaceVariant}
              autoCapitalize="none"
              autoCorrect={false}
              secureTextEntry={!showToken}
              style={[styles.inputInner, { color: theme.colors.onSurface }]}
            />
            <Pressable onPress={() => setShowToken((value) => !value)} hitSlop={8}>
              <Ionicons
                name={showToken ? 'eye-off-outline' : 'eye-outline'}
                size={18}
                color={theme.colors.onSurfaceVariant}
              />
            </Pressable>
          </View>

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
                label={language === 'es' ? item.es : item.en}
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
                label="Gasto hoy"
                value={`$${stats.spend.spent_today_usd.toFixed(3)}`}
              />
              <Stat
                label="Límite diario"
                value={
                  stats.spend.budget_enabled
                    ? `$${stats.spend.daily_limit_usd.toFixed(2)}`
                    : 'sin límite'
                }
              />
              <Stat label="Caché" value={`${Math.round(stats.cache.hit_rate * 100)}%`} />
              <Stat label="Feedback" value={`${stats.feedback.total}`} />
            </View>
          ) : (
            <AppText variant="caption" muted>
              Pulsa «Probar conexión» para ver el gasto del día y el uso de la
              caché.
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
            verificables. El motor corre en tu PC; este teléfono solo habla con él.
          </AppText>
          <Pressable
            onPress={async () => {
              await reset();
              setApiUrl(defaultSettings.apiUrl);
              setToken('');
              setLanguage('es');
              setDefaultMode('deep');
              setProbe(null);
              setStats(null);
              setSavedMessage('');
            }}
            hitSlop={8}
          >
            <AppText variant="caption" color="primary">
              Restaurar valores por defecto
            </AppText>
          </Pressable>
        </Section>

        <View style={styles.footer}>
          <AppText variant="caption" muted center>
            Atalaya · DeepSeek · uso personal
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
