# Configuration and Installation Guide: WhatsApp Automatization

This guide explains how to set up, configure, and migrate this project to a new environment or PC.

## 🚀 Project Overview
This project is a WhatsApp automation system built using **n8n**, **WAHA (WhatsApp HTTP API)**, and **Google Gemini AI**. It allows for automated customer support, audio transcription, and data logging to Google Sheets.

---

## 🛠 Prerequisites
Ensure you have the following installed on the target machine:
- **Docker** & **Docker Compose**
- **Git** (to clone/copy the project)
- **An Ngrok Account** (for a permanent fixed URL)

---

## 📂 Project Structure

- `docker-compose.yml`: Defines the services (n8n, Postgres, WAHA, Ngrok).
- `.env`: Contains environment variables for URLs and API keys.
- **`workflow.json`**: The single source of truth for the automation workflow.
- `deploy_workflow.sh`: A script to sync the local `workflow.json` to the running n8n instance.

---

## ⚙️ Installation and Collaboration

### 1. Configure a Fixed Domain (Important)

1. Log in to [ngrok.com](https://dashboard.ngrok.com/cloud-edge/domains).
2. Create/Claim a free static domain (e.g., `discontented-coraciiform-tommy.ngrok-free.dev`).
3. Set your token in `.env`.

### 2. Configure Environment Variables

Edit the `.env` file. Change `N8N_API_URL` to your fixed domain.

### 3. Launch Services

Run the following command in the project root:

```bash
docker-compose up -d --remove-orphans
```

This will start **n8n**, **Postgres**, **WAHA**, and **Ngrok**.

### 4. Deploy/Sync Workflow

We use a single `workflow.json` file. To push changes to n8n:

```bash
chmod +x deploy_workflow.sh
./deploy_workflow.sh
```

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
