#!/usr/bin/env node

import path from 'path';

const args = process.argv.slice(2);

function printHelp() {
  console.log(`
angular-test-gen — AI-powered Angular test generator (Jasmine/Karma)

Usage:
  angular-test-gen <src/app>                       Bulk generate tests for entire project
  angular-test-gen <file.ts> <file.spec.ts>         Generate tests for a single file
  angular-test-gen scan <src/app>                   Debug-scan and list Angular files
  angular-test-gen --help                           Show this help

Examples:
  angular-test-gen ./src/app
  angular-test-gen src/app/user/user.component.ts src/app/user/user.component.spec.ts
  angular-test-gen scan ./src/app

Configuration:
  Set GROQ_API_KEY in your project .env file or environment variables.
  Optionally set GROQ_MODEL (default: llama-3.1-8b-instant).

  Supported models:
    llama-3.1-8b-instant  (fast, free tier)
    llama-3.3-70b-versatile  (higher quality)
    qwen-qwq-32b  (reasoning model)

  Get a free Groq API key at: https://console.groq.com
`);
}

if (args.length === 0 || args[0] === '--help' || args[0] === '-h') {
  printHelp();
  process.exit(0);
}

// scan mode: angular-test-gen scan <folder>
if (args[0] === 'scan') {
  const folder = args[1];
  if (!folder) {
    console.error('Error: folder path required.\nUsage: angular-test-gen scan <folder>');
    process.exit(1);
  }
  const { debugScan } = await import('../debug-scanner.js');
  debugScan(path.resolve(folder));
  process.exit(0);
}

// single-file mode: angular-test-gen <file.ts> <file.spec.ts>
if (args.length === 2 && !args[0].startsWith('-')) {
  const { generateTestsForFile } = await import('../analyze-and-generate-tests.js');
  try {
    await generateTestsForFile(path.resolve(args[0]), path.resolve(args[1]));
  } catch (error) {
    console.error('Generation failed:', error.message);
    process.exit(1);
  }
  process.exit(0);
}

// bulk mode: angular-test-gen <src/app>
if (args.length === 1 && !args[0].startsWith('-')) {
  const { bulkGenerate } = await import('../bulk-generate.js');
  try {
    await bulkGenerate(path.resolve(args[0]));
  } catch (error) {
    console.error('Error:', error.message);
    process.exit(1);
  }
  process.exit(0);
}

printHelp();
process.exit(1);
