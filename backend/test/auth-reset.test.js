process.env.DATA_DRIVER = 'memory';
process.env.STORE_PATH = ':memory';
process.env.JWT_SECRET = 'test-secret-test-secret-test-secret';
process.env.BANK_ENCRYPTION_KEY = 'test-bank-key-test-bank-key';
process.env.PAYMENT_MODE = 'test';
process.env.NODE_ENV = 'test';
delete process.env.SEED_DEMO;
delete process.env.ALLOW_DEV_RESET_TOKEN;

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');
const bcrypt = require('bcrypt');
const { createApp } = require('../src/app');
const store = require('../src/store');
const platform = require('../src/services/platform');

function sha256(value) {
  return crypto.createHash('sha256').update(value).digest('hex');
}

test('expired and reused password reset tokens are rejected', async () => {
  store.reset();
  const user = store.createUser({
    username: 'ada',
    email: 'ada@example.com',
    passwordHash: await bcrypt.hash('old-password-1', 4),
    role: 'admin',
  });
  store.createReset({
    userId: user.id,
    tokenHash: sha256('expired-token'),
    expiresAt: new Date(Date.now() - 60 * 1000).toISOString(),
  });
  await assert.rejects(
    () => platform.resetPassword({ token: 'expired-token', newPassword: 'new-password-1' }),
    (error) => error.status === 400,
  );

  store.createReset({
    userId: user.id,
    tokenHash: sha256('fresh-token'),
    expiresAt: new Date(Date.now() + 15 * 60 * 1000).toISOString(),
  });
  const updated = await platform.resetPassword({ token: 'fresh-token', newPassword: 'new-password-1' });
  assert.equal(updated.message, 'Password updated');
  await assert.rejects(
    () => platform.resetPassword({ token: 'fresh-token', newPassword: 'another-password-1' }),
    (error) => error.status === 400,
  );
});

test('a disallowed browser origin is not a server error', async () => {
  const server = createApp().listen(0);
  try {
    const response = await fetch(`http://127.0.0.1:${server.address().port}/health`, {
      headers: { Origin: 'https://evil.example' },
    });
    assert.notEqual(response.status, 500);
    assert.equal(response.headers.get('access-control-allow-origin'), null);
    assert.equal(response.status, 200);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
