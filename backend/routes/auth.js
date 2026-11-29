const express = require('express');
const Joi = require('joi');
const prisma = require('../lib/db');
const auth = require('../lib/enhancedAuth');
const { recordAudit } = require('../lib/auditLog');
const mailer = require('../lib/mailer');
const QRCode = require('qrcode');

const router = express.Router();

// Validation schemas
const loginSchema = Joi.object({
  // Accepts either an email address or a username
  email: Joi.string().trim().min(3).max(254).required(),
  password: Joi.string().min(8).required(),
  twoFactorCode: Joi.string().length(6).optional()
});

const registerSchema = Joi.object({
  email: Joi.string().email().required(),
  username: Joi.string().alphanum().min(3).max(30).optional(),
  password: Joi.string().min(6).required()
    .messages({
      'string.min': 'Password must be at least 8 characters long'
    }),
  displayName: Joi.string().min(1).max(50).optional()
}).unknown(true);

const passwordResetSchema = Joi.object({
  tokenId: Joi.string().uuid().required(),
  token: Joi.string().hex().length(64).required(),
  newPassword: Joi.string().min(8).required()
    .messages({
      'string.min': 'Password must be at least 8 characters long'
    })
});

const twoFactorVerifySchema = Joi.object({
  code: Joi.string().length(6).required()
});

