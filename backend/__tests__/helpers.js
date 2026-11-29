// Shared helpers for the API tests.
const request = require('supertest');
const app = require('../server');
const prisma = require('../lib/db');
const { bootstrap } = require('../lib/bootstrap');

let counter = 0;
const uniqueEmail = (prefix = 'user') => `${prefix}.${Date.now()}.${++counter}@example.com`;

async function register(overrides = {}) {
  const body = { email: uniqueEmail(), password: 'Password123!', ...overrides };
  const res = await request(app).post('/api/auth/register').send(body);
  if (res.status !== 201) throw new Error(`register failed: ${res.status} ${JSON.stringify(res.body)}`);
  return { ...res.body, email: body.email, password: body.password, token: res.body.accessToken };
}

async function login(email, password) {
  return request(app).post('/api/auth/login').send({ email, password });
}

async function loginAdmin() {
  await bootstrap();
  const res = await login(process.env.ADMIN_EMAIL, process.env.ADMIN_PASSWORD);
  if (res.status !== 200) throw new Error(`admin login failed: ${res.status}`);
  return { ...res.body, token: res.body.accessToken };
}

async function gql(token, query, variables = {}) {
  const res = await request(app)
    .post('/graphql')
    .set(token ? { Authorization: `Bearer ${token}` } : {})
    .send({ query, variables });
  return res.body;
}

const sampleTrade = (overrides = {}) => ({
  asset: 'EUR/USD',
  entry: 1.0842,
  exit: 1.0884,
  direction: 'long',
  status: 'winner',
  startDate: '2026-11-02T08:15:00.000Z',
  endDate: '2026-11-02T11:20:00.000Z',
  stopLoss: 1.082,
  positionSize: 100000,
  fees: 7,
  setup: 'London breakout',
  mistakes: [],
  ...overrides,
});

module.exports = { app, request, prisma, uniqueEmail, register, login, loginAdmin, gql, sampleTrade };
