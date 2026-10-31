import type { PropsWithChildren } from 'react';
import { StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useTheme } from '@/theme';
import { FadeIn } from './motion';

interface ScreenProps extends PropsWithChildren {
  padded?: boolean;
  edges?: ('top' | 'bottom' | 'left' | 'right')[];
}

export function Screen({ children, padded = true, edges = ['top', 'left', 'right'] }: ScreenProps) {
  const theme = useTheme();

  return (
    <SafeAreaView
      edges={edges}
      style={[styles.safe, { backgroundColor: theme.colors.background }]}
    >
      <FadeIn
        duration={280}
        distance={8}
        style={[
          styles.content,
          padded && { paddingHorizontal: theme.layout.screenPadding },
        ]}
      >
        {children}
      </FadeIn>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  content: { flex: 1 },
});