// ==================== LOGIN ====================
router.post('/login', async (req, res) => {
  const clientIp = req.ip || req.connection?.remoteAddress;
  const userAgent = req.headers['user-agent'];

  try {
    const { error, value } = loginSchema.validate(req.body);
    if (error) {
      await auth.recordLoginAttempt({
        email: req.body.email,
        ipAddress: clientIp,
        userAgent,
        success: false,
        failureReason: 'Validation error'
      });
      return res.status(400).json({ error: error.details[0].message });
    }

    const { email, password, twoFactorCode } = value;

    // Check for account lockout
    const isLocked = await auth.isAccountLocked(email, 5, 30);
    if (isLocked) {
      await auth.recordLoginAttempt({
        email,
        ipAddress: clientIp,
        userAgent,
        success: false,
        failureReason: 'Account locked due to too many failed attempts'
      });
      return res.status(423).json({
        error: 'Account locked',
        message: 'Too many failed login attempts. Please try again after 30 minutes or reset your password.'
      });
    }

    // Find user
    const identifier = email.toLowerCase();
    const user = await prisma.user.findUnique({
      where: identifier.includes('@') ? { email: identifier } : { username: identifier },
      include: {
        profile: true,
        twoFactorAuth: true,
        userRoles: {
          include: {
            role: {
              include: {
                permissions: { include: { permission: true } }
              }
            }
          }
        }
      }
    });

    if (!user) {
      await auth.recordLoginAttempt({
        email,
        ipAddress: clientIp,
        userAgent,
        success: false,
        failureReason: 'User not found'
      });
      return res.status(401).json({ error: 'Invalid credentials' });
    }

    // Verify password
    if (!auth.verifyPassword(password, user.password)) {
      await auth.recordLoginAttempt({
        userId: user.id,
        email,
        ipAddress: clientIp,
        userAgent,
        success: false,
        failureReason: 'Invalid password'
      });

      // Check if this is the 5th failed attempt and warn
      const failedAttempts = await auth.getRecentFailedAttempts(email, 30);
      if (failedAttempts >= 4) {
        return res.status(401).json({
          error: 'Invalid credentials',
          warning: 'One more failed attempt will lock your account for 30 minutes'
        });
      }

      return res.status(401).json({ error: 'Invalid credentials' });
    }

    // Disabled accounts can't sign in
    if (user.isActive === false) {
      await auth.recordLoginAttempt({
        userId: user.id,
        email,
        ipAddress: clientIp,
        userAgent,
        success: false,
        failureReason: 'Account disabled'
      });
      return res.status(403).json({ error: 'This account has been disabled. Contact an administrator.' });
    }

    // Check 2FA if enabled
    if (user.twoFactorAuth?.isEnabled) {
      if (!twoFactorCode) {
        return res.status(403).json({
          error: 'Two-factor authentication required',
          requires2FA: true,
          methods: ['totp', 'backup']
        });
      }

      const isValid2FA = await auth.verify2FA(user.id, twoFactorCode);
      if (!isValid2FA) {
        await auth.recordLoginAttempt({
          userId: user.id,
          email,
          ipAddress: clientIp,
          userAgent,
          success: false,
          failureReason: 'Invalid 2FA code'
        });
        return res.status(401).json({ error: 'Invalid two-factor authentication code' });
      }
    }

    // Record successful login
    await auth.recordLoginAttempt({
      userId: user.id,
      email,
      ipAddress: clientIp,
      userAgent,
      success: true
    });
    await prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });

    // Create session
    const session = await auth.createSession(user.id, req);

    // Create refresh token
    const refreshToken = await auth.createRefreshToken(user.id, session.id);

    // Create access token
    const userPayload = auth.normalizeUserPayload(user);
    const accessToken = auth.createAccessToken(userPayload);

    // Record audit
    await recordAudit({
      userId: user.id,
      action: 'user:login',
      resource: 'User',
      status: 'success',
      details: `User logged in from ${clientIp}`
    });

    res.json({
      user: userPayload,
      accessToken,
      refreshToken: {
        id: refreshToken.id,
        token: refreshToken.token,
        expiresAt: refreshToken.expiresAt
      },
      session: {
        id: session.id,
        token: session.token,
        expiresAt: session.expiresAt
      }
    });

  } catch (error) {
    console.error('Login error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// ==================== REGISTER ====================
router.post('/register', async (req, res) => {
  try {
    const { error, value } = registerSchema.validate(req.body);
    if (error) {
      return res.status(400).json({ error: error.details[0].message });
    }

    const { email, username, password } = value;

    // Check if email exists
    const existingEmail = await prisma.user.findUnique({
      where: { email: email.toLowerCase() }
    });
    if (existingEmail) {
      return res.status(409).json({ error: 'Email already registered' });
    }

    // Check if username exists (if provided)
    if (username) {
      const existingUsername = await prisma.user.findUnique({
        where: { username: username.toLowerCase() }
      });
      if (existingUsername) {
        return res.status(409).json({ error: 'Username already taken' });
      }
    }

    // Hash password
    const hashedPassword = auth.hashPassword(password);

    // Get default role
    const defaultRole = await prisma.role.findUnique({
      where: { name: 'trader' }
    });

    // Create user
    const user = await prisma.user.create({
      data: {
        email: email.toLowerCase(),
        username: username ? username.toLowerCase() : null,
        password: hashedPassword,
        userRoles: defaultRole ? {
          create: {
            roleId: defaultRole.id
          }
        } : undefined,
        profile: {
          create: {
            displayName: username || email.split('@')[0],
            pipValue: 1.0,
            theme: 'dark'
          }
        }
      },
      include: {
        userRoles: {
          include: {
            role: {
              include: {
                permissions: { include: { permission: true } }
              }
            }
          }
        }
      }
    });

    // Create session and tokens
    const session = await auth.createSession(user.id, req);
    const refreshToken = await auth.createRefreshToken(user.id, session.id);
    const userPayload = auth.normalizeUserPayload(user);
    const accessToken = auth.createAccessToken(userPayload);

    // Ask the new user to confirm their email (non-blocking)
    let devVerifyUrl;
    try {
      const verification = await auth.createEmailVerificationToken(user.id);
      const verifyUrl = mailer.buildVerifyUrl(req.headers.origin, verification);
      const { delivered } = await mailer.sendVerificationEmail(user.email, verifyUrl);
      if (!delivered && process.env.NODE_ENV !== 'production') devVerifyUrl = verifyUrl;
    } catch (mailError) {
      console.error('Failed to send verification email:', mailError.message);
    }

    // Record audit
    await recordAudit({
      userId: user.id,
      action: 'user:register',
      resource: 'User',
      status: 'success',
      details: `New user registered: ${email}`
    });

    res.status(201).json({
      devVerifyUrl,
      user: userPayload,
      accessToken,
      refreshToken: {
        id: refreshToken.id,
        token: refreshToken.token,
        expiresAt: refreshToken.expiresAt
      },
      session: {
        id: session.id,
        token: session.token,
        expiresAt: session.expiresAt
      }
    });

  } catch (error) {
    console.error('Registration error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// ==================== REFRESH TOKEN ====================
router.post('/refresh', async (req, res) => {
  try {
    const { refreshTokenId, refreshToken } = req.body;

    if (!refreshTokenId || !refreshToken) {
      return res.status(400).json({ error: 'Refresh token required' });
    }

    // Verify refresh token
    const tokenData = await auth.verifyRefreshToken(refreshTokenId, refreshToken);
    if (!tokenData || tokenData.user?.isActive === false) {
      return res.status(401).json({ error: 'Invalid or expired refresh token' });
    }

    // Rotate refresh token (security best practice)
    const newRefreshToken = await auth.rotateRefreshToken(refreshTokenId, tokenData.userId);

    // Create new access token
    const userPayload = auth.normalizeUserPayload(tokenData.user);
    const accessToken = auth.createAccessToken(userPayload);

    res.json({
      accessToken,
      refreshToken: {
        id: newRefreshToken.id,
        token: newRefreshToken.token,
        expiresAt: newRefreshToken.expiresAt
      }
    });

  } catch (error) {
    console.error('Token refresh error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// ==================== LOGOUT ====================
router.post('/logout', async (req, res) => {
  try {
    const authData = await auth.authenticateRequest(req);
    const { sessionId } = req.body;

    // Invalidate session if provided
    if (sessionId) {
      await auth.invalidateSession(sessionId);
    }

    // Invalidate all sessions for the user if requested
    if (req.body.allSessions && authData) {
      await auth.invalidateAllUserSessions(authData.user.id);
      await auth.revokeAllUserRefreshTokens(authData.user.id);
    }

    // Record audit
    if (authData) {
      await recordAudit({
        userId: authData.user.id,
        action: 'user:logout',
        resource: 'User',
        status: 'success',
        details: req.body.allSessions ? 'Logged out from all sessions' : 'Logged out'
      });
    }

    res.json({ message: 'Logged out successfully' });

  } catch (error) {
    console.error('Logout error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// ==================== PASSWORD RECOVERY ====================

// Request password reset
router.post('/password/forgot', async (req, res) => {
  try {
    const { email } = req.body;
    if (!email || typeof email !== 'string') {
      return res.status(400).json({ error: 'Email required' });
    }

    const user = await prisma.user.findUnique({
      where: { email: email.toLowerCase() }
    });

    // Always return success to prevent email enumeration
    if (!user) {
      return res.json({
        message: 'If an account exists with this email, a password reset link has been sent'
      });
    }

    // Create password reset token and email the link
    const resetToken = await auth.createPasswordResetToken(user.id);
    const resetUrl = mailer.buildResetUrl(req.headers.origin, resetToken);
    let delivered = false;
    try {
      ({ delivered } = await mailer.sendPasswordResetEmail(user.email, resetUrl));
    } catch (mailError) {
      console.error('Failed to send password reset email:', mailError.message);
    }

    await recordAudit({
      userId: user.id,
      action: 'password:reset:request',
      resource: 'User',
      status: delivered ? 'success' : 'pending',
      details: delivered ? 'Password reset email sent' : 'Password reset requested (email not delivered)'
    });

    res.json({
      message: 'If an account exists with this email, a password reset link has been sent',
      // Local development without SMTP: hand the link back so the flow can be tested
      devResetUrl: process.env.NODE_ENV !== 'production' && !delivered ? resetUrl : undefined
    });

  } catch (error) {
    console.error('Password reset request error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Reset password with token
router.post('/password/reset', async (req, res) => {
  try {
    const { error, value } = passwordResetSchema.validate(req.body);
    if (error) {
      return res.status(400).json({ error: error.details[0].message });
    }

    const { tokenId, token, newPassword } = value;

    // Validate reset token
    const resetToken = await auth.validatePasswordResetToken(tokenId, token);
    if (!resetToken) {
      return res.status(400).json({ error: 'Invalid or expired reset token' });
    }

    // Hash new password
    const hashedPassword = auth.hashPassword(newPassword);

    // Update password
    await prisma.user.update({
      where: { id: resetToken.userId },
      data: { password: hashedPassword }
    });

    // Mark token as used
    await auth.usePasswordResetToken(tokenId);

    // Invalidate all sessions and refresh tokens for security
    await auth.invalidateAllUserSessions(resetToken.userId);
    await auth.revokeAllUserRefreshTokens(resetToken.userId);

    await recordAudit({
      userId: resetToken.userId,
      action: 'password:reset:complete',
      resource: 'User',
      status: 'success',
      details: 'Password reset completed'
    });

    res.json({ message: 'Password reset successful. Please log in with your new password.' });

  } catch (error) {
    console.error('Password reset error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// ==================== TWO-FACTOR AUTHENTICATION ====================

// Setup 2FA
router.post('/2fa/setup', auth.requireAuth(), async (req, res) => {
  try {
    const { method = 'totp' } = req.body;

    const setupData = await auth.setup2FA(req.authUser.id, method);

    // Generate QR code URL (for TOTP apps like Google Authenticator)
    const issuer = 'KrimsonTrader';
    const accountName = req.authUser.email;
    const qrCodeUrl = `otpauth://totp/${encodeURIComponent(issuer)}:${encodeURIComponent(accountName)}?secret=${setupData.secret}&issuer=${issuer}`;
    // Render the QR locally - sending the otpauth URL to a third-party QR service would leak the 2FA secret
    const qrCodeDataUrl = await QRCode.toDataURL(qrCodeUrl, { margin: 1, width: 220 });

    res.json({
      secret: setupData.secret,
      backupCodes: setupData.backupCodes,
      qrCodeUrl,
      qrCodeDataUrl,
      method
    });

  } catch (error) {
    console.error('2FA setup error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Verify and enable 2FA
router.post('/2fa/verify', auth.requireAuth(), async (req, res) => {
  try {
    const { error } = twoFactorVerifySchema.validate(req.body);
    if (error) {
      return res.status(400).json({ error: error.details[0].message });
    }

    const { code } = req.body;

    const success = await auth.verifyAndEnable2FA(req.authUser.id, code);
    if (!success) {
      return res.status(400).json({ error: 'Invalid verification code' });
    }

    await recordAudit({
      userId: req.authUser.id,
      action: '2fa:enable',
      resource: 'User',
      status: 'success',
      details: 'Two-factor authentication enabled'
    });

    res.json({ message: 'Two-factor authentication enabled successfully' });

  } catch (error) {
    console.error('2FA verification error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Disable 2FA
router.post('/2fa/disable', auth.requireAuth(), async (req, res) => {
  try {
    const { password } = req.body;

    // Verify password before disabling 2FA
    const user = await prisma.user.findUnique({
      where: { id: req.authUser.id }
    });

    if (!auth.verifyPassword(password, user.password)) {
      return res.status(401).json({ error: 'Invalid password' });
    }

    await auth.disable2FA(req.authUser.id);

    await recordAudit({
      userId: req.authUser.id,
      action: '2fa:disable',
      resource: 'User',
      status: 'success',
      details: 'Two-factor authentication disabled'
    });

    res.json({ message: 'Two-factor authentication disabled' });

  } catch (error) {
    console.error('2FA disable error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Get 2FA status
router.get('/2fa/status', auth.requireAuth(), async (req, res) => {
  try {
    const status = await auth.get2FAStatus(req.authUser.id);
    res.json(status);
  } catch (error) {
    console.error('2FA status error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// ==================== SESSION MANAGEMENT ====================

// Get active sessions
router.get('/sessions', auth.requireAuth(), async (req, res) => {
  try {
    const current = String(req.query.current || '');
    const sessions = await auth.getActiveSessions(req.authUser.id);
    res.json({
      sessions: sessions.map(s => ({
        id: s.id,
        ipAddress: s.ipAddress,
        userAgent: s.userAgent,
        lastActivity: s.lastActivity,
        expiresAt: s.expiresAt,
        isCurrent: s.id === current
      }))
    });
  } catch (error) {
    console.error('Sessions error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Revoke specific session
router.delete('/sessions/:id', auth.requireAuth(), async (req, res) => {
  try {
    const sessionId = req.params.id;

    // Verify session belongs to user
    const session = await prisma.session.findUnique({
      where: { id: sessionId }
    });

    if (!session || session.userId !== req.authUser.id) {
      return res.status(404).json({ error: 'Session not found' });
    }

    await auth.invalidateSession(sessionId);

    res.json({ message: 'Session revoked' });
  } catch (error) {
    console.error('Session revoke error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// ==================== CHANGE PASSWORD ====================
router.post('/password/change', auth.requireAuth(), async (req, res) => {
  try {
    const { currentPassword, newPassword } = req.body;

    if (!currentPassword || !newPassword) {
      return res.status(400).json({ error: 'Current password and new password required' });
    }

    // Validate new password - minimum 6 characters
    if (newPassword.length < 6) {
      return res.status(400).json({
        error: 'Password must be at least 8 characters long'
      });
    }

    // Get user with current password
    const user = await prisma.user.findUnique({
      where: { id: req.authUser.id }
    });

    // Verify current password
    if (!auth.verifyPassword(currentPassword, user.password)) {
      return res.status(401).json({ error: 'Current password is incorrect' });
    }

    // Update password
    await prisma.user.update({
      where: { id: req.authUser.id },
      data: { password: auth.hashPassword(newPassword) }
    });

    // Invalidate all sessions except current
    const allSessions = await auth.getActiveSessions(req.authUser.id);
    const currentSessionHeader = req.headers['x-session-token'];
    const currentSessionId = currentSessionHeader?.split('.')[0];

    for (const session of allSessions) {
      if (session.id !== currentSessionId) {
        await auth.invalidateSession(session.id);
      }
    }

    await recordAudit({
      userId: req.authUser.id,
      action: 'password:change',
      resource: 'User',
      status: 'success',
      details: 'Password changed successfully'
    });

    res.json({ message: 'Password changed successfully' });

  } catch (error) {
    console.error('Password change error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// ==================== DEVICES ====================

// Sign out every other device (keeps the caller's session)
router.post('/sessions/revoke-others', auth.requireAuth(), async (req, res) => {
  try {
    const current = String(req.body.currentSessionId || '');
    const sessions = await prisma.session.findMany({
      where: { userId: req.authUser.id, isValid: true, id: { not: current } },
      select: { id: true }
    });
    for (const s of sessions) await auth.invalidateSession(s.id);
    // Refresh tokens issued before sessions were tracked have no sessionId - revoke those too
    await prisma.refreshToken.updateMany({
      where: { userId: req.authUser.id, isRevoked: false, OR: [{ sessionId: null }, { sessionId: { not: current } }] },
      data: { isRevoked: true }
    });
    await recordAudit({ userId: req.authUser.id, action: 'session:revoke-others', resource: 'Session', status: 'success', details: `Signed out ${sessions.length} other device(s)` });
    res.json({ revoked: sessions.length });
  } catch (error) {
    console.error('Revoke other sessions error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// ==================== EMAIL VERIFICATION ====================

router.post('/email/verify', async (req, res) => {
  try {
    const { id, token } = req.body || {};
    if (typeof id !== 'string' || typeof token !== 'string') {
      return res.status(400).json({ error: 'Invalid verification link' });
    }
    const userId = await auth.verifyEmailToken(id, token);
    if (!userId) return res.status(400).json({ error: 'This verification link is invalid or has expired' });
    await recordAudit({ userId, action: 'user:email-verified', resource: 'User', status: 'success', details: 'Email address verified' });
    res.json({ message: 'Email verified' });
  } catch (error) {
    console.error('Email verify error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

router.post('/email/resend', auth.requireAuth(), async (req, res) => {
  try {
    const user = await prisma.user.findUnique({ where: { id: req.authUser.id } });
    if (!user) return res.status(404).json({ error: 'User not found' });
    if (user.emailVerified) return res.json({ message: 'Email already verified', alreadyVerified: true });
    const verification = await auth.createEmailVerificationToken(user.id);
    const verifyUrl = mailer.buildVerifyUrl(req.headers.origin, verification);
    const { delivered } = await mailer.sendVerificationEmail(user.email, verifyUrl);
    res.json({
      message: 'Verification email sent',
      devVerifyUrl: !delivered && process.env.NODE_ENV !== 'production' ? verifyUrl : undefined
    });
  } catch (error) {
    console.error('Email resend error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

router.get('/me', auth.requireAuth(), async (req, res) => {
  try {
    const user = await prisma.user.findUnique({ where: { id: req.authUser.id }, select: { emailVerified: true, createdAt: true } });
    res.json(user);
  } catch (error) {
    res.status(500).json({ error: 'Internal server error' });
  }
});

// ==================== YOUR DATA ====================

// Download everything stored about the signed-in user (no password hashes or secrets)
router.get('/account/export', auth.requireAuth(), async (req, res) => {
  try {
    const user = await prisma.user.findUnique({
      where: { id: req.authUser.id },
      include: {
        profile: true,
        userRoles: { include: { role: true } },
        trades: { include: { notes: true, images: true }, orderBy: { startDate: 'asc' } },
        playbookSetups: true,
        journalEntries: { orderBy: { date: 'asc' } },
      }
    });
    if (!user) return res.status(404).json({ error: 'User not found' });
    const parse = (v) => { try { return v ? JSON.parse(v) : []; } catch { return []; } };
    const p = user.profile;
    const data = {
      exportedAt: new Date().toISOString(),
      account: {
        email: user.email,
        username: user.username,
        emailVerified: user.emailVerified,
        createdAt: user.createdAt,
        roles: user.userRoles.map((ur) => ur.role.name),
      },
      profile: p && {
        displayName: p.displayName, pipValue: p.pipValue, theme: p.theme, startingBalance: p.startingBalance,
        dailyLossLimit: p.dailyLossLimit, maxTradesPerDay: p.maxTradesPerDay, monthlyTarget: p.monthlyTarget, maxRiskPct: p.maxRiskPct,
      },
      trades: user.trades.map(({ userId: _userId, mistakes, rulesChecked, ...t }) => ({ ...t, mistakes: parse(mistakes), rulesChecked: parse(rulesChecked) })),
      playbook: user.playbookSetups.map(({ userId: _userId, rules, ...setup }) => ({ ...setup, rules: parse(rules) })),
      journal: user.journalEntries.map(({ userId: _userId, ...entry }) => entry),
    };
    await recordAudit({ userId: user.id, action: 'account:export', resource: 'User', status: 'success', details: `Exported ${data.trades.length} trades` });
    res.setHeader('Content-Disposition', `attachment; filename="krimson-export-${new Date().toISOString().slice(0, 10)}.json"`);
    res.json(data);
  } catch (error) {
    console.error('Account export error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Permanently delete the signed-in user's account (requires the current password)
router.post('/account/delete', auth.requireAuth(), async (req, res) => {
  try {
    const { password } = req.body || {};
    const user = await prisma.user.findUnique({ where: { id: req.authUser.id }, include: { userRoles: { include: { role: true } } } });
    if (!user) return res.status(404).json({ error: 'User not found' });
    if (typeof password !== 'string' || !auth.verifyPassword(password, user.password)) {
      return res.status(401).json({ error: 'Incorrect password' });
    }
    const isAdminUser = user.userRoles.some((ur) => ur.role.name === 'admin');
    if (isAdminUser) {
      const otherAdmins = await prisma.user.count({
        where: { id: { not: user.id }, isActive: true, userRoles: { some: { role: { name: 'admin' } } } }
      });
      if (otherAdmins === 0) {
        return res.status(400).json({ error: 'You are the only active admin. Make someone else an admin before deleting your account.' });
      }
    }
    await recordAudit({ userId: null, action: 'account:delete', resource: `User:${user.id}`, status: 'success', details: `Account ${user.email} deleted by its owner` });
    await prisma.user.delete({ where: { id: user.id } });
    res.json({ message: 'Account deleted' });
  } catch (error) {
    console.error('Account delete error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

module.exports = router;
