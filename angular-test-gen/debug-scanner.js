#!/usr/bin/env node

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

// ── Skip lists ────────────────────────────────────────────────────────────────

const DEFAULT_SKIP_DIRS = [
  'node_modules', 'dist', '.git', 'environments', 'assets',
  'build', 'coverage', '.angular', '.next',
];

const DEFAULT_SKIP_SUFFIXES = [
  '.spec.ts', '.module.ts', '.routing.ts', '-routing.module.ts',
  'polyfills.ts', 'test.ts',
];

const SKIP_EXACT_FILENAMES = [
  'main.ts', 'main.server.ts', 'server.ts', 'app.ts', 'index.ts', 'public-api.ts',
];

const SKIP_FILENAME_PATTERNS = [
  /\.config\.ts$/, /\.config\.server\.ts$/, /\.routes\.ts$/, /\.routes\.server\.ts$/,
  /\.model\.ts$/, /\.interface\.ts$/, /\.type\.ts$/, /\.types\.ts$/,
  /\.const\.ts$/, /\.constants\.ts$/, /\.enum\.ts$/, /\.enums\.ts$/,
];

function shouldSkipFilename(name) {
  const lower = name.toLowerCase();
  if (SKIP_EXACT_FILENAMES.includes(lower)) return 'exact-filename-match';
  if (SKIP_FILENAME_PATTERNS.some(rx => rx.test(lower))) return 'filename-pattern-match';
  if (DEFAULT_SKIP_SUFFIXES.some(s => lower.endsWith(s))) return 'suffix-match';
  return null;
}

// ── Type detection ────────────────────────────────────────────────────────────

const STANDARD_PATTERNS = [
  { rx: /\.component\.ts$/,   type: 'component'    },
  { rx: /\.service\.ts$/,     type: 'service'      },
  { rx: /\.pipe\.ts$/,        type: 'pipe'         },
  { rx: /\.directive\.ts$/,   type: 'directive'    },
  { rx: /\.guard\.ts$/,       type: 'guard'        },
  { rx: /\.resolver\.ts$/,    type: 'resolver'     },
  { rx: /\.interceptor\.ts$/, type: 'interceptor'  },
];

