const fs = require('fs');

const file = 'workflow.json';
let wf = JSON.parse(fs.readFileSync(file, 'utf8'));

// ── Payment Sheet Config ──
const PAYMENTS_SHEET_ID = '1-s-knObOAzvMucL6UN8_Vg9_87KAjyvieiR6pn6XQRo';

// ── Node IDs ──
const IDS = {
  getImgMeta: 'img-get-metadata-id',
  downloadImg: 'img-download-id',
  analyzeImg: 'img-analyze-id',
  parsePayment: 'img-parse-payment-id',
  isPayment: 'img-is-payment-id',
  sendVerificando: 'img-send-verificando-id',
  fetchRates: 'img-fetch-rates-id',
  calcPayment: 'img-calc-payment-id',
  createSheetTab: 'img-create-sheet-id',
  setHeaders: 'img-set-headers-id',
  appendRow: 'img-append-row-id',
  formatSheet: 'img-format-sheet-id',
  fetchSheetId: 'img-fetch-sheet-id',
  sendConfirm: 'img-send-confirm-id',
  sendDesc: 'img-send-desc-id',
};

// Clean previous injection
wf.nodes = wf.nodes.filter(n => !Object.values(IDS).includes(n.id));

// ── Get credential references from existing nodes ──
const existingGemini = wf.nodes.find(n => n.name === 'Transcribe a recording');
const geminiCreds = existingGemini?.credentials?.googlePalmApi || { id: 'Vm8KJCSsbPgNio7U', name: 'Google Gemini(PaLM) Api account' };

const existingHttpAuth = wf.nodes.find(n => n.name === 'Get Audio Metadata');
const httpAuthCreds = existingHttpAuth?.credentials?.httpHeaderAuth || { id: '8EwD4XUbtshnuyCb', name: 'WhatsApp Token' };

const existingSheets = wf.nodes.find(n => n.name === 'Google Sheets');
const sheetsCreds = { id: 'eRmcYC7YiTtDsDk3', name: 'Google Sheets account' };
const waCreds = { id: 'Tlwka37DzOqaEsij', name: 'WhatsApp account' };
const waPhoneId = '937961556074915';

// ── 1. Add image branch to Message Type Switch ──
const switchNode = wf.nodes.find(n => n.name === 'Message Type Switch');
const hasImage = switchNode.parameters.rules.values.some(v =>
  v.conditions.conditions.some(c => c.rightValue === 'image')
);
if (!hasImage) {
  switchNode.parameters.rules.values.push({
    conditions: {
      options: { caseSensitive: true, typeValidation: 'strict', version: 2 },
      combinator: 'and',
      conditions: [{ id: 'img-c1', leftValue: '={{ $json.messages[0].type }}', operator: { type: 'string', operation: 'equals' }, rightValue: 'image' }]
    },
    output: 2
  });
}

// ── 2. Get Image Metadata ──
const getImgMeta = {
  parameters: {
    url: '=https://graph.facebook.com/v21.0/{{ $json.messages[0].image.id }}',
    authentication: 'genericCredentialType',
    genericAuthType: 'httpHeaderAuth',
    options: {}
  },
  id: IDS.getImgMeta, name: 'Get Image Metadata',
  type: 'n8n-nodes-base.httpRequest', position: [500, 1200], typeVersion: 4.1,
  credentials: { httpHeaderAuth: httpAuthCreds }
};

// ── 3. Download Image File ──
const downloadImg = {
  parameters: {
    url: '={{ $json.url }}',
    authentication: 'genericCredentialType',
    genericAuthType: 'httpHeaderAuth',
    responseFormat: 'file',
    options: {}
  },
  id: IDS.downloadImg, name: 'Download Image File',
  type: 'n8n-nodes-base.httpRequest', position: [700, 1200], typeVersion: 4.1,
  credentials: { httpHeaderAuth: httpAuthCreds }
};

