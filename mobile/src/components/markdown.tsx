import { useMemo } from 'react';
import { Linking, StyleSheet, Text, View } from 'react-native';

import { useTheme } from '@/theme';
import { AppText } from './app-text';

interface MarkdownProps {
  text: string;
  onCitation?: (n: number) => void;
  dense?: boolean;
}

type Block =
  | { kind: 'heading'; level: number; text: string }
  | { kind: 'paragraph'; text: string }
  | { kind: 'bullets'; items: string[] }
  | { kind: 'ordered'; items: string[] }
  | { kind: 'quote'; text: string }
  | { kind: 'rule' };

type Token =
  | { kind: 'text'; text: string }
  | { kind: 'bold'; text: string }
  | { kind: 'italic'; text: string }
  | { kind: 'code'; text: string }
  | { kind: 'citation'; text: string; n: number }
  | { kind: 'link'; text: string; url: string };

const INLINE_RE = /(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`|\[\d{1,2}\]|\[[^\]]+\]\(https?:\/\/[^)\s]+\))/g;

function parseInline(text: string): Token[] {
  const parts = text.split(INLINE_RE);
  const tokens: Token[] = [];
  for (const part of parts) {
    if (!part) {
      continue;
    }
    const citation = /^\[(\d{1,2})\]$/.exec(part);
    if (citation) {
      tokens.push({ kind: 'citation', text: `[${citation[1]}]`, n: Number(citation[1]) });
      continue;
    }
    const link = /^\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)$/.exec(part);
    if (link) {
      tokens.push({ kind: 'link', text: link[1], url: link[2] });
      continue;
    }
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      tokens.push({ kind: 'bold', text: part.slice(2, -2) });
      continue;
    }
    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
      tokens.push({ kind: 'code', text: part.slice(1, -1) });
      continue;
    }
    if (part.startsWith('*') && part.endsWith('*') && part.length > 2) {
      tokens.push({ kind: 'italic', text: part.slice(1, -1) });
      continue;
    }
    tokens.push({ kind: 'text', text: part });
  }
  return tokens;
}

function parseBlocks(text: string): Block[] {
  const blocks: Block[] = [];
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  let paragraph: string[] = [];
  let bullets: string[] = [];
  let ordered: string[] = [];
  let quote: string[] = [];

  const flushParagraph = () => {
    if (paragraph.length) {
      blocks.push({ kind: 'paragraph', text: paragraph.join(' ') });
      paragraph = [];
    }
  };
  const flushBullets = () => {
    if (bullets.length) {
      blocks.push({ kind: 'bullets', items: bullets });
      bullets = [];
    }
  };
  const flushOrdered = () => {
    if (ordered.length) {
      blocks.push({ kind: 'ordered', items: ordered });
      ordered = [];
    }
  };
  const flushQuote = () => {
    if (quote.length) {
      blocks.push({ kind: 'quote', text: quote.join(' ') });
      quote = [];
    }
  };
  const flushAll = () => {
    flushParagraph();
    flushBullets();
    flushOrdered();
    flushQuote();
  };

  for (const raw of lines) {
    const line = raw.trim();
    if (!line) {
      flushAll();
      continue;
    }
    const heading = /^(#{1,3})\s+(.*)$/.exec(line);
    if (heading) {
      flushAll();
      blocks.push({ kind: 'heading', level: heading[1].length, text: heading[2] });
      continue;
    }
    if (/^[-*]\s+/.test(line)) {
      flushParagraph();
      flushOrdered();
      flushQuote();
      bullets.push(line.replace(/^[-*]\s+/, ''));
      continue;
    }
    if (/^\d+\.\s+/.test(line)) {
      flushParagraph();
      flushBullets();
      flushQuote();
      ordered.push(line.replace(/^\d+\.\s+/, ''));
      continue;
    }
    if (line.startsWith('>')) {
      flushParagraph();
      flushBullets();
      flushOrdered();
      quote.push(line.replace(/^>\s?/, ''));
      continue;
    }
    if (/^(-{3,}|\*{3,})$/.test(line)) {
      flushAll();
      blocks.push({ kind: 'rule' });
      continue;
    }
    flushBullets();
    flushOrdered();
    flushQuote();
    paragraph.push(line);
  }
  flushAll();
  return blocks;
}

export function Markdown({ text, onCitation, dense }: MarkdownProps) {
  const theme = useTheme();
  const blocks = useMemo(() => parseBlocks(text), [text]);

  return (
    <View style={{ gap: dense ? 8 : 12 }}>
      {blocks.map((block, index) => {
        switch (block.kind) {
          case 'heading': {
            const variant = block.level === 1 ? 'h1' : block.level === 2 ? 'h2' : 'title';
            return (
              <AppText
                key={`h-${index}`}
                variant={variant}
                style={{ marginTop: index === 0 ? 0 : theme.spacing.sm }}
              >
                {renderInline(parseInline(block.text), theme, onCitation, `h-${index}`)}
              </AppText>
            );
          }
          case 'paragraph':
            return (
              <AppText key={`p-${index}`} variant="body">
                {renderInline(parseInline(block.text), theme, onCitation, `p-${index}`)}
              </AppText>
            );
          case 'bullets':
            return (
              <View key={`ul-${index}`} style={{ gap: 6 }}>
                {block.items.map((item, itemIndex) => (
                  <View key={`ul-${index}-${itemIndex}`} style={styles.bulletRow}>
                    <Text style={{ color: theme.colors.primary, fontSize: 16 }}>•</Text>
                    <AppText variant="body" style={styles.bulletText}>
                      {renderInline(
                        parseInline(item),
                        theme,
                        onCitation,
                        `ul-${index}-${itemIndex}`,
                      )}
                    </AppText>
                  </View>
                ))}
              </View>
            );
          case 'ordered':
            return (
              <View key={`ol-${index}`} style={{ gap: 6 }}>
                {block.items.map((item, itemIndex) => (
                  <View key={`ol-${index}-${itemIndex}`} style={styles.bulletRow}>
                    <AppText variant="bodySmall" muted style={{ minWidth: 18 }}>
                      {itemIndex + 1}.
                    </AppText>
                    <AppText variant="body" style={styles.bulletText}>
                      {renderInline(
                        parseInline(item),
                        theme,
                        onCitation,
                        `ol-${index}-${itemIndex}`,
                      )}
                    </AppText>
                  </View>
                ))}
              </View>
            );
          case 'quote':
            return (
              <View
                key={`q-${index}`}
                style={[styles.quote, { borderLeftColor: theme.colors.primary }]}
              >
                <AppText variant="body" muted style={{ fontStyle: 'italic' }}>
                  {renderInline(parseInline(block.text), theme, onCitation, `q-${index}`)}
                </AppText>
              </View>
            );
          case 'rule':
            return (
              <View
                key={`r-${index}`}
                style={[styles.rule, { backgroundColor: theme.colors.outlineVariant }]}
              />
            );
          default:
            return null;
        }
      })}
    </View>
  );
}

function renderInline(
  tokens: Token[],
  theme: ReturnType<typeof useTheme>,
  onCitation: ((n: number) => void) | undefined,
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
      case 'citation':
        return (
          <Text
            key={key}
            accessibilityRole="link"
            accessibilityLabel={`Fuente ${token.n}`}
            onPress={() => onCitation?.(token.n)}
            style={{ color: theme.colors.primary, fontWeight: '700' }}
          >
            [{token.n}]
          </Text>
        );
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
