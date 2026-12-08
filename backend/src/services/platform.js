const crypto = require('crypto');
const bcrypt = require('bcrypt');
const store = require('../store');
const { HttpError } = require('../httpError');
const { saveDataUrl, readUpload } = require('./files');
const { notifyUser } = require('./notify');
const {
  royaltyOnSale,
  refundFromSale,
  resolveRate,
  assertManuscriptTransition,
  assertOrderTransition,
  assertPayoutTransition,
  verifyRazorpaySignature,
  rupeesToPaise,
  paginate,
  monthKey,
  availableBalance,
  MANUSCRIPT_TRANSITIONS,
  normalizeRole,
  STAFF_ROLES,
} = require('../domain/finance');

function sha256(value) {
  return crypto.createHash('sha256').update(value).digest('hex');
}

function encrypt(plain) {
  const raw = process.env.BANK_ENCRYPTION_KEY || '';
  if (raw.length < 16) throw new HttpError(503, 'BANK_ENCRYPTION_KEY is not configured');
  const key = crypto.createHash('sha256').update(raw).digest();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const enc = Buffer.concat([cipher.update(String(plain), 'utf8'), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), enc]).toString('base64');
}

function last4(value) {
  return String(value || '').replace(/\s+/g, '').slice(-4);
}

function publicUser(user) {
  if (!user) return null;
  return {
    id: user.id,
    username: user.username,
    email: user.email,
    role: normalizeRole(user.role),
    createdAt: user.createdAt,
  };
}

function publicProfile(profile) {
  if (!profile) return null;
  const { bankCipher, taxCipher, ...safe } = profile;
  return safe;
}

function audit(actorId, action, entity, entityId, meta = {}) {
  store.createAudit({ actorId: actorId || null, action, entity, entityId: entityId || null, meta });
}

function requireFields(body, fields) {
  for (const field of fields) {
    if (body[field] === undefined || body[field] === null || body[field] === '') {
      throw new HttpError(400, `${field} is required`);
    }
  }
}

function moneyFrom(body) {
  if (Number.isInteger(body.pricePaise)) return body.pricePaise;
  if (body.pricePaise !== undefined && Number.isInteger(Number(body.pricePaise))) return Number(body.pricePaise);
  if (body.priceRupees !== undefined) return rupeesToPaise(body.priceRupees);
  if (body.price !== undefined) return rupeesToPaise(body.price);
  throw new HttpError(400, 'pricePaise or priceRupees is required');
}

function presentBook(book) {
  if (!book) return null;
  const category = store.listCategories().find((item) => item.id === book.categoryId);
  return { ...book, categoryName: category ? category.name : null, price: (book.pricePaise / 100).toFixed(2) };
}

function staffIds() {
  return store.listUsers().filter((user) => ['admin', 'super_admin', 'finance'].includes(user.role)).map((user) => user.id);
}

async function register({ username, email, password, role }) {
  requireFields({ username, email, password }, ['username', 'email', 'password']);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new HttpError(400, 'Enter a valid email');
  if (String(password).length < 8) throw new HttpError(400, 'Password must be at least 8 characters');
  if (!/^[a-zA-Z0-9._-]{3,32}$/.test(username)) throw new HttpError(400, 'Username must be 3-32 letters, numbers, dots, or dashes');
  const requested = role || 'customer';
  if (!['customer', 'author'].includes(requested)) throw new HttpError(403, 'That role cannot be self-registered');
  if (store.findUserByIdentity(username, email)) throw new HttpError(400, 'Username or email already exists');
  const user = store.createUser({
    username,
    email,
    passwordHash: await bcrypt.hash(password, 10),
    role: requested,
  });
  if (requested === 'author') {
    store.upsertProfile({
      userId: user.id,
      displayName: username,
      bio: '',
      phone: '',
      address: '',
      verificationStatus: 'unverified',
      bankLast4: null,
      bankName: null,
      ifsc: null,
      taxLast4: null,
    });
  }
  audit(user.id, 'user.register', 'user', user.id, { role: requested });
  return publicUser(user);
}

async function login({ email, password, portal }) {
  requireFields({ email, password }, ['email', 'password']);
  const user = store.findUserByEmail(email);
  const match = user ? await bcrypt.compare(password, user.passwordHash) : false;
  if (!user || !match) throw new HttpError(400, 'Invalid credentials');
  const role = normalizeRole(user.role);
  if (portal === 'staff' && !STAFF_ROLES.includes(role)) {
    throw new HttpError(403, 'This portal is for publishing staff');
  }
  audit(user.id, 'user.login', 'user', user.id, { portal: portal || 'store' });
  return publicUser({ ...user, role });
}

async function createStaff(actor, body) {
  requireFields(body, ['username', 'email', 'password', 'role']);
  if (!STAFF_ROLES.includes(body.role) || body.role === 'super_admin') {
    throw new HttpError(400, 'Role must be admin or finance');
  }
  if (String(body.password).length < 8) throw new HttpError(400, 'Password must be at least 8 characters');
  if (store.findUserByIdentity(body.username, body.email)) throw new HttpError(400, 'Username or email already exists');
  const user = store.createUser({
    username: body.username,
    email: body.email,
    passwordHash: await bcrypt.hash(body.password, 10),
    role: body.role,
  });
  audit(actor.id, 'staff.create', 'user', user.id, { role: body.role });
  return publicUser(user);
}

async function forgotPassword(email) {
  const user = email ? store.findUserByEmail(email) : null;
  if (user && STAFF_ROLES.includes(normalizeRole(user.role))) {
    const token = crypto.randomBytes(32).toString('hex');
    store.createReset({
      userId: user.id,
      tokenHash: sha256(token),
      expiresAt: new Date(Date.now() + 15 * 60 * 1000).toISOString(),
    });
    audit(user.id, 'password.forgot', 'user', user.id);
    if (process.env.EMAIL_USER && process.env.EMAIL_PASS) {
      const sendResetMail = require('../utils/sendResetMail');
      await sendResetMail(user.email, token);
    } else if (process.env.ALLOW_DEV_RESET_TOKEN === 'true') {
      return { message: 'If the account exists, reset instructions have been issued.', devResetToken: token };
    }
  }
  return { message: 'If the account exists, reset instructions have been issued.' };
}

