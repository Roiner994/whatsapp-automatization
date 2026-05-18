require('dotenv').config();
const fs = require('fs');
const path = require('path');

// ─── Manual Env Loader (if dotenv fails) ────────
function loadEnv() {
  const envPath = path.join(__dirname, '.env');
  if (!fs.existsSync(envPath)) {
    console.error('❌  .env file not found.');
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
if (!process.env.N8N_API_KEY) loadEnv();

const BASE_URL = 'http://localhost:5678';
const API_KEY = process.env.N8N_API_KEY;
const WORKFLOW_ID = process.env.N8N_WORKFLOW_ID;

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

async function deploy() {
  console.log('🚀 Deploying workflow.json to n8n...');
  
  const wfPath = path.join(__dirname, 'workflow.json');
  if (!fs.existsSync(wfPath)) {
    console.error('❌  workflow.json not found. Run patch_payment_flow.js first.');
    process.exit(1);
  }

  const wf = JSON.parse(fs.readFileSync(wfPath, 'utf8'));

  // Strictly keep only the fields allowed by n8n API for updates
  const allowedFields = ['name', 'nodes', 'connections', 'settings'];
  const cleaned = {};
  allowedFields.forEach(f => {
    if (wf[f] !== undefined) cleaned[f] = wf[f];
  });

  console.log(`   Updating existing workflow ${WORKFLOW_ID}...`);
  try {
    const result = await n8nApi('PUT', `/workflows/${WORKFLOW_ID}`, cleaned);
    console.log(`   ✅ Successfully deployed & activated: ${result.name} (id: ${result.id})`);
  } catch (err) {
    console.error(`   ❌ Deployment failed: ${err.message}`);
    process.exit(1);
  }
}

deploy();
