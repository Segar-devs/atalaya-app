/**
 * Estimación de coste por llamada. Vive aparte para que el motor web y el de
 * documentos cobren con la misma tabla.
 */
export function estimateCost(
  model: 'deepseek-flash' | 'deepseek-v4-pro',
  inputChars: number,
  outputChars: number,
  searches: number,
  fetches: number,
): number {
  const [inputPrice, outputPrice] =
    model === 'deepseek-v4-pro' ? [1.27, 3.8] : [0.28, 1.13];
  const tokensIn = Math.ceil(inputChars / 4);
  const tokensOut = Math.ceil(outputChars / 4);
  const tokens =
    (tokensIn / 1_000_000) * inputPrice + (tokensOut / 1_000_000) * outputPrice;
  const tools = (searches + fetches) * 0.00075;
  return Number((tokens + tools).toFixed(6));
}
