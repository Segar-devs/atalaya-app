import { Ionicons } from '@expo/vector-icons';
import { Modal, Pressable, StyleSheet, View } from 'react-native';

import type { Language, Mode } from '@/lib/types';
import { useTheme } from '@/theme';
import { AppText } from './app-text';

export interface ModeOption {
  id: Mode;
  label: string;
  summary?: string;
}

interface ModeSheetProps {
  visible: boolean;
  options: ModeOption[];
  value: Mode;
  language: Language;
  onSelect: (mode: Mode) => void;
  onClose: () => void;
}

/** Selector de modo en hoja inferior: deja libre el espacio bajo el buscador. */
export function ModeSheet({
  visible,
  options,
  value,
  language,
  onSelect,
  onClose,
}: ModeSheetProps) {
  const theme = useTheme();

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      statusBarTranslucent
      onRequestClose={onClose}
    >
      <Pressable style={styles.backdrop} onPress={onClose}>
        <Pressable
          style={[
            styles.sheet,
            {
              backgroundColor: theme.colors.surfaceContainer,
              borderColor: theme.colors.outlineVariant,
            },
          ]}
          onPress={() => undefined}
        >
          <View style={styles.handle} />
          <AppText variant="label" muted>
            {language === 'es' ? 'CÓMO INVESTIGAR' : 'HOW TO RESEARCH'}
          </AppText>

          {options.map((option) => {
            const selected = option.id === value;
            return (
              <Pressable
                key={option.id}
                accessibilityRole="button"
                accessibilityState={{ selected }}
                onPress={() => {
                  onSelect(option.id);
                  onClose();
                }}
                style={({ pressed }) => [
                  styles.row,
                  {
                    backgroundColor: selected
                      ? theme.colors.surfaceHigh
                      : pressed
                        ? theme.colors.surfaceLow
                        : 'transparent',
                    borderColor: theme.colors.outlineVariant,
                  },
                ]}
              >
                <View style={{ flex: 1, gap: 2 }}>
                  <AppText variant="subtitle">{option.label}</AppText>
                  {option.summary ? (
                    <AppText variant="caption" muted>
                      {option.summary}
                    </AppText>
                  ) : null}
                </View>
                {selected ? (
                  <Ionicons name="checkmark" size={18} color={theme.colors.primary} />
                ) : null}
              </Pressable>
            );
          })}

          <Pressable accessibilityRole="button" onPress={onClose} style={styles.close}>
            <AppText variant="label" color="primary">
              {language === 'es' ? 'Cancelar' : 'Cancel'}
            </AppText>
          </Pressable>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.55)',
    justifyContent: 'flex-end',
  },
  sheet: {
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    borderWidth: 1,
    borderBottomWidth: 0,
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 28,
    gap: 8,
  },
  handle: {
    width: 36,
    height: 4,
    borderRadius: 2,
    backgroundColor: 'rgba(180, 176, 166, 0.4)',
    alignSelf: 'center',
    marginBottom: 8,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 56,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 1,
  },
  close: { minHeight: 48, alignItems: 'center', justifyContent: 'center' },
});
