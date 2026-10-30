export function parseJsonObject(raw: string): Record<string, unknown> {
  let text = raw.trim();
  if (text.startsWith('```')) {
    const end = text.indexOf('```', 3);
    text = end === -1 ? text.slice(3) : text.slice(3, end);
    text = text.replace(/^json/i, '').trim();
  }
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start === -1 || end === -1 || end <= start) {
    throw new Error('La respuesta no contiene JSON.');
  }
  const parsed = JSON.parse(text.slice(start, end + 1)) as unknown;
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('Se esperaba un objeto JSON.');
  }
  return parsed as Record<string, unknown>;
}
