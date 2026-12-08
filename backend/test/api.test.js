process.env.DATA_DRIVER = 'memory';
process.env.STORE_PATH = ':memory';
process.env.JWT_SECRET = 'test-secret-test-secret-test-secret';
process.env.BANK_ENCRYPTION_KEY = 'test-bank-key-test-bank-key';
process.env.PAYMENT_MODE = 'test';
process.env.NODE_ENV = 'test';
delete process.env.SEED_DEMO;
delete process.env.REDIS_URL;
delete process.env.RAZORPAY_KEY_ID;
delete process.env.RAZORPAY_KEY_SECRET;

const test = require('node:test');
const assert = require('node:assert/strict');
const bcrypt = require('bcrypt');
const { createApp } = require('../src/app');
const store = require('../src/store');

let server;
let base;

async function api(path, { method = 'GET', body, cookie } = {}) {
  const response = await fetch(`${base}${path}`, {
    method,
    headers: {
      'content-type': 'application/json',
      ...(cookie ? { cookie } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await response.json().catch(() => ({}));
  const cookies = typeof response.headers.getSetCookie === 'function' ? response.headers.getSetCookie() : [];
  const raw = cookies[0] || response.headers.get('set-cookie') || '';
  return { status: response.status, data, cookie: raw ? raw.split(';')[0] : cookie };
}

test.before(async () => {
  server = createApp().listen(0);
  base = `http://127.0.0.1:${server.address().port}`;
});

test.beforeEach(() => {
  store.reset();
});

test.after(async () => {
  await new Promise((resolve) => server.close(resolve));
});

test('runs publishing, payment, royalty, and payout workflows', async () => {
  const author = await api('/register', {
    method: 'POST',
    body: { username: 'leela', email: 'leela@example.com', password: 'password123', role: 'author' },
  });
  assert.equal(author.status, 201);
  assert.equal(author.data.role, 'author');

  const customer = await api('/register', {
    method: 'POST',
    body: { username: 'kabir', email: 'kabir@example.com', password: 'password123', role: 'customer' },
  });
  assert.equal(customer.status, 201);

  const adminUser = store.createUser({
    username: 'mira',
    email: 'mira@example.com',
    passwordHash: await bcrypt.hash('password123', 10),
    role: 'admin',
  });
  assert.ok(adminUser.id);
  const admin = await api('/admin/login', {
    method: 'POST',
    body: { email: 'mira@example.com', password: 'password123' },
  });
  assert.equal(admin.status, 200);

  const deniedPortal = await api('/admin/login', {
    method: 'POST',
    body: { email: 'kabir@example.com', password: 'password123' },
  });
  assert.equal(deniedPortal.status, 403);

  const categories = await api('/categories');
  const categoryId = categories.data.categories[0].id;
  const pdf = `data:application/pdf;base64,${Buffer.from('%PDF-1.4\n%test file').toString('base64')}`;

  const created = await api('/manuscripts', {
    method: 'POST',
    cookie: author.cookie,
    body: {
      title: 'North Window',
      description: 'A winter novel',
      categoryId,
      metadata: { priceRupees: '500.00', stock: 12, language: 'English' },
      documentDataUrl: pdf,
    },
  });
  assert.equal(created.status, 201);
  const manuscriptId = created.data.id;

  const customerBlocked = await api('/manuscripts', { cookie: customer.cookie });
  assert.equal(customerBlocked.status, 403);

  const skipped = await api(`/manuscripts/${manuscriptId}/transition`, {
    method: 'POST',
    cookie: admin.cookie,
    body: { status: 'APPROVED' },
  });
  assert.equal(skipped.status, 409);

  const submitted = await api(`/manuscripts/${manuscriptId}/transition`, {
    method: 'POST',
    cookie: author.cookie,
    body: { status: 'SUBMITTED' },
  });
  assert.equal(submitted.status, 200);

  for (const status of ['UNDER_REVIEW', 'APPROVED', 'IN_PRODUCTION', 'PUBLISHED']) {
    const step = await api(`/manuscripts/${manuscriptId}/transition`, {
      method: 'POST',
      cookie: admin.cookie,
      body: { status, note: `Moved to ${status}` },
    });
    assert.equal(step.status, 200, step.data.message);
    assert.equal(step.data.status, status);
  }

  const published = await api(`/manuscripts/${manuscriptId}`, { cookie: admin.cookie });
  const bookId = published.data.bookId;
  assert.ok(bookId);

  await api('/royalty-agreements', {
    method: 'POST',
    cookie: admin.cookie,
    body: { authorId: author.data.id, bookId, rateBps: 1500, effectiveFrom: '2020-01-01T00:00:00.000Z' },
  });

  const cart = await api('/add-to-cart', {
    method: 'POST',
    cookie: customer.cookie,
    body: { bookId, quantity: 2, price: 1 },
  });
  assert.equal(cart.status, 200);
  assert.equal(cart.data.totalPaise, 100000);

  const order = await api('/orders', {
    method: 'POST',
    cookie: customer.cookie,
    body: { shipping: { name: 'Kabir', line1: '12 Press Lane', city: 'Pune', postalCode: '411001', phone: '9999999999' } },
  });
  assert.equal(order.status, 201);

  const unsigned = await api('/confirm-payment', {
    method: 'POST',
    cookie: customer.cookie,
    body: { paymentId: 'pay_fake', orderId: order.data.id },
  });
  assert.equal(unsigned.status, 400);

  const paid = await api('/payments/test-capture', {
    method: 'POST',
    cookie: customer.cookie,
    body: { orderId: order.data.id },
  });
  assert.equal(paid.status, 200);
  assert.equal(paid.data.mode, 'test');
  assert.equal(paid.data.duplicate, false);

  const again = await api('/payments/test-capture', {
    method: 'POST',
    cookie: customer.cookie,
    body: { orderId: order.data.id },
  });
  assert.equal(again.data.duplicate, true);

  const ledger = await api('/royalties/ledger', { cookie: author.cookie });
  assert.equal(ledger.data.total, 1);
  assert.equal(ledger.data.items[0].amountPaise, 15000);
  assert.equal(ledger.data.items[0].rateBps, 1500);

  const hidden = await api('/royalties/ledger', { cookie: customer.cookie });
  assert.equal(hidden.status, 403);

  const payout = await api('/payouts', {
    method: 'POST',
    cookie: author.cookie,
    body: { amountPaise: 5000 },
  });
  assert.equal(payout.status, 201);

  const tooMuch = await api('/payouts', {
    method: 'POST',
    cookie: author.cookie,
    body: { amountPaise: 20000 },
  });
  assert.equal(tooMuch.status, 409);

  for (const status of ['APPROVED', 'PROCESSING']) {
    const step = await api(`/payouts/${payout.data.id}/transition`, {
      method: 'POST',
      cookie: admin.cookie,
      body: { status },
    });
    assert.equal(step.status, 200, step.data.message);
  }
  const paidOut = await api(`/payouts/${payout.data.id}/transition`, {
    method: 'POST',
    cookie: admin.cookie,
    body: { status: 'PAID', reference: 'UTR-TEST-1' },
  });
  assert.equal(paidOut.status, 200);
  assert.equal(paidOut.data.mode, 'manual');

  const authorView = await api('/analytics/author', { cookie: author.cookie });
  assert.equal(authorView.data.booksSold, 2);
  assert.equal(authorView.data.royaltiesEarnedPaise, 15000);

  const refund = await api(`/orders/${order.data.id}/refund`, {
    method: 'POST',
    cookie: admin.cookie,
  });
  assert.equal(refund.status, 200);
  assert.equal(refund.data.status, 'REFUNDED');

  const afterRefund = await api('/royalties/ledger', { cookie: admin.cookie });
  const net = afterRefund.data.items.reduce((sum, entry) => sum + entry.amountPaise, 0);
  assert.equal(net, -5000);
  const book = await api(`/books/${bookId}`);
  assert.equal(book.data.stock, 12);

  const dashboard = await api('/analytics/admin', { cookie: admin.cookie });
  assert.equal(dashboard.status, 200);
  assert.equal(dashboard.data.totalPublishedBooks, 1);
  const customerDashboard = await api('/analytics/admin', { cookie: customer.cookie });
  assert.equal(customerDashboard.status, 403);
});
