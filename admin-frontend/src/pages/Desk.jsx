import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useDispatch } from 'react-redux';
import { useNavigate } from 'react-router-dom';
import { api, inr } from '../lib/api';
import { setUser } from '../store/userSlice';
import { Banner, Bars, Empty, Stats, Table } from '../components/ui';

export function StaffLogin() {
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const [form, setForm] = useState({ email: '', password: '' });
  const [error, setError] = useState('');
  const submit = async (event) => {
    event.preventDefault();
    setError('');
    try {
      const user = await api('/admin/login', { method: 'POST', body: form });
      dispatch(setUser(user));
      navigate(user.role === 'finance' ? '/finance' : '/admin');
    } catch (err) {
      setError(err.message);
    }
  };
  return (
    <form className="card form" onSubmit={submit} style={{ maxWidth: 460, margin: '12vh auto' }}>
      <h1>Staff sign in</h1>
      <p className="muted">Administrators and finance managers.</p>
      <input className="field" type="email" placeholder="Email" value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} required />
      <input className="field" type="password" placeholder="Password" value={form.password} onChange={(event) => setForm({ ...form, password: event.target.value })} required />
      <Banner kind="error">{error}</Banner>
      <button className="btn" type="submit">Enter desk</button>
    </form>
  );
}

export function Dashboard() {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const load = () => {
    const params = new URLSearchParams();
    if (from) params.set('from', from);
    if (to) params.set('to', to);
    api(`/analytics/admin?${params}`).then(setData).catch((err) => setError(err.message));
  };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { load(); }, []);
  return (
    <div className="stack">
      <div className="section-title">
        <h1>Publishing desk</h1>
        <div className="row">
          <input className="field" type="date" value={from} onChange={(event) => setFrom(event.target.value)} />
          <input className="field" type="date" value={to} onChange={(event) => setTo(event.target.value)} />
          <button className="btn secondary" type="button" onClick={load}>Apply</button>
        </div>
      </div>
      <Banner kind="error">{error}</Banner>
      {data ? (
        <>
          <Stats items={[
            { label: 'Authors', value: data.totalAuthors },
            { label: 'Published books', value: data.totalPublishedBooks },
            { label: 'Pending manuscripts', value: data.manuscriptsPendingReview },
            { label: 'Orders', value: data.totalOrders },
            { label: 'Revenue', value: inr(data.totalSalesRevenuePaise) },
            { label: 'Royalties', value: inr(data.totalRoyaltiesPaise) },
            { label: 'Pending payouts', value: inr(data.pendingPayoutPaise) },
          ]} />
          <div className="card"><h3>Monthly revenue</h3><Bars points={data.monthlyRevenue || []} /></div>
          <div className="split">
            <Table rows={(data.topBooks || []).map((row) => ({ ...row, id: row.bookId }))} empty="No sales yet." columns={[{ key: 'title', label: 'Book' }, { key: 'quantity', label: 'Sold' }, { key: 'revenue', label: 'Revenue', render: (row) => inr(row.revenuePaise) }]} />
            <Table rows={(data.topAuthors || []).map((row) => ({ ...row, id: row.authorId }))} empty="No author royalties yet." columns={[{ key: 'username', label: 'Author' }, { key: 'royalty', label: 'Royalty', render: (row) => inr(row.royaltyPaise) }]} />
          </div>
          <h3>Recent orders</h3>
          <Table rows={data.recentOrders || []} empty="No orders." columns={[{ key: 'id', label: 'Order', render: (row) => row.id.slice(0, 8) }, { key: 'status', label: 'Status' }, { key: 'total', label: 'Total', render: (row) => inr(row.totalPaise) }]} />
        </>
      ) : <p className="muted">Loading dashboard…</p>}
    </div>
  );
}

