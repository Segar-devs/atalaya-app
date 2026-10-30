import { File, Paths } from 'expo-file-system';

import { buildDocxBytes, docxFileName } from './docx';
import type { ExportDocument } from './export';

/** Genera el .docx en el propio teléfono y devuelve su URI. */
export async function exportLocalDocx(document: ExportDocument): Promise<string> {
  const bytes = buildDocxBytes(document);
  const target = new File(Paths.cache, docxFileName(document));
  if (target.exists) {
    target.delete();
  }
  target.create();
  await target.write(bytes);
  return target.uri;
}
