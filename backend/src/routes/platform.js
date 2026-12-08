const express = require('express');
const jwt = require('jsonwebtoken');
const platform = require('../services/platform');
const store = require('../store');
const { HttpError } = require('../httpError');
const { rateLimit, requireAuth, optionalAuth, requireRoles } = require('../middleware/guards');

const router = express.Router();
const authLimit = rateLimit({ windowMs: 15 * 60 * 1000, max: 30 });

function setToken(res, user) {
  if (!process.env.JWT_SECRET) throw new HttpError(500, 'JWT_SECRET is not configured');
  const token = jwt.sign(
    { id: user.id, username: user.username, role: user.role },
    process.env.JWT_SECRET,
    { expiresIn: '7d' },
  );
  const production = process.env.NODE_ENV === 'production';
  res.cookie('token', token, {
    httpOnly: true,
    secure: production,
    sameSite: production ? 'none' : 'strict',
    maxAge: 7 * 24 * 60 * 60 * 1000,
  });
}

function clearToken(res) {
  const production = process.env.NODE_ENV === 'production';
  res.clearCookie('token', {
    httpOnly: true,
    secure: production,
    sameSite: production ? 'none' : 'strict',
  });
}

const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

router.get('/health', (_req, res) => {
  res.json({ ok: true, service: 'publishflow', driver: store.driver || 'memory' });
});

router.post('/register', authLimit, wrap(async (req, res) => {
  const user = await platform.register(req.body);
  setToken(res, user);
  res.status(201).json({ message: 'Account created', ...user });
}));

router.post('/login', authLimit, wrap(async (req, res) => {
  const user = await platform.login({ ...req.body, portal: 'store' });
  setToken(res, user);
  res.json({ message: 'Login successful', ...user });
}));

router.post('/admin/login', authLimit, wrap(async (req, res) => {
  const user = await platform.login({ ...req.body, portal: 'staff' });
  setToken(res, user);
  res.json({ message: 'Login successful', ...user });
}));

router.post('/logout', requireAuth, wrap(async (_req, res) => {
  clearToken(res);
  res.json({ message: 'Logged out' });
}));

router.get('/me', requireAuth, wrap(async (req, res) => {
  res.json(platform.me(req.user));
}));

router.get('/auth', requireAuth, wrap(async (req, res) => {
  res.json({ message: 'Token valid', user: req.user.username, role: req.user.role });
}));

router.post('/admin/forgot-password', authLimit, wrap(async (req, res) => {
  res.json(await platform.forgotPassword(req.body.email));
}));

router.post('/admin/reset-password', authLimit, wrap(async (req, res) => {
  res.json(await platform.resetPassword(req.body));
}));

router.post('/staff', requireAuth, requireRoles('super_admin'), wrap(async (req, res) => {
  res.status(201).json(await platform.createStaff(req.user, req.body));
}));

router.get('/categories', wrap(async (_req, res) => {
  res.json({ categories: platform.listCategories() });
}));

router.post('/categories', requireAuth, requireRoles('admin'), wrap(async (req, res) => {
  res.status(201).json(platform.createCategory(req.user, req.body));
}));

router.get('/books', optionalAuth, wrap(async (req, res) => {
  res.json(platform.listBooks(req.query, req.user));
}));

router.get('/books/:id', optionalAuth, wrap(async (req, res) => {
  res.json(platform.getBook(req.params.id, req.user));
}));

router.post('/admin/books', requireAuth, requireRoles('admin'), wrap(async (req, res) => {
  res.status(201).json(platform.createBook(req.user, req.body));
}));

router.post('/admin/add-book', requireAuth, requireRoles('admin'), wrap(async (req, res) => {
  const body = { ...req.body, priceRupees: req.body.priceRupees || req.body.price, authorName: req.body.authorName || req.body.author };
  res.status(201).json(platform.createBook(req.user, body));
}));

router.patch('/admin/books/:id', requireAuth, requireRoles('admin'), wrap(async (req, res) => {
  res.json(platform.updateBook(req.user, req.params.id, req.body));
}));

router.delete('/admin/books/:id', requireAuth, requireRoles('admin'), wrap(async (req, res) => {
  res.json(platform.deleteBook(req.user, req.params.id));
}));

