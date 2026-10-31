import { Ionicons } from '@expo/vector-icons';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';

import {
  auditLabel,
  cacheAge,
  confidenceLabel,
  modeLabel,
} from '@/lib/format';
import type {
  ApiSource,
  AuditState,
  Confidence,
  Language,
} from '@/lib/types';
import { useTheme } from '@/theme';
import { AppText } from './app-text';
import { FadeIn } from './motion';
import { Markdown } from './markdown';
import { SourceCard } from './source-card';

interface AnswerViewProps {
  markdown: string;
  sources: ApiSource[];
  language: Language;
  mode?: string | null;
  confidence?: Confidence | null;
  limitations?: string[];
  followups?: string[];
  audit?: AuditState | null;
  cachedAge?: number | null;
  hideSources?: boolean;
  onCitation: (n: number) => void;
  onDocCitation?: (doc: number, page: number | null) => void;
  onSourcePress: (source: ApiSource) => void;
  onFollowup?: (question: string) => void;
  onFeedback?: (rating: 'up' | 'down') => void;
  feedbackSent?: boolean;
}

export function AnswerView({
  markdown,
  sources,
  language,
  mode,
  confidence,
  limitations,
  followups,
  audit,
  cachedAge,
  hideSources,
  onCitation,
  onDocCitation,
  onSourcePress,
  onFollowup,
  onFeedback,
  feedbackSent,
}: AnswerViewProps) {
  const theme = useTheme();

  const tone =
    confidence === 'alta'
      ? {
          background: theme.colors.secondaryContainer,
          text: theme.colors.onSecondaryContainer,
        }
      : confidence === 'baja'
        ? {
            background: theme.colors.errorContainer,
            text: theme.colors.onErrorContainer,
          }
        : {
            background: theme.colors.primaryContainer,
            text: theme.colors.onPrimaryContainer,
          };

  const unsupported = audit?.unsupported?.length ?? 0;

  return (
    <View style={{ gap: theme.spacing.lg }}>
      {cachedAge !== null && cachedAge !== undefined ? (
        <View style={styles.inlineRow}>
          <Ionicons name="time-outline" size={14} color={theme.colors.onSurfaceVariant} />
          <AppText variant="caption" muted>
            Resultado guardado · {cacheAge(cachedAge, language)}
          </AppText>
        </View>
      ) : null}

      {confidence ? (
        <View style={[styles.inlineRow, { gap: 8 }]}>
          <View style={[styles.pill, { backgroundColor: tone.background }]}>
            <AppText variant="caption" style={{ color: tone.text, fontWeight: '600' }}>
              {confidenceLabel(confidence, language)}
            </AppText>
          </View>
          {audit ? (
            <View style={styles.inlineRow}>
              <Ionicons
                name={
                  audit.verdict === 'pass'
                    ? 'shield-checkmark-outline'
                    : audit.verdict === 'abstain'
                      ? 'alert-circle-outline'
                      : 'construct-outline'
                }
                size={14}
                color={
                  audit.verdict === 'pass'
                    ? theme.colors.secondary
                    : theme.colors.onSurfaceVariant
                }
              />
              <AppText variant="caption" muted>
                {auditLabel(audit.verdict, language)}
                {audit.verdict === 'repair' && unsupported > 0
                  ? ` · ${unsupported}`
                  : ''}
              </AppText>
            </View>
          ) : null}
        </View>
      ) : null}

      {!markdown.trim() ? (
        <View style={styles.loadingBlock}>
          <ActivityIndicator color={theme.colors.primary} />
          <AppText variant="bodySmall" muted>
            {language === 'es' ? 'Preparando la respuesta…' : 'Preparing the answer…'}
          </AppText>
        </View>
      ) : (
        <Markdown text={markdown} onCitation={onCitation} onDocCitation={onDocCitation} />
      )}

      {limitations && limitations.length > 0 ? (
        <View
          style={[
            styles.limitations,
            {
              backgroundColor: theme.colors.surfaceLow,
              borderColor: theme.colors.outlineVariant,
            },
          ]}
        >
          <AppText variant="label" muted>
            {language === 'es' ? 'VERIFICACIÓN' : 'VERIFICATION'}
          </AppText>
          <AppText variant="caption" muted>
            {language === 'es'
              ? 'Cómo se comprobó esta respuesta: qué se corrigió y qué quedó sin respaldo.'
              : 'How this answer was checked: what was corrected and what stayed unsupported.'}
          </AppText>
          {limitations.map((item, index) => (
            <View key={`lim-${index}`} style={styles.limitRow}>
              <AppText variant="bodySmall" muted>
                •
              </AppText>
              <AppText variant="bodySmall" muted style={{ flex: 1 }}>
                {item}
              </AppText>
            </View>
          ))}
        </View>
      ) : null}

      {sources.length > 0 && !hideSources ? (
        <View style={{ gap: theme.spacing.sm }}>
          <AppText variant="label" muted>
            {language === 'es' ? 'FUENTES' : 'SOURCES'} · {sources.length}
          </AppText>
          <AppText variant="caption" muted>
            {language === 'es'
              ? 'Toca una fuente para leer lo que se extrajo y comprobar la dirección original.'
              : 'Tap a source to read the extracted text and check the original address.'}
          </AppText>
          {sources.map((source, index) =>
            index < 8 ? (
              <FadeIn key={source.id || source.url} delay={index * 40}>
                <SourceCard source={source} onPress={onSourcePress} />
              </FadeIn>
            ) : (
              <SourceCard
                key={source.id || source.url}
                source={source}
                onPress={onSourcePress}
              />
            ),
          )}
        </View>
      ) : null}

      {followups && followups.length > 0 && onFollowup ? (
        <View style={{ gap: theme.spacing.sm }}>
          <AppText variant="label" muted>
            {language === 'es' ? 'SEGUIR INVESTIGANDO' : 'KEEP RESEARCHING'}
          </AppText>
          {followups.map((item, index) => (
            <Pressable
              key={`follow-${index}`}
              onPress={() => onFollowup(item)}
              style={({ pressed }) => [
                styles.followup,
                {
                  backgroundColor: theme.colors.surfaceContainer,
                  borderColor: theme.colors.outlineVariant,
                  opacity: pressed ? 0.85 : 1,
                },
              ]}
            >
              <AppText variant="bodySmall" style={{ flex: 1 }}>
                {item}
              </AppText>
              <Ionicons name="arrow-forward" size={16} color={theme.colors.primary} />
            </Pressable>
          ))}
        </View>
      ) : null}

      {onFeedback ? (
        <View style={[styles.feedback, { borderColor: theme.colors.outlineVariant }]}>
          <View style={{ flex: 1, gap: 2 }}>
            <AppText variant="label">
              {language === 'es' ? '¿Te sirvió?' : 'Was this useful?'}
            </AppText>
            <AppText variant="caption" muted>
              {feedbackSent
                ? language === 'es'
                  ? 'Gracias por el aviso.'
                  : 'Thanks for the feedback.'
                : language === 'es'
                  ? 'Ayuda a mejorar la verificación.'
                  : 'It helps improve verification.'}
            </AppText>
          </View>
          <Pressable
            accessibilityLabel={language === 'es' ? 'Útil' : 'Useful'}
            disabled={feedbackSent}
            onPress={() => onFeedback('up')}
            style={({ pressed }) => [
              styles.iconButton,
              {
                borderColor: theme.colors.outlineVariant,
                opacity: feedbackSent ? 0.35 : pressed ? 0.7 : 1,
              },
            ]}
          >
            <Ionicons name="thumbs-up-outline" size={18} color={theme.colors.secondary} />
          </Pressable>
          <Pressable
            accessibilityLabel={language === 'es' ? 'No útil' : 'Not useful'}
            disabled={feedbackSent}
            onPress={() => onFeedback('down')}
            style={({ pressed }) => [
              styles.iconButton,
              {
                borderColor: theme.colors.outlineVariant,
                opacity: feedbackSent ? 0.35 : pressed ? 0.7 : 1,
              },
            ]}
          >
            <Ionicons
              name="thumbs-down-outline"
              size={18}
              color={theme.colors.onSurfaceVariant}
            />
          </Pressable>
        </View>
      ) : null}

      {mode ? (
        <AppText variant="caption" muted style={{ textAlign: 'center' }}>
          Atalaya · {modeLabel(mode, language)}
        </AppText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  inlineRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  pill: { borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
  loadingBlock: { alignItems: 'center', gap: 10, paddingVertical: 24 },
  limitations: { borderWidth: 1, borderRadius: 12, padding: 12, gap: 6 },
  limitRow: { flexDirection: 'row', gap: 8 },
  followup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minHeight: 48,
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
  },
  feedback: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderTopWidth: 1,
    paddingTop: 14,
  },
  iconButton: {
    width: 48,
    height: 48,
    borderRadius: 999,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
