import { readFileSync } from 'node:fs';

import { DeepSeekClient } from '../src/lib/engine/deepseek';

function key(): string {
  const env = readFileSync('../backend/.env', 'utf8');
  return (env.match(/^DEEPSEEK_API_KEY=(.+)$/m) ?? ['', ''])[1].trim();
}

const URLS = [
  'http://inap.mx/wp-content/uploads/2021/06/TD-AP-68147.pdf',
  'https://archivos.juridicas.unam.mx/www/bjv/libros/4/1826/8.pdf',
  'https://es.wikipedia.org/wiki/Administraci%C3%B3n_p%C3%BAblica',
];

async function main() {
  const client = new DeepSeekClient(key());
  for (const url of URLS) {
    try {
      const page = await client.fetchPage(url);
      const text = page.content.replace(/\s+/g, ' ').trim();
      console.log(
        `${url.slice(0, 58).padEnd(58)} → ${String(page.content.length).padStart(6)} chars · ${
          text ? text.slice(0, 70) : '(vacío)'
        }`,
      );
    } catch (error) {
      console.log(`${url.slice(0, 58).padEnd(58)} → ERROR ${(error as Error).message.slice(0, 60)}`);
    }
  }
}

main().catch((error) => {
  console.error('FALLO:', (error as Error).message);
  process.exit(1);
});
