const { prisma, register, gql, sampleTrade } = require('./helpers');

afterAll(() => prisma.$disconnect());

const FIELDS = 'id asset pnl rMultiple mistakes setup actualPnl followedPlan rulesChecked imageCount noteCount';
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

describe('Trades', () => {
  test('create keeps forex precision and computes R', async () => {
    const user = await register();
    const res = await gql(user.token, `mutation($i: TradeInput!){ createTrade(input:$i){ ${FIELDS} } }`, {
      i: sampleTrade({ asset: 'eur/usd', mistakes: ['Early exit'], followedPlan: true, rulesChecked: ['Clear range'] }),
    });
    const t = res.data.createTrade;
    expect(t.asset).toBe('EUR/USD');
    expect(t.pnl).toBeCloseTo(0.0042, 6); // not rounded to 0.00
    expect(t.rMultiple).toBeCloseTo(1.91, 2);
    expect(t.mistakes).toEqual(['Early exit']);
    expect(t.followedPlan).toBe(true);
    expect(t.rulesChecked).toEqual(['Clear range']);
  });

  test('updating without images keeps the stored screenshots', async () => {
    const user = await register();
    const created = await gql(user.token, 'mutation($i: TradeInput!){ createTrade(input:$i){ id imageCount } }', {
      i: sampleTrade({ images: [{ url: PNG, timeframe: '4H' }] }),
    });
    expect(created.data.createTrade.imageCount).toBe(1);
    const id = created.data.createTrade.id;
    const updated = await gql(user.token, 'mutation($id: ID!, $i: TradeInput!){ updateTrade(id:$id, input:$i){ imageCount } }', {
      id, i: sampleTrade({ review: 'edited' }),
    });
    expect(updated.data.updateTrade.imageCount).toBe(1);
  });

  test('pips are never invented when not provided', async () => {
    const user = await register();
    const res = await gql(user.token, 'mutation($i: TradeInput!){ createTrade(input:$i){ pips } }', { i: sampleTrade() });
    expect(res.data.createTrade.pips).toBeNull();
  });

  test('notes return ISO timestamps', async () => {
    const user = await register();
    const t = await gql(user.token, 'mutation($i: TradeInput!){ createTrade(input:$i){ id } }', { i: sampleTrade() });
    const note = await gql(user.token, 'mutation($t: ID!){ createNote(tradeId:$t, content:"hi"){ createdAt } }', { t: t.data.createTrade.id });
    expect(new Date(note.data.createNote.createdAt).toISOString()).toBe(note.data.createNote.createdAt);
  });
});

describe('Import', () => {
  test('imports valid rows and reports invalid ones', async () => {
    const user = await register();
    const res = await gql(user.token, 'mutation($i: [TradeInput!]!){ importTrades(input:$i){ imported rejected errors { row message } } }', {
      i: [sampleTrade(), sampleTrade({ asset: 'XAU/USD', actualPnl: 512.5 }), sampleTrade({ entry: -5 })],
    });
    expect(res.data.importTrades.imported).toBe(2);
    expect(res.data.importTrades.rejected).toBe(1);
    expect(res.data.importTrades.errors[0].row).toBe(3);
    const all = await gql(user.token, '{ allTrades { asset actualPnl } }');
    expect(all.data.allTrades.find((t) => t.asset === 'XAU/USD').actualPnl).toBe(512.5);
  });

  test('load demo trades adds trades and a playbook once', async () => {
    const user = await register();
    const first = await gql(user.token, 'mutation{ loadDemoTrades }');
    expect(first.data.loadDemoTrades).toBe(10);
    const again = await gql(user.token, 'mutation{ loadDemoTrades }');
    expect(again.data.loadDemoTrades).toBe(0);
    const pb = await gql(user.token, '{ playbook { name rules } }');
    expect(pb.data.playbook.length).toBe(5);
  });
});

describe('Playbook & journal', () => {
  test('renaming a setup re-tags its trades', async () => {
    const user = await register();
    const created = await gql(user.token, 'mutation($i: PlaybookInput!){ savePlaybookSetup(input:$i){ id name rules } }', {
      i: { name: 'ORB', rules: ['Wait 15m', 'Volume'] },
    });
    expect(created.data.savePlaybookSetup.rules).toEqual(['Wait 15m', 'Volume']);
    await gql(user.token, 'mutation($i: TradeInput!){ createTrade(input:$i){ id } }', { i: sampleTrade({ setup: 'ORB' }) });
    await gql(user.token, 'mutation($i: PlaybookInput!){ savePlaybookSetup(input:$i){ name } }', {
      i: { id: created.data.savePlaybookSetup.id, name: 'Opening range breakout', rules: [] },
    });
    const all = await gql(user.token, '{ allTrades { setup } }');
    expect(all.data.allTrades[0].setup).toBe('Opening range breakout');
  });

  test('journal entries upsert by date', async () => {
    const user = await register();
    const save = (premarket) => gql(user.token, 'mutation($i: JournalInput!){ saveJournalEntry(input:$i){ date premarket mood } }', {
      i: { date: '2026-11-20', premarket, mood: 4 },
    });
    await save('Plan A');
    await save('Plan B');
    const list = await gql(user.token, '{ journal { date premarket } }');
    expect(list.data.journal).toEqual([{ date: '2026-11-20', premarket: 'Plan B' }]);
  });
});

describe('Profile', () => {
  test('partial updates keep the other fields', async () => {
    const user = await register();
    await gql(user.token, 'mutation{ updateProfile(input:{ pipValue: 10, startingBalance: 25000, dailyLossLimit: 500 }){ pipValue } }');
    const res = await gql(user.token, 'mutation{ updateProfile(input:{ theme: "light" }){ pipValue theme startingBalance dailyLossLimit } }');
    expect(res.data.updateProfile).toEqual({ pipValue: 10, theme: 'light', startingBalance: 25000, dailyLossLimit: 500 });
  });
});