// ── 4. Analyze Payment Image (Gemini Vision) ──
const analyzePrompt = `Eres un sistema automatizado experto en finanzas. Tu única tarea es extraer datos de comprobantes de pago. Analiza esta imagen cuidadosamente y verifica si es un comprobante de pago electrónico o captura de transferencia de bancos venezolanos o billeteras (Binance, Zinli, etc).

Responde ESTRICTAMENTE con un solo objeto JSON, empezando con { y terminando con }. NO agregues ningún saludo, explicación ni comillas markdown.

Usa esta estructura exacta:
{
  "isPayment": true o false,
  "type": "pago_movil" | "transferencia_bs" | "usdt" | "zinli" | "binance" | "otro",
  "currency": "BS" | "USD" | "USDT",
  "amount": número sin separador de miles y con punto decimal (ej: 31010.50),
  "reference": "número de referencia/operación" o null,
  "date": "fecha DD/MM/YYYY" o null,
  "time": "hora HH:MM:SS" o null,
  "beneficiaryName": "nombre del beneficiario" o null,
  "beneficiaryPhone": "teléfono" o null,
  "beneficiaryId": "cédula/RIF" o null,
  "bankName": "nombre del banco emisor/receptor" o null,
  "concept": "concepto de la transacción" o null,
  "description": "breve explicación si NO es un pago"
}

Reglas obligatorias:
1. Si un dato no está visible, usa el valor null (sin comillas).
2. El campo 'amount' debe ser un NÚMERO (no string). Convierte formato venezolano (31.010,00) a decimal computacional (31010.00).
3. Busca palabras clave en la imagen como "Ref", "Referencia", "Operación" para el número.
4. Tu respuesta debe ser SOLO un bloque JSON válido, para que JSON.parse() no falle.`;

const analyzeImg = {
  parameters: {
    resource: 'image',
    operation: 'analyze',
    modelId: { __rl: true, value: 'models/gemini-2.0-flash', mode: 'list', cachedResultName: 'models/gemini-2.0-flash' },
    inputType: 'binary',
    text: analyzePrompt,
    options: {}
  },
  id: IDS.analyzeImg, name: 'Analyze Payment Image',
  type: '@n8n/n8n-nodes-langchain.googleGemini', position: [950, 1200], typeVersion: 1.1,
  credentials: { googlePalmApi: geminiCreds }
};

// ── 5. Parse Payment Analysis ──
const parseCode = `let data = { isPayment: false, description: "Error al interpretar la respuesta de la IA." };
try {
  let text = $json.text || $json.output || ($json.content && $json.content.parts && $json.content.parts[0] && $json.content.parts[0].text) || "";
  
  // Limpiar caracteres extraños o markdown
  text = text.replace(/\\r\\n/g, '\\n').trim();
  
  // Extraer exclusivamente el bloque JSON usando Regex por seguridad
  const jsonMatch = text.match(/\\{[\\s\\S]*\\}/);
  if (jsonMatch) {
    text = jsonMatch[0];
  }
  
  data = JSON.parse(text);
  
  // Forzar tipos para evitar errores abajo
  data.isPayment = !!data.isPayment;
  if(data.amount && typeof data.amount === "string") {
    data.amount = parseFloat(data.amount.replace(/[^0-9\\.]/g, ''));
  }
} catch (e) {
  data.description = "Fallo el OCR / Parseo JSON: " + e.message;
}

const userId = $('when message received').first().json.messages[0].from;
return [{ json: { ...data, userId } }];`;

const parsePayment = {
  parameters: { jsCode: parseCode },
  id: IDS.parsePayment, name: 'Parse Payment Analysis',
  type: 'n8n-nodes-base.code', position: [1200, 1200], typeVersion: 2
};

// ── 6. Is Payment? Switch ──
const isPaymentSwitch = {
  parameters: {
    rules: { values: [
      { conditions: { options: { caseSensitive: true, typeValidation: 'strict', version: 2 }, combinator: 'and',
        conditions: [{ id: 'p1', leftValue: '={{ $json.isPayment }}', operator: { type: 'boolean', operation: 'true', singleValue: true }, rightValue: '' }]
      }, output: 0 },
      { conditions: { options: { caseSensitive: true, typeValidation: 'strict', version: 2 }, combinator: 'and',
        conditions: [{ id: 'p2', leftValue: '={{ $json.isPayment }}', operator: { type: 'boolean', operation: 'false', singleValue: true }, rightValue: '' }]
      }, output: 1 }
    ]}
  },
  id: IDS.isPayment, name: 'Is Payment?',
  type: 'n8n-nodes-base.switch', position: [1400, 1200], typeVersion: 3
};

// ── 7. Send Verificando ──
const sendVerificando = {
  parameters: {
    operation: 'send', phoneNumberId: waPhoneId,
    recipientPhoneNumber: '={{ $json.userId }}',
    additionalFields: {},
    textBody: '⏳ Verificando pago...'
  },
  type: 'n8n-nodes-base.whatsApp', typeVersion: 1.1,
  position: [1600, 1100], id: IDS.sendVerificando, name: 'Send Verificando',
  credentials: { whatsAppApi: waCreds }
};

