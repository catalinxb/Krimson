// Creates a fresh SQLite test database (prisma/test.db) from schema.prisma before the run.
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

module.exports = async () => {
  const root = path.resolve(__dirname, '../..');
  const testDb = path.join(root, 'prisma', 'test.db');
  const schema = path.join(root, 'prisma', 'schema.test.prisma');

  for (const f of [testDb, `${testDb}-journal`]) if (fs.existsSync(f)) fs.rmSync(f);

  const source = fs.readFileSync(path.join(root, 'prisma', 'schema.prisma'), 'utf8');
  fs.writeFileSync(schema, source.replace(/provider\s*=\s*"postgresql"/, 'provider = "sqlite"'));

  execSync(`npx prisma db push --schema "${schema}" --skip-generate --accept-data-loss`, {
    cwd: root,
    stdio: 'ignore',
    env: { ...process.env, DATABASE_URL: `file:${testDb.replace(/\\/g, '/')}` },
  });
};