async function resetPassword({ token, newPassword }) {
  requireFields({ token, newPassword }, ['token', 'newPassword']);
  if (String(newPassword).length < 8) throw new HttpError(400, 'Password must be at least 8 characters');
  const row = store.findValidReset(sha256(token));
  if (!row) throw new HttpError(400, 'Reset link is invalid or expired');
  store.updateUser(row.userId, { passwordHash: await bcrypt.hash(newPassword, 10) });
  store.markResetUsed(row.id);
  audit(row.userId, 'password.reset', 'user', row.userId);
  return { message: 'Password updated' };
}

function updateProfile(user, body) {
  if (normalizeRole(user.role) !== 'author') throw new HttpError(403, 'Only authors have a publishing profile');
  const current = store.getProfile(user.id) || { userId: user.id, verificationStatus: 'unverified' };
  const next = {
    ...current,
    userId: user.id,
    displayName: body.displayName ?? current.displayName ?? user.username,
    bio: body.bio ?? current.bio ?? '',
    phone: body.phone ?? current.phone ?? '',
    address: body.address ?? current.address ?? '',
    verificationStatus: current.verificationStatus || 'unverified',
  };
  if (body.bankAccount) {
    next.bankCipher = encrypt(body.bankAccount);
    next.bankLast4 = last4(body.bankAccount);
    next.bankName = body.bankName || current.bankName || '';
    next.ifsc = body.ifsc || current.ifsc || '';
    if (body.taxId) {
      next.taxCipher = encrypt(body.taxId);
      next.taxLast4 = last4(body.taxId);
    }
  }
  const saved = store.upsertProfile(next);
  audit(user.id, 'author.profile', 'author', user.id);
  return publicProfile(saved);
}

function uploadAuthorDocument(user, body) {
  requireFields(body, ['name', 'dataUrl']);
  const file = saveDataUrl(body.dataUrl);
  const doc = store.addDocument({
    ownerId: user.id,
    kind: body.kind || 'identity',
    name: body.name,
    filename: file.filename,
    mime: file.mime,
    size: file.size,
  });
  const profile = store.getProfile(user.id);
  if (profile && profile.verificationStatus === 'unverified') {
    store.upsertProfile({ ...profile, verificationStatus: 'pending' });
  }
  audit(user.id, 'author.document', 'document', doc.id);
  return { id: doc.id, name: doc.name, kind: doc.kind, mime: doc.mime, size: doc.size, createdAt: doc.createdAt };
}

function reviewAuthor(actor, userId, body) {
  const profile = store.getProfile(userId);
  if (!profile) throw new HttpError(404, 'Author profile not found');
  if (!['unverified', 'pending', 'verified', 'rejected'].includes(body.verificationStatus)) {
    throw new HttpError(400, 'Invalid verification status');
  }
  const saved = store.upsertProfile({ ...profile, verificationStatus: body.verificationStatus });
  audit(actor.id, 'author.verify', 'author', userId, { verificationStatus: body.verificationStatus });
  notifyUser(userId, {
    type: 'author.verification',
    title: 'Verification updated',
    body: `Your author verification is now ${body.verificationStatus}.`,
  });
  return publicProfile(saved);
}

function listAuthors() {
  return store.listUsers({ role: 'author' }).map((user) => ({
    ...publicUser(user),
    profile: publicProfile(store.getProfile(user.id)),
  }));
}

function getAuthor(userId, viewer) {
  const user = store.findUserById(userId);
  if (!user || normalizeRole(user.role) !== 'author') throw new HttpError(404, 'Author not found');
  const role = normalizeRole(viewer.role);
  if (role === 'author' && viewer.id !== userId) throw new HttpError(403, 'Forbidden');
  if (!['author', 'admin', 'super_admin', 'finance'].includes(role)) throw new HttpError(403, 'Forbidden');
  return {
    ...publicUser(user),
    profile: publicProfile(store.getProfile(userId)),
    documents: store.listDocuments(userId).map((doc) => ({ id: doc.id, name: doc.name, kind: doc.kind, mime: doc.mime, size: doc.size, createdAt: doc.createdAt })),
  };
}

function readDocument(docId, viewer) {
  const doc = store.getDocument(docId);
  if (!doc) throw new HttpError(404, 'File not found');
  const role = normalizeRole(viewer.role);
  if (doc.ownerId !== viewer.id && !['admin', 'super_admin', 'finance'].includes(role)) {
    throw new HttpError(403, 'Forbidden');
  }
  const file = readUpload(doc.filename);
  return { mime: doc.mime, filename: doc.name, buffer: file.buffer };
}

function listCategories() {
  return store.listCategories();
}

function createCategory(actor, body) {
  requireFields(body, ['name']);
  const slug = String(body.slug || body.name).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
  if (store.listCategories().some((category) => category.slug === slug)) throw new HttpError(409, 'Category already exists');
  const category = store.createCategory({ name: body.name, slug });
  audit(actor.id, 'category.create', 'category', category.id);
  return category;
}

function bookPayload(body, existing = {}) {
  const pricePaise = body.pricePaise !== undefined || body.priceRupees !== undefined || body.price !== undefined
    ? moneyFrom(body)
    : existing.pricePaise;
  if (!Number.isInteger(pricePaise) || pricePaise < 0) throw new HttpError(400, 'Selling price is required');
  const stock = body.stock !== undefined ? Number(body.stock) : existing.stock;
  if (!Number.isInteger(stock) || stock < 0) throw new HttpError(400, 'Stock must be a non-negative integer');
  const isbn = body.isbn !== undefined ? String(body.isbn).trim() : existing.isbn || '';
  if (isbn && store.listBooks().some((book) => book.isbn === isbn && book.id !== existing.id)) {
    throw new HttpError(409, 'ISBN already exists');
  }
  return {
    title: body.title ?? existing.title,
    subtitle: body.subtitle ?? existing.subtitle ?? '',
    authorName: body.authorName ?? existing.authorName,
    authorUserId: body.authorUserId !== undefined ? body.authorUserId || null : existing.authorUserId || null,
    isbn,
    description: body.description ?? existing.description ?? '',
    categoryId: body.categoryId ?? existing.categoryId ?? null,
    language: body.language ?? existing.language ?? 'English',
    publisher: body.publisher ?? existing.publisher ?? store.getSettings().publisherName,
    coverUrl: body.coverUrl ?? existing.coverUrl ?? '',
    pricePaise,
    stock,
    publicationDate: body.publicationDate ?? existing.publicationDate ?? null,
    status: body.status ?? existing.status ?? 'draft',
    manuscriptId: existing.manuscriptId || null,
  };
}

