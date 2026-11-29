const { request, app, prisma, register, loginAdmin, gql, sampleTrade } = require('./helpers');

afterAll(() => prisma.$disconnect());

describe('Removed legacy endpoints stay gone', () => {
  test.each([
    ['post', '/api/trades/reset'],
    ['post', '/api/trades/users/1/roles'],
    ['post', '/api/trades/roles'],
    ['post', '/api/trades/permissions'],
    ['post', '/api/trades/roles/1/permissions'],
    ['post', '/api/trades/users'],
    ['post', '/api/trades/generator/start'],
    ['get', '/api/trades'],
  ])('%s %s -> 404', async (method, path) => {
    const res = await request(app)[method](path).send({ roleId: 1 });
    expect(res.status).toBe(404);
  });
});

describe('Authorization', () => {
  test('GraphQL trade queries require authentication', async () => {
    const body = await gql(null, '{ allTrades { id } }');
    expect(body.errors[0].message).toBe('Authentication required');
  });

  test('a user cannot read or edit another user\'s trade', async () => {
    const owner = await register();
    const other = await register();
    const created = await gql(owner.token, 'mutation($i: TradeInput!){ createTrade(input:$i){ id } }', { i: sampleTrade() });
    const id = created.data.createTrade.id;

    const read = await gql(other.token, 'query($id: ID!){ trade(id:$id){ id } }', { id });
    expect(read.errors[0].message).toBe('Trade access denied');

    const del = await gql(other.token, 'mutation($id: ID!){ deleteTrade(id:$id) }', { id });
    expect(del.errors[0].message).toBe('Trade access denied');

    const others = await gql(other.token, '{ allTrades { id } }');
    expect(others.data.allTrades).toHaveLength(0);
  });

  test('non-admins get 403 from the admin API and audit logs', async () => {
    const user = await register();
    const admin = await request(app).get('/api/admin/users').set('Authorization', `Bearer ${user.token}`);
    expect(admin.status).toBe(403);
    const audit = await request(app).get('/api/trades/audit/overview').set('Authorization', `Bearer ${user.token}`);
    expect(audit.status).toBe(403);
  });

  test('admins can list users but cannot demote themselves', async () => {
    const admin = await loginAdmin();
    const list = await request(app).get('/api/admin/users').set('Authorization', `Bearer ${admin.token}`);
    expect(list.status).toBe(200);
    const me = list.body.users.find((u) => u.email === process.env.ADMIN_EMAIL);
    const demote = await request(app)
      .put(`/api/admin/users/${me.id}/roles`)
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ roles: ['trader'] });
    expect(demote.status).toBe(400);
  });

  test('disabled accounts cannot sign in', async () => {
    const admin = await loginAdmin();
    const user = await register();
    await request(app).patch(`/api/admin/users/${user.user.id}`).set('Authorization', `Bearer ${admin.token}`).send({ isActive: false });
    const res = await request(app).post('/api/auth/login').send({ email: user.email, password: user.password });
    expect(res.status).toBe(403);
  });
});