router.get('/cart', requireAuth, requireRoles('customer', 'author'), wrap(async (req, res) => {
  res.json(platform.cartFor(req.user.id));
}));

router.post('/add-to-cart', requireAuth, requireRoles('customer', 'author'), wrap(async (req, res) => {
  res.json(platform.addToCart(req.user, req.body));
}));

router.delete('/cart/:bookId', requireAuth, requireRoles('customer', 'author'), wrap(async (req, res) => {
  res.json(platform.removeFromCart(req.user, req.params.bookId));
}));

router.post('/orders', requireAuth, requireRoles('customer', 'author'), wrap(async (req, res) => {
  res.status(201).json(platform.createOrder(req.user, req.body));
}));

router.get('/orders', requireAuth, requireRoles('customer', 'author', 'admin', 'finance'), wrap(async (req, res) => {
  res.json(platform.listOrders(req.user, req.query));
}));

router.get('/orders/:id', requireAuth, requireRoles('customer', 'author', 'admin', 'finance'), wrap(async (req, res) => {
  res.json(platform.getOrder(req.user, req.params.id));
}));

router.get('/orders/:id/invoice', requireAuth, requireRoles('customer', 'author', 'admin', 'finance'), wrap(async (req, res) => {
  res.json(platform.invoice(req.user, req.params.id));
}));

router.post('/orders/:id/status', requireAuth, requireRoles('customer', 'author', 'admin'), wrap(async (req, res) => {
  res.json(platform.transitionOrder(req.user, req.params.id, req.body));
}));

router.post('/orders/:id/refund', requireAuth, requireRoles('admin', 'finance'), wrap(async (req, res) => {
  res.json(await platform.refundOrder(req.user, req.params.id));
}));

router.get('/payments/config', requireAuth, wrap(async (_req, res) => {
  const keyId = process.env.RAZORPAY_KEY_ID || '';
  res.json({
    razorpay: Boolean(keyId && process.env.RAZORPAY_KEY_SECRET),
    testCapture: process.env.PAYMENT_MODE === 'test',
    keyId: keyId || null,
    mode: !keyId ? (process.env.PAYMENT_MODE === 'test' ? 'test' : 'unconfigured') : (keyId.startsWith('rzp_test') ? 'test' : 'live'),
  });
}));

router.post('/payments/razorpay/order', requireAuth, requireRoles('customer', 'author'), wrap(async (req, res) => {
  res.json(await platform.createGatewayOrder(req.user, req.body.orderId));
}));

router.post('/payments/verify', requireAuth, requireRoles('customer', 'author'), wrap(async (req, res) => {
  res.json(await platform.verifyPayment(req.user, req.body));
}));

router.post('/payments/test-capture', requireAuth, requireRoles('customer', 'author', 'admin', 'finance'), wrap(async (req, res) => {
  res.json(await platform.testCapture(req.user, req.body.orderId));
}));

router.post('/payments/manual', requireAuth, requireRoles('finance', 'admin'), wrap(async (req, res) => {
  res.json(await platform.manualPayment(req.user, req.body));
}));

router.post('/confirm-payment', requireAuth, wrap(async (_req, res) => {
  throw new HttpError(400, 'Frontend payment success is not accepted. Verify the Razorpay signature with POST /payments/verify.');
}));

router.get('/authors', requireAuth, requireRoles('admin', 'finance'), wrap(async (_req, res) => {
  res.json({ authors: platform.listAuthors() });
}));

router.get('/authors/me', requireAuth, requireRoles('author'), wrap(async (req, res) => {
  res.json(platform.getAuthor(req.user.id, req.user));
}));

router.patch('/authors/me', requireAuth, requireRoles('author'), wrap(async (req, res) => {
  res.json(platform.updateProfile(req.user, req.body));
}));

router.post('/authors/me/documents', requireAuth, requireRoles('author'), wrap(async (req, res) => {
  res.status(201).json(platform.uploadAuthorDocument(req.user, req.body));
}));

router.get('/authors/:id', requireAuth, requireRoles('author', 'admin', 'finance'), wrap(async (req, res) => {
  res.json(platform.getAuthor(req.params.id, req.user));
}));

router.patch('/authors/:id/verification', requireAuth, requireRoles('admin'), wrap(async (req, res) => {
  res.json(platform.reviewAuthor(req.user, req.params.id, req.body));
}));

