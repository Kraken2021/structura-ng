# STRUCTURA·NG — Nigerian Structural Analysis System

AI-powered structural analysis for Nigerian buildings, compliant with **BS 8110**, **NIS 444**, **EN 1998**, and **BS 8004**.

---

## Features
- 📐 Upload PDF or photo floor plans — Claude AI reads and extracts rooms automatically
- ⚙️ Full structural analysis: slab, beams, columns, foundation, wind, seismic
- ⚠️ Structural error detection with code-referenced remedies
- ✎ Editable results — tweak any value without re-running
- 📊 Export to Google Sheets via CSV

---

## Tech Stack
- React 18 + Vite
- Vercel (hosting + serverless API proxy)
- Anthropic Claude API (floor plan reading)

---

## Local Development

### 1. Clone the repo
```bash
git clone https://github.com/YOUR_USERNAME/structura-ng.git
cd structura-ng
```

### 2. Install dependencies
```bash
npm install
```

### 3. Set up your API key
```bash
cp .env.example .env.local
```
Edit `.env.local` and add your Anthropic API key:
```
ANTHROPIC_API_KEY=sk-ant-xxxxxxxxxxxx
```
Get your key at https://console.anthropic.com

### 4. Run locally
```bash
npm run dev
```
Opens at http://localhost:5173

---

## Deploy to Vercel (GitHub Option 3)

### Step 1 — Push to GitHub
```bash
git init
git add .
git commit -m "Initial commit — STRUCTURA-NG v2"
git branch -M main
git remote add origin https://github.com/YOUR_USERNAME/structura-ng.git
git push -u origin main
```

### Step 2 — Connect to Vercel
1. Go to https://vercel.com and sign in with GitHub
2. Click **Add New Project**
3. Import your `structura-ng` repository
4. Click **Deploy** (Vercel auto-detects Vite)

### Step 3 — Add API Key in Vercel
1. Go to your project dashboard on Vercel
2. Click **Settings → Environment Variables**
3. Add:
   - **Name:** `ANTHROPIC_API_KEY`
   - **Value:** `sk-ant-xxxxxxxxxxxx` (your key)
4. Click **Save**
5. Go to **Deployments → Redeploy** (so the env var takes effect)

Your app is now live at `https://structura-ng.vercel.app` (or similar).

---

## Every Future Update

Push to GitHub → Vercel auto-deploys within 30 seconds:
```bash
git add .
git commit -m "Update: description of change"
git push
```

---

## Project Structure
```
structura-ng/
├── api/
│   └── claude.js          # Vercel serverless proxy (keeps API key secure)
├── public/
│   └── favicon.svg
├── src/
│   ├── App.jsx            # Main application
│   ├── main.jsx           # React entry point
│   └── index.css          # Base styles
├── .env.example           # Copy to .env.local for dev
├── .gitignore
├── index.html
├── package.json
├── README.md
└── vercel.json            # Vercel configuration
```

---

## Codes & Standards Applied
| Element | Code |
|---|---|
| Structural design | BS 8110:1997 / NIS 444:2015 |
| Loading | BS 6399 / NIS EN 1991 |
| Wind | NIS EN 1991-1-4 |
| Seismic | NIS EN 1998-1 |
| Foundation | BS 8004 / NIS EN 1997 |
| Fire | NIS Building Code |

---

## Disclaimer
Results are for feasibility and educational purposes only. All outputs must be verified and stamped by a **COREN-registered Structural Engineer** before construction.

---

## License
MIT
