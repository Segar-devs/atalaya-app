import { useMemo, type ReactNode } from 'react';
import { Linking, StyleSheet, Text, View } from 'react-native';

import {
  parseBlocks,
  parseInline,
  splitStreamText,
  type Token,
} from '@/lib/markdown';
import { useTheme } from '@/theme';
import { AppText } from './app-text';

interface MarkdownProps {
  text: string;
  onCitation?: (n: number) => void;
  onDocCitation?: (doc: number, page: number | null) => void;
  dense?: boolean;
}

type Theme = ReturnType<typeof useTheme>;

export function Markdown({ text, onCitation, onDocCitation, dense }: MarkdownProps) {
  const theme = useTheme();
  const [head, tail] = useMemo(() => splitStreamText(text), [text]);

  const closed = useMemo(
    () => renderBlocks(head, theme, onCitation, onDocCitation, 'c'),
    [head, theme, onCitation, onDocCitation],
  );

  return (
    <View style={{ gap: dense ? 8 : 12 }}>
      {closed}
      {renderBlocks(tail, theme, onCitation, onDocCitation, 't')}
    </View>
  );
}

function renderBlocks(
  text: string,
  theme: Theme,
  onCitation: ((n: number) => void) | undefined,
  onDocCitation: ((doc: number, page: number | null) => void) | undefined,
  prefix: string,
): ReactNode[] {
  return parseBlocks(text).map((block, index) => {
    const key = `${prefix}-${block.kind}-${index}`;
    switch (block.kind) {
      case 'heading': {
        const variant = block.level === 1 ? 'h1' : block.level === 2 ? 'h2' : 'title';
        return (
          <AppText
            key={key}
            variant={variant}
            style={{ marginTop: index === 0 ? 0 : theme.spacing.sm }}
          >
            {renderInline(parseInline(block.text), theme, onCitation, onDocCitation, key)}
          </AppText>
        );
      }
      case 'paragraph':
        return (
          <AppText key={key} variant="body">
            {renderInline(parseInline(block.text), theme, onCitation, onDocCitation, key)}
          </AppText>
        );
      case 'bullets':
        return (
          <View key={key} style={{ gap: 6 }}>
            {block.items.map((item, itemIndex) => (
              <View key={`${key}-${itemIndex}`} style={styles.bulletRow}>
                <Text style={{ color: theme.colors.primary, fontSize: 16 }}>•</Text>
                <AppText variant="body" style={styles.bulletText}>
                  {renderInline(
                    parseInline(item),
                    theme,
                    onCitation,
                    onDocCitation,
                    `${key}-${itemIndex}`,
                  )}
                </AppText>
              </View>
            ))}
          </View>
        );
      case 'ordered':
        return (
          <View key={key} style={{ gap: 6 }}>
            {block.items.map((item, itemIndex) => (
              <View key={`${key}-${itemIndex}`} style={styles.bulletRow}>
                <AppText variant="bodySmall" muted style={{ minWidth: 18 }}>
                  {itemIndex + 1}.
                </AppText>
                <AppText variant="body" style={styles.bulletText}>
                  {renderInline(
                    parseInline(item),
                    theme,
                    onCitation,
                    onDocCitation,
                    `${key}-${itemIndex}`,
                  )}
                </AppText>
              </View>
            ))}
          </View>
        );
      case 'quote':
        return (
          <View key={key} style={[styles.quote, { borderLeftColor: theme.colors.primary }]}>
            <AppText variant="body" muted style={{ fontStyle: 'italic' }}>
              {renderInline(parseInline(block.text), theme, onCitation, onDocCitation, key)}
            </AppText>
          </View>
        );
      case 'rule':
        return (
          <View
            key={key}
            style={[styles.rule, { backgroundColor: theme.colors.outlineVariant }]}
          />
        );
      default:
        return null;
    }
  });
}

function renderInline(
  tokens: Token[],
  theme: Theme,
  onCitation: ((n: number) => void) | undefined,
  onDocCitation: ((doc: number, page: number | null) => void) | undefined,
  keyPrefix: string,
) {
  return tokens.map((token, index) => {
    const key = `${keyPrefix}-${index}`;
    switch (token.kind) {
      case 'bold':
        return (
          <Text key={key} style={{ fontWeight: '700' }}>
            {token.text}
          </Text>
        );
      case 'italic':
        return (
          <Text key={key} style={{ fontStyle: 'italic' }}>
            {token.text}
          </Text>
        );
      case 'code':
        return (
          <Text
            key={key}
            style={{
              fontFamily: theme.typography.mono.fontFamily,
              fontSize: 14,
              backgroundColor: theme.colors.surfaceContainer,
              color: theme.colors.onSurface,
            }}
          >
            {token.text}
          </Text>
        );
      case 'citation': {
        // Dos citas seguidas ([1][9]) se leían como un solo número: «19».
        const needsSpace =
          index > 0 &&
          (tokens[index - 1]?.kind === 'citation' ||
            tokens[index - 1]?.kind === 'docCitation');
        return (
          <Text key={key}>
            {needsSpace ? ' ' : ''}
            <Text
              accessibilityRole="link"
              accessibilityLabel={`Fuente ${token.n}`}
              accessibilityHint="Abre el texto de la fuente"
              onPress={() => onCitation?.(token.n)}
              style={{
                color: theme.colors.primary,
                fontWeight: '700',
                fontSize: 13,
                lineHeight: 20,
                backgroundColor: theme.colors.overlay,
                borderRadius: 5,
                paddingHorizontal: 5,
                paddingVertical: 1,
                overflow: 'hidden',
              }}
            >
              {token.n}
            </Text>
          </Text>
        );
      }
      case 'docCitation': {
        const label = token.page ? `D${token.doc} p.${token.page}` : `D${token.doc}`;
        const needsSpace =
          index > 0 &&
          (tokens[index - 1]?.kind === 'citation' ||
            tokens[index - 1]?.kind === 'docCitation');
        return (
          <Text key={key}>
            {needsSpace ? ' ' : ''}
            <Text
              accessibilityRole="link"
              accessibilityLabel={`Documento ${token.doc}${
                token.page ? `, página ${token.page}` : ''
              }`}
              accessibilityHint="Abre el fragmento del documento"
              onPress={() => onDocCitation?.(token.doc, token.page)}
              style={{
                color: theme.colors.primary,
                fontWeight: '700',
                fontSize: 13,
                lineHeight: 20,
                backgroundColor: theme.colors.overlay,
                borderRadius: 5,
                paddingHorizontal: 5,
                paddingVertical: 1,
                overflow: 'hidden',
              }}
            >
              {label}
            </Text>
          </Text>
        );
      }
      case 'link':
        return (
          <Text
            key={key}
            accessibilityRole="link"
            onPress={() => {
              Linking.openURL(token.url).catch(() => undefined);
            }}
            style={{ color: theme.colors.tertiary, textDecorationLine: 'underline' }}
          >
            {token.text}
          </Text>
        );
      default:
        return <Text key={key}>{token.text}</Text>;
    }
  });
}

const styles = StyleSheet.create({
  bulletRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  bulletText: { flex: 1 },
  quote: {
    borderLeftWidth: 2,
    paddingLeft: 12,
    paddingVertical: 2,
  },
  rule: { height: StyleSheet.hairlineWidth, marginVertical: 4 },
});
