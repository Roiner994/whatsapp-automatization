#!/usr/bin/env node
/**
 * ============================================================
 *  WhatsApp Automatization — One-Command Setup Script
 * ============================================================
 *
 * This script reads your .env, creates credentials in n8n,
 * injects dynamic IDs into the workflow template, pushes
 * the workflow, and activates it.
 *
 * Usage:
 *   node setup.js
 *
 * Prerequisites:
 *   - Docker services must be running (docker-compose up -d)
 *   - .env file must be configured with all values
 *   - n8n must be accessible and have an API key generated
 * ============================================================
 */

const fs = require('fs');
const path = require('path');

// ─── Load .env ──────────────────────────────────────────────
function loadEnv() {
  const envPath = path.join(__dirname, '.env');
  if (!fs.existsSync(envPath)) {
    console.error('❌  .env file not found. Copy .env.example to .env and fill in your values.');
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

// ─── Validate required vars ────────────────────────────────
const REQUIRED_VARS = [
  'N8N_API_URL', 'N8N_API_KEY',
  'WHATSAPP_PHONE_NUMBER_ID', 'WHATSAPP_PERMANENT_TOKEN',
  'WHATSAPP_BUSINESS_ACCOUNT_ID', 'WHATSAPP_VERIFY_TOKEN',
  'GEMINI_API_KEY',
  'GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET',
  'GOOGLE_DOCS_KNOWLEDGE_BASE_ID', 'GOOGLE_SHEETS_LOG_ID', 'GOOGLE_SHEETS_USER_DB_ID', 'GOOGLE_SHEETS_PAYMENTS_ID'
];

const missing = REQUIRED_VARS.filter(v => !process.env[v] || process.env[v].startsWith('your_'));
if (missing.length > 0) {
  console.error('❌  Missing or placeholder values in .env:');
  missing.forEach(v => console.error(`   - ${v}`));
  process.exit(1);
}

const BASE_URL = 'http://localhost:5678'; // Use local port for setup instead of ngrok URL to avoid agent blocking
const PUBLIC_URL = process.env.N8N_API_URL.replace(/\/+$/, '');
const API_KEY = process.env.N8N_API_KEY;

// ─── HTTP helper ────────────────────────────────────────────
async function n8nApi(method, endpoint, body = null) {
  const url = `${BASE_URL}/api/v1${endpoint}`;
  const opts = {
    method,
    headers: {
      'X-N8N-API-KEY': API_KEY,
      'Content-Type': 'application/json',
    },
  };
  if (body) opts.body = JSON.stringify(body);

  const res = await fetch(url, opts);
  const text = await res.text();
  let data;
  try { data = JSON.parse(text); } catch { data = text; }

  if (!res.ok) {
    throw new Error(`n8n API ${method} ${endpoint} failed (${res.status}): ${typeof data === 'string' ? data : JSON.stringify(data)}`);
  }
  return data;
}

// ─── Step 1: Create Credentials ─────────────────────────────
async function createCredential(name, type, data) {
  console.log(`   Creating credential: ${name} (${type})...`);
  try {
    const result = await n8nApi('POST', '/credentials', { name, type, data });
    console.log(`   ✅ Created "${name}" → id: ${result.id}`);
    return result.id;
  } catch (err) {
    // If credential already exists, try to find it
    if (err.message.includes('409') || err.message.includes('already exists') || err.message.includes('unique')) {
      console.log(`   ⚠️  Credential "${name}" may already exist. Searching...`);
      const all = await n8nApi('GET', '/credentials');
      const existing = all.data.find(c => c.name === name && c.type === type);
      if (existing) {
        console.log(`   ✅ Found existing "${name}" → id: ${existing.id}`);
        return existing.id;
      }
    }
    throw err;
  }
}

async function setupCredentials() {
  console.log('\n🔑 Step 1: Setting up n8n credentials...\n');

  const ids = {};

  const credsToCreate = [
    {
      label: 'Google Gemini (PaLM)',
      name: 'Google Gemini(PaLM) Api account',
      type: 'googlePalmApi',
      data: { apiKey: process.env.GEMINI_API_KEY, host: '' } // Added host placeholder
    },
    {
      label: 'WhatsApp Account',
      name: 'WhatsApp account',
      type: 'whatsAppApi',
      data: { accessToken: process.env.WHATSAPP_PERMANENT_TOKEN }
    },
    {
      label: 'WhatsApp Trigger',
      name: 'WhatsApp OAuth account',
      type: 'whatsAppTriggerApi',
      data: {
        clientId: process.env.WHATSAPP_BUSINESS_ACCOUNT_ID,
        clientSecret: process.env.WHATSAPP_PERMANENT_TOKEN,
        accessToken: process.env.WHATSAPP_PERMANENT_TOKEN,
        verifyToken: process.env.WHATSAPP_VERIFY_TOKEN,
      }
    },
    {
      label: 'WhatsApp Header Auth',
      name: 'WhatsApp Token',
      type: 'httpHeaderAuth',
      data: { name: 'Authorization', value: `Bearer ${process.env.WHATSAPP_PERMANENT_TOKEN}` }
    },
    {
      label: 'Google Sheets OAuth2',
      name: 'Google Sheets account',
      type: 'googleSheetsOAuth2Api',
      data: {
        clientId: process.env.GOOGLE_CLIENT_ID,
        clientSecret: process.env.GOOGLE_CLIENT_SECRET,
        grantType: 'authorizationCode',
      }
    },
    {
      label: 'Google Docs OAuth2',
      name: 'Google Docs account',
      type: 'googleDocsOAuth2Api',
      data: {
        clientId: process.env.GOOGLE_CLIENT_ID,
        clientSecret: process.env.GOOGLE_CLIENT_SECRET,
        grantType: 'authorizationCode',
      }
    },
    {
      label: 'Gmail OAuth2',
      name: 'Gmail account',
      type: 'gmailOAuth2',
      data: {
        clientId: process.env.GOOGLE_CLIENT_ID,
        clientSecret: process.env.GOOGLE_CLIENT_SECRET,
        grantType: 'authorizationCode',
      }
    }
  ];

  for (const cred of credsToCreate) {
    try {
      const id = await createCredential(cred.name, cred.type, cred.data);
      if (id) {
        // Map common names for the building phase
        if (cred.type === 'googlePalmApi') ids.geminiApi = id;
        if (cred.type === 'whatsAppApi') ids.whatsAppApi = id;
        if (cred.type === 'whatsAppTriggerApi') ids.whatsAppTriggerApi = id;
        if (cred.type === 'httpHeaderAuth') ids.httpHeaderAuth = id;
        if (cred.type === 'googleSheetsOAuth2Api') ids.googleSheetsOAuth2 = id;
        if (cred.type === 'googleDocsOAuth2Api') ids.googleDocsOAuth2 = id;
        if (cred.type === 'gmailOAuth2') ids.gmailOAuth2 = id;
      }
    } catch (err) {
      console.log(`   ❌ Failed to create "${cred.label}": ${err.message.substring(0, 100)}...`);
      console.log(`      You may need to create this one manually in the n8n UI.`);
    }
  }

  return ids;
}

// ─── Step 2: Inject IDs into workflow template ──────────────
function buildWorkflow(credIds) {
  console.log('\n📝 Step 2: Building workflow from template...\n');

  const templatePath = path.join(__dirname, 'workflow.template.json');
  if (!fs.existsSync(templatePath)) {
    console.error('❌  workflow.template.json not found.');
    process.exit(1);
  }

  let wfStr = fs.readFileSync(templatePath, 'utf8');

  // Replace all placeholder tokens
  const replacements = {
    // Credential IDs
    '__CRED_GEMINI_API__': credIds.geminiApi,
    '__CRED_WHATSAPP_API__': credIds.whatsAppApi,
    '__CRED_WHATSAPP_TRIGGER__': credIds.whatsAppTriggerApi,
    '__CRED_HTTP_HEADER_AUTH__': credIds.httpHeaderAuth,
    '__CRED_GOOGLE_SHEETS__': credIds.googleSheetsOAuth2,
    '__CRED_GOOGLE_DOCS__': credIds.googleDocsOAuth2,
    '__CRED_GMAIL__': credIds.gmailOAuth2,
    // Config values
    '__WHATSAPP_PHONE_NUMBER_ID__': process.env.WHATSAPP_PHONE_NUMBER_ID,
    '__GOOGLE_DOCS_KNOWLEDGE_BASE_ID__': process.env.GOOGLE_DOCS_KNOWLEDGE_BASE_ID,
    '__GOOGLE_SHEETS_LOG_ID__': process.env.GOOGLE_SHEETS_LOG_ID,
    '__GOOGLE_SHEETS_USER_DB_ID__': process.env.GOOGLE_SHEETS_USER_DB_ID,
    '__GOOGLE_SHEETS_PAYMENTS_ID__': process.env.GOOGLE_SHEETS_PAYMENTS_ID,
  };

  for (const [placeholder, value] of Object.entries(replacements)) {
    const regex = new RegExp(placeholder.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g');
    const count = (wfStr.match(regex) || []).length;
    if (count > 0) {
      wfStr = wfStr.replace(regex, value);
      console.log(`   Replaced ${placeholder} (${count} occurrences)`);
    } else {
      console.log(`   ⚠️  Placeholder ${placeholder} not found in template`);
    }
  }

  // Save the hydrated workflow locally
  const outPath = path.join(__dirname, 'workflow.json');
  fs.writeFileSync(outPath, wfStr);
  console.log('   Saved hydrated workflow to workflow.json');

  return JSON.parse(wfStr);
}

// ─── Step 3: Push workflow to n8n ───────────────────────────
async function pushWorkflow(wf) {
  console.log('\n🚀 Step 3: Pushing workflow to n8n...\n');

  // Clean read-only fields
  const cleaned = { ...wf };
  delete cleaned.id;
  delete cleaned.updatedAt;
  delete cleaned.createdAt;
  delete cleaned.tags;
  delete cleaned.versionId;
  delete cleaned.shared;
  delete cleaned.activeVersion;
  delete cleaned.versionCounter;
  delete cleaned.triggerCount;
  delete cleaned.active;

  // Check if the workflow already exists
  const workflowId = process.env.N8N_WORKFLOW_ID;

  if (workflowId && workflowId !== 'your_workflow_id_here') {
    // Update existing workflow
    console.log(`   Updating existing workflow ${workflowId}...`);
    try {
      const result = await n8nApi('PUT', `/workflows/${workflowId}`, cleaned);
      console.log(`   ✅ Updated workflow: ${result.name} (id: ${result.id})`);
      return result.id;
    } catch (err) {
      console.log(`   ⚠️  Update failed, creating new workflow instead...`);
    }
  }

  // Create new workflow
  console.log('   Creating new workflow...');
  const result = await n8nApi('POST', '/workflows', cleaned);
  console.log(`   ✅ Created workflow: ${result.name} (id: ${result.id})`);
  console.log(`\n   📌 IMPORTANT: Add this to your .env file:`);
  console.log(`   N8N_WORKFLOW_ID=${result.id}\n`);
  return result.id;
}

// ─── Step 4: Activate workflow ──────────────────────────────
async function activateWorkflow(id) {
  console.log('⚡ Step 4: Activating workflow...\n');
  try {
    await n8nApi('PATCH', `/workflows/${id}`, { active: true });
    console.log('   ✅ Workflow activated!\n');
  } catch (err) {
    console.log('   ⚠️  Could not auto-activate. You may need to:');
    console.log('      1. Open n8n UI in your browser');
    console.log('      2. Complete Google OAuth2 authorization for Sheets/Docs/Gmail');
    console.log('      3. Then toggle the workflow active manually\n');
  }
}

// ─── Main ───────────────────────────────────────────────────
async function main() {
  console.log('╔══════════════════════════════════════════════════╗');
  console.log('║   WhatsApp Automatization — Automated Setup     ║');
  console.log('╚══════════════════════════════════════════════════╝');

  // Verify n8n is reachable
  console.log('\n🔍 Checking n8n connectivity...');
  try {
    await fetch(`${BASE_URL}/healthz`);
    console.log('   ✅ n8n is reachable\n');
  } catch {
    console.error('   ❌ Cannot reach n8n at', BASE_URL);
    console.error('   Make sure Docker services are running: docker-compose up -d');
    process.exit(1);
  }

  const credIds = await setupCredentials();
  const wf = buildWorkflow(credIds);
  const wfId = await pushWorkflow(wf);
  await activateWorkflow(wfId);

  console.log('══════════════════════════════════════════════════');
  console.log('🎉  Setup complete!');
  console.log('══════════════════════════════════════════════════');
  console.log('');
  console.log('Next steps:');
  console.log('  1. Open n8n: ' + PUBLIC_URL);
  console.log('  2. Go to Credentials → Google Sheets/Docs/Gmail accounts');
  console.log('     Click "Sign in with Google" to complete OAuth2 authorization');
  console.log('  3. Configure WhatsApp webhook in Meta Developer Portal:');
  console.log(`     Callback URL: ${PUBLIC_URL}/webhook/whatsapp`);
  console.log(`     Verify Token: ${process.env.WHATSAPP_VERIFY_TOKEN}`);
  console.log('  4. Activate the workflow if it wasn\'t auto-activated');
  console.log('');
}

main().catch(err => {
  console.error('\n❌ Setup failed:', err.message);
  process.exit(1);
});
