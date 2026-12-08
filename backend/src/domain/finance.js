const crypto = require('crypto');
const { HttpError } = require('../httpError');

const MANUSCRIPT_TRANSITIONS = {
  DRAFT: ['SUBMITTED'],
  SUBMITTED: ['UNDER_REVIEW'],
  UNDER_REVIEW: ['REVISION_REQUIRED', 'APPROVED'],
  REVISION_REQUIRED: ['SUBMITTED'],
  APPROVED: ['IN_PRODUCTION'],
  IN_PRODUCTION: ['PUBLISHED'],
  PUBLISHED: ['ARCHIVED'],
  ARCHIVED: [],
};

const ORDER_TRANSITIONS = {
  PENDING: ['CANCELLED'],
  CONFIRMED: ['PROCESSING'],
  PROCESSING: ['SHIPPED'],
  SHIPPED: ['DELIVERED'],
  DELIVERED: [],
  CANCELLED: [],
  REFUNDED: [],
};

const PAYOUT_TRANSITIONS = {
  PENDING: ['APPROVED', 'REJECTED'],
  APPROVED: ['PROCESSING', 'REJECTED'],
  PROCESSING: ['PAID', 'FAILED'],
  PAID: [],
  REJECTED: [],
  FAILED: [],
};

const STAFF_ROLES = ['super_admin', 'admin', 'finance'];

function normalizeRole(role) {
  if (role === 'user') return 'customer';
  return role;
}

function royaltyOnSale({ unitPricePaise, quantity, rateBps }) {
  if (!Number.isInteger(unitPricePaise) || unitPricePaise < 0) {
    throw new HttpError(400, 'Price must be a non-negative integer number of paise');
  }
  if (!Number.isInteger(quantity) || quantity <= 0) {
    throw new HttpError(400, 'Quantity must be a positive integer');
  }
  if (!Number.isInteger(rateBps) || rateBps < 0 || rateBps > 10000) {
    throw new HttpError(400, 'Royalty rate must be between 0 and 10000 basis points');
  }
  const grossPaise = unitPricePaise * quantity;
  const amountPaise = Math.round((grossPaise * rateBps) / 10000);
  return { grossPaise, amountPaise, rateBps, quantity };
}

function refundFromSale(sale) {
  return {
    authorId: sale.authorId,
    bookId: sale.bookId,
    orderId: sale.orderId,
    type: 'REFUND',
    quantity: sale.quantity,
    grossPaise: -sale.grossPaise,
    rateBps: sale.rateBps,
    amountPaise: -sale.amountPaise,
    status: 'POSTED',
    referenceId: sale.referenceId.replace(/^sale:/, 'refund:'),
  };
}

function resolveRate(agreements, settings, book, at) {
  const time = new Date(at).getTime();
  const active = agreements.filter((agreement) => {
    if (agreement.authorId !== book.authorUserId) return false;
    if (new Date(agreement.effectiveFrom).getTime() > time) return false;
    if (agreement.effectiveTo && new Date(agreement.effectiveTo).getTime() <= time) return false;
    return true;
  });
  const bookRate = active.find((agreement) => agreement.bookId === book.id);
  if (bookRate) return bookRate.rateBps;
  const authorRate = active.find((agreement) => !agreement.bookId);
  if (authorRate) return authorRate.rateBps;
  return settings.defaultRoyaltyBps;
}

function assertManuscriptTransition({ from, to, role, ownerId, actorId }) {
  const allowed = MANUSCRIPT_TRANSITIONS[from] || [];
  if (!allowed.includes(to)) {
    throw new HttpError(409, `Cannot move a manuscript from ${from} to ${to}`);
  }
  const normalized = normalizeRole(role);
  const authorStep = to === 'SUBMITTED';
  if (authorStep) {
    if (normalized !== 'author' || ownerId !== actorId) {
      throw new HttpError(403, 'Only the author can submit this manuscript');
    }
    return;
  }
  if (!['admin', 'super_admin'].includes(normalized)) {
    throw new HttpError(403, 'Only an editor can change this manuscript status');
  }
}

function assertOrderTransition({ from, to, role }) {
  const allowed = ORDER_TRANSITIONS[from] || [];
  if (!allowed.includes(to)) {
    throw new HttpError(409, `Cannot move an order from ${from} to ${to}`);
  }
  const normalized = normalizeRole(role);
  if (to === 'CANCELLED' && !['customer', 'author', 'admin', 'super_admin'].includes(normalized)) {
    throw new HttpError(403, 'You cannot cancel this order');
  }
  if (to !== 'CANCELLED' && !['admin', 'super_admin'].includes(normalized)) {
    throw new HttpError(403, 'Only an administrator can update fulfillment');
  }
}

function assertPayoutTransition({ from, to, role }) {
  const allowed = PAYOUT_TRANSITIONS[from] || [];
  if (!allowed.includes(to)) {
    throw new HttpError(409, `Cannot move a payout from ${from} to ${to}`);
  }
  const normalized = normalizeRole(role);
  if (!['finance', 'admin', 'super_admin'].includes(normalized)) {
    throw new HttpError(403, 'Only finance staff can update payouts');
  }
}

function verifyRazorpaySignature({ orderId, paymentId, signature, secret }) {
  if (!orderId || !paymentId || !signature || !secret) return false;
  const expected = crypto.createHmac('sha256', secret).update(`${orderId}|${paymentId}`).digest('hex');
  const left = Buffer.from(expected);
  const right = Buffer.from(String(signature));
  if (left.length !== right.length) return false;
  return crypto.timingSafeEqual(left, right);
}

function rupeesToPaise(input) {
  const value = String(input ?? '').trim();
  if (!/^\d+(\.\d{1,2})?$/.test(value)) {
    throw new HttpError(400, 'Enter an amount in rupees with at most two decimal places');
  }
  const [whole, fraction = ''] = value.split('.');
  return Number(whole) * 100 + Number((fraction + '00').slice(0, 2));
}

function paginate(list, page = 1, limit = 20) {
  const current = Math.max(1, Number.parseInt(page, 10) || 1);
  const size = Math.min(100, Math.max(1, Number.parseInt(limit, 10) || 20));
  const start = (current - 1) * size;
  return {
    items: list.slice(start, start + size),
    page: current,
    limit: size,
    total: list.length,
  };
}

function monthKey(iso) {
  return String(iso).slice(0, 7);
}

function availableBalance(ledger, payouts) {
  const earned = ledger.reduce((sum, entry) => sum + entry.amountPaise, 0);
  const reserved = payouts
    .filter((payout) => ['PENDING', 'APPROVED', 'PROCESSING'].includes(payout.status))
    .reduce((sum, payout) => sum + payout.amountPaise, 0);
  return { earnedPaise: earned, reservedPaise: reserved, availablePaise: earned - reserved };
}

module.exports = {
  MANUSCRIPT_TRANSITIONS,
  ORDER_TRANSITIONS,
  PAYOUT_TRANSITIONS,
  STAFF_ROLES,
  normalizeRole,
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
};