const CONTENT_PATTERNS = [
  { rx: /@Component\s*\(/,                          type: 'component'    },
  { rx: /@Injectable\s*\(\s*\{?\s*providedIn/,      type: 'service'      },
  { rx: /@Injectable\s*\(/,                         type: 'service'      },
  { rx: /@Pipe\s*\(/,                               type: 'pipe'         },
  { rx: /@Directive\s*\(/,                          type: 'directive'    },
  { rx: /implements CanActivate/,                   type: 'guard'        },
  { rx: /implements CanDeactivate/,                 type: 'guard'        },
  { rx: /implements Resolve/,                       type: 'resolver'     },
  { rx: /implements HttpInterceptor/,               type: 'interceptor'  },
];

function detectTypeByName(filename) {
  for (const { rx, type } of STANDARD_PATTERNS) {
    if (rx.test(filename.toLowerCase())) return type;
  }
  return null;
}

function detectTypeByContent(content) {
  for (const { rx, type } of CONTENT_PATTERNS) {
    if (rx.test(content)) return type;
  }
  return null;
}

// ── Core scan ─────────────────────────────────────────────────────────────────

export function debugScan(folderPath) {
  const resolvedFolder = path.resolve(folderPath || process.cwd());

  console.log('\n' + '='.repeat(70));
  console.log('  ANGULAR FILES DEBUG SCANNER');
  console.log('='.repeat(70));
  console.log('');
  console.log(`  Scanning: ${resolvedFolder}\n`);

  if (!fs.existsSync(resolvedFolder)) {
    console.error(`  ERROR: Folder not found: ${resolvedFolder}\n`);
    process.exit(1);
  }

  let tsFilesFound = 0;
  let tsFilesScanned = 0;
  const validAngularFiles = [];
  const skippedFiles = [];
  const noDecoratorFiles = [];

  function walk(current, depth = 0) {
    let entries;
    try {
      entries = fs.readdirSync(current, { withFileTypes: true });
    } catch {
      console.log(`${'  '.repeat(depth)}[WARN] Cannot read: ${current}`);
      return;
    }

    for (const entry of entries) {
      const fullPath = path.join(current, entry.name);
      const indent = '  '.repeat(depth);

      if (entry.isDirectory()) {
        const skip = DEFAULT_SKIP_DIRS.some(s => entry.name.toLowerCase() === s.toLowerCase());
        if (skip) {
          console.log(`${indent}SKIP (blacklisted dir) -> ${entry.name}`);
        } else {
          console.log(`${indent}SCAN -> ${entry.name}`);
          walk(fullPath, depth + 1);
        }
        continue;
      }

      if (!entry.name.endsWith('.ts')) continue;
      tsFilesFound++;

      const blacklistReason = shouldSkipFilename(entry.name);
      if (blacklistReason) {
        console.log(`${indent}SKIP (${blacklistReason}) -> ${entry.name}`);
        skippedFiles.push({ name: entry.name, reason: blacklistReason });
        continue;
      }

      tsFilesScanned++;
      let detectedType = detectTypeByName(entry.name);

      if (!detectedType) {
        let content = '';
        try { content = fs.readFileSync(fullPath, 'utf-8'); } catch { continue; }
        detectedType = detectTypeByContent(content);

        if (!detectedType) {
          console.log(`${indent}NO DECORATOR -> ${entry.name}`);
          noDecoratorFiles.push(entry.name);
          continue;
        }
        console.log(`${indent}FOUND (by content) [${detectedType}] -> ${entry.name}`);
      } else {
        console.log(`${indent}FOUND (by name) [${detectedType}] -> ${entry.name}`);
      }

      validAngularFiles.push({ name: entry.name, type: detectedType, path: fullPath });
    }
  }

  console.log('SCANNING DIRECTORY STRUCTURE:\n');
  walk(resolvedFolder);

  console.log('\n' + '='.repeat(70));
  console.log('  SCAN RESULTS');
  console.log('='.repeat(70) + '\n');

  console.log('Statistics:');
  console.log(`  Total .ts files found:    ${tsFilesFound}`);
  console.log(`  .ts files checked:        ${tsFilesScanned}`);
  console.log(`  Valid Angular files:      ${validAngularFiles.length}`);
  console.log(`  Skipped (blacklist):      ${skippedFiles.length}`);
  console.log(`  No decorator/pattern:     ${noDecoratorFiles.length}\n`);

  if (validAngularFiles.length > 0) {
    console.log('FOUND ANGULAR FILES:');
    validAngularFiles.forEach(f => console.log(`  [${f.type}] ${f.name}`));
  } else {
    console.log('NO ANGULAR FILES FOUND\n');
    console.log('POSSIBLE REASONS:\n');

    if (tsFilesFound === 0) {
      console.log('1. NO .TS FILES AT ALL');
      console.log('   Solution: Check if you have TypeScript files in this folder');
    }
    if (noDecoratorFiles.length > 0) {
      console.log('\n2. .TS FILES WITHOUT DECORATORS');
      console.log('   Files:');
      noDecoratorFiles.slice(0, 5).forEach(f => console.log(`     - ${f}`));
      console.log('   Solution: Add @Component, @Injectable, @Pipe, etc. decorators');
    }
    if (skippedFiles.length > 0) {
      console.log('\n3. FILES SKIPPED (Blacklisted)');
      skippedFiles.slice(0, 5).forEach(f => console.log(`     - ${f.name} (${f.reason})`));
    }
  }

  console.log('\nTROUBLESHOOTING:\n');
  console.log('  1. Use standard Angular naming:');
  console.log('     user.component.ts / user.service.ts / user.pipe.ts');
  console.log('  2. Ensure decorators are present:');
  console.log('     @Component(), @Injectable(), @Pipe(), @Directive()');
  console.log('  3. Auto-skipped files: *.spec.ts, *.module.ts, *.model.ts\n');
  console.log('='.repeat(70) + '\n');

  return { validAngularFiles, skippedFiles, noDecoratorFiles };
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
  debugScan(process.argv[2]);
}
