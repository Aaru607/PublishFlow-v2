import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api, inr } from '../lib/api';
import { Banner, Empty, Table } from '../components/ui';

export function Cart() {
  const [cart, setCart] = useState(null);
  const [error, setError] = useState('');

  const load = () => api('/cart').then(setCart).catch((err) => setError(err.message));
  useEffect(() => { load(); }, []);

  const update = async (bookId, quantity) => {
    setError('');
    try {
      if (quantity < 1) setCart(await api(`/cart/${bookId}`, { method: 'DELETE' }));
      else setCart(await api('/add-to-cart', { method: 'POST', body: { bookId, quantity } }));
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <div className="stack">
      <h1>Cart</h1>
      <Banner kind="error">{error}</Banner>
      {!cart ? <p className="muted">Loading cart…</p> : null}
      {cart && !cart.items.length ? <Empty>Your cart is empty. <Link to="/catalog">Browse the catalog.</Link></Empty> : null}
      {cart?.items?.map((item) => (
        <article className="card row" key={item.bookId} style={{ justifyContent: 'space-between' }}>
          <div>
            <strong>{item.title}</strong>
            <p className="muted">{item.authorName} · {inr(item.unitPricePaise)}</p>
          </div>
          <div className="row">
            <button className="btn secondary" type="button" onClick={() => update(item.bookId, item.quantity - 1)}>-</button>
            <span>{item.quantity}</span>
            <button className="btn secondary" type="button" onClick={() => update(item.bookId, item.quantity + 1)}>+</button>
            <strong>{inr(item.linePaise)}</strong>
          </div>
        </article>
      ))}
      {cart?.items?.length ? (
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <strong>Total {inr(cart.totalPaise)}</strong>
          <Link className="btn" to="/checkout">Checkout</Link>
        </div>
      ) : null}
    </div>
  );
}

export function Checkout() {
  const navigate = useNavigate();
  const [cart, setCart] = useState(null);
  const [config, setConfig] = useState(null);
  const [order, setOrder] = useState(null);
  const [shipping, setShipping] = useState({ name: '', line1: '', city: '', postalCode: '', phone: '' });
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api('/cart').then(setCart).catch((err) => setError(err.message));
    api('/payments/config').then(setConfig).catch(() => {});
  }, []);

  const place = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const created = await api('/orders', { method: 'POST', body: { shipping } });
      setOrder(created);
      setCart({ items: [], totalPaise: 0 });
      setMessage('Order created. Complete payment to confirm it.');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const payWithRazorpay = async () => {
    setBusy(true);
    setError('');
    try {
      const gateway = await api('/payments/razorpay/order', { method: 'POST', body: { orderId: order.id } });
      if (!window.Razorpay) throw new Error('Razorpay Checkout did not load');
      const checkout = new window.Razorpay({
        key: gateway.keyId,
        amount: gateway.amountPaise,
        currency: 'INR',
        order_id: gateway.razorpayOrderId,
        name: 'PublishFlow',
        description: 'Book order',
        handler: async (response) => {
          try {
            await api('/payments/verify', {
              method: 'POST',
              body: {
                orderId: order.id,
                razorpay_order_id: response.razorpay_order_id,
                razorpay_payment_id: response.razorpay_payment_id,
                razorpay_signature: response.razorpay_signature,
              },
            });
            navigate(`/orders/${order.id}`);
          } catch (err) {
            setError(err.message);
          }
        },
        modal: { ondismiss: () => setBusy(false) },
      });
      checkout.open();
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  const testCapture = async () => {
    setBusy(true);
    setError('');
    try {
      const result = await api('/payments/test-capture', { method: 'POST', body: { orderId: order.id } });
      setMessage(result.duplicate ? 'This test payment was already recorded.' : 'Test-mode payment recorded. This is not a live charge.');
      navigate(`/orders/${order.id}`);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="split">
      <form className="card form" onSubmit={place}>
        <h1>Checkout</h1>
        <p className="muted">Cart total {inr(cart?.totalPaise || 0)}. The server prices every line.</p>
        {['name', 'line1', 'city', 'postalCode', 'phone'].map((field) => (
          <input key={field} className="field" placeholder={field} value={shipping[field]} onChange={(event) => setShipping({ ...shipping, [field]: event.target.value })} required />
        ))}
        <button className="btn" disabled={busy || order} type="submit">{order ? 'Order placed' : 'Place order'}</button>
        {order && config?.razorpay ? <button className="btn" type="button" disabled={busy} onClick={payWithRazorpay}>Pay with Razorpay ({config.mode})</button> : null}
        {order && config?.testCapture ? <button className="btn secondary" type="button" disabled={busy} onClick={testCapture}>Record test-mode payment</button> : null}
        {order && !config?.razorpay && !config?.testCapture ? <p className="muted">Payment keys are not configured. Finance can record a manual payment against this pending order.</p> : null}
        <Banner kind="error">{error}</Banner>
        <Banner kind="ok">{message}</Banner>
      </form>
      <aside className="card stack">
        <h3>In this order</h3>
        {(cart?.items || []).map((item) => <p key={item.bookId}>{item.title} × {item.quantity}</p>)}
        {!cart?.items?.length ? <Empty>Your cart is empty.</Empty> : null}
      </aside>
    </div>
  );
}

export function Orders() {
  const [page, setPage] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => { api('/orders').then(setPage).catch((err) => setError(err.message)); }, []);
  return (
    <div className="stack">
      <h1>Orders</h1>
      <Banner kind="error">{error}</Banner>
      {!page ? <p className="muted">Loading orders…</p> : null}
      <Table
        rows={page?.items || []}
        empty="You have no orders yet."
        columns={[
          { key: 'id', label: 'Order', render: (row) => <Link to={`/orders/${row.id}`}>{row.id.slice(0, 8)}</Link> },
          { key: 'status', label: 'Status' },
          { key: 'total', label: 'Total', render: (row) => inr(row.totalPaise) },
          { key: 'createdAt', label: 'Placed', render: (row) => row.createdAt.slice(0, 10) },
        ]}
      />
    </div>
  );
}

export function OrderDetail() {
  const { id } = useParams();
  const [order, setOrder] = useState(null);
  const [invoice, setInvoice] = useState(null);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const load = () => api(`/orders/${id}`).then(setOrder).catch((err) => setError(err.message));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { load(); }, [id]);

  const cancel = async () => {
    setError('');
    try {
      setOrder(await api(`/orders/${id}/status`, { method: 'POST', body: { status: 'CANCELLED' } }));
      setMessage('Order cancelled.');
    } catch (err) {
      setError(err.message);
    }
  };

  const showInvoice = async () => {
    setError('');
    try {
      setInvoice(await api(`/orders/${id}/invoice`));
    } catch (err) {
      setError(err.message);
    }
  };

  if (!order && !error) return <p className="muted">Loading order…</p>;
  return (
    <div className="stack">
      <div className="section-title">
        <h1>Order {order?.id?.slice(0, 8)}</h1>
        <span className="badge">{order?.status}</span>
      </div>
      <Banner kind="error">{error}</Banner>
      <Banner kind="ok">{message}</Banner>
      {order ? (
        <>
          <p>Ship to {order.shipping?.name}, {order.shipping?.line1}, {order.shipping?.city} {order.shipping?.postalCode}</p>
          <Table
            rows={order.items.map((item) => ({ ...item, id: item.bookId }))}
            empty="No items"
            columns={[
              { key: 'title', label: 'Book' },
              { key: 'quantity', label: 'Qty' },
              { key: 'price', label: 'Price', render: (row) => inr(row.unitPricePaise) },
            ]}
          />
          <strong>Total {inr(order.totalPaise)}</strong>
          <div className="row">
            {order.status === 'PENDING' ? <button className="btn danger" type="button" onClick={cancel}>Cancel order</button> : null}
            <button className="btn secondary" type="button" onClick={showInvoice}>View invoice</button>
          </div>
          {invoice ? (
            <article className="card stack">
              <h3>{invoice.invoiceNumber}</h3>
              <p>{invoice.publisher}</p>
              <p>Status {invoice.status} · {inr(invoice.totalPaise)}</p>
            </article>
          ) : null}
          {(order.payments || []).map((payment) => (
            <p key={payment.id} className="muted">{payment.mode} payment via {payment.provider}: {payment.status}</p>
          ))}
        </>
      ) : null}
    </div>
  );
}