export function Authors() {
  const [authors, setAuthors] = useState([]);
  const [staff, setStaff] = useState({ username: '', email: '', password: '', role: 'admin' });
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const load = () => api('/authors').then((data) => setAuthors(data.authors || [])).catch((err) => setError(err.message));
  useEffect(() => { load(); }, []);
  const verify = async (id, verificationStatus) => {
    setError('');
    try {
      await api(`/authors/${id}/verification`, { method: 'PATCH', body: { verificationStatus } });
      setMessage(`Author marked ${verificationStatus}.`);
      load();
    } catch (err) {
      setError(err.message);
    }
  };
  const createStaff = async (event) => {
    event.preventDefault();
    setError('');
    try {
      await api('/staff', { method: 'POST', body: staff });
      setMessage('Staff account created.');
      setStaff({ username: '', email: '', password: '', role: 'admin' });
    } catch (err) {
      setError(err.message);
    }
  };
  return (
    <div className="stack">
      <h1>Authors</h1>
      <Banner kind="error">{error}</Banner>
      <Banner kind="ok">{message}</Banner>
      {authors.map((author) => (
        <article className="card row" key={author.id} style={{ justifyContent: 'space-between' }}>
          <div>
            <strong>{author.profile?.displayName || author.username}</strong>
            <p className="muted">{author.email} · {author.profile?.verificationStatus || 'unverified'}</p>
            {author.profile?.bankLast4 ? <p className="muted">Bank ending {author.profile.bankLast4}</p> : null}
          </div>
          <div className="row">
            <button className="btn" type="button" onClick={() => verify(author.id, 'verified')}>Verify</button>
            <button className="btn danger" type="button" onClick={() => verify(author.id, 'rejected')}>Reject</button>
          </div>
        </article>
      ))}
      {!authors.length ? <Empty>No authors yet.</Empty> : null}
      <form className="card form" onSubmit={createStaff}>
        <h3>Add a staff account</h3>
        <p className="muted">Super admins can create administrators and finance managers. The password is sent only in this request.</p>
        <input className="field" placeholder="Username" value={staff.username} onChange={(event) => setStaff({ ...staff, username: event.target.value })} required />
        <input className="field" type="email" placeholder="Email" value={staff.email} onChange={(event) => setStaff({ ...staff, email: event.target.value })} required />
        <input className="field" type="password" placeholder="Temporary password" value={staff.password} onChange={(event) => setStaff({ ...staff, password: event.target.value })} required />
        <select className="select" value={staff.role} onChange={(event) => setStaff({ ...staff, role: event.target.value })}>
          <option value="admin">Admin</option>
          <option value="finance">Finance manager</option>
        </select>
        <button className="btn" type="submit">Create staff user</button>
      </form>
    </div>
  );
}

export function ManuscriptDesk() {
  const [page, setPage] = useState(null);
  const [selected, setSelected] = useState(null);
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const load = () => api('/manuscripts').then(setPage).catch((err) => setError(err.message));
  useEffect(() => { load(); }, []);
  const open = async (id) => {
    setError('');
    try { setSelected(await api(`/manuscripts/${id}`)); } catch (err) { setError(err.message); }
  };
  const move = async (status) => {
    setError('');
    try {
      const next = await api(`/manuscripts/${selected.id}/transition`, { method: 'POST', body: { status, note, visibility: 'author' } });
      setSelected(next);
      setNote('');
      load();
    } catch (err) {
      setError(err.message);
    }
  };
  return (
    <div className="split">
      <div className="stack">
        <h1>Manuscripts</h1>
        <Banner kind="error">{error}</Banner>
        {(page?.items || []).map((item) => (
          <button className="card" key={item.id} type="button" onClick={() => open(item.id)} style={{ textAlign: 'left' }}>
            <strong>{item.title}</strong>
            <p className="muted">{item.status}</p>
          </button>
        ))}
        {page && !page.items.length ? <Empty>No manuscripts in the queue.</Empty> : null}
      </div>
      <div className="card stack">
        {selected ? (
          <>
            <h2>{selected.title}</h2>
            <p>{selected.description}</p>
            <span className="badge">{selected.status}</span>
            <textarea placeholder="Feedback for the author" value={note} onChange={(event) => setNote(event.target.value)} />
            <div className="row">
              {(selected.allowedTransitions || []).map((status) => <button className="btn" key={status} type="button" onClick={() => move(status)}>{status.replaceAll('_', ' ')}</button>)}
            </div>
            <div className="timeline">
              {(selected.events || []).map((event) => <article key={event.id}><strong>{event.toStatus}</strong><p className="muted">{event.note}</p></article>)}
            </div>
          </>
        ) : <Empty>Select a manuscript to review it.</Empty>}
      </div>
    </div>
  );
}

