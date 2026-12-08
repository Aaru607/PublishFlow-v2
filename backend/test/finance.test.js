const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');
const { royaltyOnSale, refundFromSale, assertManuscriptTransition, verifyRazorpaySignature } = require('../src/domain/finance');
const { HttpError } = require('../src/httpError');

test('calculates the publishing example in integer paise', () => {
  const result = royaltyOnSale({ unitPricePaise: 50000, quantity: 100, rateBps: 1500 });
  assert.equal(result.grossPaise, 5000000);
  assert.equal(result.amountPaise, 750000);
});

test('rejects a non-integer price', () => {
  assert.throws(() => royaltyOnSale({ unitPricePaise: 500.5, quantity: 1, rateBps: 1500 }), HttpError);
});

test('refund uses the historical rate and negates the original entry', () => {
  const sale = {
    authorId: 'a',
    bookId: 'b',
    orderId: 'o',
    quantity: 100,
    grossPaise: 5000000,
    rateBps: 1500,
    amountPaise: 750000,
    referenceId: 'sale:pay:b',
  };
  const refund = refundFromSale(sale);
  assert.equal(refund.amountPaise, -750000);
  assert.equal(refund.rateBps, 1500);
  assert.equal(refund.referenceId, 'refund:pay:b');
});

test('blocks invalid manuscript transitions', () => {
  assert.throws(() => assertManuscriptTransition({
    from: 'DRAFT',
    to: 'APPROVED',
    role: 'admin',
    ownerId: 'author',
    actorId: 'admin',
  }), (error) => error.status === 409);
});

test('verifies a Razorpay signature and rejects a tampered one', () => {
  const secret = 'razorpay-secret';
  const signature = crypto.createHmac('sha256', secret).update('order_1|pay_1').digest('hex');
  assert.equal(verifyRazorpaySignature({ orderId: 'order_1', paymentId: 'pay_1', signature, secret }), true);
  assert.equal(verifyRazorpaySignature({ orderId: 'order_1', paymentId: 'pay_1', signature: `${signature.slice(0, -1)}a`, secret }), false);
});
