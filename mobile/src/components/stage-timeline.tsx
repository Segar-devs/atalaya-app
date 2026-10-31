import { Ionicons } from '@expo/vector-icons';
import { StyleSheet, View } from 'react-native';

import type { Mode, Stage } from '@/lib/types';
import { useTheme } from '@/theme';
import { AppText } from './app-text';
import { Pulse } from './motion';

const STEPS = [
  { id: 'planning', label: 'Planificar' },
  { id: 'searching', label: 'Buscar' },
  { id: 'reading', label: 'Leer' },
  { id: 'writing', label: 'Redactar' },
  { id: 'verifying', label: 'Verificar' },
] as const;

interface StageTimelineProps {
  stage: Stage | null;
  mode: Mode;
  done: boolean;
  cached: boolean;
}

export function StageTimeline({ stage, mode, done, cached }: StageTimelineProps) {
  const theme = useTheme();

  if (cached) {
    return null;
  }

  const order: string[] = STEPS.map((step) => step.id);
  const normalized: string =
    stage === 'abstaining' || stage === 'repairing'
      ? 'verifying'
      : (stage ?? 'planning');
  const activeIndex = done ? order.length : Math.max(0, order.indexOf(normalized));
  const skipped = new Set<string>();
  if (mode === 'quick') {
    // Rápido sí lee fuentes; lo único que no hace es la verificación.
    skipped.add('verifying');
  }

  return (
    <View style={styles.container} accessibilityLabel="Progreso de la investigación">
      {STEPS.map((step, index) => {
        const isSkipped = skipped.has(step.id);
        const isDone = done || index < activeIndex || isSkipped;
        const isActive = !done && index === activeIndex && !isSkipped;
        const dotColor = isSkipped
          ? theme.colors.outlineVariant
          : isDone
            ? theme.colors.secondary
            : theme.colors.outlineVariant;

        return (
          <View
            key={step.id}
            style={styles.step}
            accessibilityLabel={
              isSkipped
                ? `${step.label}: no se hace en modo rápido`
                : isDone
                  ? `${step.label}: hecho`
                  : isActive
                    ? `${step.label}: en curso`
                    : `${step.label}: pendiente`
            }
          >
            <View style={styles.rail}>
              <View
                style={[
                  styles.line,
                  {
                    backgroundColor:
                      index === 0 ? 'transparent' : dotColor,
                  },
                ]}
              />
              {isActive ? (
                <Pulse color={theme.colors.primary} size={12} />
              ) : (
                <View
                  style={[
                    styles.dot,
                    {
                      backgroundColor: isDone ? dotColor : 'transparent',
                      borderColor: dotColor,
                    },
                  ]}
                >
                  {isSkipped ? (
                    <View
                      style={[styles.dash, { backgroundColor: theme.colors.onSurfaceVariant }]}
                    />
                  ) : isDone ? (
                    <Ionicons name="checkmark" size={8} color={theme.colors.onSecondary} />
                  ) : null}
                </View>
              )}
              <View
                style={[
                  styles.line,
                  {
                    backgroundColor:
                      index === STEPS.length - 1 ? 'transparent' : dotColor,
                  },
                ]}
              />
            </View>
            <AppText
              variant="caption"
              style={{
                color: isActive
                  ? theme.colors.primary
                  : isSkipped
                    ? theme.colors.outline
                    : isDone
                      ? theme.colors.onSurfaceVariant
                      : theme.colors.outline,
                textAlign: 'center',
                marginTop: 6,
                textDecorationLine: isSkipped ? 'line-through' : 'none',
              }}
            >
              {step.label}
            </AppText>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flexDirection: 'row', paddingVertical: 8 },
  step: { flex: 1, alignItems: 'center' },
  rail: { flexDirection: 'row', alignItems: 'center', width: '100%' },
  line: { flex: 1, height: 1 },
  dot: {
    width: 14,
    height: 14,
    borderRadius: 7,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dash: { width: 6, height: 1.5, borderRadius: 1 },
});
