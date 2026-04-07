# WhatsApp Automatization Bot

A fully automated WhatsApp customer support system powered by **n8n**, **Google Gemini AI**, and **Meta WhatsApp Cloud API**. It handles text, voice & image messages, detects payment receipts, logs them with currency conversion, and can recover verification codes from email.

---

## ✨ Features

- 🤖 **AI-Powered Support** — Uses Google Gemini to answer customer questions from a knowledge base (Google Doc)
- 🎙️ **Audio Transcription** — Automatically transcribes voice messages and responds
- 📸 **Payment Image Detection** — Detects Pago Móvil, bank transfers (BS), and USDT/Zinli/Binance payments from screenshots using Gemini Vision
- 💱 **Currency Conversion** — Auto-converts BS to USD using live BCV and paralelo rates (via dolarapi.com)
- 📊 **Payment Logging** — Logs payments to Google Sheets with daily tabs and summary formulas
- 🧠 **Conversational Memory** — Maintains context for 12-hour sessions per user
- 📋 **Conversation Logging** — Logs all interactions to a Google Sheet
- 🔐 **Verification Code Recovery** — Retrieves verification codes from email for authorized users
- ⏰ **24-Hour Window Check** — Respects WhatsApp's messaging policies

---

## 🏗️ Architecture

```text
User (WhatsApp) → Meta Cloud API → ngrok tunnel → n8n (workflow engine)
                                                      ├── Google Gemini AI (LLM + Vision)
                                                      ├── Google Docs (knowledge base)
                                                      ├── Google Sheets (logging + payments)
                                                      ├── Gmail API (code recovery)
                                                      └── DolarAPI (BCV/paralelo rates)
```

**Services (via Docker Compose):**

| Service | Port | Description |
| ------- | ---- | ----------- |
| n8n     | 5678 | Workflow automation engine |
| WAHA    | 3001 | WhatsApp HTTP API (optional, for QR-based sessions) |
| ngrok   | —    | Secure tunnel for webhooks |

---

## 🚀 Quick Start (3 Steps)

### Step 1: Prerequisites

- **Docker** & **Docker Compose** installed
- A **Meta Developer** account with a WhatsApp Business App
- A **Google Cloud** project with OAuth2 credentials
- An **ngrok** account (free tier works)
- **Node.js 18+** (for the setup script)

### Step 2: Configure Environment

```bash
# Clone the repository
git clone https://github.com/YOUR_USERNAME/whatsapp-automatization.git
cd whatsapp-automatization

# Copy the example env and fill in your values
cp .env.example .env
```

