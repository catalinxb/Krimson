const prisma = require('./db');
const auth = require('./enhancedAuth');

// Idempotent startup bootstrap: guarantees roles, permissions and an admin
// account exist. Safe to run on every boot (the production DB is ephemeral).

const PERMISSIONS = [
  ['trade:view', 'View trades and statistics'],
  ['trade:create', 'Create new trades'],
  ['trade:update', 'Update existing trades'],
  ['trade:delete', 'Delete trades'],
  ['trade:export', 'Export trade data'],
  ['admin:users', 'Manage users'],
  ['admin:roles', 'Manage roles and permissions'],
  ['admin:audit', 'View audit logs'],
  ['admin:system', 'System configuration'],
  ['account:manage', 'Manage own account'],
  ['account:2fa', 'Setup 2FA'],
  ['account:password', 'Change password'],
];

const ROLES = {
  admin: {
    description: 'Full access to all system features, user management, and audit logs.',
    permissions: PERMISSIONS.map(([name]) => name),
  },
  trader: {
    description: 'Standard trader role with trade management access.',
    permissions: [
      'trade:view', 'trade:create', 'trade:update', 'trade:delete', 'trade:export',
      'account:manage', 'account:2fa', 'account:password',
    ],
  },
  viewer: {
    description: 'Read-only access to view trades.',
    permissions: ['trade:view', 'account:manage'],
  },
};

const ADMIN_EMAIL = (process.env.ADMIN_EMAIL || 'admin@krimson.app').toLowerCase();
const ADMIN_USERNAME = (process.env.ADMIN_USERNAME || 'admin').toLowerCase();
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'Krimson!Admin2026';

async function ensureRolesAndPermissions() {
  const permissionIds = {};
  for (const [name, description] of PERMISSIONS) {
    const permission = await prisma.permission.upsert({
      where: { name },
      update: {},
      create: { name, description },
    });
    permissionIds[name] = permission.id;
  }

  const roleIds = {};
  for (const [name, { description, permissions }] of Object.entries(ROLES)) {
    const role = await prisma.role.upsert({
      where: { name },
      update: {},
      create: { name, description },
    });
    roleIds[name] = role.id;

    for (const permissionName of permissions) {
      await prisma.rolePermission.upsert({
        where: { roleId_permissionId: { roleId: role.id, permissionId: permissionIds[permissionName] } },
        update: {},
        create: { roleId: role.id, permissionId: permissionIds[permissionName] },
      });
    }
  }
  return roleIds;
}

async function ensureAdminUser(adminRoleId) {
  let user = await prisma.user.findUnique({ where: { email: ADMIN_EMAIL } });

  if (!user) {
    // Don't collide with someone who already registered the username.
    const usernameTaken = await prisma.user.findUnique({ where: { username: ADMIN_USERNAME } });
    user = await prisma.user.create({
      data: {
        email: ADMIN_EMAIL,
        username: usernameTaken ? null : ADMIN_USERNAME,
        password: auth.hashPassword(ADMIN_PASSWORD),
        emailVerified: true,
        profile: { create: { displayName: 'Administrator', pipValue: 1.0, theme: 'dark' } },
      },
    });
    console.log(`[bootstrap] Admin account created: ${ADMIN_EMAIL}`);
  } else if (process.env.ADMIN_RESET_PASSWORD === 'true') {
    await prisma.user.update({
      where: { id: user.id },
      data: { password: auth.hashPassword(ADMIN_PASSWORD) },
    });
    console.log('[bootstrap] Admin password reset from ADMIN_PASSWORD');
  }

  await prisma.userRole.upsert({
    where: { userId_roleId: { userId: user.id, roleId: adminRoleId } },
    update: {},
    create: { userId: user.id, roleId: adminRoleId },
  });
}

async function bootstrap() {
  try {
    const roleIds = await ensureRolesAndPermissions();
    await ensureAdminUser(roleIds.admin);
  } catch (error) {
    console.error('[bootstrap] Failed to ensure roles/admin:', error.message);
  }
}

module.exports = { bootstrap };
