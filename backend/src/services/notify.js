const store = require('../store');

const queue = [];
let draining = false;

function enqueue(task) {
  queue.push(task);
  if (!draining) {
    draining = true;
    drain();
  }
}

async function drain() {
  try {
    while (queue.length) {
    const task = queue.shift();
    try {
      await task();
    } catch (error) {
      console.error('Notification delivery failed:', error.message);
    }
  }
  } finally {
    draining = false;
  }
}

function notifyUser(userId, { type, title, body }) {
  if (!userId) return null;
  const row = store.createNotification({ userId, type, title, body });
  enqueue(async () => {
    if (!process.env.REDIS_URL) return;
    const { createClient } = require('redis');
    const client = createClient({ url: process.env.REDIS_URL });
    client.on('error', () => {});
    await client.connect();
    await client.lPush('publishflow:notifications', JSON.stringify({ id: row.id, userId, type }));
    await client.quit();
  });
  return row;
}

function flushNotifications() {
  return drain();
}

module.exports = { notifyUser, flushNotifications };
