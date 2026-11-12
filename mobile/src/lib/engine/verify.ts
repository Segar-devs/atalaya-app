/**
 * Verificación determinista de cifras y citas (sin IA).
 *
 * Compara texto contra texto: un número, porcentaje, fecha o cifra que no
 * aparece en NINGUNA fuente no puede respaldarse y se marca como sin respaldo.
 * Esto caza las cifras inventadas por el redactor aunque el auditor de IA las
 * deje pasar, porque no depende del juicio de otro modelo.
 *
 * También marca las citas a fuentes cuyo contenido solo se conoce parcialmente
 * (un snippet, no la página completa), que es donde más margen hay para
 * inventar.
 */
import { DOC_CITATION_RE } from '@/lib/doc-citations';

import type { EngineSource } from './types';

/** Por debajo de esto, el contenido se considera parcial (snippet), no completo. */
export const FULL_CONTENT_MIN = 400;

export interface NumeralResult {
  /** Como aparece en la respuesta. */
  raw: string;
  /** Secuencia de dígitos (clave canónica, ignora separadores y símbolos). */
  digits: string;
  /** Cuántas fuentes la contienen. */
  sourceCount: number;
  /** Números `n` de las fuentes que la contienen. */
  sources: number[];
}

export interface VerifyReport {
  numerals: NumeralResult[];
  /** 0 fuentes: probablemente inventadas. */
  unsupported: NumeralResult[];
  /** Exactamente 1 fuente: dato no corroborado por una segunda. */
  singleSource: NumeralResult[];
  /** Citas `[n]` a fuentes con contenido parcial. */
  weakCitations: number[];
  totalSources: number;
  fullContentSources: number;
}

export interface VerifyOptions {
  /** Umbral de contenido completo; 0 desactiva el marcado de citas débiles. */
  fullContentMin?: number;
  /** Texto del usuario (la pregunta): sus cifras no se auditan como inventadas. */
  context?: string;
}

/** Dígitos de una cifra; ignora comas, puntos, espacios, % o símbolos. */
function digitsOf(raw: string): string {
  return raw.replace(/\D/g, '');
}

/**
 * Cifras que importan en una respuesta: años, decimales, miles, cifras de 3+
 * dígitos y porcentajes de cualquier tamaño. Los números de 1–2 cifras sueltos
 * (dos fuentes, tres apartados) son ruido y no se auditan.
 *
 * Sin lookbehind/lookahead para que el patrón compile en Hermes; los límites se
 * comprueban en `verifyNumerals` con el índice de la coincidencia.
 */
const NUMERAL_RE =
  /(?:19|20)\d{2}|\d{1,3}(?:[.,]\d{3})+(?:[.,]\d+)?|\d+[.,]\d+|\d{3,}|\d+(?:[.,]\d+)?\s*%/g;

/** Cualquier secuencia de cifras (con separadores internos) en una fuente. */
const NUMBER_RUN_RE = /\d+(?:[.,\s]\d+)*/g;

