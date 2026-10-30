import { DeepSeekClient } from '../src/lib/engine/deepseek';

async function main() {
  const key = process.env.DEEPSEEK_API_KEY ?? '';
  if (!key) {
    throw new Error('Falta DEEPSEEK_API_KEY');
  }
  const client = new DeepSeekClient(key);

  console.log('checkKey:', await client.checkKey());
  const balance = await client.balance();
  console.log('balance:', balance ? `${balance.total} ${balance.currency}` : 'no disponible');

  const answer = await client.complete(
    [{ role: 'user', content: 'Responde únicamente con la palabra OK.' }],
    { thinking: false, maxTokens: 12 },
  );
  console.log('complete:', answer.trim().slice(0, 30));

  const results = await client.search('DeepSeek V4.1 release', 3, '¿cuándo salió DeepSeek V4.1?');
  console.log('search:', results.length, '|', results[0]?.title?.slice(0, 60), '|', results[0]?.url);

  if (results[0]?.url) {
    const page = await client.fetchPage(results[0].url);
    console.log('fetch:', page.title.slice(0, 50), '| chars:', page.content.length);
  }
}

main().catch((error) => {
  console.error('ERROR:', (error as Error).message);
  process.exit(1);
});