function createBook(actor, body) {
  requireFields(body, ['title', 'authorName']);
  if (body.status && !['draft', 'published', 'archived'].includes(body.status)) throw new HttpError(400, 'Invalid book status');
  const book = store.createBook(bookPayload(body));
  audit(actor.id, 'book.create', 'book', book.id);
  return presentBook(book);
}

function updateBook(actor, id, body) {
  const existing = store.getBook(id);
  if (!existing) throw new HttpError(404, 'Book not found');
  if (body.status && !['draft', 'published', 'archived'].includes(body.status)) throw new HttpError(400, 'Invalid book status');
  const book = store.updateBook(id, bookPayload(body, existing));
  audit(actor.id, 'book.update', 'book', id);
  return presentBook(book);
}

function deleteBook(actor, id) {
  const book = store.getBook(id);
  if (!book) throw new HttpError(404, 'Book not found');
  const referenced = store.listOrders().some((order) => order.items.some((item) => item.bookId === id))
    || store.listLedger().some((entry) => entry.bookId === id);
  if (referenced) {
    store.updateBook(id, { status: 'archived' });
    audit(actor.id, 'book.archive', 'book', id);
    return { archived: true, message: 'Book has financial history, so it was archived' };
  }
  store.removeBook(id);
  audit(actor.id, 'book.delete', 'book', id);
  return { deleted: true };
}

function listBooks(query, viewer) {
  const role = viewer ? normalizeRole(viewer.role) : 'public';
  let books = store.listBooks();
  if (!['admin', 'super_admin', 'finance'].includes(role)) books = books.filter((book) => book.status === 'published');
  if (query.status) books = books.filter((book) => book.status === query.status);
  if (query.categoryId) books = books.filter((book) => book.categoryId === query.categoryId);
  if (query.authorUserId) books = books.filter((book) => book.authorUserId === query.authorUserId);
  if (query.lowStock === 'true') {
    const threshold = store.getSettings().lowStockThreshold;
    books = books.filter((book) => book.stock <= threshold && book.status === 'published');
  }
  if (query.q) {
    const q = String(query.q).toLowerCase();
    books = books.filter((book) => `${book.title} ${book.subtitle} ${book.authorName} ${book.isbn}`.toLowerCase().includes(q));
  }
  const page = paginate(books.map(presentBook), query.page, query.limit);
  return page;
}

function getBook(id, viewer) {
  const book = store.getBook(id);
  if (!book) throw new HttpError(404, 'Book not found');
  const role = viewer ? normalizeRole(viewer.role) : 'public';
  if (book.status !== 'published' && !['admin', 'super_admin', 'finance'].includes(role) && book.authorUserId !== viewer?.id) {
    throw new HttpError(404, 'Book not found');
  }
  return presentBook(book);
}

function cartFor(userId) {
  const items = store.getCart(userId).map((item) => {
    const book = store.getBook(item.bookId);
    const unitPricePaise = book ? book.pricePaise : 0;
    return {
      bookId: item.bookId,
      quantity: item.quantity,
      title: book?.title || 'Unavailable',
      authorName: book?.authorName || '',
      coverUrl: book?.coverUrl || '',
      unitPricePaise,
      linePaise: unitPricePaise * item.quantity,
      stock: book?.stock ?? 0,
      available: Boolean(book && book.status === 'published'),
    };
  });
  return { items, totalPaise: items.reduce((sum, item) => sum + item.linePaise, 0) };
}

function addToCart(user, body) {
  const bookId = body.bookId || body.id;
  const quantity = Number(body.quantity || 1);
  if (!bookId) throw new HttpError(400, 'bookId is required');
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > 99) throw new HttpError(400, 'Quantity must be between 1 and 99');
  const book = store.getBook(bookId);
  if (!book || book.status !== 'published') throw new HttpError(404, 'Book not found');
  if (quantity > book.stock) throw new HttpError(409, 'Not enough copies in stock');
  store.setCartItem(user.id, { bookId, quantity });
  return cartFor(user.id);
}

function removeFromCart(user, bookId) {
  store.removeCartItem(user.id, bookId);
  return cartFor(user.id);
}

function createOrder(user, body) {
  const shipping = body.shipping || {};
  requireFields(shipping, ['name', 'line1', 'city', 'postalCode', 'phone']);
  const cart = cartFor(user.id);
  if (!cart.items.length) throw new HttpError(400, 'Your cart is empty');
  if (cart.items.some((item) => !item.available || item.quantity > item.stock)) {
    throw new HttpError(409, 'A cart item is no longer available in the requested quantity');
  }
  const order = store.createOrder({
    customerId: user.id,
    status: 'PENDING',
    shipping,
    items: cart.items.map((item) => ({
      bookId: item.bookId,
      title: item.title,
      quantity: item.quantity,
      unitPricePaise: item.unitPricePaise,
    })),
    subtotalPaise: cart.totalPaise,
    totalPaise: cart.totalPaise,
    razorpayOrderId: null,
  });
  store.clearCart(user.id);
  audit(user.id, 'order.create', 'order', order.id);
  staffIds().forEach((id) => notifyUser(id, {
    type: 'order.created',
    title: 'New order',
    body: `Order ${order.id.slice(0, 8)} is waiting for payment.`,
  }));
  return order;
}

function canSeeOrder(order, user) {
  const role = normalizeRole(user.role);
  return order.customerId === user.id || ['admin', 'super_admin', 'finance'].includes(role);
}

function listOrders(user, query) {
  let orders = store.listOrders().filter((order) => canSeeOrder(order, user));
  if (query.status) orders = orders.filter((order) => order.status === query.status);
  orders.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return paginate(orders, query.page, query.limit);
}

function getOrder(user, id) {
  const order = store.getOrder(id);
  if (!order || !canSeeOrder(order, user)) throw new HttpError(404, 'Order not found');
  const payments = store.listPayments().filter((payment) => payment.orderId === id).map((payment) => ({
    id: payment.id,
    provider: payment.provider,
    status: payment.status,
    mode: payment.mode,
    amountPaise: payment.amountPaise,
    reference: payment.reference,
    createdAt: payment.createdAt,
  }));
  return { ...order, payments };
}

