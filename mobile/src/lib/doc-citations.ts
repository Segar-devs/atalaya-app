/**
 * Citas de documentos propios: `[D1 pág. 4]`.
 *
 * El redactor copia el identificador que aparece en la cabecera del fragmento.
 * Antes de mostrar la respuesta se valida contra los fragmentos que de verdad
 * existen: una cita a una página inventada se elimina, no se deja pasar.
 */

export interface DocCitationRef {
  doc: number;
  page: number;
}

/** Patrón reutilizable por el parser de Markdown y por el exportador. */
export const DOC_CITATION_SOURCE = String.raw`\[[Dd]\d{1,2}(?:[,\s]+p(?:[áa]g)?\.?\s*\d{1,4})?\]`;

export const DOC_CITATION_RE = new RegExp(
  String.raw`\[[Dd](\d{1,2})(?:[,\s]+p(?:[áa]g)?\.?\s*(\d{1,4}))?\]`,
  'g',
);

export interface SanitizedDocCitations {
  markdown: string;
  used: DocCitationRef[];
  removed: number;
}

/**
 * Normaliza cada cita a `[Dx pág. N]`, resuelve las que vienen sin página a la
 * primera página disponible del documento y elimina las que apuntan a un
 * documento o a una página que no están entre los fragmentos recuperados.
 */
export function sanitizeDocCitations(
  markdown: string,
  available: DocCitationRef[],
): SanitizedDocCitations {
  const pagesByDoc = new Map<number, Set<number>>();
  for (const ref of available) {
    const pages = pagesByDoc.get(ref.doc) ?? new Set<number>();
    pages.add(ref.page);
    pagesByDoc.set(ref.doc, pages);
  }

  const firstPage = new Map<number, number>();
  for (const [doc, pages] of pagesByDoc) {
    firstPage.set(doc, Math.min(...pages));
  }

  const used = new Map<string, DocCitationRef>();
  let removed = 0;

  const cleaned = markdown
    .replace(DOC_CITATION_RE, (_match, rawDoc: string, rawPage?: string) => {
      const doc = Number(rawDoc);
      const pages = pagesByDoc.get(doc);
      if (!pages || pages.size === 0) {
        removed += 1;
        return '';
      }
      const page = rawPage ? Number(rawPage) : firstPage.get(doc)!;
      if (!pages.has(page)) {
        removed += 1;
        return '';
      }
      used.set(`${doc}:${page}`, { doc, page });
      return `[D${doc} pág. ${page}]`;
    })
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/[ \t]+([.,;:])/g, '$1')
    .trim();

  return { markdown: cleaned, used: [...used.values()], removed };
}

/** ¿El texto tiene al menos una cita de documento? */
export function hasDocCitations(markdown: string, doc: number): boolean {
  const re = new RegExp(String.raw`\[[Dd]${doc}(?!\d)`, 'i');
  return re.test(markdown);
}
