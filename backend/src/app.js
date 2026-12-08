const express = require('express');
const cors = require('cors');
const cookieParser = require('cookie-parser');
const bcrypt = require('bcrypt');
const routes = require('./routes/platform');
const store = require('./store');

function allowedOrigins() {
  return [...new Set([
    process.env.USER_URL,
    process.env.ADMIN_URL,
    'http://localhost:5173',
    'http://localhost:5174',
    'http://127.0.0.1:5173',
    'http://127.0.0.1:5174',
    'https://publish-flow-v2-3srw.vercel.app',
  ].filter(Boolean))];
}

function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('X-Frame-Options', 'DENY');
    next();
  });
  app.use(express.json({ limit: '8mb' }));
  app.use(cookieParser());
  app.use(cors({
    origin(origin, callback) {
      if (!origin || allowedOrigins().includes(origin)) return callback(null, true);
      return callback(null, false);
    },
    credentials: true,
  }));
  app.use(routes);
  app.use((error, _req, res, _next) => {
    const status = error.status || 500;
    if (status >= 500) console.error(error);
    res.status(status).json({ message: status >= 500 && !error.status ? 'Something went wrong' : error.message });
  });
  return app;
}

function ensureCatalog() {
  if (store.listBooks().some((book) => book.status === 'published')) return;
  const categories = store.listCategories();
  const categoryId = (name) => categories.find((category) => category.name === name)?.id || categories[0]?.id || null;
  const samples = [
    ['The Paper Season', 'A novel', 'Leela Narayan', '9780000000001', 'A debut novel set inside a publishing house.', 'Fiction', 49900, 40],
    ['Ledger of Leaves', 'Essays on making books', 'Arun Deshpande', '9780000000002', 'Essays on editing, printing, and the work of keeping a backlist.', 'Nonfiction', 65000, 28],
    ['Pressroom Psalms', 'Poems', 'Meera Iyer', '9780000000003', 'Short poems written from a night shift in a print room.', 'Poetry', 29900, 36],
    ['A Short History of Type', 'A field guide', 'Kabir Menon', '9780000000004', 'A concise guide to type, paper, and the marks books carry.', 'Academic', 79900, 18],
    ['The Harbor School', 'A story for young readers', 'Nila Joseph', '9780000000005', 'A school by the water learns how a book is made.', 'Children', 34900, 52],
  ];
  for (const [title, subtitle, authorName, isbn, description, category, pricePaise, stock] of samples) {
    store.createBook({
      title,
      subtitle,
      authorName,
      authorUserId: null,
      isbn,
      description,
      categoryId: categoryId(category),
      language: 'English',
      publisher: 'PublishFlow',
      coverUrl: '',
      pricePaise,
      stock,
      publicationDate: '2026-01-15',
      status: 'published',
      manuscriptId: null,
    });
  }
}

async function bootstrap() {
  await store.ready();
  ensureCatalog();
  if (process.env.SEED_DEMO !== 'true') return;
  if (!process.env.DEMO_PASSWORD || process.env.DEMO_PASSWORD.length < 8) {
    console.warn('SEED_DEMO is set, but DEMO_PASSWORD must be at least 8 characters. Demo accounts were not created.');
    return;
  }
  if (store.findUserByEmail('ada@publishflow.local')) return;
  const passwordHash = await bcrypt.hash(process.env.DEMO_PASSWORD, 10);
  const accounts = [
    ['ada', 'ada@publishflow.local', 'super_admin'],
    ['mira', 'mira@publishflow.local', 'admin'],
    ['ravi', 'ravi@publishflow.local', 'finance'],
    ['leela', 'leela@publishflow.local', 'author'],
    ['kabir', 'kabir@publishflow.local', 'customer'],
  ];
  let authorId = null;
  for (const [username, email, role] of accounts) {
    const user = store.createUser({ username, email, passwordHash, role });
    if (role === 'author') {
      authorId = user.id;
      store.upsertProfile({
        userId: user.id,
        displayName: 'Leela Narayan',
        bio: 'Novelist',
        phone: '',
        address: '',
        verificationStatus: 'verified',
      });
    }
  }
  const category = store.listCategories()[0];
  const book = store.createBook({
    title: 'The Paper Season',
    subtitle: 'A novel',
    authorName: 'Leela Narayan',
    authorUserId: authorId,
    isbn: '9780000000001',
    description: 'A debut novel set inside a publishing house.',
    categoryId: category?.id || null,
    language: 'English',
    publisher: 'PublishFlow',
    coverUrl: '',
    pricePaise: 50000,
    stock: 40,
    publicationDate: '2026-01-15',
    status: 'published',
    manuscriptId: null,
  });
  store.createAgreement({
    authorId,
    bookId: book.id,
    rateBps: 1500,
    effectiveFrom: '2020-01-01T00:00:00.000Z',
    effectiveTo: null,
  });
  console.log('Demo accounts are ready. Sign in with DEMO_PASSWORD.');
}

module.exports = { createApp, bootstrap };