function invoice(user, id) {
  const order = getOrder(user, id);
  return {
    invoiceNumber: `PF-${order.id.slice(0, 8).toUpperCase()}`,
    issuedAt: order.createdAt,
    publisher: store.getSettings().publisherName,
    billTo: order.shipping,
    status: order.status,
    items: order.items,
    totalPaise: order.totalPaise,
    currency: 'INR',
  };
}

function transitionOrder(user, id, body) {
  const order = store.getOrder(id);
  if (!order || !canSeeOrder(order, user)) throw new HttpError(404, 'Order not found');
  assertOrderTransition({ from: order.status, to: body.status, role: user.role });
  if (body.status === 'CANCELLED') {
    const captured = store.listPayments().find((payment) => payment.orderId === id && payment.status === 'captured');
    if (captured) throw new HttpError(409, 'Paid orders must be refunded instead of cancelled');
    if (!['customer', 'author'].includes(normalizeRole(user.role)) && !['admin', 'super_admin'].includes(normalizeRole(user.role))) {
      throw new HttpError(403, 'Forbidden');
    }
    if (['customer', 'author'].includes(normalizeRole(user.role)) && order.customerId !== user.id) {
      throw new HttpError(403, 'Forbidden');
    }
  }
  const updated = store.updateOrder(id, { status: body.status });
  audit(user.id, 'order.status', 'order', id, { status: body.status });
  notifyUser(order.customerId, {
    type: 'order.status',
    title: 'Order updated',
    body: `Your order is now ${body.status}.`,
  });
  return updated;
}

function postRoyalties(order, paymentId) {
  const settings = store.getSettings();
  const agreements = store.listAgreements();
  const at = new Date().toISOString();
  for (const item of order.items) {
    const book = store.getBook(item.bookId);
    if (!book?.authorUserId) continue;
    const rateBps = resolveRate(agreements, settings, book, at);
    const calc = royaltyOnSale({ unitPricePaise: item.unitPricePaise, quantity: item.quantity, rateBps });
    const referenceId = `sale:${paymentId}:${book.id}`;
    if (store.findLedgerByReference(referenceId)) continue;
    store.createLedger({
      authorId: book.authorUserId,
      bookId: book.id,
      orderId: order.id,
      type: 'SALE',
      quantity: item.quantity,
      grossPaise: calc.grossPaise,
      rateBps,
      amountPaise: calc.amountPaise,
      status: 'POSTED',
      referenceId,
    });
    notifyUser(book.authorUserId, {
      type: 'royalty.sale',
      title: 'Royalty recorded',
      body: `A sale of ${book.title} added royalty to your ledger.`,
    });
  }
}

async function capturePayment(input) {
  const result = await store.transaction(() => {
    const existing = store.findPaymentByProviderId(input.providerPaymentId);
    if (existing) return { duplicate: true, payment: existing, order: store.getOrder(existing.orderId) };
    const order = store.getOrder(input.orderId);
    if (!order) throw new HttpError(404, 'Order not found');
    if (order.status !== 'PENDING') throw new HttpError(409, 'Order is not awaiting payment');
    for (const item of order.items) {
      store.adjustStock(item.bookId, -item.quantity);
    }
    const payment = store.createPayment({
      orderId: order.id,
      provider: input.provider,
      providerOrderId: input.providerOrderId || null,
      providerPaymentId: input.providerPaymentId,
      amountPaise: order.totalPaise,
      status: 'captured',
      mode: input.mode,
      reference: input.reference || null,
    });
    postRoyalties(order, payment.id);
    const updated = store.updateOrder(order.id, { status: 'CONFIRMED' });
    return { duplicate: false, payment, order: updated };
  });
  if (!result.duplicate) {
    audit(input.actorId, 'payment.capture', 'payment', result.payment.id, { mode: input.mode, orderId: input.orderId });
    notifyUser(result.order.customerId, {
      type: 'order.paid',
      title: 'Payment recorded',
      body: `Payment for your order was recorded in ${input.mode} mode.`,
    });
  }
  return {
    duplicate: result.duplicate,
    mode: result.payment.mode,
    orderId: result.order.id,
    status: result.order.status,
    paymentId: result.payment.id,
  };
}

