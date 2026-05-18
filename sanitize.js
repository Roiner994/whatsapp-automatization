#!/usr/bin/env node
/**
 * ============================================================
 *  WhatsApp Automatization — Workflow Sanitizer Utility
 * ============================================================
 *
 * This script automates the removal of all personal secrets,
 * credentials, and custom document/sheet IDs from an exported 
 * n8n workflow JSON, turning it into a clean, safe template.
 *
 * Usage:
 *   node sanitize.js <path_to_input_json> [path_to_output_json]
 *
 * Example:
 *   node sanitize.js /Users/roinerhernandez/Downloads/whatsapp-bot.json /Users/roinerhernandez/Downloads/whatsapp-bot-clean.json
 * ============================================================
 */

const fs = require('fs');
const path = require('path');

// ─── Load .env to know what secrets to clean ─────────────────
function loadEnv() {
  const envPath = path.join(__dirname, '.env');
  if (!fs.existsSync(envPath)) {
    console.error('❌  .env file not found. Make sure you run this script in the project directory where .env exists.');
    process.exit(1);
  }
  const lines = fs.readFileSync(envPath, 'utf8').split('\n');
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eqIdx = trimmed.indexOf('=');
    if (eqIdx === -1) continue;
    const key = trimmed.slice(0, eqIdx).trim();
    const value = trimmed.slice(eqIdx + 1).trim();
    process.env[key] = value;
  }
}

loadEnv();

// ─── Parse arguments ──────────────────────────────────────────
const args = process.argv.slice(2);
if (args.length === 0) {
  console.log('\n🔧 WhatsApp Automatization Bot Sanitizer');
  console.log('Usage:');
  console.log('  node sanitize.js <path_to_input_json> [path_to_output_json]\n');
  process.exit(1);
}

const inputPath = path.resolve(args[0]);
const outputPath = args[1] ? path.resolve(args[1]) : inputPath.replace('.json', '-clean.json');

if (!fs.existsSync(inputPath)) {
  console.error(`❌  Input file not found at: ${inputPath}`);
  process.exit(1);
}

console.log(`\n🧹 Starting sanitization of: ${inputPath}`);

// ─── Step 1: Parse JSON and sanitize internal credentials ─────
let workflow;
try {
  const rawData = fs.readFileSync(inputPath, 'utf8');
  workflow = JSON.parse(rawData);
} catch (err) {
  console.error('❌  Failed to parse JSON file:', err.message);
  process.exit(1);
}

// Map n8n credential type keys to standard placeholders
const CREDENTIAL_MAPPING = {
  'googlePalmApi': '__CRED_GEMINI_API__',
  'whatsAppApi': '__CRED_WHATSAPP_API__',
  'whatsAppTriggerApi': '__CRED_WHATSAPP_TRIGGER__',
  'httpHeaderAuth': '__CRED_HTTP_HEADER_AUTH__',
  'googleSheetsOAuth2Api': '__CRED_GOOGLE_SHEETS__',
  'googleDocsOAuth2Api': '__CRED_GOOGLE_DOCS__',
  'gmailOAuth2': '__CRED_GMAIL__',
};

let credentialsCleanedCount = 0;

if (workflow.nodes && Array.isArray(workflow.nodes)) {
  for (const node of workflow.nodes) {
    if (node.credentials) {
      for (const credType of Object.keys(node.credentials)) {
        if (CREDENTIAL_MAPPING[credType]) {
          const oldId = node.credentials[credType].id;
          node.credentials[credType].id = CREDENTIAL_MAPPING[credType];
          credentialsCleanedCount++;
          console.log(`   🔒 Sanitized credential in node [${node.name}]: ${credType} (${oldId} ➔ ${CREDENTIAL_MAPPING[credType]})`);
        }
      }
    }
  }
}

// Convert back to string for text-based secret replacement
let wfStr = JSON.stringify(workflow, null, 2);

// ─── Step 2: Replace environment specific secret IDs ─────────
const secretReplacements = [
  { key: 'WHATSAPP_PHONE_NUMBER_ID', placeholder: '__WHATSAPP_PHONE_NUMBER_ID__' },
  { key: 'GOOGLE_DOCS_KNOWLEDGE_BASE_ID', placeholder: '__GOOGLE_DOCS_KNOWLEDGE_BASE_ID__' },
  { key: 'GOOGLE_SHEETS_LOG_ID', placeholder: '__GOOGLE_SHEETS_LOG_ID__' },
  { key: 'GOOGLE_SHEETS_USER_DB_ID', placeholder: '__GOOGLE_SHEETS_USER_DB_ID__' },
  { key: 'GOOGLE_SHEETS_PAYMENTS_ID', placeholder: '__GOOGLE_SHEETS_PAYMENTS_ID__' }
];

let replacedSecretsCount = 0;

for (const secret of secretReplacements) {
  const actualValue = process.env[secret.key];
  if (actualValue && actualValue.trim() && !actualValue.startsWith('your_')) {
    const escapedValue = actualValue.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(escapedValue, 'g');
    const matches = wfStr.match(regex);
    const count = matches ? matches.length : 0;
    
    if (count > 0) {
      wfStr = wfStr.replace(regex, secret.placeholder);
      replacedSecretsCount += count;
      console.log(`   🛡️  Sanitized secret [${secret.key}]: Replaced ${count} occurrences with ${secret.placeholder}`);
    }
  }
}

// ─── Step 3: Clean n8n read-only fields ───────────────────────
// Removing system metadata helps the template load cleanly on another system
try {
  const finalObj = JSON.parse(wfStr);
  delete finalObj.id;
  delete finalObj.updatedAt;
  delete finalObj.createdAt;
  delete finalObj.tags;
  delete finalObj.versionId;
  delete finalObj.shared;
  delete finalObj.activeVersion;
  delete finalObj.versionCounter;
  delete finalObj.triggerCount;
  delete finalObj.active; // Do not distribute as pre-activated
  
  wfStr = JSON.stringify(finalObj, null, 2);
} catch (err) {
  console.warn('   ⚠️  Could not clean read-only metadata fields:', err.message);
}

// ─── Save sanitized output ────────────────────────────────────
try {
  fs.writeFileSync(outputPath, wfStr, 'utf8');
  console.log(`\n✨ Sanitization Complete!`);
  console.log(`   ➔ Cleaned credentials: ${credentialsCleanedCount}`);
  console.log(`   ➔ Replaced secret IDs: ${replacedSecretsCount}`);
  console.log(`   ➔ Saved clean template to: ${outputPath}\n`);
} catch (err) {
  console.error(`❌  Failed to write sanitized file to ${outputPath}:`, err.message);
  process.exit(1);
}
