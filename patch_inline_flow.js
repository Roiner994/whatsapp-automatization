const fs = require('fs');

const file = 'workflow.json';
let wf = JSON.parse(fs.readFileSync(file, 'utf8'));

// Generate IDs for new nodes
const intentClassifierId = "intent-classifier-id";
const intentModelId = "intent-model-id";
const switchNodeId = "switch-node-id";
const sheetsLookupId = "sheets-lookup-id";
const ifFoundId = "if-found-id";
const gmailSearchId = "gmail-search-id";
const extractCodeId = "extract-code-id";
const extractModelId = "extract-model-id";
const sendCodeReplyId = "send-code-reply-id";
const sendErrorNoUserId = "send-error-no-user-id";
const sendErrorNoCodeId = "send-error-no-code-id";
const parseIntentId = "parse-intent-id";
const ifEmailFoundId = "if-email-found-id";
const switchFoundCodeId = "switch-found-code-id";
const filterRowsId = "filter-rows-id";
const extractMsgIdNodeId = "extract-msg-id-id";
const getFullEmailId = "get-full-email-id";
const decodeBodyId = "decode-body-id";


// Clean any previous injected nodes
const newIds = [
  intentClassifierId, intentModelId, switchNodeId, sheetsLookupId, ifFoundId,
  gmailSearchId, extractCodeId, extractModelId, sendCodeReplyId, sendErrorNoUserId,
  sendErrorNoCodeId, parseIntentId, ifEmailFoundId, switchFoundCodeId, filterRowsId,
  extractMsgIdNodeId, getFullEmailId, decodeBodyId,
  "decode-email-id", "fetch-email-body-id" // clean up old nodes
];
wf.nodes = wf.nodes.filter(n => !newIds.includes(n.id));

// Prepare Prompt Node — make sure it outputs userId
const preparePrompt = wf.nodes.find(n => n.name === 'Prepare Prompt');
if (!preparePrompt.parameters.jsCode.includes('userId: userId')) {
    preparePrompt.parameters.jsCode = preparePrompt.parameters.jsCode.replace('sessionId: sessionId', 'sessionId: sessionId,\n  userId: userId');
}

// ─── 1. Intent Classifier (Basic LLM Chain) ───
const intentClassifier = {
  "parameters": {
    "promptType": "define",
    "text": "=Analiza el siguiente mensaje del usuario para determinar si está pidiendo un código de verificación, acceso o recuperación de cuenta (ej. Netflix, Disney, Google, Max, etc).\n\nMensaje: {{ $json.userQuestion }}\n\nResponde estrictamente en el siguiente formato JSON, sin markdown ni comillas escapadas:\n{\n  \"isCodeRequest\": true o false,\n  \"serviceName\": \"nombre_del_servicio_en_minusculas_o_null\"\n}",
    "hasOutputParser": false
  },
  "id": intentClassifierId,
  "name": "Intent Classifier",
  "type": "@n8n/n8n-nodes-langchain.chainLlm",
  "position": [ 1600, 400 ],
  "typeVersion": 1.4
};

const intentModel = {
  "parameters": { "modelName": "models/gemini-3.1-flash-lite-preview", "options": {} },
  "id": intentModelId,
  "name": "Intent Model",
  "type": "@n8n/n8n-nodes-langchain.lmChatGoogleGemini",
  "position": [ 1600, 550 ],
  "typeVersion": 1,
  "credentials": { "googlePalmApi": { "id": "ek98O1GsfkUrLnLg", "name": "Google Gemini(PaLM) Api account" } }
};

// ─── 1.1 Parse Intent Output ───
const parseIntentCode = [
  'let data;',
  'try {',
  '  let text = $json.text || $json.output || "";',
  '  text = text.replace(/```json/g, "").replace(/```/g, "").trim();',
  '  data = JSON.parse(text);',
  '} catch (e) {',
  '  data = { isCodeRequest: false, serviceName: null };',
  '}',
  'return {',
  '  ...$node["Prepare Prompt"].json,',
  '  isCodeRequest: data.isCodeRequest,',
  '  serviceName: data.serviceName',
  '};'
].join('\n');

