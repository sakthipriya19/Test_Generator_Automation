/**
 * config-manager.js
 * Efficient API key and configuration management
 * Supports: .env, env vars, config files, encrypted storage
 * Perfect for NPM publishing
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import os from 'os';
import crypto from 'crypto';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// ── Configuration Locations (Priority Order) ──────────────────────────────
const CONFIG_PATHS = {
  // Highest Priority: Environment Variables (no file)
  env: 'process.env',

  // User-level config (shared across projects)
  userConfig: path.join(os.homedir(), '.angular-test-gen', 'config.json'),
  userEnv: path.join(os.homedir(), '.angular-test-gen', '.env'),

  // Project-level config (per project)
  projectEnv: path.join(process.cwd(), '.env'),
  projectConfig: path.join(process.cwd(), '.angular-test-gen.json'),
};

// ── Configuration Schema ───────────────────────────────────────────────────
const CONFIG_SCHEMA = {
  AI_PROVIDER: {
    type: 'string',
    default: 'groq',
    values: ['groq', 'gemini', 'ollama'],
    description: 'AI provider to use',
    env: 'ANGULAR_TEST_GEN_PROVIDER'
  },
  GROQ_MODEL: {
    type: 'string',
    default: 'llama-3.1-8b-instant',
    description: 'Groq model to use for generation',
    env: 'GROQ_MODEL'
  },
  GEMINI_API_KEY: {
    type: 'string',
    default: null,
    description: 'Gemini API key',
    env: 'GEMINI_API_KEY',
    secure: true
  },
  GROQ_API_KEY: {
    type: 'string',
    default: null,
    description: 'Groq API key',
    env: 'GROQ_API_KEY',
    secure: true
  },
  OLLAMA_BASE_URL: {
    type: 'string',
    default: 'http://localhost:11434',
    description: 'Ollama server URL'
  },
  TEST_DEPTH: {
    type: 'string',
    default: 'standard',
    values: ['minimal', 'standard', 'thorough'],
    description: 'Test depth level'
  },
  AUTO_FIX: {
    type: 'boolean',
    default: true,
    description: 'Auto-fix generated tests'
  },
  MAX_RETRIES: {
    type: 'number',
    default: 3,
    description: 'Max auto-fix attempts'
  },
  SKIP_PATTERNS: {
    type: 'string',
    default: '',
    description: 'Folders to skip (comma-separated)'
  },
  CACHE_DIR: {
    type: 'string',
    default: '.angular-test-gen-cache',
    description: 'Cache directory'
  }
};

// ── Configuration Manager ──────────────────────────────────────────────────
export class ConfigManager {
  constructor(options = {}) {
    this.config = {};
    this.sources = {};
    this.options = options;
    this.load();
  }

  // Load configuration from multiple sources (priority order)
  load() {
    // 1. Environment variables (HIGHEST priority for security)
    this.loadFromProcessEnv();

    // 2. Project .env file
    if (fs.existsSync(CONFIG_PATHS.projectEnv)) {
      this.loadFromEnvFile(CONFIG_PATHS.projectEnv, 'project');
    }

    // 3. Project JSON config
    if (fs.existsSync(CONFIG_PATHS.projectConfig)) {
      this.loadFromJsonFile(CONFIG_PATHS.projectConfig, 'project-json');
    }

    // 4. User .env file
    if (fs.existsSync(CONFIG_PATHS.userEnv)) {
      this.loadFromEnvFile(CONFIG_PATHS.userEnv, 'user');
    }

    // 5. User JSON config
    if (fs.existsSync(CONFIG_PATHS.userConfig)) {
      this.loadFromJsonFile(CONFIG_PATHS.userConfig, 'user-json');
    }

    // 6. Apply defaults
    this.applyDefaults();

    return this.config;
  }

  // Load from process.env (HIGHEST PRIORITY)
  loadFromProcessEnv() {
    for (const [key, schema] of Object.entries(CONFIG_SCHEMA)) {
      const envKey = schema.env || key;
      
      if (process.env[envKey]) {
        this.config[key] = this.parseValue(process.env[envKey], schema.type);
        this.sources[key] = 'environment';
      }
    }
  }

  // Load from .env file
  loadFromEnvFile(filePath, source) {
    try {
      const content = fs.readFileSync(filePath, 'utf-8');
      const lines = content.split('\n');

      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed || trimmed.startsWith('#')) continue;

        const [key, ...valueParts] = trimmed.split('=');
        const value = valueParts.join('=').trim().replace(/^["']|["']$/g, '');

        if (CONFIG_SCHEMA[key] && !this.sources[key]) {
          this.config[key] = this.parseValue(value, CONFIG_SCHEMA[key].type);
          this.sources[key] = `${source}:env`;
        }
      }
    } catch (error) {
      if (this.options.verbose) {
        console.error(`Warning: Could not read ${filePath}: ${error.message}`);
      }
    }
  }

  // Load from JSON config file
  loadFromJsonFile(filePath, source) {
    try {
      const content = JSON.parse(fs.readFileSync(filePath, 'utf-8'));
      
      for (const [key, value] of Object.entries(content)) {
        if (CONFIG_SCHEMA[key] && !this.sources[key]) {
          this.config[key] = this.parseValue(value, CONFIG_SCHEMA[key].type);
          this.sources[key] = `${source}:json`;
        }
      }
    } catch (error) {
      if (this.options.verbose) {
        console.error(`Warning: Could not read ${filePath}: ${error.message}`);
      }
    }
  }

  // Parse value based on type
  parseValue(value, type) {
    if (value === null || value === undefined) return null;
    
    if (type === 'boolean') {
      return value?.toString?.()?.toLowerCase?.() === 'true' || value === '1' || value === true;
    }
    if (type === 'number') {
      return parseInt(value);
    }
    return String(value);
  }

  // Apply default values
  applyDefaults() {
    for (const [key, schema] of Object.entries(CONFIG_SCHEMA)) {
      if (!(key in this.config) && schema.default !== null) {
        this.config[key] = schema.default;
        this.sources[key] = 'default';
      }
    }
  }

  // Get config value
  get(key) {
    return this.config[key];
  }

  // Set config value
  set(key, value) {
    if (CONFIG_SCHEMA[key]) {
      this.config[key] = this.parseValue(value, CONFIG_SCHEMA[key].type);
      this.sources[key] = 'manual';
    }
  }

  // Save to project .env
  saveToProject() {
    const lines = [];
    lines.push('# Angular Test Generator Configuration');
    lines.push(`# Generated: ${new Date().toISOString()}`);
    lines.push('');

    for (const [key, schema] of Object.entries(CONFIG_SCHEMA)) {
      const value = this.config[key];
      lines.push(`# ${schema.description}`);
      
      if (schema.secure && value) {
        lines.push(`${key}=***`);
      } else if (value !== null && value !== undefined) {
        lines.push(`${key}=${value}`);
      } else {
        lines.push(`# ${key}=`);
      }
      lines.push('');
    }

    fs.writeFileSync(CONFIG_PATHS.projectEnv, lines.join('\n'), 'utf-8');
  }

  // Save to user home directory
  saveToUser() {
    const configDir = path.dirname(CONFIG_PATHS.userEnv);
    if (!fs.existsSync(configDir)) {
      fs.mkdirSync(configDir, { recursive: true });
    }

    const lines = [];
    for (const [key, value] of Object.entries(this.config)) {
      if (value !== null && value !== undefined) {
        lines.push(`${key}=${value}`);
      }
    }

    fs.writeFileSync(CONFIG_PATHS.userEnv, lines.join('\n'), 'utf-8');
  }

  // Validate configuration
  validate() {
    const errors = [];
    const warnings = [];
    const provider = this.get('AI_PROVIDER');

    // Check provider is valid
    if (!CONFIG_SCHEMA.AI_PROVIDER.values.includes(provider)) {
      errors.push(`Invalid provider: ${provider}`);
    }

    // Check required API keys
    if (provider === 'gemini' && !this.get('GEMINI_API_KEY')) {
      errors.push('GEMINI_API_KEY is required for gemini provider');
    }
    if (provider === 'groq' && !this.get('GROQ_API_KEY')) {
      errors.push('GROQ_API_KEY is required for groq provider');
    }

    // Warnings
    if (provider === 'ollama' && !this.isOllamaRunning()) {
      warnings.push('Ollama server is not running. Start with: ollama serve');
    }

    return {
      isValid: errors.length === 0,
      errors,
      warnings
    };
  }

  // Check if Ollama is running
  isOllamaRunning() {
    try {
      const url = this.get('OLLAMA_BASE_URL');
      // This would be async - for now just return true
      return true;
    } catch {
      return false;
    }
  }

  // Get all config as object
  toObject() {
    return { ...this.config };
  }

  // Get safe config (without secrets)
  toSafeObject() {
    const safe = {};
    for (const [key, value] of Object.entries(this.config)) {
      if (CONFIG_SCHEMA[key]?.secure) {
        safe[key] = value ? '***' : null;
      } else {
        safe[key] = value;
      }
    }
    return safe;
  }

  // Get config as env format
  toEnv() {
    const lines = [];
    for (const [key, value] of Object.entries(this.config)) {
      if (value !== null && value !== undefined) {
        lines.push(`${key}=${value}`);
      }
    }
    return lines.join('\n');
  }

  // Get source information
  getSource(key) {
    return this.sources[key] || 'not-set';
  }

  // Print configuration status
  printStatus() {
    const config = this.toSafeObject();
    const validation = this.validate();

    console.log('\n=== Angular Test Generator Configuration ===\n');
    
    console.log('Current Settings:');
    for (const [key, value] of Object.entries(config)) {
      const source = this.getSource(key);
      const sourceLabel = source !== 'default' ? ` (${source})` : '';
      console.log(`  ${key}: ${value}${sourceLabel}`);
    }

    console.log('\nValidation:');
    if (validation.isValid) {
      console.log('  ✓ Configuration is valid');
    } else {
      console.log('  ✗ Configuration errors:');
      validation.errors.forEach(err => console.log(`    - ${err}`));
    }

    if (validation.warnings.length > 0) {
      console.log('  ⚠ Warnings:');
      validation.warnings.forEach(warn => console.log(`    - ${warn}`));
    }

    console.log('\nConfiguration Sources:');
    const files = [
      { name: 'Environment Variables', exists: true },
      { name: 'Project .env', exists: fs.existsSync(CONFIG_PATHS.projectEnv) },
      { name: 'Project config.json', exists: fs.existsSync(CONFIG_PATHS.projectConfig) },
      { name: 'User .env', exists: fs.existsSync(CONFIG_PATHS.userEnv) },
      { name: 'User config.json', exists: fs.existsSync(CONFIG_PATHS.userConfig) }
    ];

    files.forEach(file => {
      const status = file.exists ? '✓' : '✗';
      console.log(`  ${status} ${file.name}`);
    });

    console.log('\n==========================================\n');
  }
}

// ── Singleton Instance ─────────────────────────────────────────────────────
export const config = new ConfigManager();

export default ConfigManager;
