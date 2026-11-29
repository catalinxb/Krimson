// Runs before every test file (jest "setupFiles"). Points everything at a throwaway
// SQLite database so tests can never touch prisma/dev.db or production data.
const path = require('path');

const testDb = path.resolve(__dirname, '../../prisma/test.db').replace(/\\/g, '/');
process.env.DATABASE_URL = `file:${testDb}`;
process.env.NODE_ENV = 'test';
process.env.AUTH_SECRET = 'test-secret-not-for-production';
process.env.ADMIN_EMAIL = 'admin@example.org';
process.env.ADMIN_PASSWORD = 'AdminTest123!';
process.env.SMTP_HOST = '';

if (!/test\.db$/.test(process.env.DATABASE_URL)) {
  throw new Error('Refusing to run tests against a non-test database');
}