async function createGatewayOrder(user, orderId) {
  const order = getOrder(user, orderId);
  if (order.customerId !== user.id) throw new HttpError(403, 'Forbidden');
  if (order.status !== 'PENDING') throw new HttpError(409, 'Order is not awaiting payment');
  const keyId = process.env.RAZORPAY_KEY_ID;
  const secret = process.env.RAZORPAY_KEY_SECRET;
  if (!keyId || !secret) {
    throw new HttpError(503, 'Razorpay is not configured. Test capture is available only when PAYMENT_MODE=test, and finance can record a manual payment.');
  }
  const auth = Buffer.from(`${keyId}:${secret}`).toString('base64');
  const response = await fetch('https://api.razorpay.com/v1/orders', {
    method: 'POST',
    headers: { Authorization: `Basic ${auth}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ amount: order.totalPaise, currency: 'INR', receipt: order.id.slice(0, 40) }),
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new HttpError(502, body.error?.description || 'Razorpay order creation failed');
  store.updateOrder(order.id, { razorpayOrderId: body.id });
  return {
    mode: String(keyId).startsWith('rzp_test') ? 'test' : 'live',
    provider: 'razorpay',
    keyId,
    razorpayOrderId: body.id,
    amountPaise: order.totalPaise,
    currency: 'INR',
  };
}

async function verifyPayment(user, body) {
  const secret = process.env.RAZORPAY_KEY_SECRET;
  const keyId = process.env.RAZORPAY_KEY_ID;
  if (!secret || !keyId) throw new HttpError(503, 'Razorpay is not configured');
  requireFields(body, ['orderId', 'razorpay_order_id', 'razorpay_payment_id', 'razorpay_signature']);
  const order = getOrder(user, body.orderId);
  if (order.customerId !== user.id) throw new HttpError(403, 'Forbidden');
  if (order.razorpayOrderId && order.razorpayOrderId !== body.razorpay_order_id) {
    throw new HttpError(400, 'Payment does not match this order');
  }
  const valid = verifyRazorpaySignature({
    orderId: body.razorpay_order_id,
    paymentId: body.razorpay_payment_id,
    signature: body.razorpay_signature,
    secret,
  });
  if (!valid) throw new HttpError(400, 'Payment signature is invalid');
  const auth = Buffer.from(`${keyId}:${secret}`).toString('base64');
  const response = await fetch(`https://api.razorpay.com/v1/payments/${body.razorpay_payment_id}`, {
    headers: { Authorization: `Basic ${auth}` },
  });
  const remote = await response.json().catch(() => ({}));
  if (!response.ok) throw new HttpError(502, 'Could not confirm the payment with Razorpay');
  if (remote.order_id !== body.razorpay_order_id) throw new HttpError(400, 'Payment does not match the Razorpay order');
  if (Number(remote.amount) !== order.totalPaise) throw new HttpError(400, 'Paid amount does not match the order');
  if (!['captured', 'authorized'].includes(remote.status)) throw new HttpError(409, 'Payment is not captured');
  return capturePayment({
    orderId: order.id,
    actorId: user.id,
    provider: 'razorpay',
    providerOrderId: body.razorpay_order_id,
    providerPaymentId: body.razorpay_payment_id,
    mode: String(keyId).startsWith('rzp_test') ? 'test' : 'live',
  });
}

function testCapture(user, orderId) {
  if (process.env.PAYMENT_MODE !== 'test') throw new HttpError(404, 'Test capture is disabled');
  const order = getOrder(user, orderId);
  if (order.customerId !== user.id && !['admin', 'super_admin', 'finance'].includes(normalizeRole(user.role))) {
    throw new HttpError(403, 'Forbidden');
  }
  return capturePayment({
    orderId: order.id,
    actorId: user.id,
    provider: 'razorpay_test',
    providerPaymentId: `test:${order.id}`,
    mode: 'test',
    reference: 'test-mode-capture',
  });
}

function manualPayment(user, body) {
  if (!['finance', 'admin', 'super_admin'].includes(normalizeRole(user.role))) throw new HttpError(403, 'Forbidden');
  requireFields(body, ['orderId', 'reference']);
  const order = getOrder(user, body.orderId);
  return capturePayment({
    orderId: order.id,
    actorId: user.id,
    provider: 'manual',
    providerPaymentId: `manual:${String(body.reference).trim()}`,
    mode: 'manual',
    reference: String(body.reference).trim(),
  });
}

async function refundOrder(user, orderId) {
  const result = await store.transaction(() => {
    const order = store.getOrder(orderId);
    if (!order) throw new HttpError(404, 'Order not found');
    if (order.status === 'REFUNDED') return { duplicate: true, order };
    if (!['CONFIRMED', 'PROCESSING', 'SHIPPED', 'DELIVERED'].includes(order.status)) {
      throw new HttpError(409, 'This order cannot be refunded');
    }
    const payment = store.listPayments().find((item) => item.orderId === orderId && item.status === 'captured');
    if (!payment) throw new HttpError(409, 'No captured payment to refund');
    for (const item of order.items) {
      if (store.getBook(item.bookId)) store.adjustStock(item.bookId, item.quantity);
      const sale = store.findLedgerByReference(`sale:${payment.id}:${item.bookId}`);
      if (sale) {
        const refund = refundFromSale(sale);
        if (!store.findLedgerByReference(refund.referenceId)) store.createLedger(refund);
      }
    }
    store.updatePayment(payment.id, { status: 'refunded' });
    const updated = store.updateOrder(orderId, { status: 'REFUNDED' });
    return { duplicate: false, order: updated, payment };
  });
  if (!result.duplicate) {
    audit(user.id, 'order.refund', 'order', orderId, { mode: result.payment.mode });
    notifyUser(result.order.customerId, {
      type: 'order.refund',
      title: 'Order refunded',
      body: 'Your order was refunded and royalty balances were adjusted.',
    });
  }
  return result.order;
}

function attachFile(body, key) {
  if (!body[key]) return null;
  return saveDataUrl(body[key]);
}

function createManuscript(user, body) {
  requireFields(body, ['title']);
  const document = attachFile(body, 'documentDataUrl');
  const cover = attachFile(body, 'coverDataUrl');
  const manuscript = store.createManuscript({
    authorId: user.id,
    title: body.title,
    description: body.description || '',
    categoryId: body.categoryId || null,
    metadata: body.metadata || {},
    status: 'DRAFT',
    documentFilename: document?.filename || null,
    documentMime: document?.mime || null,
    coverFilename: cover?.filename || null,
    bookId: null,
  });
  store.addEvent({
    manuscriptId: manuscript.id,
    fromStatus: null,
    toStatus: 'DRAFT',
    actorId: user.id,
    note: 'Draft created',
    visibility: 'author',
  });
  audit(user.id, 'manuscript.create', 'manuscript', manuscript.id);
  return manuscript;
}

function listManuscripts(user, query) {
  const role = normalizeRole(user.role);
  let rows = store.listManuscripts();
  if (role === 'author') rows = rows.filter((row) => row.authorId === user.id);
  else if (!['admin', 'super_admin'].includes(role)) throw new HttpError(403, 'Forbidden');
  if (query.status) rows = rows.filter((row) => row.status === query.status);
  rows.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  return paginate(rows, query.page, query.limit);
}

function presentManuscript(manuscript, user) {
  const role = normalizeRole(user.role);
  const events = store.listEvents(manuscript.id).filter((event) => role !== 'author' || event.visibility !== 'internal');
  const allowedTransitions = (MANUSCRIPT_TRANSITIONS[manuscript.status] || []).filter((to) => {
    try {
      assertManuscriptTransition({ from: manuscript.status, to, role: user.role, ownerId: manuscript.authorId, actorId: user.id });
      return true;
    } catch {
      return false;
    }
  });
  return { ...manuscript, events, allowedTransitions };
}

function getManuscript(user, id) {
  const manuscript = store.getManuscript(id);
  if (!manuscript) throw new HttpError(404, 'Manuscript not found');
  const role = normalizeRole(user.role);
  if (role === 'author' && manuscript.authorId !== user.id) throw new HttpError(403, 'Forbidden');
  if (!['author', 'admin', 'super_admin'].includes(role)) throw new HttpError(403, 'Forbidden');
  return presentManuscript(manuscript, user);
}

function updateManuscript(user, id, body) {
  const manuscript = store.getManuscript(id);
  if (!manuscript || manuscript.authorId !== user.id) throw new HttpError(404, 'Manuscript not found');
  if (!['DRAFT', 'REVISION_REQUIRED'].includes(manuscript.status)) {
    throw new HttpError(409, 'This manuscript can no longer be edited');
  }
  const document = attachFile(body, 'documentDataUrl');
  const cover = attachFile(body, 'coverDataUrl');
  const saved = store.updateManuscript(id, {
    title: body.title ?? manuscript.title,
    description: body.description ?? manuscript.description,
    categoryId: body.categoryId ?? manuscript.categoryId,
    metadata: body.metadata ? { ...manuscript.metadata, ...body.metadata } : manuscript.metadata,
    documentFilename: document?.filename || manuscript.documentFilename,
    documentMime: document?.mime || manuscript.documentMime,
    coverFilename: cover?.filename || manuscript.coverFilename,
  });
  return presentManuscript(saved, user);
}

function publishBookFromManuscript(manuscript) {
  const metadata = manuscript.metadata || {};
  const pricePaise = Number.isInteger(metadata.pricePaise) ? metadata.pricePaise : rupeesToPaise(metadata.priceRupees || metadata.price || '0');
  if (pricePaise <= 0) throw new HttpError(400, 'Set a selling price in manuscript metadata before publishing');
  const author = store.findUserById(manuscript.authorId);
  const profile = store.getProfile(manuscript.authorId);
  const stock = Number.isInteger(metadata.stock) ? metadata.stock : 0;
  if (manuscript.bookId && store.getBook(manuscript.bookId)) {
    return store.updateBook(manuscript.bookId, { status: 'published', pricePaise, stock });
  }
  return store.createBook({
    title: manuscript.title,
    subtitle: metadata.subtitle || '',
    authorName: profile?.displayName || author?.username || 'Author',
    authorUserId: manuscript.authorId,
    isbn: metadata.isbn || '',
    description: manuscript.description,
    categoryId: manuscript.categoryId,
    language: metadata.language || 'English',
    publisher: metadata.publisher || store.getSettings().publisherName,
    coverUrl: manuscript.coverFilename ? `/files/uploads/${manuscript.coverFilename}` : '',
    pricePaise,
    stock,
    publicationDate: new Date().toISOString().slice(0, 10),
    status: 'published',
    manuscriptId: manuscript.id,
  });
}

async function transitionManuscript(user, id, body) {
  requireFields(body, ['status']);
  const result = await store.transaction(() => {
    const manuscript = store.getManuscript(id);
    if (!manuscript) throw new HttpError(404, 'Manuscript not found');
    if (body.status === 'SUBMITTED') {
      if (!manuscript.description || !manuscript.categoryId || !manuscript.documentFilename) {
        throw new HttpError(400, 'Title, description, category, and manuscript file are required before submission');
      }
    }
    assertManuscriptTransition({
      from: manuscript.status,
      to: body.status,
      role: user.role,
      ownerId: manuscript.authorId,
      actorId: user.id,
    });
    let bookId = manuscript.bookId;
    if (body.status === 'PUBLISHED') {
      const book = publishBookFromManuscript(manuscript);
      bookId = book.id;
    }
    const saved = store.updateManuscript(id, { status: body.status, bookId });
    store.addEvent({
      manuscriptId: id,
      fromStatus: manuscript.status,
      toStatus: body.status,
      actorId: user.id,
      note: body.note || '',
      visibility: body.visibility === 'internal' ? 'internal' : 'author',
    });
    return saved;
  });
  audit(user.id, 'manuscript.transition', 'manuscript', id, { status: body.status });
  const titles = {
    SUBMITTED: ['Manuscript submitted', 'Your manuscript was submitted for review.'],
    UNDER_REVIEW: ['Manuscript in review', 'An editor is reviewing your manuscript.'],
    REVISION_REQUIRED: ['Revision requested', body.note || 'An editor requested revisions.'],
    APPROVED: ['Manuscript approved', 'Your manuscript was approved.'],
    IN_PRODUCTION: ['In production', 'Your book is in production.'],
    PUBLISHED: ['Book published', 'Your book is now published.'],
    ARCHIVED: ['Manuscript archived', 'Your manuscript was archived.'],
  };
  if (titles[body.status] && body.visibility !== 'internal') {
    notifyUser(result.authorId, { type: `manuscript.${body.status}`, title: titles[body.status][0], body: titles[body.status][1] });
  }
  if (body.status === 'SUBMITTED') {
    staffIds().filter((staffId) => store.findUserById(staffId).role !== 'finance').forEach((staffId) => {
      notifyUser(staffId, { type: 'manuscript.submitted', title: 'Manuscript submitted', body: result.title });
    });
  }
  return getManuscript(user, id);
}

function createAgreement(actor, body) {
  requireFields(body, ['authorId', 'rateBps', 'effectiveFrom']);
  const rateBps = Number(body.rateBps);
  if (!Number.isInteger(rateBps) || rateBps < 0 || rateBps > 10000) throw new HttpError(400, 'rateBps must be an integer from 0 to 10000');
  const author = store.findUserById(body.authorId);
  if (!author || normalizeRole(author.role) !== 'author') throw new HttpError(404, 'Author not found');
  if (body.bookId && !store.getBook(body.bookId)) throw new HttpError(404, 'Book not found');
  const agreement = store.createAgreement({
    authorId: body.authorId,
    bookId: body.bookId || null,
    rateBps,
    effectiveFrom: body.effectiveFrom,
    effectiveTo: body.effectiveTo || null,
  });
  audit(actor.id, 'royalty.agreement', 'agreement', agreement.id);
  return agreement;
}

function listAgreements(user) {
  const role = normalizeRole(user.role);
  const rows = store.listAgreements();
  if (role === 'author') return rows.filter((row) => row.authorId === user.id);
  if (!['admin', 'super_admin', 'finance'].includes(role)) throw new HttpError(403, 'Forbidden');
  return rows;
}

function ledgerFor(user, query) {
  const role = normalizeRole(user.role);
  let rows = store.listLedger();
  if (role === 'author') rows = rows.filter((row) => row.authorId === user.id);
  else if (!['admin', 'super_admin', 'finance'].includes(role)) throw new HttpError(403, 'Forbidden');
  if (query.authorId && role !== 'author') rows = rows.filter((row) => row.authorId === query.authorId);
  if (query.bookId) rows = rows.filter((row) => row.bookId === query.bookId);
  if (query.month) rows = rows.filter((row) => monthKey(row.createdAt) === query.month);
  rows.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return paginate(rows, query.page, query.limit);
}

function statements(user, query) {
  const authorId = normalizeRole(user.role) === 'author' ? user.id : query.authorId;
  if (!authorId) throw new HttpError(400, 'authorId is required');
  if (normalizeRole(user.role) === 'author' && authorId !== user.id) throw new HttpError(403, 'Forbidden');
  if (!['author', 'admin', 'super_admin', 'finance'].includes(normalizeRole(user.role))) throw new HttpError(403, 'Forbidden');
  const rows = store.listLedger().filter((row) => row.authorId === authorId && (!query.month || monthKey(row.createdAt) === query.month));
  const grouped = new Map();
  for (const row of rows) {
    const key = monthKey(row.createdAt);
    const current = grouped.get(key) || { month: key, grossPaise: 0, royaltyPaise: 0, entries: 0 };
    current.grossPaise += row.grossPaise;
    current.royaltyPaise += row.amountPaise;
    current.entries += 1;
    grouped.set(key, current);
  }
  return { authorId, statements: [...grouped.values()].sort((a, b) => b.month.localeCompare(a.month)) };
}

function balanceFor(authorId) {
  const ledger = store.listLedger().filter((row) => row.authorId === authorId);
  const payouts = store.listPayouts().filter((row) => row.authorId === authorId);
  return availableBalance(ledger, payouts);
}

function requestPayout(user, body) {
  const amountPaise = Number.isInteger(body.amountPaise) ? body.amountPaise : rupeesToPaise(body.amountRupees);
  if (!Number.isInteger(amountPaise) || amountPaise <= 0) throw new HttpError(400, 'Enter a payout amount');
  const balance = balanceFor(user.id);
  if (amountPaise > balance.availablePaise) throw new HttpError(409, 'Amount exceeds the available royalty balance');
  const payout = store.createPayout({
    authorId: user.id,
    amountPaise,
    status: 'PENDING',
    reference: null,
    note: body.note || '',
    mode: null,
  });
  store.addPayoutEvent({ payoutId: payout.id, status: 'PENDING', actorId: user.id, note: body.note || 'Payout requested' });
  audit(user.id, 'payout.request', 'payout', payout.id, { amountPaise });
  store.listUsers({ role: 'finance' }).forEach((financeUser) => notifyUser(financeUser.id, {
    type: 'payout.requested',
    title: 'Payout requested',
    body: `${user.username} requested a payout.`,
  }));
  return payout;
}

function listPayouts(user, query) {
  const role = normalizeRole(user.role);
  let rows = store.listPayouts();
  if (role === 'author') rows = rows.filter((row) => row.authorId === user.id);
  else if (!['admin', 'super_admin', 'finance'].includes(role)) throw new HttpError(403, 'Forbidden');
  if (query.status) rows = rows.filter((row) => row.status === query.status);
  rows.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return paginate(rows.map((row) => ({ ...row, events: store.listPayoutEvents(row.id) })), query.page, query.limit);
}

async function transitionPayout(user, id, body) {
  requireFields(body, ['status']);
  if (body.status === 'PAID' && !body.reference) throw new HttpError(400, 'A payment reference is required before marking a payout paid');
  const result = await store.transaction(() => {
    const payout = store.getPayout(id);
    if (!payout) throw new HttpError(404, 'Payout not found');
    assertPayoutTransition({ from: payout.status, to: body.status, role: user.role });
    if (body.status === 'PAID') {
      const referenceId = `payout:${payout.id}`;
      if (!store.findLedgerByReference(referenceId)) {
        store.createLedger({
          authorId: payout.authorId,
          bookId: null,
          orderId: null,
          type: 'PAYOUT',
          quantity: 0,
          grossPaise: 0,
          rateBps: 0,
          amountPaise: -payout.amountPaise,
          status: 'POSTED',
          referenceId,
        });
      }
    }
    const saved = store.updatePayout(id, {
      status: body.status,
      reference: body.reference || payout.reference,
      note: body.note ?? payout.note,
      mode: body.status === 'PAID' ? 'manual' : payout.mode,
    });
    store.addPayoutEvent({ payoutId: id, status: body.status, actorId: user.id, note: body.note || '' });
    return saved;
  });
  audit(user.id, 'payout.transition', 'payout', id, { status: body.status, mode: result.mode || 'manual' });
  notifyUser(result.authorId, {
    type: 'payout.status',
    title: 'Payout updated',
    body: `Your payout is now ${body.status}.`,
  });
  return result;
}

function inRange(iso, from, to) {
  const time = new Date(iso).getTime();
  if (from && time < new Date(from).getTime()) return false;
  if (to && time > new Date(to).getTime()) return false;
  return true;
}

function paidOrders(query) {
  return store.listOrders().filter((order) => ['CONFIRMED', 'PROCESSING', 'SHIPPED', 'DELIVERED'].includes(order.status) && inRange(order.createdAt, query.from, query.to));
}

function adminAnalytics(query) {
  const orders = store.listOrders().filter((order) => inRange(order.createdAt, query.from, query.to));
  const revenueOrders = paidOrders(query);
  const ledger = store.listLedger().filter((entry) => inRange(entry.createdAt, query.from, query.to));
  const payouts = store.listPayouts();
  const months = new Map();
  for (const order of revenueOrders) {
    const key = monthKey(order.createdAt);
    months.set(key, (months.get(key) || 0) + order.totalPaise);
  }
  const bookSales = new Map();
  for (const order of revenueOrders) {
    for (const item of order.items) {
      const current = bookSales.get(item.bookId) || { bookId: item.bookId, title: item.title, quantity: 0, revenuePaise: 0 };
      current.quantity += item.quantity;
      current.revenuePaise += item.unitPricePaise * item.quantity;
      bookSales.set(item.bookId, current);
    }
  }
  const authorSales = new Map();
  for (const entry of ledger.filter((row) => row.type === 'SALE')) {
    const current = authorSales.get(entry.authorId) || { authorId: entry.authorId, royaltyPaise: 0, grossPaise: 0 };
    current.royaltyPaise += entry.amountPaise;
    current.grossPaise += entry.grossPaise;
    authorSales.set(entry.authorId, current);
  }
  return {
    totalAuthors: store.listUsers({ role: 'author' }).length,
    totalPublishedBooks: store.listBooks().filter((book) => book.status === 'published').length,
    manuscriptsPendingReview: store.listManuscripts().filter((item) => ['SUBMITTED', 'UNDER_REVIEW'].includes(item.status)).length,
    totalOrders: orders.length,
    totalSalesRevenuePaise: revenueOrders.reduce((sum, order) => sum + order.totalPaise, 0),
    totalRoyaltiesPaise: ledger.filter((entry) => entry.type === 'SALE').reduce((sum, entry) => sum + entry.amountPaise, 0),
    pendingPayoutPaise: payouts.filter((payout) => ['PENDING', 'APPROVED', 'PROCESSING'].includes(payout.status)).reduce((sum, payout) => sum + payout.amountPaise, 0),
    monthlyRevenue: [...months.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([label, value]) => ({ label, value })),
    topBooks: [...bookSales.values()].sort((a, b) => b.quantity - a.quantity).slice(0, 5),
    topAuthors: [...authorSales.values()].sort((a, b) => b.royaltyPaise - a.royaltyPaise).slice(0, 5).map((row) => ({
      ...row,
      username: store.findUserById(row.authorId)?.username || 'Author',
    })),
    recentOrders: orders.slice().sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 8),
    recentActivity: store.listAudit().slice(0, 8),
  };
}