router.get('/files/:id', requireAuth, wrap(async (req, res) => {
  const file = platform.readDocument(req.params.id, req.user);
  res.setHeader('Content-Type', file.mime);
  res.setHeader('Content-Disposition', `attachment; filename="${file.filename.replace(/"/g, '')}"`);
  res.send(file.buffer);
}));

router.post('/manuscripts', requireAuth, requireRoles('author'), wrap(async (req, res) => {
  res.status(201).json(platform.createManuscript(req.user, req.body));
}));

router.get('/manuscripts', requireAuth, requireRoles('author', 'admin'), wrap(async (req, res) => {
  res.json(platform.listManuscripts(req.user, req.query));
}));

router.get('/manuscripts/:id', requireAuth, requireRoles('author', 'admin'), wrap(async (req, res) => {
  res.json(platform.getManuscript(req.user, req.params.id));
}));

router.patch('/manuscripts/:id', requireAuth, requireRoles('author'), wrap(async (req, res) => {
  res.json(platform.updateManuscript(req.user, req.params.id, req.body));
}));

router.post('/manuscripts/:id/transition', requireAuth, requireRoles('author', 'admin'), wrap(async (req, res) => {
  res.json(await platform.transitionManuscript(req.user, req.params.id, req.body));
}));

router.post('/royalty-agreements', requireAuth, requireRoles('admin'), wrap(async (req, res) => {
  res.status(201).json(platform.createAgreement(req.user, req.body));
}));

router.get('/royalty-agreements', requireAuth, requireRoles('author', 'admin', 'finance'), wrap(async (req, res) => {
  res.json({ agreements: platform.listAgreements(req.user) });
}));

router.get('/royalties/ledger', requireAuth, requireRoles('author', 'admin', 'finance'), wrap(async (req, res) => {
  res.json(platform.ledgerFor(req.user, req.query));
}));

router.get('/royalties/statements', requireAuth, requireRoles('author', 'admin', 'finance'), wrap(async (req, res) => {
  res.json(platform.statements(req.user, req.query));
}));

router.get('/royalties/balance', requireAuth, requireRoles('author', 'admin', 'finance'), wrap(async (req, res) => {
  const authorId = req.user.role === 'author' ? req.user.id : req.query.authorId;
  if (!authorId) throw new HttpError(400, 'authorId is required');
  if (req.user.role === 'author' && authorId !== req.user.id) throw new HttpError(403, 'Forbidden');
  res.json(platform.balanceFor(authorId));
}));

router.post('/payouts', requireAuth, requireRoles('author'), wrap(async (req, res) => {
  res.status(201).json(platform.requestPayout(req.user, req.body));
}));

router.get('/payouts', requireAuth, requireRoles('author', 'admin', 'finance'), wrap(async (req, res) => {
  res.json(platform.listPayouts(req.user, req.query));
}));

router.post('/payouts/:id/transition', requireAuth, requireRoles('admin', 'finance'), wrap(async (req, res) => {
  res.json(await platform.transitionPayout(req.user, req.params.id, req.body));
}));

router.get('/analytics/admin', requireAuth, requireRoles('admin'), wrap(async (req, res) => {
  res.json(platform.adminAnalytics(req.query));
}));

router.get('/analytics/author', requireAuth, requireRoles('author'), wrap(async (req, res) => {
  res.json(platform.authorDashboard(req.user));
}));

router.get('/analytics/finance', requireAuth, requireRoles('finance', 'admin'), wrap(async (req, res) => {
  res.json(platform.financeReport(req.query));
}));

router.get('/notifications', requireAuth, wrap(async (req, res) => {
  res.json({ notifications: platform.listNotifications(req.user) });
}));

router.post('/notifications/:id/read', requireAuth, wrap(async (req, res) => {
  res.json(platform.markRead(req.user, req.params.id));
}));

router.get('/settings', requireAuth, requireRoles('admin', 'finance'), wrap(async (_req, res) => {
  res.json(platform.getSettings());
}));

router.patch('/settings', requireAuth, requireRoles('super_admin'), wrap(async (req, res) => {
  res.json(platform.updateSettings(req.user, req.body));
}));

router.get('/audit', requireAuth, requireRoles('super_admin', 'admin'), wrap(async (_req, res) => {
  res.json({ audit: platform.listAuditLog() });
}));

module.exports = router;
