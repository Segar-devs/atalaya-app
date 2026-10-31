/**
 * Palabras útiles de una pregunta para buscar dentro de los documentos.
 *
 * FTS5 con OR devuelve medio archivo si se cuelan «qué», «los» o «para»: la
 * consulta tiene que quedarse solo con los términos que distinguen. Sin
 * dependencias para poder probarlo en Node con `scripts/test-local.ts`.
 */

const STOPWORDS = new Set([
  // Español: artículos, preposiciones, pronombres y verbos de relleno.
  'que', 'qué', 'como', 'cómo', 'cual', 'cuál', 'cuales', 'cuáles', 'quien',
  'quién', 'quienes', 'donde', 'dónde', 'cuando', 'cuándo', 'cuanto', 'cuánto',
  'porque', 'por', 'para', 'con', 'sin', 'los', 'las', 'del', 'una', 'uno',
  'unos', 'unas', 'este', 'esta', 'estos', 'estas', 'esto', 'ese', 'esa',
  'esos', 'esas', 'eso', 'aquel', 'aquella', 'sus', 'suya', 'suyo', 'son',
  'ser', 'sea', 'está', 'estan', 'están', 'estaba', 'hay', 'han', 'haber',
  'fue', 'era', 'eran', 'mas', 'más', 'pero', 'sino', 'sobre', 'entre',
  'desde', 'hasta', 'todo', 'toda', 'todos', 'todas', 'algo', 'algun', 'algún',
  'alguna', 'algunos', 'algunas', 'muy', 'también', 'tambien', 'ademas',
  'además', 'segun', 'según', 'tras', 'ante', 'bajo', 'contra', 'durante',
  'mediante', 'cada', 'otro', 'otra', 'otros', 'otras', 'mismo', 'misma',
  'hace', 'hacer', 'puede', 'pueden', 'podría', 'podria', 'debe', 'deben',
  'tiene', 'tienen', 'tenía', 'tenia', 'explica', 'explicar', 'explicame',
  'explícame', 'resume', 'resumir', 'resumen', 'analiza', 'analizar',
  'compara', 'comparar', 'sintetiza', 'sintetizar', 'dime', 'dame', 'quiero',
  'necesito', 'favor', 'documento', 'documentos', 'texto', 'textos',
  'archivo', 'archivos', 'página', 'pagina', 'páginas', 'paginas', 'adjunto',
  'adjuntos', 'adjunta', 'este', 'mismo', 'según', 'dentro', 'fuera',
  // Inglés.
  'the', 'and', 'for', 'with', 'from', 'that', 'this', 'these', 'those',
  'what', 'which', 'who', 'whom', 'whose', 'how', 'why', 'when', 'where',
  'are', 'was', 'were', 'been', 'being', 'has', 'have', 'had', 'does', 'did',
  'can', 'could', 'should', 'would', 'about', 'into', 'over', 'under',
  'between', 'after', 'before', 'also', 'than', 'then', 'there', 'their',
  'your', 'our', 'its', 'you', 'they', 'them', 'some', 'any', 'all', 'each',
  'more', 'most', 'much', 'many', 'explain', 'summarize', 'summarise',
  'compare', 'analyze', 'analyse', 'tell', 'give', 'please', 'document',
  'documents', 'file', 'files', 'page', 'pages', 'text', 'attached',
]);

function stripAccents(value: string): string {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

/**
 * Términos de búsqueda, en el orden en que aparecen y sin repetir. Si la
 * pregunta es solo de palabras vacías, se devuelven las palabras largas para no
 * quedarse sin consulta.
 */
export function docSearchTerms(question: string, max = 12): string[] {
  const words = question
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .filter((word) => word.length > 2);

  const seen = new Set<string>();
  const terms: string[] = [];
  for (const word of words) {
    const key = stripAccents(word);
    if (STOPWORDS.has(key) || seen.has(key)) {
      continue;
    }
    seen.add(key);
    terms.push(word);
    if (terms.length >= max) {
      return terms;
    }
  }

  if (terms.length > 0) {
    return terms;
  }
  const fallback = new Set<string>();
  for (const word of words) {
    if (fallback.has(word)) {
      continue;
    }
    fallback.add(word);
    if (fallback.size >= max) {
      break;
    }
  }
  return [...fallback];
}

/**
 * Consulta FTS5 segura: cada término va entre comillas, así que el usuario no
 * puede inyectar operadores (AND, OR, NEAR, comodines) desde el buscador.
 */
export function ftsQuery(question: string): string {
  const terms = docSearchTerms(question);
  if (terms.length === 0) {
    return '';
  }
  return terms
    .map((term) => `"${term.replace(/"/g, '')}"`)
    .join(' OR ');
}
