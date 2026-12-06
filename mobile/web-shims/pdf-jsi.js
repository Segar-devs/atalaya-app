// Shim de react-native-pdf-jsi para web: la extracción de PDF no está disponible.
export const PDFText = {
  isAvailable: () => false,
  extract: async () => ({ pages: new Map(), fullText: '', stats: {} }),
};

export default { PDFText };