const parseIntent = {
  "parameters": { "jsCode": parseIntentCode },
  "id": parseIntentId,
  "name": "Parse Intent",
  "type": "n8n-nodes-base.code",
  "position": [ 1800, 400 ],
  "typeVersion": 2
};

// ─── 2. Code Request Switch ───
const switchNode = {
  "parameters": {
    "rules": {
      "values": [
        {
          "conditions": {
            "options": { "caseSensitive": true, "typeValidation": "strict", "version": 2 },
            "combinator": "and",
            "conditions": [
              { "id": "c1", "leftValue": "={{ $json.isCodeRequest }}", "operator": { "type": "boolean", "operation": "true", "singleValue": true }, "rightValue": "" }
            ]
          },
          "output": 0
        },
        {
          "conditions": {
            "options": { "caseSensitive": true, "typeValidation": "strict", "version": 2 },
            "combinator": "and",
            "conditions": [
              { "id": "c2", "leftValue": "={{ $json.isCodeRequest }}", "operator": { "type": "boolean", "operation": "false", "singleValue": true }, "rightValue": "" }
            ]
          },
          "output": 1
        }
      ]
    }
  },
  "id": switchNodeId,
  "name": "Is Code Request?",
  "type": "n8n-nodes-base.switch",
  "position": [ 2000, 400 ],
  "typeVersion": 3
};

// ─── 3. Lookup User — HTTP Request to Google Sheets API ───
const sheetsLookup = {
  "parameters": {
    "method": "GET",
    "url": "https://sheets.googleapis.com/v4/spreadsheets/1rxIauBSq544t1ri7ROBirANjMWjIT-0-4L-UFSVRnZY/values/Hoja%201",
    "authentication": "predefinedCredentialType",
    "nodeCredentialType": "googleSheetsOAuth2Api",
    "options": {}
  },
  "id": sheetsLookupId,
  "name": "Lookup User DB",
  "type": "n8n-nodes-base.httpRequest",
  "position": [ 2200, 200 ],
  "typeVersion": 4.1,
  "credentials": { "googleSheetsOAuth2Api": { "id": "eRmcYC7YiTtDsDk3", "name": "Google Sheets account" } }
};

// ─── 3.5 Filter Rows ───
const filterRowsCode = [
  'const raw = $input.first().json;',
  'const headers = raw.values[0];',
  'const dataRows = raw.values.slice(1);',
  'const userId = $("Parse Intent").first().json.userId;',
  'const serviceName = $("Parse Intent").first().json.serviceName;',
  '',
  'const rows = dataRows.map(row => {',
  '  const obj = {};',
  '  headers.forEach((h, i) => { obj[h] = row[i]; });',
  '  return obj;',
  '});',
  '',
  'const match = rows.find(r => String(r.number) === String(userId) && String(r.service).toLowerCase() === String(serviceName).toLowerCase());',
  'if (match) {',
  '  return [{ json: match }];',
  '} else {',
  '  return [{ json: { notFound: true } }];',
  '}'
].join('\n');

const filterRows = {
  "parameters": { "jsCode": filterRowsCode },
  "id": filterRowsId,
  "name": "Filter User Row",
  "type": "n8n-nodes-base.code",
  "position": [ 2300, 200 ],
  "typeVersion": 2
};

// ─── 4. If User Found ───
const ifFound = {
  "parameters": {
    "conditions": {
      "options": { "caseSensitive": true, "typeValidation": "loose", "version": 2 },
      "combinator": "and",
      "conditions": [
        { "id": "c1", "leftValue": "={{ $json.emailAsociated }}", "operator": { "type": "string", "operation": "notEmpty" }, "rightValue": "" }
      ]
    },
    "options": {}
  },
  "id": ifFoundId,
  "name": "If User Found",
  "type": "n8n-nodes-base.if",
  "position": [ 2500, 200 ],
  "typeVersion": 2.2
};

// ─── 5. Search Gmail — HTTP Request (step 1: get message IDs) ───
const gmailSearch = {
  "parameters": {
    "method": "GET",
    "url": "=https://gmail.googleapis.com/gmail/v1/users/me/messages?q=to:{{ $json.emailAsociated }}+newer_than:1h+{{ $('Parse Intent').first().json.serviceName || '' }}&maxResults=1",
    "authentication": "predefinedCredentialType",
    "nodeCredentialType": "gmailOAuth2",
    "options": {}
  },
  "id": gmailSearchId,
  "name": "Search Gmail",
  "type": "n8n-nodes-base.httpRequest",
  "position": [ 2700, 100 ],
  "typeVersion": 4.1,
  "credentials": { "gmailOAuth2": { "id": "xBf71zoSHODzIUg6", "name": "Gmail account" } }
};

