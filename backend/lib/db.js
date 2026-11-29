const path = require('path');
const { PrismaClient } = require('@prisma/client');

// In production DATABASE_URL points at PostgreSQL. For local development, fall back to
// the SQLite file created by `npm run db:dev` so the server works without any env setup.
const devDbUrl = 'file:' + path.resolve(__dirname, '../prisma/dev.db').replace(/\\/g, '/');

const prisma = process.env.DATABASE_URL
  ? new PrismaClient()
  : new PrismaClient({ datasources: { db: { url: devDbUrl } } });

module.exports = prisma;