export function Books() {
  const [page, setPage] = useState(null);
  const [categories, setCategories] = useState([]);
  const [authors, setAuthors] = useState([]);
  const [form, setForm] = useState({ title: '', subtitle: '', authorName: '', authorUserId: '', isbn: '', description: '', categoryId: '', language: 'English', priceRupees: '', stock: 0, status: 'published' });
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const load = () => api('/books?limit=50').then(setPage).catch((err) => setError(err.message));
  useEffect(() => {
    load();
    api('/categories').then((data) => setCategories(data.categories || [])).catch((err) => setError(err.message));
    api('/authors').then((data) => setAuthors(data.authors || [])).catch(() => {});
  }, []);
  const save = async (event) => {
    event.preventDefault();
    setError('');
    try {
      await api('/admin/books', { method: 'POST', body: { ...form, stock: Number(form.stock) } });
      setMessage('Book saved.');
      load();
    } catch (err) {
      setError(err.message);
    }
  };
  const remove = async (id) => {
    setError('');
    try {
      const result = await api(`/admin/books/${id}`, { method: 'DELETE' });
      setMessage(result.message || 'Book removed.');
      load();
    } catch (err) {
      setError(err.message);
    }
  };
  return (
    <div className="split">
      <form className="card form" onSubmit={save}>
        <h1>Add a book</h1>
        <input className="field" placeholder="Title" value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} required />
        <input className="field" placeholder="Subtitle" value={form.subtitle} onChange={(event) => setForm({ ...form, subtitle: event.target.value })} />
        <input className="field" placeholder="Author name" value={form.authorName} onChange={(event) => setForm({ ...form, authorName: event.target.value })} required />
        <select className="select" value={form.authorUserId} onChange={(event) => setForm({ ...form, authorUserId: event.target.value })}>
          <option value="">Link an author account</option>
          {authors.map((author) => <option key={author.id} value={author.id}>{author.username}</option>)}
        </select>
        <input className="field" placeholder="ISBN" value={form.isbn} onChange={(event) => setForm({ ...form, isbn: event.target.value })} />
        <textarea placeholder="Description" value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} />
        <select className="select" value={form.categoryId} onChange={(event) => setForm({ ...form, categoryId: event.target.value })}>
          <option value="">Category</option>
          {categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}
        </select>
        <input className="field" placeholder="Price in rupees" value={form.priceRupees} onChange={(event) => setForm({ ...form, priceRupees: event.target.value })} required />
        <input className="field" type="number" min="0" value={form.stock} onChange={(event) => setForm({ ...form, stock: Number(event.target.value) })} />
        <Banner kind="error">{error}</Banner>
        <Banner kind="ok">{message}</Banner>
        <button className="btn" type="submit">Save book</button>
      </form>
      <div className="stack">
        {(page?.items || []).map((book) => (
          <article className="card row" key={book.id} style={{ justifyContent: 'space-between' }}>
            <div><strong>{book.title}</strong><p className="muted">{book.status} · {inr(book.pricePaise)} · stock {book.stock}</p></div>
            <button className="btn danger" type="button" onClick={() => remove(book.id)}>Remove</button>
          </article>
        ))}
      </div>
    </div>
  );
}