// ─── 5.1 Extract Message ID (Code node) ───
const extractMsgIdCode = [
  'const result = $input.first().json;',
  'if (!result.messages || result.messages.length === 0) {',
  '  return [{ json: { messageId: "", noEmail: true } }];',
  '}',
  'return [{ json: { messageId: result.messages[0].id } }];'
].join('\n');

const extractMsgId = {
  "parameters": { "jsCode": extractMsgIdCode },
  "id": extractMsgIdNodeId,
  "name": "Extract Message ID",
  "type": "n8n-nodes-base.code",
  "position": [ 2850, 100 ],
  "typeVersion": 2
};

// ─── 5.2 Get Full Email — HTTP Request (step 2: fetch full message) ───
const getFullEmail = {
  "parameters": {
    "method": "GET",
    "url": "=https://gmail.googleapis.com/gmail/v1/users/me/messages/{{ $json.messageId }}?format=full",
    "authentication": "predefinedCredentialType",
    "nodeCredentialType": "gmailOAuth2",
    "options": {}
  },
  "id": getFullEmailId,
  "name": "Get Full Email",
  "type": "n8n-nodes-base.httpRequest",
  "position": [ 3000, 100 ],
  "typeVersion": 4.1,
  "credentials": { "gmailOAuth2": { "id": "xBf71zoSHODzIUg6", "name": "Gmail account" } }
};

// ─── 5.3 Decode Email Body (Code node) ───
const decodeBodyCode = [
  'const msg = $input.first().json;',
  '',
  'if (!msg || !msg.payload) {',
  '  return [{ json: { emailBody: "", id: "", noEmail: true } }];',
  '}',
  '',
  'function findParts(part) {',
  '  let mType = part.mimeType;',
  '  if (part.headers) {',
  '    const ct = part.headers.find(h => h.name && h.name.toLowerCase() === "content-type");',
  '    if (ct && ct.value) {',
  '      if (ct.value.toLowerCase().includes("text/html")) mType = "text/html";',
  '      else if (ct.value.toLowerCase().includes("text/plain")) mType = "text/plain";',
  '    }',
  '  }',
  '  if (part.body && part.body.data) {',
  '    return [{ mimeType: mType, data: part.body.data }];',
  '  }',
  '  if (part.parts) {',
  '    return part.parts.flatMap(findParts);',
  '  }',
  '  return [];',
  '}',
  '',
  'function decodeB64(data) {',
  '  const b64 = data.replace(/-/g, "+").replace(/_/g, "/");',
  '  return Buffer.from(b64, "base64").toString("utf-8");',
  '}',
  '',
  'function stripHtml(html) {',
  '  return html',
  '    .replace(/<style[^>]*>[\\s\\S]*?<\\/style>/gi, "")',
  '    .replace(/<[^>]+>/g, " ")',
  '    .replace(/&nbsp;/g, " ")',
  '    .replace(/&amp;/g, "&")',
  '    .replace(/\\s+/g, " ")',
  '    .trim();',
  '}',
  '',
  'const parts = findParts(msg.payload);',
  'const htmlPart = parts.find(p => p.mimeType && p.mimeType.includes("text/html"));',
  'const textPart = parts.find(p => p.mimeType && p.mimeType.includes("text/plain"));',
  '',
  'let emailBody = msg.snippet || "";',
  'if (htmlPart) {',
  '  emailBody = stripHtml(decodeB64(htmlPart.data));',
  '} else if (textPart) {',
  '  emailBody = decodeB64(textPart.data);',
  '}',
  '',
  'return [{ json: { emailBody, id: msg.id, snippet: msg.snippet } }];',
].join('\n');

const decodeBody = {
  "parameters": { "jsCode": decodeBodyCode },
  "id": decodeBodyId,
  "name": "Decode Email Body",
  "type": "n8n-nodes-base.code",
  "position": [ 3150, 100 ],
  "typeVersion": 2
};

