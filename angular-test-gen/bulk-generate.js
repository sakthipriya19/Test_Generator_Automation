#!/usr/bin/env node

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { glob } from 'glob';
import { generateTestsForFile } from './analyze-and-generate-tests.js';

const CONCURRENCY = 3;

async function runConcurrent(tasks, limit) {
  const active = new Set();
  const results = [];

  for (const task of tasks) {
    const p = task().finally(() => active.delete(p));
    active.add(p);
    results.push(p);
    if (active.size >= limit) await Promise.race(active);
  }

  return Promise.allSettled(results);
}

export async function bulkGenerate(projectPath) {
  if (!fs.existsSync(projectPath)) {
    throw new Error(`Path not found: ${projectPath}`);
  }

  console.log(`\nScanning: ${projectPath}\n`);

  const files = await glob('**/*.ts', {
    cwd: projectPath,
    absolute: true,
    ignore: [
      '**/*.spec.ts',
      '**/*.module.ts',
      '**/node_modules/**',
      '**/dist/**',
    ],
  });

  const pairs = files
    .map(file => ({ file, specFile: file.replace(/\.ts$/, '.spec.ts') }))
    .filter(({ specFile }) => fs.existsSync(specFile));

  console.log(`Found ${files.length} TypeScript files, ${pairs.length} have matching spec files\n`);

  if (pairs.length === 0) {
    console.log('No spec files found. Create .spec.ts files alongside your source files, then run again.');
    return { passed: 0, failed: 0, failures: [] };
  }

  let passed = 0;
  let failed = 0;
  const failures = [];

  const tasks = pairs.map(({ file, specFile }) => async () => {
    try {
      await generateTestsForFile(file, specFile);
      passed++;
    } catch (error) {
      failed++;
      const name = path.basename(file);
      failures.push({ file: name, error: error.message });
      console.error(`  [fail] ${name}: ${error.message}`);
    }
  });

  await runConcurrent(tasks, CONCURRENCY);

  console.log(`\nDone: ${passed} generated, ${failed} failed`);

  if (failures.length > 0) {
    console.log('\nFailed files:');
    failures.forEach(f => console.log(`  - ${f.file}: ${f.error}`));
  }

  return { passed, failed, failures };
}

// Support direct invocation: node bulk-generate.js <path>
const __filename = fileURLToPath(import.meta.url);
const isMain = (() => {
  if (!process.argv[1]) return false;
  const resolved = path.resolve(process.argv[1]);
  return process.platform === 'win32'
    ? resolved.toLowerCase() === __filename.toLowerCase()
    : resolved === __filename;
})();

if (isMain) {
  const projectPath = process.argv[2];
  if (!projectPath) {
    console.error('Usage: node bulk-generate.js <path-to-angular-src-app>');
    process.exit(1);
  }

  try {
    await bulkGenerate(path.resolve(projectPath));
  } catch (error) {
    console.error('Error:', error.message);
    process.exit(1);
  }
}