export function Inventory() {
  const [page, setPage] = useState(null);
  const [error, setError] = useState('');
  const [stock, setStock] = useState({});
  useEffect(() => { api('/books?limit=100').then(setPage).catch((err) => setError(err.message)); }, []);
  const save = async (book) => {
    setError('');
    try {
      await api(`/admin/books/${book.id}`, { method: 'PATCH', body: { stock: Number(stock[book.id] ?? book.stock) } });
      setPage(await api('/books?limit=100'));
    } catch (err) {
      setError(err.message);
    }
  };
  const low = (page?.items || []).filter((book) => book.stock <= 5 && book.status === 'published');
  return (
    <div className="stack">
      <h1>Inventory</h1>
      <Banner kind="error">{error}</Banner>
      <h3>Low stock</h3>
      {!low.length ? <Empty>No published books are at or below 5 copies.</Empty> : low.map((book) => <p key={book.id}>{book.title}: {book.stock}</p>)}
      {(page?.items || []).map((book) => (
        <div className="row" key={book.id}>
          <span style={{ flex: 1 }}>{book.title}</span>
          <input className="field" style={{ maxWidth: 120 }} type="number" min="0" defaultValue={book.stock} onChange={(event) => setStock({ ...stock, [book.id]: event.target.value })} />
          <button className="btn secondary" type="button" onClick={() => save(book)}>Update</button>
        </div>
      ))}
    </div>
  );
}

export function OrdersDesk() {
  const [page, setPage] = useState(null);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const load = () => api('/orders?limit=50').then(setPage).catch((err) => setError(err.message));
  useEffect(() => { load(); }, []);
  const act = async (id, path, body) => {
    setError('');
    try {
      await api(path, { method: 'POST', body });
      setMessage('Order updated.');
      load();
    } catch (err) {
      setError(err.message);
    }
  };
  return (
    <div className="stack">
      <h1>Orders</h1>
      <Banner kind="error">{error}</Banner>
      <Banner kind="ok">{message}</Banner>
      {(page?.items || []).map((order) => (
        <article className="card stack" key={order.id}>
          <div className="row" style={{ justifyContent: 'space-between' }}>
            <strong>{order.id.slice(0, 8)} · {order.status}</strong>
            <span>{inr(order.totalPaise)}</span>
          </div>
          <p className="muted">{order.items.map((item) => `${item.title} × ${item.quantity}`).join(', ')}</p>
          <div className="row">
            {['PROCESSING', 'SHIPPED', 'DELIVERED'].map((status) => (
              <button key={status} className="btn secondary" type="button" onClick={() => act(order.id, `/orders/${order.id}/status`, { status })}>{status}</button>
            ))}
            <button className="btn danger" type="button" onClick={() => act(order.id, `/orders/${order.id}/refund`, {})}>Refund</button>
          </div>
        </article>
      ))}
      {page && !page.items.length ? <Empty>No orders.</Empty> : null}
    </div>
  );
}