// ─── 5.4 If Email Found ───
const ifEmailFound = {
  "parameters": {
    "conditions": {
      "options": { "caseSensitive": true, "typeValidation": "loose", "version": 2 },
      "combinator": "and",
      "conditions": [
        { "id": "c1", "leftValue": "={{ $json.id }}", "operator": { "type": "string", "operation": "notEmpty" }, "rightValue": "" }
      ]
    },
    "options": {}
  },
  "id": ifEmailFoundId,
  "name": "If Email Found",
  "type": "n8n-nodes-base.if",
  "position": [ 3300, 100 ],
  "typeVersion": 2.2
};

// ─── 6. Extract Code (Gemini LLM Chain) ───
const extractCode = {
  "parameters": {
    "promptType": "define",
    "text": "=Extrae el código de verificación o acceso del siguiente correo para el servicio {{ $('Parse Intent').first().json.serviceName }}.\n\nCuerpo del correo:\n{{ $json.emailBody }}\n\nSi encuentras un código (generalmente de 4 a 6 dígitos numéricos o alfanuméricos), responde ÚNICAMENTE con el código, sin texto adicional.\nSi no encuentras ningún código, responde exactamente la palabra NOT_FOUND.",
    "hasOutputParser": false
  },
  "id": extractCodeId,
  "name": "Extract Code (Gemini)",
  "type": "@n8n/n8n-nodes-langchain.chainLlm",
  "position": [ 3500, 0 ],
  "typeVersion": 1.4
};

const extractModel = {
  "parameters": { "modelName": "models/gemini-3.1-flash-lite-preview", "options": {} },
  "id": extractModelId,
  "name": "Extract Model",
  "type": "@n8n/n8n-nodes-langchain.lmChatGoogleGemini",
  "position": [ 3500, 150 ],
  "typeVersion": 1,
  "credentials": { "googlePalmApi": { "id": "ek98O1GsfkUrLnLg", "name": "Google Gemini(PaLM) Api account" } }
};

// ─── 7. WhatsApp Send nodes ───
const whatsappTemplate = wf.nodes.find(n => n.name === 'Send message' && n.type === 'n8n-nodes-base.whatsApp');

const sendCodeReply = {
  ...whatsappTemplate,
  "parameters": {
    ...whatsappTemplate.parameters,
    "recipientPhoneNumber": "={{ $('Parse Intent').first().json.userId }}",
    "textBody": "=Aquí tienes tu código de {{ $('Parse Intent').first().json.serviceName }}: *{{ $json.text.trim() }}*\nEste código expira en pocos minutos."
  },
  "id": sendCodeReplyId,
  "name": "Send Code Reply",
  "position": [ 3900, -100 ]
};

const sendErrorNoUser = {
  ...whatsappTemplate,
  "parameters": {
    ...whatsappTemplate.parameters,
    "recipientPhoneNumber": "={{ $('Parse Intent').first().json.userId }}",
    "textBody": "=Lo siento, no tengo un correo asociado para el servicio *{{ $('Parse Intent').first().json.serviceName }}* configurado para tu número telefónico."
  },
  "id": sendErrorNoUserId,
  "name": "Send Error (No User)",
  "position": [ 2700, 300 ]
};

const sendErrorNoCode = {
  ...whatsappTemplate,
  "parameters": {
    ...whatsappTemplate.parameters,
    "recipientPhoneNumber": "={{ $('Parse Intent').first().json.userId }}",
    "textBody": "=Aún no he recibido el correo con el código de *{{ $('Parse Intent').first().json.serviceName }}*. Por favor, espera unos minutos y vuelve a preguntar."
  },
  "id": sendErrorNoCodeId,
  "name": "Send Error (No Email)",
  "position": [ 3900, 100 ]
};