Open `.env` in your editor and fill in **every** value. See the [Credential Setup Guide](#-credential-setup-guide) below for detailed instructions on where to get each value.

### Step 3: Launch & Deploy

```bash
# Start all Docker services
docker-compose up -d

# Wait ~30 seconds for n8n to boot, then generate an API key:
# Open http://localhost:5678 → Settings → API → Create API Key
# Paste the key into .env as N8N_API_KEY

# Run the automated setup
node setup.js
```

The setup script will:

1. ✅ Create all required credentials in n8n
2. ✅ Inject your config into the workflow template
3. ✅ Push the workflow to n8n
4. ✅ Attempt to activate it

---

## 🔑 Credential Setup Guide

### 1. Ngrok (Tunnel)

1. Create a free account at [ngrok.com](https://dashboard.ngrok.com)
2. Copy your **Auth Token** from [Your Authtoken](https://dashboard.ngrok.com/get-started/your-authtoken)
3. Claim a free static domain at [Domains](https://dashboard.ngrok.com/cloud-edge/domains) → e.g. `my-bot.ngrok-free.dev`
4. Set in `.env`:

```ini
NGROK_AUTHTOKEN=your_token
NGROK_DOMAIN=my-bot.ngrok-free.dev
N8N_API_URL=https://my-bot.ngrok-free.dev
```

### 2. WhatsApp (Meta Business)

1. Go to [Meta for Developers](https://developers.facebook.com) → Create an App (type: **Business**)
2. Add the **WhatsApp** product to your app
3. In WhatsApp → **API Setup**:
   - Copy the **Phone Number ID** → `WHATSAPP_PHONE_NUMBER_ID`
   - Generate a **Permanent Token** → `WHATSAPP_PERMANENT_TOKEN`
   - Copy the **Business Account ID** → `WHATSAPP_BUSINESS_ACCOUNT_ID`
4. Choose a custom **Verify Token** string (anything you want) → `WHATSAPP_VERIFY_TOKEN`
5. In WhatsApp → **Configuration** → Webhook:
   - **Callback URL**: `https://YOUR_NGROK_DOMAIN/webhook/whatsapp`
   - **Verify Token**: the string you chose above
   - **Subscribe** to: `messages`

### 3. Google Gemini AI

1. Go to [Google AI Studio](https://aistudio.google.com/app/apikey)
2. Create an API key → `GEMINI_API_KEY`

### 4. Google OAuth2 (Sheets, Docs, Gmail)

1. Go to [Google Cloud Console](https://console.cloud.google.com)
2. Create or select a project
3. Enable these APIs:
   - Google Sheets API
   - Google Docs API
   - Gmail API
4. Go to **Credentials** → Create **OAuth 2.0 Client ID**
   - Application type: **Web Application**
   - Authorized redirect URIs: `https://YOUR_NGROK_DOMAIN/rest/oauth2-credential/callback`
5. Copy:
   - **Client ID** → `GOOGLE_CLIENT_ID`
   - **Client Secret** → `GOOGLE_CLIENT_SECRET`

> **After running `node setup.js`**, you must open n8n (your ngrok URL), go to **Credentials**, and click **"Sign in with Google"** on each Google credential (Sheets, Docs, Gmail) to complete the OAuth2 flow.

### 5. Google Document / Sheet IDs

Create the following Google resources and paste their IDs into `.env`:

| Resource     | .env Variable                   | Description |
| ------------ | ------------------------------- | ----------- |
| Google Doc   | `GOOGLE_DOCS_KNOWLEDGE_BASE_ID` | Your company's FAQ / knowledge base |
| Google Sheet | `GOOGLE_SHEETS_LOG_ID`          | For logging all conversations |
| Google Sheet | `GOOGLE_SHEETS_USER_DB_ID`      | User DB with columns: `number`, `service`, `emailAsociated` |
| Google Sheet | `GOOGLE_SHEETS_PAYMENTS_ID`     | Payment logging (daily tabs with BCV/paralelo conversion) |

> **Tip:** The ID is the long string in the URL — e.g., `docs.google.com/document/d/`**`THIS_PART`**`/edit`

---

## 📂 Project Structure

```text
├── .env.example              # Template for environment variables
├── .env                      # Your actual config (git-ignored)
├── docker-compose.yml        # Docker services definition
├── workflow.template.json    # Sanitized n8n workflow (committed)
├── workflow.json             # Live workflow with your IDs (git-ignored)
├── setup.js                  # Automated setup script
├── deploy_workflow.sh        # Manual workflow deploy script
├── verify_n8n_connection.sh  # Health check script
```

---

## 🛠 Common Operations

### Restart Services

```bash
docker-compose restart
```

### View Logs

```bash
docker-compose logs -f n8n
```

### Redeploy Workflow After Changes

```bash
chmod +x deploy_workflow.sh
./deploy_workflow.sh
```

### Verify n8n Connection

```bash
chmod +x verify_n8n_connection.sh
./verify_n8n_connection.sh
```

---

## 🧩 For AI Agents

If you are an AI coding assistant tasked with setting up this project for a user:

1. Ensure **Docker** and **Node.js 18+** are installed
2. Have the user provide all credential values listed in `.env.example`
3. Copy `.env.example` → `.env` and populate all values
4. Run `docker-compose up -d` and wait 30 seconds
5. Have the user create an n8n API key at `http://localhost:5678` → Settings → API
6. Add the API key to `.env` as `N8N_API_KEY`
7. Run `node setup.js`
8. Instruct the user to open n8n and complete Google OAuth2 for Sheets/Docs/Gmail credentials
9. Configure the WhatsApp webhook in Meta Developer Portal

---

## 📝 License

MIT
