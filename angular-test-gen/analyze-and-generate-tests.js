#!/usr/bin/env node

import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath } from 'url';
import { generateTests } from './ai-generator.js';
import { parseAngularFile } from './angular21-parser.js';

// ── Cache ─────────────────────────────────────────────────────────────────────

function getCacheDir() {
  return path.join(process.cwd(), '.angular-test-gen-cache');
}

function getCacheKey(sourceCode, model) {
  return crypto.createHash('sha256').update(sourceCode + (model || '')).digest('hex').slice(0, 16);
}

function readCache(key) {
  try {
    const file = path.join(getCacheDir(), `${key}.json`);
    if (fs.existsSync(file)) {
      return JSON.parse(fs.readFileSync(file, 'utf-8')).generatedTest;
    }
  } catch {}
  return null;
}

function writeCache(key, sourceFile, generatedTest) {
  try {
    const dir = getCacheDir();
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(
      path.join(dir, `${key}.json`),
      JSON.stringify({ sourceFile, generatedTest, timestamp: new Date().toISOString() }, null, 2),
      'utf-8'
    );
  } catch {}
}

// ── Core ──────────────────────────────────────────────────────────────────────

export async function generateTestsForFile(sourceFile, specFile) {
  if (!fs.existsSync(sourceFile)) {
    throw new Error(`Source file not found: ${sourceFile}`);
  }

  const sourceCode = fs.readFileSync(sourceFile, 'utf-8');
  const specCode = fs.existsSync(specFile) ? fs.readFileSync(specFile, 'utf-8') : '';
  const fileName = path.basename(sourceFile);
  const model = process.env.GROQ_MODEL || 'llama-3.1-8b-instant';

  // Cache check — skip AI call if source is unchanged
  const cacheKey = getCacheKey(sourceCode, model);
  const cached = readCache(cacheKey);
  if (cached) {
    console.log(`  [cache] ${fileName}`);
    if (fs.existsSync(specFile)) {
      fs.copyFileSync(specFile, `${specFile}.backup`);
    }
    fs.writeFileSync(specFile, cached, 'utf-8');
    return;
  }

  // Parse with ts-morph for structured class/method context
  let parsedInfo = null;
  try {
    parsedInfo = parseAngularFile(sourceFile);
  } catch {}

  console.log(`  [ai]    ${fileName}`);
  const generatedTests = await generateTests(sourceCode, specCode, fileName, parsedInfo);

  if (!generatedTests?.trim()) {
    throw new Error('AI returned an empty response');
  }

  const cleaned = generatedTests
    .replace(/```typescript\n?/g, '')
    .replace(/```ts\n?/g, '')
    .replace(/```\n?/g, '')
    .trim();

  if (fs.existsSync(specFile)) {
    fs.copyFileSync(specFile, `${specFile}.backup`);
  }

  fs.writeFileSync(specFile, cleaned, 'utf-8');
  writeCache(cacheKey, sourceFile, cleaned);

  console.log(`  [done]  ${specFile}`);
}

// ── CLI ───────────────────────────────────────────────────────────────────────

const __filename = fileURLToPath(import.meta.url);
const isMain = (() => {
  if (!process.argv[1]) return false;
  const resolved = path.resolve(process.argv[1]);
  return process.platform === 'win32'
    ? resolved.toLowerCase() === __filename.toLowerCase()
    : resolved === __filename;
})();

if (isMain) {
  const sourceFile = process.argv[2];
  const specFile = process.argv[3];

  if (!sourceFile || !specFile) {
    console.log('Usage: node analyze-and-generate-tests.js <component.ts> <component.spec.ts>');
    process.exit(1);
  }

  try {
    await generateTestsForFile(path.resolve(sourceFile), path.resolve(specFile));
  } catch (error) {
    console.error('Generation failed:', error.message);
    process.exit(1);
  }
}