function authorDashboard(user) {
  const books = store.listBooks().filter((book) => book.authorUserId === user.id && book.status === 'published');
  const manuscripts = store.listManuscripts().filter((item) => item.authorId === user.id);
  const sold = paidOrders({}).flatMap((order) => order.items.map((item) => ({ ...item, order }))).filter((item) => books.some((book) => book.id === item.bookId));
  const balance = balanceFor(user.id);
  const payouts = store.listPayouts().filter((payout) => payout.authorId === user.id);
  const salesByBook = books.map((book) => ({
    bookId: book.id,
    title: book.title,
    quantity: sold.filter((item) => item.bookId === book.id).reduce((sum, item) => sum + item.quantity, 0),
    revenuePaise: sold.filter((item) => item.bookId === book.id).reduce((sum, item) => sum + item.unitPricePaise * item.quantity, 0),
  }));
  return {
    publishedBooks: books.length,
    manuscriptsUnderReview: manuscripts.filter((item) => ['SUBMITTED', 'UNDER_REVIEW', 'REVISION_REQUIRED'].includes(item.status)).length,
    booksSold: sold.reduce((sum, item) => sum + item.quantity, 0),
    royaltiesEarnedPaise: store.listLedger().filter((entry) => entry.authorId === user.id && entry.type === 'SALE').reduce((sum, entry) => sum + entry.amountPaise, 0),
    pendingPayoutsPaise: balance.reservedPaise,
    completedPayoutsPaise: payouts.filter((payout) => payout.status === 'PAID').reduce((sum, payout) => sum + payout.amountPaise, 0),
    availablePaise: balance.availablePaise,
    salesByBook,
    recentActivity: store.listEvents().filter((event) => manuscripts.some((item) => item.id === event.manuscriptId) && event.visibility !== 'internal').slice(-8).reverse(),
  };
}

