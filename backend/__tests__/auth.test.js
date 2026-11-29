const { request, app, prisma, register, login } = require('./helpers');

afterAll(() => prisma.$disconnect());

const qs = (url) => Object.fromEntries(new URL(url).searchParams);

describe('Registration & login', () => {
  test('register returns tokens and a verification link in development', async () => {
    const user = await register({ username: 'reg' + Date.now() });
    expect(user.token).toEqual(expect.any(String));
    expect(user.refreshToken.id).toEqual(expect.any(String));
    expect(user.devVerifyUrl).toMatch(/\/verify-email\?id=/);
  });

  test('login works with email or username; wrong password is 401', async () => {
    const username = 'lg' + Date.now();
    const user = await register({ username });
    expect((await login(user.email, user.password)).status).toBe(200);
    expect((await login(username, user.password)).status).toBe(200);
    const bad = await login(user.email, 'WrongPassword1');
    expect(bad.status).toBe(401);
    expect(bad.body.error).toBe('Invalid credentials');
  });
});

describe('Tokens & sessions', () => {
  test('refresh rotates the token and the old one stops working', async () => {
    const user = await register();
    const first = await request(app).post('/api/auth/refresh').send({ refreshTokenId: user.refreshToken.id, refreshToken: user.refreshToken.token });
    expect(first.status).toBe(200);
    expect(first.body.accessToken).toEqual(expect.any(String));
    const replay = await request(app).post('/api/auth/refresh').send({ refreshTokenId: user.refreshToken.id, refreshToken: user.refreshToken.token });
    expect(replay.status).toBe(401);
  });

  test('signing out other devices revokes their refresh tokens but keeps the current one', async () => {
    const user = await register();
    const other = (await login(user.email, user.password)).body;

    const list = await request(app).get(`/api/auth/sessions?current=${user.session.id}`).set('Authorization', `Bearer ${user.token}`);
    expect(list.body.sessions.length).toBe(2);
    expect(list.body.sessions.filter((s) => s.isCurrent)).toHaveLength(1);

    const res = await request(app).post('/api/auth/sessions/revoke-others').set('Authorization', `Bearer ${user.token}`).send({ currentSessionId: user.session.id });
    expect(res.body.revoked).toBe(1);

    const otherRefresh = await request(app).post('/api/auth/refresh').send({ refreshTokenId: other.refreshToken.id, refreshToken: other.refreshToken.token });
    expect(otherRefresh.status).toBe(401);
    const mineRefresh = await request(app).post('/api/auth/refresh').send({ refreshTokenId: user.refreshToken.id, refreshToken: user.refreshToken.token });
    expect(mineRefresh.status).toBe(200);
  });
});

describe('Email verification', () => {
  test('verifying the emailed link marks the account verified (once)', async () => {
    const user = await register();
    const { id, token } = qs(user.devVerifyUrl);
    expect((await request(app).post('/api/auth/email/verify').send({ id, token })).status).toBe(200);
    expect((await request(app).post('/api/auth/email/verify').send({ id, token })).status).toBe(400);
    const me = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${user.token}`);
    expect(me.body.emailVerified).toBe(true);
  });
});

describe('Password reset', () => {
  test('forgot -> reset -> login with the new password', async () => {
    const user = await register();
    const forgot = await request(app).post('/api/auth/password/forgot').send({ email: user.email });
    expect(forgot.status).toBe(200);
    const { tokenId, token } = qs(forgot.body.devResetUrl);
    const reset = await request(app).post('/api/auth/password/reset').send({ tokenId, token, newPassword: 'BrandNew123!' });
    expect(reset.status).toBe(200);
    expect((await login(user.email, user.password)).status).toBe(401);
    expect((await login(user.email, 'BrandNew123!')).status).toBe(200);
  });

  test('unknown emails get the same response (no account enumeration)', async () => {
    const res = await request(app).post('/api/auth/password/forgot').send({ email: 'nobody@test.local' });
    expect(res.status).toBe(200);
    expect(res.body.devResetUrl).toBeUndefined();
  });
});

describe('Your data', () => {
  test('export contains the user\'s data and no secrets', async () => {
    const user = await register();
    const res = await request(app).get('/api/auth/account/export').set('Authorization', `Bearer ${user.token}`);
    expect(res.status).toBe(200);
    expect(res.body.account.email).toBe(user.email);
    expect(Array.isArray(res.body.trades)).toBe(true);
    expect(JSON.stringify(res.body)).not.toMatch(/password|\$[0-9a-f]{32}/i);
  });

  test('delete requires the password and removes the account', async () => {
    const user = await register();
    const wrong = await request(app).post('/api/auth/account/delete').set('Authorization', `Bearer ${user.token}`).send({ password: 'nope' });
    expect(wrong.status).toBe(401);
    const ok = await request(app).post('/api/auth/account/delete').set('Authorization', `Bearer ${user.token}`).send({ password: user.password });
    expect(ok.status).toBe(200);
    expect((await login(user.email, user.password)).status).toBe(401);
  });
});
