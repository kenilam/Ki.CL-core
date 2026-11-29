import type { ProviderAttempt } from '@/Server/data-sources/ai/failover.js';
import type { TextChatOptions } from '@/Server/data-sources/ai/types.js';
import {
  chatGemini,
  generateDescriptionGemini,
  isGeminiTextConfigured,
  resolveGeminiTextModels,
} from './gemini.js';
import {
  chatGroq,
  generateDescriptionGroq,
  isGroqTextConfigured,
  resolveGroqTextModel,
} from './groq.js';
import {
  chatOpenAi,
  generateDescriptionOpenAi,
  isOpenAiTextConfigured,
} from './openai.js';

/**
 * Quality-first text pipeline; Google models last (each with own quota):
 * OpenAI → Groq → Gemini Flash → Flash Lite → 3.1 Flash Lite
 */
export function buildTextProviders(prompt: string): ProviderAttempt<string>[] {
  const groqModel = resolveGroqTextModel();
  return [
    {
      name: 'openai:gpt-4o-mini',
      isConfigured: isOpenAiTextConfigured,
      run: () => {
        return generateDescriptionOpenAi(prompt);
      },
    },
    {
      name: `groq:${groqModel}`,
      isConfigured: isGroqTextConfigured,
      run: () => {
        return generateDescriptionGroq(prompt);
      },
    },
    ...resolveGeminiTextModels().map((model) => {
      return {
        name: `gemini:${model}`,
        isConfigured: isGeminiTextConfigured,
        run: () => {
          return generateDescriptionGemini(prompt, model);
        },
      };
    }),
  ];
}

/** Same chain for arbitrary system/user chat (specimen resolve, etc.). */
export function buildTextChatProviders(
  options: TextChatOptions
): ProviderAttempt<string>[] {
  const groqModel = resolveGroqTextModel();
  return [
    {
      name: 'openai:gpt-4o-mini',
      isConfigured: isOpenAiTextConfigured,
      run: () => {
        return chatOpenAi(options);
      },
    },
    {
      name: `groq:${groqModel}`,
      isConfigured: isGroqTextConfigured,
      run: () => {
        return chatGroq(options);
      },
    },
    ...resolveGeminiTextModels().map((model) => {
      return {
        name: `gemini:${model}`,
        isConfigured: isGeminiTextConfigured,
        run: () => {
          return chatGemini({ ...options, model });
        },
      };
    }),
  ];
}
