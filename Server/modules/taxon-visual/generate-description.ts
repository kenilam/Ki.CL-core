import { runProviderFailover } from '@/Server/data-sources/ai/failover.js';
import { buildTextProviders } from '@/Server/data-sources/ai/text/index.js';

export async function generateTaxonDescription(
  prompt: string
): Promise<string> {
  return runProviderFailover(buildTextProviders(prompt), 'description');
}
