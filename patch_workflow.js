const fs = require('fs');

const file = 'workflow.json';
console.log('Reading', file);
let wf = JSON.parse(fs.readFileSync(file, 'utf8'));

// 1. Modify the Prepare Prompt node
const preparePrompt = wf.nodes.find(n => n.name === 'Prepare Prompt');
if (preparePrompt) {
  preparePrompt.parameters.jsCode = `const googleDocs = $input.all().map((it) => it.json);
const trigger = $("when message received").first().json;
const type = trigger.messages[0].type;
const userId = trigger.messages[0].from;

let userQuestion = "";

if (type === 'audio') {
  const audio = $("Transcribe a recording").first().json;
  // Prioritize the deep path shown in the screenshot
  userQuestion = audio.content?.parts?.[0]?.text || audio.text || audio.output || "";
} else {
  userQuestion = trigger.messages[0].text?.body || "";
}

// 12-Hour Session Persistence Logic
const now = Date.now();
const THRESHOLD = 12 * 60 * 60 * 1000; // 12 hours in milliseconds

// bucket session based on 12-hour blocks
const bucket = Math.floor(now / THRESHOLD);
const sessionId = \`\${userId}_\${bucket}\`;

return {
  userQuestion: userQuestion || "Mensaje sin contenido",
  docText: googleDocs[0].content,
  today: new Date().toLocaleDateString('es-ES', { month: 'long', day: 'numeric', year: 'numeric' }),
  sessionId: sessionId
};`;
  console.log('Patched Prepare Prompt logic.');
}

// 2. Modify Memory Node
const memNode = wf.nodes.find(n => n.name === 'Chat Memory Manager' || n.name === 'Window Buffer Chat Memory');
if (memNode) {
    memNode.name = 'Simple Memory';
    memNode.type = '@n8n/n8n-nodes-langchain.memoryBufferWindow';
    memNode.typeVersion = 1.1;
    memNode.parameters = {
        sessionId: "={{ $json.sessionId }}",
        contextWindowLength: 10
    };
    console.log('Patched Memory Node to Simple Memory (memoryBufferWindow)');
}

// 3. Update Connections
const oldMemoryNames = ['Window Buffer Chat Memory', 'Chat Memory Manager'];
for (const oldName of oldMemoryNames) {
    if (wf.connections[oldName]) {
        wf.connections['Simple Memory'] = wf.connections[oldName];
        delete wf.connections[oldName];
        console.log(`Patched outgoing connections for ${oldName} to Simple Memory.`);
    }
}

// 4. Update the AI node internal connection to memory node
const aiNodes = wf.nodes.filter(n => n.type.includes('agent') || n.type.includes('chain'));
for (const aiNode of aiNodes) {
    for (const [key, connections] of Object.entries(wf.connections)) {
        if (!connections.ai_memory) continue;
        for (const connList of connections.ai_memory) {
            for (const conn of connList) {
                if (conn.node === aiNode.name) {
                    // It connects to AI node correctly. Do we need to fix connection names?
                    console.log('Found connection to AI Agent from ', key);
                }
            }
        }
    }
}
// Actually, connections in n8n are defined source-wise. 
// "Chat Memory Manager": { "ai_memory": [ [ { "node": "AI Agent", "type": "ai_memory", "index": 0 } ] ] }
// If we renamed the source key in step 3, we fixed it.

// 5. Bump Version
wf.name = wf.name.replace(/v(\d+)/, (m, g1) => `v${parseInt(g1) + 1}`);
console.log('Bumped version to:', wf.name);

fs.writeFileSync(file, JSON.stringify(wf, null, 2));
console.log('Successfully saved to', file);