// ── 8. Fetch Dollar Rates ──
const fetchRates = {
  parameters: {
    method: 'GET',
    url: 'https://ve.dolarapi.com/v1/dolares',
    options: {}
  },
  id: IDS.fetchRates, name: 'Fetch Dollar Rates',
  type: 'n8n-nodes-base.httpRequest', position: [1800, 1100], typeVersion: 4.1
};

// ── 9. Calculate Payment (Code) ──
const calcCode = `const items = $input.all().map(it => it.json);
const oficial = items.find(r => r.fuente === 'oficial') || {};
const paralelo = items.find(r => r.fuente === 'paralelo') || {};
const payment = $('Parse Payment Analysis').first().json;

const tasaBCV = oficial.promedio || 0;
const tasaParalelo = paralelo.promedio || 0;
let montoUSD_BCV = 0, montoUSD_Paralelo = 0;

if ((payment.currency === 'BS') && payment.amount) {
  montoUSD_BCV = parseFloat((payment.amount / tasaBCV).toFixed(2));
  montoUSD_Paralelo = parseFloat((payment.amount / tasaParalelo).toFixed(2));
} else if (payment.currency === 'USD' || payment.currency === 'USDT') {
  montoUSD_BCV = payment.amount || 0;
  montoUSD_Paralelo = payment.amount || 0;
}

const now = new Date();
const dd = String(now.getDate()).padStart(2, '0');
const mm = String(now.getMonth() + 1).padStart(2, '0');
const yyyy = now.getFullYear();
const sheetName = dd + '-' + mm + '-' + yyyy;

const nombre = payment.beneficiaryName || payment.concept || '';
const summaryLines = [
  '✅ Pago registrado:',
  '📋 Ref: ' + (payment.reference || 'N/A'),
  '👤 Nombre: ' + (nombre || 'N/A'),
  '💰 Monto: ' + (payment.amount || 'N/A') + ' ' + (payment.currency || ''),
];
if (payment.currency === 'BS') {
  summaryLines.push('💵 USD (BCV): $' + montoUSD_BCV + ' (Tasa: ' + tasaBCV + ')');
  summaryLines.push('💵 USD (Paralelo): $' + montoUSD_Paralelo + ' (Tasa: ' + tasaParalelo + ')');
} else {
  summaryLines.push('💵 Monto USD: $' + payment.amount);
}
summaryLines.push('📅 Fecha: ' + (payment.date || 'N/A'));
summaryLines.push('🏦 Banco: ' + (payment.bankName || 'N/A'));

return [{
  json: {
    sheetName,
    fecha: payment.date || (dd + '/' + mm + '/' + yyyy),
    hora: payment.time || (now.getHours() + ':' + String(now.getMinutes()).padStart(2,'0')),
    nombre,
    referencia: payment.reference || '',
    tipo: payment.type || '',
    montoOriginal: payment.amount || 0,
    moneda: payment.currency || '',
    tasaBCV, tasaParalelo, montoUSD_BCV, montoUSD_Paralelo,
    telefonoEmisor: payment.userId,
    banco: payment.bankName || '',
    summaryText: summaryLines.join('\\n'),
    headersBody: JSON.stringify({
      valueInputOption: 'USER_ENTERED',
      data: [
        { range: sheetName + '!A1:K1', values: [['Fecha','Hora','Referencia','Tipo','Monto Original','Moneda','Tasa BCV','Tasa Paralelo','Monto USD (BCV)','Monto USD (Paralelo)','Teléfono Emisor']] },
        { range: sheetName + '!O1:P5', values: [
          ['RESUMEN DEL DÍA',''],
          ['Total BS','=SUMIF(F:F;\\"BS\\";E:E)'],
          ['Total USD (BCV)','=SUM(I:I)'],
          ['Total USD (Paralelo)','=SUM(J:J)'],
          ['Cantidad Pagos','=COUNTA(A2:A)']
        ]}
      ]
    }),
    appendBody: JSON.stringify({
      values: [[
        payment.date || (dd + '/' + mm + '/' + yyyy),
        payment.time || (now.getHours() + ':' + String(now.getMinutes()).padStart(2,'0')),
        payment.reference || '',
        payment.type || '',
        payment.amount || 0,
        payment.currency || '',
        tasaBCV, tasaParalelo, montoUSD_BCV, montoUSD_Paralelo,
        payment.userId
      ]]
    })
  }
}];`;

const calcPayment = {
  parameters: { jsCode: calcCode },
  id: IDS.calcPayment, name: 'Calculate Payment',
  type: 'n8n-nodes-base.code', position: [2000, 1100], typeVersion: 2
};

