const fs = require('fs');
const path = require('path');
const { randomUUID } = require('crypto');
const { HttpError } = require('../httpError');

const now = () => new Date().toISOString();

function blank() {
  return {
    users: [],
    profiles: [],
    documents: [],
    categories: [],
    books: [],
    manuscripts: [],
    events: [],
    agreements: [],
    carts: [],
    orders: [],
    payments: [],
    ledger: [],
    payouts: [],
    payoutEvents: [],
    notifications: [],
    audit: [],
    resets: [],
    settings: { publisherName: 'PublishFlow', defaultRoyaltyBps: 1500, lowStockThreshold: 5 },
  };
}

let data = blank();
let inTx = false;
let mongoCollection = null;
let driverName = 'memory';
let writeChain = Promise.resolve();

function storePath() {
  return process.env.STORE_PATH || path.join(__dirname, '../../data/dev-store.json');
}

function clone(value) {
  return structuredClone(value);
}

function save() {
  if (inTx) return;
  if (mongoCollection) {
    const snapshot = JSON.parse(JSON.stringify(data));
    writeChain = writeChain
      .then(() => mongoCollection.updateOne(
        { _id: 'state' },
        { $set: { data: snapshot, updatedAt: new Date() } },
        { upsert: true },
      ))
      .catch((error) => console.error('Mongo save failed', error));
    return;
  }
  const target = storePath();
  if (target === ':memory') return;
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, JSON.stringify(data));
}

async function ready() {
  const uri = process.env.MONGODB_URI;
  if (!uri || mongoCollection) return;
  const { MongoClient } = require('mongodb');
  const client = new MongoClient(uri);
  await client.connect();
  mongoCollection = client.db(process.env.MONGODB_DB || 'publishflow').collection('publishflow_state');
  driverName = 'mongo';
  const existing = await mongoCollection.findOne({ _id: 'state' });
  if (existing?.data) data = { ...blank(), ...existing.data };
  if (!data.categories.length) {
    seedCategories();
    save();
  }
}

function seedCategories() {
  const names = ['Fiction', 'Nonfiction', 'Poetry', 'Academic', 'Children'];
  data.categories = names.map((name) => ({
    id: randomUUID(),
    name,
    slug: name.toLowerCase(),
    createdAt: now(),
  }));
}

function load() {
  data = blank();
  const target = storePath();
  if (target !== ':memory' && fs.existsSync(target)) {
    try {
      data = { ...blank(), ...JSON.parse(fs.readFileSync(target, 'utf8')) };
    } catch {
      data = blank();
    }
  }
  if (!data.categories.length) {
    seedCategories();
    save();
  }
}

function reset() {
  data = blank();
  seedCategories();
  save();
}

async function transaction(fn) {
  const snapshot = clone(data);
  inTx = true;
  try {
    const result = await fn();
    inTx = false;
    save();
    return result;
  } catch (error) {
    data = snapshot;
    inTx = false;
    throw error;
  }
}

function createUser(input) {
  const user = {
    id: randomUUID(),
    username: input.username,
    email: input.email.toLowerCase(),
    passwordHash: input.passwordHash,
    role: input.role,
    createdAt: now(),
  };
  data.users.push(user);
  save();
  return clone(user);
}

function findUserByEmail(email) {
  return clone(data.users.find((user) => user.email === String(email).toLowerCase()) || null);
}

function findUserByIdentity(username, email) {
  return clone(data.users.find((user) => user.username === username || user.email === String(email).toLowerCase()) || null);
}

function findUserById(id) {
  return clone(data.users.find((user) => user.id === id) || null);
}

function listUsers(filter = {}) {
  return clone(data.users.filter((user) => !filter.role || user.role === filter.role));
}

function updateUser(id, patch) {
  const user = data.users.find((item) => item.id === id);
  if (!user) return null;
  Object.assign(user, patch, { updatedAt: now() });
  save();
  return clone(user);
}

function createReset(input) {
  const row = { id: randomUUID(), ...input, used: false, createdAt: now() };
  data.resets.push(row);
  save();
  return clone(row);
}

function findValidReset(tokenHash) {
  const row = data.resets.find((item) => item.tokenHash === tokenHash && !item.used && new Date(item.expiresAt) > new Date());
  return clone(row || null);
}

