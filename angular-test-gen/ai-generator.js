import Groq from 'groq-sdk';
import { ConfigManager } from './config-manager.js';

const configManager = new ConfigManager();

// ── Retry with exponential backoff ────────────────────────────────────────────

async function withRetry(fn, maxRetries = 3) {
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await fn();
    } catch (error) {
      const isRateLimit =
        error?.status === 429 ||
        error?.error?.code === 'rate_limit_exceeded' ||
        error?.message?.includes('rate_limit');

      if (isRateLimit && attempt < maxRetries) {
        const delay = Math.pow(2, attempt + 1) * 1000; // 2s, 4s, 8s
        console.warn(`  [rate-limit] Retrying in ${delay / 1000}s... (attempt ${attempt + 1}/${maxRetries})`);
        await new Promise(r => setTimeout(r, delay));
        continue;
      }
      throw error;
    }
  }
}

// ── Test generation ───────────────────────────────────────────────────────────

export async function generateTests(sourceCode, specCode, fileName, parsedInfo = null) {
  const apiKey = process.env.GROQ_API_KEY || configManager.get('GROQ_API_KEY');

  if (!apiKey) {
    throw new Error(
      'GROQ_API_KEY is not set.\n' +
      'Add it to your project .env file:\n' +
      '  GROQ_API_KEY=your_api_key_here\n' +
      'Get a free key at https://console.groq.com'
    );
  }

  const model =
    process.env.GROQ_MODEL ||
    configManager.get('GROQ_MODEL') ||
    'llama-3.1-8b-instant';

  const groq = new Groq({ apiKey });

  const structuredContext = parsedInfo
    ? `\nCLASS: ${parsedInfo.className}\nMETHODS: ${parsedInfo.methods.map(m => m.name).join(', ')}\n`
    : '';

  return withRetry(async () => {
    const completion = await groq.chat.completions.create({
      model,
      temperature: 0.2,
      messages: [
        {
          role: 'system',
          content: `You are an Angular 21 testing expert.

Generate only missing Jasmine/Karma test cases.

Rules:
- Angular 21 standalone components
- Real assertions, no placeholders
- No explanations, no markdown, no code fences
- Return only executable TypeScript test code`,
        },
        {
          role: 'user',
          content: `FILE: ${fileName}
${structuredContext}
SOURCE:
${sourceCode}

EXISTING SPEC:
${specCode}

Generate only uncovered test cases.`,
        },
      ],
    });

    return completion.choices[0].message.content;
  });
}