// ── 10. Create Sheet Tab (POST batchUpdate, continueOnFail) ──
const createSheetTab = {
  parameters: {
    method: 'POST',
    url: `https://sheets.googleapis.com/v4/spreadsheets/${PAYMENTS_SHEET_ID}:batchUpdate`,
    authentication: 'predefinedCredentialType',
    nodeCredentialType: 'googleSheetsOAuth2Api',
    sendBody: true,
    specifyBody: 'json',
    jsonBody: '={{ $json.createTabBody }}',
    options: {}
  },
  id: IDS.createSheetTab, name: 'Create Sheet Tab',
  type: 'n8n-nodes-base.httpRequest', position: [2200, 1100], typeVersion: 4.1,
  credentials: { googleSheetsOAuth2Api: sheetsCreds },
  onError: 'continueRegularOutput'
};

// ── 11. Set Headers & Summary ──
const setHeaders = {
  parameters: {
    method: 'POST',
    url: `https://sheets.googleapis.com/v4/spreadsheets/${PAYMENTS_SHEET_ID}/values:batchUpdate`,
    authentication: 'predefinedCredentialType',
    nodeCredentialType: 'googleSheetsOAuth2Api',
    sendBody: true,
    specifyBody: 'json',
    jsonBody: "={{ $('Calculate Payment').first().json.headersBody }}",
    options: {}
  },
  id: IDS.setHeaders, name: 'Set Headers & Summary',
  type: 'n8n-nodes-base.httpRequest', position: [2400, 1100], typeVersion: 4.1,
  credentials: { googleSheetsOAuth2Api: sheetsCreds }
};

// ── 12. Append Payment Row ──
const appendRow = {
  parameters: {
    method: 'POST',
    url: `=https://sheets.googleapis.com/v4/spreadsheets/${PAYMENTS_SHEET_ID}/values/{{ encodeURIComponent($('Calculate Payment').first().json.sheetName) }}!A:K:append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS`,
    authentication: 'predefinedCredentialType',
    nodeCredentialType: 'googleSheetsOAuth2Api',
    sendBody: true,
    specifyBody: 'json',
    jsonBody: "={{ $('Calculate Payment').first().json.appendBody }}",
    options: {}
  },
  id: IDS.appendRow, name: 'Append Payment Row',
  type: 'n8n-nodes-base.httpRequest', position: [2600, 1100], typeVersion: 4.1,
  credentials: { googleSheetsOAuth2Api: sheetsCreds }
};

// ── 12.1 Fetch Sheet ID (for formatting) ──
const fetchSheetId = {
  parameters: {
    method: 'GET',
    url: `https://sheets.googleapis.com/v4/spreadsheets/${PAYMENTS_SHEET_ID}?fields=sheets(properties(title,sheetId))`,
    authentication: 'predefinedCredentialType',
    nodeCredentialType: 'googleSheetsOAuth2Api',
    options: {}
  },
  id: IDS.fetchSheetId, name: 'Fetch Sheet ID',
  type: 'n8n-nodes-base.httpRequest', position: [2800, 1250], typeVersion: 4.1,
  credentials: { googleSheetsOAuth2Api: sheetsCreds }
};

// ── 12.2 Format Sheet (Bold) ──
const formatSheet = {
  parameters: {
    method: 'POST',
    url: `https://sheets.googleapis.com/v4/spreadsheets/${PAYMENTS_SHEET_ID}:batchUpdate`,
    authentication: 'predefinedCredentialType',
    nodeCredentialType: 'googleSheetsOAuth2Api',
    sendBody: true,
    specifyBody: 'json',
    jsonBody: `={{
      const sheetName = $('Calculate Payment').first().json.sheetName;
      const sheets = $json.sheets;
      const sheet = sheets.find(s => s.properties.title === sheetName);
      const sheetId = sheet ? sheet.properties.sheetId : 0;
      JSON.stringify({
        requests: [
          {
            repeatCell: {
              range: { sheetId, startRowIndex: 0, endRowIndex: 1, startColumnIndex: 0, endColumnIndex: 11 },
              cell: { userEnteredFormat: { textFormat: { bold: true } } },
              fields: 'userEnteredFormat.textFormat.bold'
            }
          },
          {
            repeatCell: {
              range: { sheetId, startRowIndex: 0, endRowIndex: 5, startColumnIndex: 14, endColumnIndex: 15 },
              cell: { userEnteredFormat: { textFormat: { bold: true } } },
              fields: 'userEnteredFormat.textFormat.bold'
            }
          }
        ]
      })
    }}`,
    options: {}
  },
  id: IDS.formatSheet, name: 'Format Sheet (Bold)',
  type: 'n8n-nodes-base.httpRequest', position: [3000, 1250], typeVersion: 4.1,
  credentials: { googleSheetsOAuth2Api: sheetsCreds }
};

