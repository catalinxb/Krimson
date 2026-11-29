# Krimson

A trading journal and performance terminal: log every trade with its risk, context and screenshots, then find out where your edge actually comes from.

## Features

- **Trade log** with search, filters (outcome, direction, setup, session, dates), sortable columns and CSV import/export
- **Rich trade details**: stop loss, take profit, position size, fees, actual broker P&L, setup, session, emotion, confidence, mistakes, notes and multi-timeframe screenshots; R-multiple is calculated automatically
- **Analytics**: equity curve with drawdown, daily P&L calendar, monthly P&L, R distribution, breakdowns by asset/setup/session/weekday/hour/emotion, cost of each mistake, plan adherence, % return and drawdown when a starting balance is set
- **Playbook**: document your setups and their rules; when you log a trade the rules become a checklist
- **Risk rules**: daily loss limit, max trades per day, max risk per trade and a monthly target, with warnings on the terminal
- **Daily journal**: pre-market plan, end-of-day review and mood, next to that day's trades
- **Accounts**: email verification, password reset, 2FA (TOTP), signed-in device management, data export (JSON) and self-service account deletion
- **Admin**: user management (roles, disable/enable, reset links, sign out everywhere, delete) and audit logs
- **Offline-friendly**: changes made offline are queued and synced when the connection returns

## Tech

| Part | Stack |
| --- | --- |
| Frontend | React 19, Vite, Tailwind CSS 4, Recharts, Framer Motion |
| Backend | Node.js, Express 5, GraphQL (express-graphql), Prisma |
| Database | PostgreSQL in production, SQLite for local development and tests |

## Local development

Requirements: Node.js 20+.

```bash
# 1. Install
npm install
cd backend && npm install

# 2. Configure the backend
cp .env.example .env          # then set AUTH_SECRET and ADMIN_PASSWORD

# 3. Create / update the local SQLite database (prisma/dev.db)
npm run db:dev                # stop the backend first on Windows (the Prisma engine file is locked while it runs)

# 4. Start the API (http://localhost:3001)
npm start

# 5. In another terminal, start the frontend (http://localhost:5173)
cd ..
npm run dev
```

In development the frontend proxies `/api` and `/graphql` to the local backend (see `vite.config.js`).
On first start the backend creates the roles and an admin account from `ADMIN_EMAIL` / `ADMIN_PASSWORD`.

Optional: `npm run seed:demo` (in `backend/`) adds 10 demo trades and a demo playbook to the admin account.
New users can also click **Load demo trades** on an empty terminal.

Without SMTP settings, password-reset and verification emails are printed to the backend console, and in development the links are also shown in the UI.

## Scripts

| Where | Command | What it does |
| --- | --- | --- |
| root | `npm run dev` | Vite dev server |
| root | `npm run build` | Production build into `dist/` |
| root | `npm test` | Frontend unit tests (Vitest) |
| root | `npm run test:e2e` | End-to-end tests (Playwright) - starts its own API and frontend on ports 3101/5174 with a throwaway database |
| root | `npm run lint` | ESLint |
| backend | `npm start` | API server |
| backend | `npm test` | API tests (Jest + Supertest) against a throwaway `prisma/test.db` |
| backend | `npm run db:dev` | Create/update the local SQLite database and Prisma client |
| backend | `npm run seed:demo` | Add demo trades + playbook to an account |

None of the test suites touch `prisma/dev.db` or production data.

## Deployment

See [DEPLOYMENT.md](DEPLOYMENT.md).