export function RoyaltiesDesk() {
  const [authors, setAuthors] = useState([]);
  const [books, setBooks] = useState([]);
  const [ledger, setLedger] = useState(null);
  const [form, setForm] = useState({ authorId: '', bookId: '', rateBps: 1500, effectiveFrom: '2026-01-01' });
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  useEffect(() => {
    api('/authors').then((data) => setAuthors(data.authors || [])).catch((err) => setError(err.message));
    api('/books?limit=100').then((data) => setBooks(data.items || [])).catch((err) => setError(err.message));
    api('/royalties/ledger?limit=50').then(setLedger).catch((err) => setError(err.message));
  }, []);
  const save = async (event) => {
    event.preventDefault();
    setError('');
    try {
      await api('/royalty-agreements', { method: 'POST', body: { ...form, rateBps: Number(form.rateBps), effectiveFrom: new Date(form.effectiveFrom).toISOString(), bookId: form.bookId || null } });
      setMessage('Agreement saved. Earlier ledger rows keep their original rate.');
      setLedger(await api('/royalties/ledger?limit=50'));
    } catch (err) {
      setError(err.message);
    }
  };
  return (
    <div className="stack">
      <h1>Royalties</h1>
      <form className="card form" onSubmit={save}>
        <select className="select" value={form.authorId} onChange={(event) => setForm({ ...form, authorId: event.target.value })} required>
          <option value="">Author</option>
          {authors.map((author) => <option key={author.id} value={author.id}>{author.username}</option>)}
        </select>
        <select className="select" value={form.bookId} onChange={(event) => setForm({ ...form, bookId: event.target.value })}>
          <option value="">Author-wide agreement</option>
          {books.map((book) => <option key={book.id} value={book.id}>{book.title}</option>)}
        </select>
        <input className="field" type="number" min="0" max="10000" value={form.rateBps} onChange={(event) => setForm({ ...form, rateBps: event.target.value })} />
        <input className="field" type="date" value={form.effectiveFrom} onChange={(event) => setForm({ ...form, effectiveFrom: event.target.value })} />
        <button className="btn" type="submit">Save agreement</button>
      </form>
      <Banner kind="error">{error}</Banner>
      <Banner kind="ok">{message}</Banner>
      <Table rows={ledger?.items || []} empty="Ledger is empty." columns={[{ key: 'type', label: 'Type' }, { key: 'amount', label: 'Amount', render: (row) => inr(row.amountPaise) }, { key: 'rate', label: 'bps', render: (row) => row.rateBps }, { key: 'referenceId', label: 'Reference' }]} />
    </div>
  );
}

export function PayoutDesk() {
  const [page, setPage] = useState(null);
  const [reference, setReference] = useState('');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const load = () => api('/payouts?limit=50').then(setPage).catch((err) => setError(err.message));
  useEffect(() => { load(); }, []);
  const move = async (id, status) => {
    setError('');
    try {
      await api(`/payouts/${id}/transition`, { method: 'POST', body: { status, reference } });
      setMessage(`Payout ${status.toLowerCase()}.`);
      load();
    } catch (err) {
      setError(err.message);
    }
  };
  return (
    <div className="stack">
      <h1>Payouts</h1>
      <input className="field" placeholder="Payment reference for the paid step" value={reference} onChange={(event) => setReference(event.target.value)} />
      <Banner kind="error">{error}</Banner>
      <Banner kind="ok">{message}</Banner>
      {(page?.items || []).map((payout) => (
        <article className="card stack" key={payout.id}>
          <strong>{inr(payout.amountPaise)} · {payout.status}</strong>
          <p className="muted">{payout.mode || 'Not paid'} {payout.reference || ''}</p>
          <div className="row">
            {['APPROVED', 'PROCESSING', 'REJECTED', 'FAILED'].map((status) => <button className="btn secondary" key={status} type="button" onClick={() => move(payout.id, status)}>{status}</button>)}
            <button className="btn" type="button" onClick={() => move(payout.id, 'PAID')}>Mark paid</button>
          </div>
        </article>
      ))}
      {page && !page.items.length ? <Empty>No payout requests.</Empty> : null}
    </div>
  );
}