/** Quita citas, enlaces, títulos y numeración estructural antes de auditar. */
function proseForNumerals(markdown: string): string {
  return markdown
    .replace(DOC_CITATION_RE, ' ')
    .replace(/\[\d{1,2}\]/g, ' ')
    .replace(/\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/^\s*(?:[-*+>]|\d+(?:[.)]\s*)+)\s*/gm, ' ')
    .replace(/`[^`]*`/g, ' ');
}

interface DigitIndex {
  digitSet: Set<string>;
  digitString: string;
}

interface SourceIndex extends DigitIndex {
  n: number;
}

/** Índice de cifras de un texto: conjunto exacto + cadena de dígitos. */
function indexText(text: string): DigitIndex {
  const digitSet = new Set<string>();
  for (const match of text.matchAll(NUMBER_RUN_RE)) {
    const digits = digitsOf(match[0]);
    if (digits) {
      digitSet.add(digits);
    }
  }
  return { digitSet, digitString: text.replace(/\D+/g, '') };
}

function buildSourceIndex(sources: EngineSource[]): SourceIndex[] {
  return sources.map((source) => ({
    n: source.n,
    // Se indexa el contenido completo y el excerpt (snippet): el redactor ve los
    // dos, así que una cifra que solo esté en el excerpt también está respaldada.
    ...indexText(`${source.content ?? ''} ${source.excerpt ?? ''}`),
  }));
}

function contains(index: DigitIndex, digits: string): boolean {
  if (!digits) {
    return false;
  }
  return index.digitSet.has(digits) || index.digitString.includes(digits);
}

export function verifyNumerals(
  markdown: string,
  sources: EngineSource[],
  options: VerifyOptions = {},
): VerifyReport {
  const fullContentMin = options.fullContentMin ?? FULL_CONTENT_MIN;
  const prose = proseForNumerals(markdown);
  const index = buildSourceIndex(sources);
  // Las cifras que vienen de la pregunta o del año actual son contexto del
  // usuario, no invenciones del redactor.
  const contextIndex = indexText(
    `${options.context ?? ''} ${new Date().getFullYear()}`,
  );

  const seen = new Set<string>();
  const numerals: NumeralResult[] = [];
  for (const match of prose.matchAll(NUMERAL_RE)) {
    const raw = match[0];
    const pos = match.index ?? 0;
    const before = prose[pos - 1];
    const after = prose[pos + raw.length];
    // Descarta lo que forma parte de un número mayor (p. ej. «2021» en «12021»).
    if (before && /[\d.,]/.test(before)) {
      continue;
    }
    if (after && /\d/.test(after)) {
      continue;
    }
    const digits = digitsOf(raw);
    if (!digits || seen.has(digits)) {
      continue;
    }
    // Una cifra que ya venía en la pregunta (o el año actual) no es una invención.
    if (contains(contextIndex, digits)) {
      continue;
    }
    seen.add(digits);
    const found: number[] = [];
    for (const entry of index) {
      if (contains(entry, digits)) {
        found.push(entry.n);
      }
    }
    numerals.push({
      raw,
      digits,
      sourceCount: found.length,
      sources: found,
    });
  }

  const byN = new Map(sources.map((source) => [source.n, source]));
  const weakSet = new Set<number>();
  if (fullContentMin > 0) {
    for (const match of markdown.matchAll(/\[(\d{1,2})\]/g)) {
      const n = Number(match[1]);
      const source = byN.get(n);
      if (source && source.content.length < fullContentMin) {
        weakSet.add(n);
      }
    }
  }

  return {
    numerals,
    unsupported: numerals.filter((numeral) => numeral.sourceCount === 0),
    singleSource: numerals.filter((numeral) => numeral.sourceCount === 1),
    weakCitations: [...weakSet].sort((a, b) => a - b),
    totalSources: sources.length,
    fullContentSources: sources.filter(
      (source) => source.content.length >= fullContentMin,
    ).length,
  };
}

/** Reúne las afirmaciones sin respaldo del auditor y las cifras sin respaldo. */
export function collectUnsupported(
  audit: { unsupported: { claim: string; severity: string }[] } | null,
  verify: VerifyReport,
): string[] {
  const claims = (audit?.unsupported ?? [])
    .filter((claim) => claim.severity !== 'ok')
    .map((claim) => claim.claim);
  const numerals = verify.unsupported.map(
    (numeral) => `el dato «${numeral.raw}» no aparece en ninguna fuente`,
  );
  return [...new Set([...claims, ...numerals])];
}

/** Limitaciones legibles derivadas de la verificación determinista. */
export function numeralLimitations(verify: VerifyReport): string[] {
  const out: string[] = [];
  if (verify.unsupported.length > 0) {
    out.push(
      `Cifra(s) sin respaldo en las fuentes: ${verify.unsupported
        .map((numeral) => numeral.raw)
        .join(', ')}.`,
    );
  }
  if (verify.singleSource.length > 0) {
    out.push(
      `Dato(s) de una sola fuente: ${verify.singleSource
        .slice(0, 3)
        .map((numeral) => numeral.raw)
        .join(', ')}.`,
    );
  }
  if (verify.weakCitations.length > 0) {
    out.push(
      `Fuentes con contenido parcial citadas: [${verify.weakCitations.join(', ')}].`,
    );
  }
  return out;
}