function markResetUsed(id) {
  const row = data.resets.find((item) => item.id === id);
  if (row) row.used = true;
  save();
}

function upsertProfile(profile) {
  const index = data.profiles.findIndex((item) => item.userId === profile.userId);
  const next = { ...(index >= 0 ? data.profiles[index] : { createdAt: now() }), ...profile, updatedAt: now() };
  if (index >= 0) data.profiles[index] = next;
  else data.profiles.push(next);
  save();
  return clone(next);
}

function getProfile(userId) {
  return clone(data.profiles.find((item) => item.userId === userId) || null);
}

function listProfiles() {
  return clone(data.profiles);
}

function addDocument(doc) {
  const row = { id: randomUUID(), createdAt: now(), ...doc };
  data.documents.push(row);
  save();
  return clone(row);
}

function listDocuments(ownerId) {
  return clone(data.documents.filter((doc) => doc.ownerId === ownerId));
}

function getDocument(id) {
  return clone(data.documents.find((doc) => doc.id === id) || null);
}

function listCategories() {
  return clone(data.categories);
}

function createCategory(input) {
  const row = { id: randomUUID(), createdAt: now(), ...input };
  data.categories.push(row);
  save();
  return clone(row);
}

function createBook(input) {
  const row = { id: randomUUID(), createdAt: now(), updatedAt: now(), ...input };
  data.books.push(row);
  save();
  return clone(row);
}

function adjustStock(id, delta) {
  const book = data.books.find((item) => item.id === id);
  if (!book) throw new HttpError(404, 'Book not found');
  const stock = book.stock + delta;
  if (stock < 0) throw new HttpError(409, 'Insufficient stock');
  book.stock = stock;
  book.updatedAt = now();
  save();
  return clone(book);
}

function updateBook(id, patch) {
  const book = data.books.find((item) => item.id === id);
  if (!book) return null;
  Object.assign(book, patch, { updatedAt: now() });
  save();
  return clone(book);
}

function removeBook(id) {
  const before = data.books.length;
  data.books = data.books.filter((book) => book.id !== id);
  save();
  return data.books.length !== before;
}

function getBook(id) {
  return clone(data.books.find((book) => book.id === id) || null);
}

function listBooks() {
  return clone(data.books);
}

function createManuscript(input) {
  const row = { id: randomUUID(), createdAt: now(), updatedAt: now(), ...input };
  data.manuscripts.push(row);
  save();
  return clone(row);
}

function updateManuscript(id, patch) {
  const row = data.manuscripts.find((item) => item.id === id);
  if (!row) return null;
  Object.assign(row, patch, { updatedAt: now() });
  save();
  return clone(row);
}

function getManuscript(id) {
  return clone(data.manuscripts.find((item) => item.id === id) || null);
}

function listManuscripts() {
  return clone(data.manuscripts);
}

function addEvent(input) {
  const row = { id: randomUUID(), createdAt: now(), ...input };
  data.events.push(row);
  save();
  return clone(row);
}

function listEvents(manuscriptId) {
  const rows = manuscriptId ? data.events.filter((event) => event.manuscriptId === manuscriptId) : data.events;
  return clone(rows);
}

function createAgreement(input) {
  const row = { id: randomUUID(), createdAt: now(), ...input };
  data.agreements.push(row);
  save();
  return clone(row);
}

function listAgreements() {
  return clone(data.agreements);
}

function getCart(userId) {
  return clone(data.carts.filter((item) => item.userId === userId));
}

function setCartItem(userId, item) {
  const existing = data.carts.find((row) => row.userId === userId && row.bookId === item.bookId);
  if (existing) existing.quantity = item.quantity;
  else data.carts.push({ userId, bookId: item.bookId, quantity: item.quantity });
  save();
  return getCart(userId);
}

function removeCartItem(userId, bookId) {
  data.carts = data.carts.filter((item) => !(item.userId === userId && item.bookId === bookId));
  save();
  return getCart(userId);
}

function clearCart(userId) {
  data.carts = data.carts.filter((item) => item.userId !== userId);
  save();
}

function createOrder(input) {
  const row = { id: randomUUID(), createdAt: now(), updatedAt: now(), ...input };
  data.orders.push(row);
  save();
  return clone(row);
}