export function Settings() {
  const [form, setForm] = useState({ publisherName: '', defaultRoyaltyBps: 1500, lowStockThreshold: 5 });
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  useEffect(() => { api('/settings').then(setForm).catch((err) => setError(err.message)); }, []);
  const save = async (event) => {
    event.preventDefault();
    setError('');
    try {
      setForm(await api('/settings', { method: 'PATCH', body: { ...form, defaultRoyaltyBps: Number(form.defaultRoyaltyBps), lowStockThreshold: Number(form.lowStockThreshold) } }));
      setMessage('Settings saved.');
    } catch (err) {
      setError(err.message);
    }
  };
  return (
    <form className="card form" onSubmit={save}>
      <h1>Platform settings</h1>
      <input className="field" value={form.publisherName || ''} onChange={(event) => setForm({ ...form, publisherName: event.target.value })} />
      <label className="label">Default royalty basis points<input className="field" type="number" value={form.defaultRoyaltyBps} onChange={(event) => setForm({ ...form, defaultRoyaltyBps: event.target.value })} /></label>
      <label className="label">Low stock threshold<input className="field" type="number" value={form.lowStockThreshold} onChange={(event) => setForm({ ...form, lowStockThreshold: event.target.value })} /></label>
      <Banner kind="error">{error}</Banner>
      <Banner kind="ok">{message}</Banner>
      <button className="btn" type="submit">Save</button>
    </form>
  );
}

export function FinanceHome() {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => { api('/analytics/finance').then(setData).catch((err) => setError(err.message)); }, []);
  if (!data && !error) return <p className="muted">Loading finance…</p>;
  return (
    <div className="stack">
      <h1>Finance</h1>
      <Banner kind="error">{error}</Banner>
      {data ? <Stats items={[{ label: 'Revenue', value: inr(data.revenuePaise) }, { label: 'Royalties', value: inr(data.royaltyPaise) }, { label: 'Refund adjustments', value: inr(data.refundPaise) }]} /> : null}
      <p className="muted">Payouts marked paid are manual records unless a payment provider is configured. Test captures are labeled test.</p>
    </div>
  );
}

export function Payments() {
  const [rows, setRows] = useState([]);
  const [manual, setManual] = useState({ orderId: '', reference: '' });
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const load = () => api('/analytics/finance').then((data) => setRows(data.payments || [])).catch((err) => setError(err.message));
  useEffect(() => { load(); }, []);
  const record = async (event) => {
    event.preventDefault();
    setError('');
    try {
      const result = await api('/payments/manual', { method: 'POST', body: manual });
      setMessage(result.duplicate ? 'That reference was already recorded.' : 'Manual payment recorded.');
      load();
    } catch (err) {
      setError(err.message);
    }
  };
  return (
    <div className="stack">
      <h1>Payments</h1>
      <form className="row" onSubmit={record}>
        <input className="field" placeholder="Order id" value={manual.orderId} onChange={(event) => setManual({ ...manual, orderId: event.target.value })} required />
        <input className="field" placeholder="Reference" value={manual.reference} onChange={(event) => setManual({ ...manual, reference: event.target.value })} required />
        <button className="btn" type="submit">Record manual payment</button>
      </form>
      <Banner kind="error">{error}</Banner>
      <Banner kind="ok">{message}</Banner>
      <Table rows={rows} empty="No payments." columns={[{ key: 'mode', label: 'Mode' }, { key: 'provider', label: 'Provider' }, { key: 'status', label: 'Status' }, { key: 'amount', label: 'Amount', render: (row) => inr(row.amountPaise) }, { key: 'reference', label: 'Reference' }]} />
    </div>
  );
}

export function Reports() {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => { api('/analytics/finance').then(setData).catch((err) => setError(err.message)); }, []);
  return (
    <div className="stack">
      <h1>Financial reports</h1>
      <p className="muted">Figures are calculated from captured orders and the royalty ledger. Refunds reduce royalty balances with new ledger rows.</p>
      <Banner kind="error">{error}</Banner>
      {data ? <Stats items={[{ label: 'Revenue', value: inr(data.revenuePaise) }, { label: 'Royalties', value: inr(data.royaltyPaise) }, { label: 'Refund adjustments', value: inr(data.refundPaise) }, { label: 'Payments', value: data.payments?.length || 0 }]} /> : <p className="muted">Loading report…</p>}
      <div className="row">
        <Link className="btn secondary" to="/finance/ledger">Open ledger</Link>
        <Link className="btn secondary" to="/finance/payments">Payment records</Link>
      </div>
    </div>
  );
}
