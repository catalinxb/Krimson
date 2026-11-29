// Admin-only user management API, mounted at /api/admin
const express = require('express');
const Joi = require('joi');
const prisma = require('../lib/db');
const auth = require('../lib/enhancedAuth');
const mailer = require('../lib/mailer');
const { recordAudit } = require('../lib/auditLog');

const router = express.Router();
router.use(auth.requireAdmin());

const parseId = (value) => {
  const id = parseInt(value, 10);
  return Number.isInteger(id) && id > 0 ? id : null;
};

function formatUser(u) {
  return {
    id: u.id,
    email: u.email,
    username: u.username,
    displayName: u.profile?.displayName || null,
    isActive: u.isActive,
    emailVerified: u.emailVerified,
    createdAt: u.createdAt,
    lastLoginAt: u.lastLoginAt,
    roles: u.userRoles.map((ur) => ur.role.name),
    tradeCount: u._count?.trades ?? 0,
    twoFactorEnabled: Boolean(u.twoFactorAuth?.isEnabled),
  };
}

const userInclude = {
  profile: true,
  twoFactorAuth: { select: { isEnabled: true } },
  userRoles: { include: { role: true } },
  _count: { select: { trades: true } },
};

async function activeAdminCount(excludeUserId) {
  return prisma.user.count({
    where: {
      isActive: true,
      id: excludeUserId ? { not: excludeUserId } : undefined,
      userRoles: { some: { role: { name: 'admin' } } },
    },
  });
}

async function audit(req, action, targetId, details) {
  await recordAudit({
    userId: req.authUser.id,
    action,
    resource: `User:${targetId}`,
    status: 'success',
    details,
  });
}

