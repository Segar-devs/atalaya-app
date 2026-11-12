import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  StyleSheet,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  exportAndShareDocx,
  exportAndSharePdf,
  shareFile,
  shareText,
  DOCX_MIME,
  type ExportDocument,
} from '@/lib/export';
import { exportLocalDocx } from '@/lib/docx-file';
import { useSettings } from '@/lib/settings';
import { useTheme } from '@/theme';
import { AppText } from './app-text';

interface ExportSheetProps {
  visible: boolean;
  document: ExportDocument | null;
  onClose: () => void;
}

type Action = 'pdf' | 'docx' | 'text' | null;

export function ExportSheet({ visible, document, onClose }: ExportSheetProps) {
  const theme = useTheme();
  const { settings } = useSettings();
  const insets = useSafeAreaInsets();
  const [busy, setBusy] = useState<Action>(null);
  const [error, setError] = useState<string | null>(null);

  const language = document?.language ?? settings.language;

  const close = () => {
    // Cerrar siempre debe funcionar: si una exportación tarda, el usuario no
    // puede quedar atrapado en el modal. La tarea sigue o termina sola.
    setError(null);
    onClose();
  };

  const run = async (action: Exclude<Action, null>, task: () => Promise<void>) => {
    if (!document || busy) {
      return;
    }
    setBusy(action);
    setError(null);
    try {
      await task();
      onClose();
    } catch (err) {
      setError((err as Error).message || 'No se pudo exportar el documento.');
    } finally {
      setBusy(null);
    }
  };

  const options = [
    {
      id: 'pdf' as const,
      icon: 'document-outline' as const,
      title: 'PDF',
      description:
        language === 'es'
          ? 'Para leer, imprimir o enviar'
          : 'To read, print or send',
      run: () => run('pdf', () => exportAndSharePdf(document!)),
    },
    {
      id: 'docx' as const,
      icon: 'document-text-outline' as const,
      title: 'Word (.docx)',
      description:
        language === 'es'
          ? 'Editable en Word o Google Docs'
          : 'Editable in Word or Google Docs',
      run: () =>
        run('docx', async () => {
          if (settings.provider === 'direct') {
            const uri = await exportLocalDocx(document!);
            await shareFile(uri, DOCX_MIME, 'Compartir Word');
          } else {
            await exportAndShareDocx(settings, document!);
          }
        }),
    },
    {
      id: 'text' as const,
      icon: 'share-social-outline' as const,
      title: language === 'es' ? 'Texto' : 'Text',
      description:
        language === 'es' ? 'Compartir como texto plano' : 'Share as plain text',
      run: () =>
        run('text', async () => {
          await shareText(document!);
        }),
    },
  ];

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      statusBarTranslucent
      onRequestClose={close}
    >
      <View style={styles.root}>
        <Pressable style={StyleSheet.absoluteFill} onPress={close} />
        <View
          style={[
            styles.sheet,
            {
              backgroundColor: theme.colors.surfaceHigh,
              paddingBottom: insets.bottom + 20,
            },
          ]}
        >
          <View style={styles.handle} />
          <View style={styles.header}>
            <View style={{ flex: 1 }}>
              <AppText variant="title">
                {language === 'es' ? 'Exportar investigación' : 'Export research'}
              </AppText>
              <AppText variant="caption" muted>
                {language === 'es'
                  ? 'Se abrirá el menú para guardar o compartir el archivo.'
                  : 'The system menu will open to save or share the file.'}
              </AppText>
            </View>
            <Pressable
              accessibilityLabel={language === 'es' ? 'Cerrar' : 'Close'}
              onPress={close}
              style={styles.close}
            >
              <Ionicons name="close" size={20} color={theme.colors.onSurfaceVariant} />
            </Pressable>
          </View>

          {error ? (
            <View
              style={[
                styles.error,
                {
                  backgroundColor: theme.colors.errorContainer,
                  borderColor: theme.colors.errorContainer,
                },
              ]}
            >
              <Ionicons name="alert-circle-outline" size={16} color={theme.colors.onErrorContainer} />
              <AppText variant="caption" style={{ color: theme.colors.onErrorContainer, flex: 1 }}>
                {error}
              </AppText>
            </View>
          ) : null}

          <View style={{ gap: 8 }}>
            {options.map((option) => (
              <Pressable
                key={option.id}
                disabled={busy !== null}
                onPress={option.run}
                style={({ pressed }) => [
                  styles.option,
                  {
                    borderColor: theme.colors.outlineVariant,
                    backgroundColor: pressed
                      ? theme.colors.surfaceContainer
                      : theme.colors.surfaceLow,
                    opacity: busy && busy !== option.id ? 0.45 : 1,
                  },
                ]}
              >
                <View
                  style={[
                    styles.iconWrap,
                    { backgroundColor: theme.colors.primaryContainer },
                  ]}
                >
                  <Ionicons
                    name={option.icon}
                    size={20}
                    color={theme.colors.onPrimaryContainer}
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <AppText variant="subtitle">{option.title}</AppText>
                  <AppText variant="caption" muted>
                    {option.description}
                  </AppText>
                </View>
                {busy === option.id ? (
                  <ActivityIndicator color={theme.colors.primary} />
                ) : (
                  <Ionicons
                    name="chevron-forward"
                    size={16}
                    color={theme.colors.outline}
                  />
                )}
              </Pressable>
            ))}
          </View>

          <AppText variant="caption" muted center>
            {settings.provider === 'direct'
              ? language === 'es'
                ? 'El PDF y Word se generan en el teléfono, sin conexión al backend.'
                : 'PDF and Word are generated on the phone, without the backend.'
              : language === 'es'
                ? 'El PDF se genera en el teléfono; Word, en el backend.'
                : 'PDF is generated on the phone; Word on the backend.'}
          </AppText>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: 'rgba(0,0,0,0.55)', justifyContent: 'flex-end' },
  sheet: {
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingHorizontal: 20,
    paddingTop: 10,
    gap: 14,
  },
  handle: {
    alignSelf: 'center',
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: 'rgba(180,176,166,0.35)',
    marginBottom: 4,
  },
  header: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  close: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  error: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderRadius: 10,
    padding: 10,
  },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderWidth: 1,
    borderRadius: 14,
    padding: 12,
  },
  iconWrap: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