function financeReport(query) {
  const ledger = ledgerFor({ role: 'finance' }, query);
  const payouts = listPayouts({ role: 'finance' }, query);
  const payments = store.listPayments().filter((payment) => inRange(payment.createdAt, query.from, query.to));
  return {
    revenuePaise: paidOrders(query).reduce((sum, order) => sum + order.totalPaise, 0),
    royaltyPaise: store.listLedger().filter((entry) => entry.type === 'SALE' && inRange(entry.createdAt, query.from, query.to)).reduce((sum, entry) => sum + entry.amountPaise, 0),
    refundPaise: store.listLedger().filter((entry) => entry.type === 'REFUND' && inRange(entry.createdAt, query.from, query.to)).reduce((sum, entry) => sum + entry.amountPaise, 0),
    payments: payments.map((payment) => ({
      id: payment.id,
      orderId: payment.orderId,
      provider: payment.provider,
      status: payment.status,
      mode: payment.mode,
      amountPaise: payment.amountPaise,
      reference: payment.reference,
      createdAt: payment.createdAt,
    })),
    ledger,
    payouts,
  };
}

function listNotifications(user) {
  return store.listNotifications(user.id);
}

function markRead(user, id) {
  const row = store.markNotificationRead(id, user.id);
  if (!row) throw new HttpError(404, 'Notification not found');
  return row;
}