// GET /api/admin/users?search=
router.get('/users', async (req, res) => {
  try {
    const search = String(req.query.search || '').trim().toLowerCase();
    const users = await prisma.user.findMany({
      where: search
        ? { OR: [{ email: { contains: search } }, { username: { contains: search } }] }
        : undefined,
      include: userInclude,
      orderBy: { createdAt: 'desc' },
      take: 500,
    });
    const roles = await prisma.role.findMany({ select: { name: true, description: true }, orderBy: { name: 'asc' } });
    res.json({ users: users.map(formatUser), roles });
  } catch (error) {
    console.error('Admin list users failed:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// PUT /api/admin/users/:id/roles  { roles: ['trader', 'admin'] }
router.put('/users/:id/roles', async (req, res) => {
  try {
    const id = parseId(req.params.id);
    const { error, value } = Joi.object({ roles: Joi.array().items(Joi.string()).min(1).required() }).validate(req.body);
    if (!id || error) return res.status(400).json({ error: error?.details[0].message || 'Invalid user id' });

    const roles = await prisma.role.findMany({ where: { name: { in: value.roles } } });
    if (roles.length !== new Set(value.roles).size) return res.status(400).json({ error: 'Unknown role' });

    const removingAdmin = !value.roles.includes('admin');
    if (removingAdmin && id === req.authUser.id) {
      return res.status(400).json({ error: "You can't remove your own admin role" });
    }
    const target = await prisma.user.findUnique({ where: { id }, include: userInclude });
    if (!target) return res.status(404).json({ error: 'User not found' });
    if (removingAdmin && target.userRoles.some((ur) => ur.role.name === 'admin') && (await activeAdminCount(id)) === 0) {
      return res.status(400).json({ error: 'At least one active admin is required' });
    }

    await prisma.$transaction([
      prisma.userRole.deleteMany({ where: { userId: id } }),
      prisma.userRole.createMany({ data: roles.map((r) => ({ userId: id, roleId: r.id })) }),
    ]);
    await audit(req, 'admin:user:roles', id, `Roles for ${target.email} set to ${value.roles.join(', ')}`);
    const updated = await prisma.user.findUnique({ where: { id }, include: userInclude });
    res.json(formatUser(updated));
  } catch (error) {
    console.error('Admin set roles failed:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// PATCH /api/admin/users/:id  { isActive: boolean }
router.patch('/users/:id', async (req, res) => {
  try {
    const id = parseId(req.params.id);
    const { error, value } = Joi.object({ isActive: Joi.boolean().required() }).validate(req.body);
    if (!id || error) return res.status(400).json({ error: error?.details[0].message || 'Invalid user id' });
    if (id === req.authUser.id && !value.isActive) return res.status(400).json({ error: "You can't disable your own account" });

    const target = await prisma.user.findUnique({ where: { id }, include: userInclude });
    if (!target) return res.status(404).json({ error: 'User not found' });
    if (!value.isActive && target.userRoles.some((ur) => ur.role.name === 'admin') && (await activeAdminCount(id)) === 0) {
      return res.status(400).json({ error: 'At least one active admin is required' });
    }

    await prisma.user.update({ where: { id }, data: { isActive: value.isActive } });
    if (!value.isActive) {
      // Kick the user out everywhere
      await auth.invalidateAllUserSessions(id);
      await auth.revokeAllUserRefreshTokens(id);
    }
    await audit(req, value.isActive ? 'admin:user:enable' : 'admin:user:disable', id, `${target.email} ${value.isActive ? 'enabled' : 'disabled'}`);
    const updated = await prisma.user.findUnique({ where: { id }, include: userInclude });
    res.json(formatUser(updated));
  } catch (error) {
    console.error('Admin update user failed:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// POST /api/admin/users/:id/reset-link  -> creates a password reset link (and emails it when SMTP is configured)
router.post('/users/:id/reset-link', async (req, res) => {
  try {
    const id = parseId(req.params.id);
    const target = id && (await prisma.user.findUnique({ where: { id } }));
    if (!target) return res.status(404).json({ error: 'User not found' });

    const resetToken = await auth.createPasswordResetToken(id);
    const resetUrl = mailer.buildResetUrl(req.headers.origin, resetToken);
    let delivered = false;
    try {
      ({ delivered } = await mailer.sendPasswordResetEmail(target.email, resetUrl));
    } catch (mailError) {
      console.error('Failed to email reset link:', mailError.message);
    }
    await audit(req, 'admin:user:reset-link', id, `Password reset link created for ${target.email}${delivered ? ' (emailed)' : ''}`);
    res.json({ resetUrl, emailed: delivered, expiresAt: resetToken.expiresAt });
  } catch (error) {
    console.error('Admin reset link failed:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// POST /api/admin/users/:id/revoke-sessions
router.post('/users/:id/revoke-sessions', async (req, res) => {
  try {
    const id = parseId(req.params.id);
    const target = id && (await prisma.user.findUnique({ where: { id } }));
    if (!target) return res.status(404).json({ error: 'User not found' });
    await auth.invalidateAllUserSessions(id);
    await auth.revokeAllUserRefreshTokens(id);
    await audit(req, 'admin:user:revoke-sessions', id, `All sessions revoked for ${target.email}`);
    res.json({ ok: true });
  } catch (error) {
    console.error('Admin revoke sessions failed:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// DELETE /api/admin/users/:id
router.delete('/users/:id', async (req, res) => {
  try {
    const id = parseId(req.params.id);
    if (!id) return res.status(400).json({ error: 'Invalid user id' });
    if (id === req.authUser.id) return res.status(400).json({ error: "You can't delete your own account" });

    const target = await prisma.user.findUnique({ where: { id }, include: userInclude });
    if (!target) return res.status(404).json({ error: 'User not found' });
    if (target.userRoles.some((ur) => ur.role.name === 'admin') && (await activeAdminCount(id)) === 0) {
      return res.status(400).json({ error: 'At least one active admin is required' });
    }

    await prisma.user.delete({ where: { id } });
    await audit(req, 'admin:user:delete', id, `Deleted user ${target.email} and ${target._count.trades} trades`);
    res.json({ ok: true });
  } catch (error) {
    console.error('Admin delete user failed:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

module.exports = router;
