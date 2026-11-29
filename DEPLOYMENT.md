# Deployment

The backend runs on **Render** (`render.yaml`) and the frontend on **Vercel** (`vercel.json`). Both auto-deploy from `main`.

## 1. Database (PostgreSQL)

`backend/prisma/schema.prisma` targets PostgreSQL. Create a database, for example:

- Render → New → PostgreSQL (note: free Render databases expire after 30 days), or
- [Neon](https://neon.tech) free tier (does not expire).

Copy its connection string (`postgresql://…`).

## 2. Backend on Render

Set these environment variables on the Render service (Dashboard → Environment):

| Variable | Value |
| --- | --- |
| `DATABASE_URL` | the PostgreSQL connection string |
| `AUTH_SECRET` | long random string - **required**, the server refuses to start without it. Generate: `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"` |
| `ADMIN_EMAIL` | admin login (default `admin@krimson.app`) |
| `ADMIN_PASSWORD` | strong admin password |
| `ALLOWED_ORIGINS` | your frontend URL, e.g. `https://krimson.vercel.app` |
| `APP_URL` | same frontend URL (used in password-reset and verification emails) |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` | optional - needed to actually send emails |

The build command runs `prisma db push`, which creates/updates the tables. On start the backend creates the roles and the admin account if they're missing.

> If `AUTH_SECRET` was ever committed to git, generate a new one - old values in the repository history must be treated as public.

## 3. Frontend on Vercel

`.env.production` sets `VITE_API_URL` to the Render backend URL. Change it if your backend URL is different. `vercel.json` rewrites all routes to `index.html` for client-side routing.

## 4. Checklist

- [ ] `DATABASE_URL` points to PostgreSQL
- [ ] `AUTH_SECRET` set (new value, never committed)
- [ ] `ADMIN_PASSWORD` set
- [ ] `ALLOWED_ORIGINS` / `APP_URL` set to the frontend URL
- [ ] `https://<backend>/api/trades/health` returns `{"status":"ok"}`
- [ ] You can sign in as the admin on the deployed frontend