function updateOrder(id, patch) {
  const order = data.orders.find((item) => item.id === id);
  if (!order) return null;
  Object.assign(order, patch, { updatedAt: now() });
  save();
  return clone(order);
}

function getOrder(id) {
  return clone(data.orders.find((order) => order.id === id) || null);
}

function listOrders() {
  return clone(data.orders);
}

function createPayment(input) {
  const row = { id: randomUUID(), createdAt: now(), ...input };
  data.payments.push(row);
  save();
  return clone(row);
}

function findPaymentByProviderId(providerPaymentId) {
  return clone(data.payments.find((payment) => payment.providerPaymentId === providerPaymentId) || null);
}

function listPayments() {
  return clone(data.payments);
}

function updatePayment(id, patch) {
  const payment = data.payments.find((item) => item.id === id);
  if (!payment) return null;
  Object.assign(payment, patch);
  save();
  return clone(payment);
}

function createLedger(input) {
  const row = { id: randomUUID(), createdAt: now(), ...input };
  data.ledger.push(row);
  save();
  return clone(row);
}

function findLedgerByReference(referenceId) {
  return clone(data.ledger.find((entry) => entry.referenceId === referenceId) || null);
}

function listLedger() {
  return clone(data.ledger);
}

function createPayout(input) {
  const row = { id: randomUUID(), createdAt: now(), updatedAt: now(), ...input };
  data.payouts.push(row);
  save();
  return clone(row);
}

function updatePayout(id, patch) {
  const payout = data.payouts.find((item) => item.id === id);
  if (!payout) return null;
  Object.assign(payout, patch, { updatedAt: now() });
  save();
  return clone(payout);
}

function getPayout(id) {
  return clone(data.payouts.find((item) => item.id === id) || null);
}

function listPayouts() {
  return clone(data.payouts);
}

function addPayoutEvent(input) {
  const row = { id: randomUUID(), createdAt: now(), ...input };
  data.payoutEvents.push(row);
  save();
  return clone(row);
}

function listPayoutEvents(payoutId) {
  return clone(data.payoutEvents.filter((event) => event.payoutId === payoutId));
}

function createNotification(input) {
  const row = { id: randomUUID(), read: false, createdAt: now(), ...input };
  data.notifications.push(row);
  save();
  return clone(row);
}

function listNotifications(userId) {
  return clone(data.notifications.filter((item) => item.userId === userId).reverse());
}

function markNotificationRead(id, userId) {
  const row = data.notifications.find((item) => item.id === id && item.userId === userId);
  if (!row) return null;
  row.read = true;
  save();
  return clone(row);
}

function createAudit(input) {
  const row = { id: randomUUID(), createdAt: now(), ...input };
  data.audit.push(row);
  save();
  return clone(row);
}

function listAudit() {
  return clone(data.audit.slice().reverse());
}

function getSettings() {
  return clone(data.settings);
}

function updateSettings(patch) {
  data.settings = { ...data.settings, ...patch };
  save();
  return clone(data.settings);
}

load();

module.exports = {
  get driver() { return driverName; },
  ready,
  reset,
  transaction,
  createUser,
  findUserByEmail,
  findUserByIdentity,
  findUserById,
  listUsers,
  updateUser,
  createReset,
  findValidReset,
  markResetUsed,
  upsertProfile,
  getProfile,
  listProfiles,
  addDocument,
  listDocuments,
  getDocument,
  listCategories,
  createCategory,
  createBook,
  adjustStock,
  updateBook,
  removeBook,
  getBook,
  listBooks,
  createManuscript,
  updateManuscript,
  getManuscript,
  listManuscripts,
  addEvent,
  listEvents,
  createAgreement,
  listAgreements,
  getCart,
  setCartItem,
  removeCartItem,
  clearCart,
  createOrder,
  updateOrder,
  getOrder,
  listOrders,
  createPayment,
  findPaymentByProviderId,
  listPayments,
  updatePayment,
  createLedger,
  findLedgerByReference,
  listLedger,
  createPayout,
  updatePayout,
  getPayout,
  listPayouts,
  addPayoutEvent,
  listPayoutEvents,
  createNotification,
  listNotifications,
  markNotificationRead,
  createAudit,
  listAudit,
  getSettings,
  updateSettings,
};
