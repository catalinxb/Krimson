// Starts the API for Playwright end-to-end tests on an isolated, freshly created SQLite database
// (prisma/e2e.db). Never touches dev.db or production. Used by playwright.config.js.
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const root = path.resolve(__dirname, '..');
const db = path.join(root, 'prisma', 'e2e.db').replace(/\\/g, '/');
const schema = path.join(root, 'prisma', 'schema.e2e.prisma');

for (const f of [db, `${db}-journal`]) if (fs.existsSync(f)) fs.rmSync(f);
fs.writeFileSync(schema, fs.readFileSync(path.join(root, 'prisma', 'schema.prisma'), 'utf8').replace(/provider\s*=\s*"postgresql"/, 'provider = "sqlite"'));

Object.assign(process.env, {
  DATABASE_URL: `file:${db}`,
  NODE_ENV: 'test',
  PORT: process.env.E2E_API_PORT || '3101',
  SERVER_HOST: '127.0.0.1',
  AUTH_SECRET: 'e2e-secret-not-for-production',
  ADMIN_EMAIL: 'admin@example.org',
  ADMIN_PASSWORD: 'AdminE2E123!',
  ALLOWED_ORIGINS: '*',
  SMTP_HOST: '',
});

execSync(`npx prisma db push --schema "${schema}" --skip-generate --accept-data-loss`, { cwd: root, stdio: 'ignore', env: process.env });
console.log(`[e2e] API on http://127.0.0.1:${process.env.PORT} using ${db}`);
require('../index.js');
