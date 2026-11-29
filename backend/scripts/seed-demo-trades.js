// Adds 10 realistic demo trades (with risk, context, notes and a playbook) to an account.
//
// Usage:  npm run seed:demo                 -> admin account (ADMIN_EMAIL or admin@krimson.app)
//         npm run seed:demo -- someone@x.com
//
// Safe to re-run: anything that already exists is skipped.
require('dotenv').config();
const prisma = require('../lib/db');
const { insertDemoData } = require('../lib/demoTrades');

const email = (process.argv[2] || process.env.ADMIN_EMAIL || 'admin@krimson.app').toLowerCase();

async function main() {
  const user = await prisma.user.findUnique({ where: { email } });
  if (!user) {
    throw new Error(`No user with email ${email}. Start the backend once (it creates the admin) or pass another email.`);
  }
  const { trades, setups } = await insertDemoData(prisma, user.id);
  console.log(`Added ${trades} demo trade(s) and ${setups} playbook setup(s) to ${email}.`);
}

main()
  .catch((err) => {
    console.error(err.message);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