// ─── If Code Extracted Switch ───
const switchFoundCode = {
  "parameters": {
    "rules": {
      "values": [
        {
          "conditions": {
            "options": { "caseSensitive": true, "typeValidation": "strict", "version": 2 },
            "combinator": "and",
            "conditions": [
              { "id": "c1", "leftValue": "={{ $json.text }}", "operator": { "type": "string", "operation": "notContains" }, "rightValue": "NOT_FOUND" }
            ]
          },
          "output": 0
        },
        {
          "conditions": {
            "options": { "caseSensitive": true, "typeValidation": "strict", "version": 2 },
            "combinator": "and",
            "conditions": [
              { "id": "c2", "leftValue": "={{ $json.text }}", "operator": { "type": "string", "operation": "contains" }, "rightValue": "NOT_FOUND" }
            ]
          },
          "output": 1
        }
      ]
    }
  },
  "id": switchFoundCodeId,
  "name": "If Code Extracted",
  "type": "n8n-nodes-base.switch",
  "position": [ 3700, 0 ],
  "typeVersion": 3
};

// ─── Push all new nodes ───
wf.nodes.push(
  intentClassifier, intentModel, parseIntent, switchNode,
  sheetsLookup, filterRows, ifFound,
  gmailSearch, extractMsgId, getFullEmail, decodeBody, ifEmailFound,
  extractCode, extractModel, switchFoundCode,
  sendCodeReply, sendErrorNoUser, sendErrorNoCode
);

// ─── Rewire connections ───
delete wf.connections['Prepare Prompt'];
delete wf.connections['Decode Email Body'];
delete wf.connections['Fetch Email Body'];

wf.connections['Prepare Prompt'] = {
  "main": [[ { "node": "Intent Classifier", "type": "main", "index": 0 } ]]
};

wf.connections['Intent Classifier'] = {
  "main": [[ { "node": "Parse Intent", "type": "main", "index": 0 } ]]
};

wf.connections['Parse Intent'] = {
  "main": [[ { "node": "Is Code Request?", "type": "main", "index": 0 } ]]
};

wf.connections['Is Code Request?'] = {
  "main": [
    [ { "node": "Lookup User DB", "type": "main", "index": 0 } ],
    [ { "node": "AI Agent", "type": "main", "index": 0 } ]
  ]
};

wf.connections['Lookup User DB'] = {
  "main": [[ { "node": "Filter User Row", "type": "main", "index": 0 } ]]
};

wf.connections['Filter User Row'] = {
  "main": [[ { "node": "If User Found", "type": "main", "index": 0 } ]]
};

wf.connections['If User Found'] = {
  "main": [
    [ { "node": "Search Gmail", "type": "main", "index": 0 } ],
    [ { "node": "Send Error (No User)", "type": "main", "index": 0 } ]
  ]
};

// Gmail pipeline: Search → Extract ID → Get Full Email → Decode Body → If Found
wf.connections['Search Gmail'] = {
  "main": [[ { "node": "Extract Message ID", "type": "main", "index": 0 } ]]
};

wf.connections['Extract Message ID'] = {
  "main": [[ { "node": "Get Full Email", "type": "main", "index": 0 } ]]
};

wf.connections['Get Full Email'] = {
  "main": [[ { "node": "Decode Email Body", "type": "main", "index": 0 } ]]
};

wf.connections['Decode Email Body'] = {
  "main": [[ { "node": "If Email Found", "type": "main", "index": 0 } ]]
};

wf.connections['If Email Found'] = {
  "main": [
    [ { "node": "Extract Code (Gemini)", "type": "main", "index": 0 } ],
    [ { "node": "Send Error (No Email)", "type": "main", "index": 0 } ]
  ]
};

wf.connections['Extract Code (Gemini)'] = {
  "main": [[ { "node": "If Code Extracted", "type": "main", "index": 0 } ]]
};

wf.connections['If Code Extracted'] = {
  "main": [
    [ { "node": "Send Code Reply", "type": "main", "index": 0 } ],
    [ { "node": "Send Error (No Email)", "type": "main", "index": 0 } ]
  ]
};

// Wire language models
wf.connections['Intent Model'] = {
  "ai_languageModel": [[ { "node": "Intent Classifier", "type": "ai_languageModel", "index": 0 } ]]
};

wf.connections['Extract Model'] = {
  "ai_languageModel": [[ { "node": "Extract Code (Gemini)", "type": "ai_languageModel", "index": 0 } ]]
};

wf.name = wf.name.replace(/v(\d+)/, (m, g1) => `v${parseInt(g1) + 1}`);

fs.writeFileSync(file, JSON.stringify(wf, null, 2));
console.log('Successfully patched with split Gmail HTTP approach, new version:', wf.name);
