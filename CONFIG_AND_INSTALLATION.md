# Configuration and Installation Guide: WhatsApp Automatization

This guide explains how to set up, configure, and migrate this project to a new environment or PC.

## 🚀 Project Overview
This project is a WhatsApp automation system built using **n8n**, **WAHA (WhatsApp HTTP API)**, and **Google Gemini AI**. It allows for automated customer support, audio transcription, and data logging to Google Sheets.

---

## 🛠 Prerequisites
Ensure you have the following installed on the target machine:
- **Docker** & **Docker Compose**
- **Git** (to clone/copy the project)
- **A WhatsApp Number** (for the WAHA engine)

---

## 📂 Project Structure
- `docker-compose.yml`: Defines the services (n8n, Postgres, WAHA, Cloudflared).
- `.env`: Contains environment variables for URLs and API keys.
- **`workflow.json`**: The single source of truth for the automation workflow.
- `deploy_workflow.sh`: A script to sync the local `workflow.json` to the running n8n instance.
- `verify_n8n_connection.sh`: A utility script to check if n8n is reachable.

---

## ⚙️ Installation and Collaboration

### 1. Copy Files
Copy the entire project folder to the new PC. Specifically, you need:
- `docker-compose.yml`, `.env`, `workflow.json`, and `deploy_workflow.sh`.

### 2. Configure Environment Variables
Edit the `.env` file. You will need to update the following if they change:
- `N8N_API_URL`: The public URL where n8n will be accessible.
- `N8N_API_KEY`: Your n8n Public API key.

### 3. Launch Services
Run the following command in the project root:
```bash
docker-compose up -d
```
This will start **n8n** (5678), **Postgres**, **WAHA** (3001), and the **Cloudflare tunnel**.

### 4. Deploy/Sync Workflow
We use a single `workflow.json` file. To push changes to your n8n instance:
```bash
chmod +x deploy_workflow.sh
./deploy_workflow.sh
```
*Alternatively, you can manually import `workflow.json` via the n8n UI (Workflows -> Import from File).*

---

## 🔑 Credential Setup (Critical)
When migrating to a new n8n instance, you **must re-configure** these credentials inside n8n:

1.  **Google Gemini (PaLM) API**: Get an API key from [Google AI Studio](https://aistudio.google.com/).
2.  **Google Sheets / Google Docs**: Set up Google OAuth or a Service Account.
3.  **WhatsApp Token**: Add a `Header Auth` credential named `whatsapp_token_cred` with your Meta token.
4.  **WhatsApp Account**: Configure the WhatsApp nodes with your Meta Business permanent token.

---

## 📲 WhatsApp WAHA Configuration
1. Access the WAHA dashboard at `http://localhost:3001`.
2. Create a new session and scan the QR code with your WhatsApp app.
3. Ensure the engine is set to `WEBJS` in `docker-compose.yml`.

---

## 🛠 Troubleshooting
- **Check Logs**: `docker-compose logs -f n8n`
- **Restart Services**: `docker-compose restart`
- **Tunnel Status**: Check `tunnel` service logs for Cloudflare connectivity.