function getSettings() {
  return store.getSettings();
}

function updateSettings(actor, body) {
  const patch = {};
  if (body.publisherName) patch.publisherName = String(body.publisherName).slice(0, 80);
  if (body.defaultRoyaltyBps !== undefined) {
    const rate = Number(body.defaultRoyaltyBps);
    if (!Number.isInteger(rate) || rate < 0 || rate > 10000) throw new HttpError(400, 'defaultRoyaltyBps must be an integer from 0 to 10000');
    patch.defaultRoyaltyBps = rate;
  }
  if (body.lowStockThreshold !== undefined) {
    const threshold = Number(body.lowStockThreshold);
    if (!Number.isInteger(threshold) || threshold < 0) throw new HttpError(400, 'lowStockThreshold must be a non-negative integer');
    patch.lowStockThreshold = threshold;
  }
  const settings = store.updateSettings(patch);
  audit(actor.id, 'settings.update', 'settings', 'platform', patch);
  return settings;
}

function listAuditLog() {
  return store.listAudit().slice(0, 200);
}

function me(user) {
  const full = store.findUserById(user.id);
  return { ...publicUser(full), profile: publicProfile(store.getProfile(user.id)) };
}

module.exports = {
  register,
  login,
  createStaff,
  forgotPassword,
  resetPassword,
  updateProfile,
  uploadAuthorDocument,
  reviewAuthor,
  listAuthors,
  getAuthor,
  readDocument,
  listCategories,
  createCategory,
  createBook,
  updateBook,
  deleteBook,
  listBooks,
  getBook,
  cartFor,
  addToCart,
  removeFromCart,
  createOrder,
  listOrders,
  getOrder,
  invoice,
  transitionOrder,
  createGatewayOrder,
  verifyPayment,
  testCapture,
  manualPayment,
  refundOrder,
  createManuscript,
  listManuscripts,
  getManuscript,
  updateManuscript,
  transitionManuscript,
  createAgreement,
  listAgreements,
  ledgerFor,
  statements,
  balanceFor,
  requestPayout,
  listPayouts,
  transitionPayout,
  adminAnalytics,
  authorDashboard,
  financeReport,
  listNotifications,
  markRead,
  getSettings,
  updateSettings,
  listAuditLog,
  me,
};