// ── 13. Send Payment Confirmation ──
const sendConfirm = {
  parameters: {
    operation: 'send', phoneNumberId: waPhoneId,
    recipientPhoneNumber: "={{ $('Parse Payment Analysis').first().json.userId }}",
    additionalFields: {},
    textBody: "={{ $('Calculate Payment').first().json.summaryText }}"
  },
  type: 'n8n-nodes-base.whatsApp', typeVersion: 1.1,
  position: [2800, 1100], id: IDS.sendConfirm, name: 'Send Payment Confirmation',
  credentials: { whatsAppApi: waCreds }
};

// ── 14. Send Image Description (non-payment) ──
const sendDesc = {
  parameters: {
    operation: 'send', phoneNumberId: waPhoneId,
    recipientPhoneNumber: '={{ $json.userId }}',
    additionalFields: {},
    textBody: '={{ $json.description || "No pude identificar el contenido de la imagen." }}'
  },
  type: 'n8n-nodes-base.whatsApp', typeVersion: 1.1,
  position: [1600, 1350], id: IDS.sendDesc, name: 'Send Image Description',
  credentials: { whatsAppApi: waCreds }
};

// ── Push all new nodes ──
wf.nodes.push(
  getImgMeta, downloadImg, analyzeImg, parsePayment, isPaymentSwitch,
  sendVerificando, fetchRates, calcPayment, createSheetTab, setHeaders,
  appendRow, fetchSheetId, formatSheet, sendConfirm, sendDesc
);

// ── Wire connections ──
// Add image output to Message Type Switch
if (!wf.connections['Message Type Switch'].main[2]) {
  wf.connections['Message Type Switch'].main[2] = [{ node: 'Get Image Metadata', type: 'main', index: 0 }];
}

wf.connections['Get Image Metadata'] = wf.connections['Get Image Metadata'] || {};
wf.connections['Get Image Metadata'].main = [[{ node: 'Download Image File', type: 'main', index: 0 }]];

wf.connections['Download Image File'] = wf.connections['Download Image File'] || {};
wf.connections['Download Image File'].main = [[{ node: 'Analyze Payment Image', type: 'main', index: 0 }]];

wf.connections['Analyze Payment Image'] = { main: [[{ node: 'Parse Payment Analysis', type: 'main', index: 0 }]] };
wf.connections['Parse Payment Analysis'] = { main: [[{ node: 'Is Payment?', type: 'main', index: 0 }]] };

wf.connections['Is Payment?'] = {
  main: [
    [{ node: 'Send Verificando', type: 'main', index: 0 }],
    [{ node: 'Send Image Description', type: 'main', index: 0 }]
  ]
};

wf.connections['Send Verificando'] = { main: [[{ node: 'Fetch Dollar Rates', type: 'main', index: 0 }]] };
wf.connections['Fetch Dollar Rates'] = { main: [[{ node: 'Calculate Payment', type: 'main', index: 0 }]] };
wf.connections['Calculate Payment'] = { main: [[{ node: 'Create Sheet Tab', type: 'main', index: 0 }]] };
wf.connections['Create Sheet Tab'] = { main: [[{ node: 'Set Headers & Summary', type: 'main', index: 0 }]] };
wf.connections['Set Headers & Summary'] = { main: [[{ node: 'Append Payment Row', type: 'main', index: 0 }]] };
wf.connections['Append Payment Row'] = { main: [[{ node: 'Fetch Sheet ID', type: 'main', index: 0 }]] };
wf.connections['Fetch Sheet ID'] = { main: [[{ node: 'Format Sheet (Bold)', type: 'main', index: 0 }]] };
wf.connections['Format Sheet (Bold)'] = { main: [[{ node: 'Send Payment Confirmation', type: 'main', index: 0 }]] };

// Bump version
wf.name = wf.name.replace(/v(\d+)/, (m, g1) => `v${parseInt(g1) + 1}`);

fs.writeFileSync(file, JSON.stringify(wf, null, 2));
console.log('✅ Successfully patched with payment image detection flow. New version:', wf.name);
console.log('New nodes added:', Object.keys(IDS).length);
