# CampusBite Production Deployment Guide (GitHub + Hosted MySQL + Render + Vercel)

CampusBite uses **React (Vite) + Express + Socket.IO + MySQL (`mysql2`)**, **Razorpay Test Mode**, and **Google Vertex AI / Google Gemini** (`AI_PROVIDER=auto`, using Vertex AI on cloud hosts and `GEMINI_API_KEY` locally or as fallback).

---

## 1. Push Source Code to GitHub (Without Secrets)

1. Install [Git for Windows](https://git-scm.com/download/win) if not installed.
2. Verify `.env` is ignored before pushing (`.gitignore` excludes `.env`, `backend/.env`, `frontend/.env`, `node_modules/`, and `frontend/dist/`):
   ```powershell
   cd C:\Users\admin\OneDrive\Desktop\CollegeCanteen
   git init
   git status
   ```
   Confirm `backend/.env` does **not** appear in `git status`.
3. Create a new repository on GitHub (e.g. `campusbite`) and push:
   ```powershell
   git add .
   git commit -m "Prepare CampusBite for production deployment"
   git branch -M main
   git remote add origin https://github.com/<your-username>/<your-repo>.git
   git push -u origin main
   ```

---

## 2. Set Up Hosted MySQL Database

Create a managed MySQL 8 database (for example on **Aiven**, **Railway**, or **TiDB Cloud**), then copy its connection URL or host/port/user/password/database details.

To initialize tables, canteens, menus, and default admin accounts safely on the hosted database from your machine:
1. Temporarily point `DATABASE_URL` (or `DB_HOST` / `DB_PORT` / `DB_USER` / `DB_PASSWORD` / `DB_NAME` + `DB_SSL=true`) in `backend/.env` or a shell session to your hosted MySQL instance.
2. Run:
   ```powershell
   cd C:\Users\admin\OneDrive\Desktop\CollegeCanteen\backend
   npm run db:init
   ```
   *(This script is non-destructive: it uses `CREATE TABLE IF NOT EXISTS`, preserves existing orders/users, and never resets existing admin passwords.)*

---

## 3. Deploy Backend to Render

1. Sign in to [Render](https://dashboard.render.com/) → **New +** → **Web Service** (or **Blueprint** using `render.yaml`).
2. Connect your GitHub repository and configure:
   - **Root Directory**: `backend`
   - **Build Command**: `npm install`
   - **Start Command**: `npm start`
   - **Health Check Path**: `/api/health`
3. Add the following **Environment Variables** in Render (names only — paste your actual values in the Render dashboard):
   - `NODE_ENV` = `production`
   - `FRONTEND_URL` = `https://<your-vercel-app>.vercel.app` *(update once Vercel URL is live, or comma-separate multiple origins in `CORS_ORIGINS`)*
   - `DATABASE_URL` *(or `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME`)*
   - `DB_SSL` = `true` *(required for most hosted MySQL services; add `DB_SSL_REJECT_UNAUTHORIZED=false` only if your provider uses a self-signed cert without CA)*
   - `JWT_SECRET` = `<long random secret string>`
   - `JWT_EXPIRES_IN` = `24h`
   - `RAZORPAY_KEY_ID` = `<your rzp_test_... key ID>`
   - `RAZORPAY_KEY_SECRET` = `<your Razorpay test key secret>`
   - **AI Canteen Assistant (Recommended for Render: Google Cloud Vertex AI)**:
     Render's shared outbound IPs can trigger Google Gemini Developer API `400 FAILED_PRECONDITION (User location is not supported for the API use)`. Use Google Cloud Vertex AI on Render:
     1. In Google Cloud Console, enable **Vertex AI API** (`aiplatform.googleapis.com`).
     2. Create a Service Account with the **Vertex AI User** (`roles/aiplatform.user`) role and generate a JSON key (never commit it to Git).
     3. Minify the JSON key to a single line (or base64-encode it) and set in Render:
        - `AI_PROVIDER` = `auto` *(or `vertex` to require Vertex AI only)*
        - `VERTEX_PROJECT_ID` = `<your-gcp-project-id>`
        - `VERTEX_LOCATION` = `us-central1`
        - `VERTEX_MODEL` = `gemini-2.5-flash`
        - `GOOGLE_SERVICE_ACCOUNT_JSON` = `<minified single-line JSON or base64 JSON>`
     4. Optional local fallback / dev key:
        - `GEMINI_API_KEY` = `<your Gemini API key>`
        - `GEMINI_MODEL` = `gemini-3.5-flash-lite`
4. Deploy and verify `https://<your-render-service>.onrender.com/api/health` returns `{"status":"OK","database":"Connected"}`.

---

## 4. Deploy Frontend to Vercel

1. Sign in to [Vercel](https://vercel.com/) → **Add New → Project** and import your GitHub repository.
2. Configure:
   - **Framework Preset**: `Vite`
   - **Root Directory**: `frontend`
   - **Build Command**: `npm run build`
   - **Output Directory**: `dist`
3. Add Environment Variable:
   - `VITE_API_URL` = `https://<your-render-service>.onrender.com`
4. Deploy (`frontend/vercel.json` is already included so client-side routes like `/checkout`, `/orders`, and `/admin/login` reload properly).
5. Copy your live `https://<your-vercel-app>.vercel.app` URL back into Render's `FRONTEND_URL` environment variable and trigger a quick Render redeploy/restart so CORS and Socket.IO allow the live frontend.

---

## 5. Post-Deployment Verification Checklist

- Open live Vercel URL → confirm all 3 canteens (**Coffee Kuteera**, **Sip and Snack Cafe**, **Vidyarthi Khana**), locations, photos, and menus load from hosted MySQL.
- Register/sign in as a student, add items to cart, and place a **Cash at Counter** and **Razorpay Test Mode** order (`success@razorpay` or test card `4111 1111 1111 1111`).
- Open `/admin/login` (keep separate from student nav) and verify order acceptance and live Socket.IO status updates on `/orders` and `/receipt/:orderId`.
- Open **Ask Canteen AI** and verify grounded responses from `/api/ai/chat`.
