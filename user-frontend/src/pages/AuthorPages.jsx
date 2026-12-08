import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api, fileToDataUrl, inr } from '../lib/api';
import { Banner, Bars, Empty, Stats, Table } from '../components/ui';

export function AuthorHome() {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => { api('/analytics/author').then(setData).catch((err) => setError(err.message)); }, []);
  if (!data && !error) return <p className="muted">Loading studio…</p>;
  return (
    <div className="stack">
      <div className="section-title"><h1>Author studio</h1><Link className="btn" to="/author/manuscripts">New manuscript</Link></div>
      <Banner kind="error">{error}</Banner>
      {data ? (
        <>
          <Stats items={[
            { label: 'Published books', value: data.publishedBooks },
            { label: 'In review', value: data.manuscriptsUnderReview },
            { label: 'Copies sold', value: data.booksSold },
            { label: 'Royalties earned', value: inr(data.royaltiesEarnedPaise) },
            { label: 'Pending payouts', value: inr(data.pendingPayoutsPaise) },
            { label: 'Paid out', value: inr(data.completedPayoutsPaise) },
          ]} />
          <div className="card">
            <h3>Sales by book</h3>
            <Bars points={(data.salesByBook || []).map((row) => ({ label: row.title, value: row.quantity }))} />
          </div>
          <h3>Recent activity</h3>
          <div className="timeline">
            {(data.recentActivity || []).map((event) => (
              <article key={event.id}><strong>{event.toStatus || 'Update'}</strong><p className="muted">{event.note || event.createdAt}</p></article>
            ))}
            {!data.recentActivity?.length ? <Empty>No activity yet.</Empty> : null}
          </div>
        </>
      ) : null}
    </div>
  );
}

export function AuthorProfile() {
  const [profile, setProfile] = useState(null);
  const [form, setForm] = useState({ displayName: '', bio: '', phone: '', address: '', bankName: '', ifsc: '', bankAccount: '', taxId: '' });
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  useEffect(() => {
    api('/authors/me').then((data) => {
      setProfile(data.profile);
      setForm((current) => ({ ...current, ...data.profile, bankAccount: '', taxId: '' }));
    }).catch((err) => setError(err.message));
  }, []);

  const save = async (event) => {
    event.preventDefault();
    setError('');
    setMessage('');
    try {
      const saved = await api('/authors/me', { method: 'PATCH', body: form });
      setProfile(saved);
      setMessage('Profile saved. Bank and tax numbers are stored encrypted and are not shown again.');
      setForm((current) => ({ ...current, bankAccount: '', taxId: '' }));
    } catch (err) {
      setError(err.message);
    }
  };

  const upload = async (event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setError('');
    try {
      const dataUrl = await fileToDataUrl(file);
      await api('/authors/me/documents', { method: 'POST', body: { name: file.name, dataUrl, kind: 'identity' } });
      setMessage('Document uploaded for verification.');
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <form className="card form" onSubmit={save}>
      <h1>Profile</h1>
      <p className="muted">Verification: {profile?.verificationStatus || 'loading'}</p>
      {['displayName', 'phone', 'address', 'bankName', 'ifsc'].map((field) => (
        <input key={field} className="field" placeholder={field} value={form[field] || ''} onChange={(event) => setForm({ ...form, [field]: event.target.value })} />
      ))}
      <textarea placeholder="Bio" value={form.bio || ''} onChange={(event) => setForm({ ...form, bio: event.target.value })} />
      <input className="field" placeholder="Bank account number" value={form.bankAccount} onChange={(event) => setForm({ ...form, bankAccount: event.target.value })} />
      <input className="field" placeholder="Tax identifier" value={form.taxId} onChange={(event) => setForm({ ...form, taxId: event.target.value })} />
      {profile?.bankLast4 ? <p className="muted">Account on file ending {profile.bankLast4}</p> : null}
      <label className="label">Identity document<input type="file" accept="application/pdf,image/png,image/jpeg,image/webp" onChange={upload} /></label>
      <Banner kind="error">{error}</Banner>
      <Banner kind="ok">{message}</Banner>
      <button className="btn" type="submit">Save profile</button>
    </form>
  );
}

export function Manuscripts() {
  const [page, setPage] = useState(null);
  const [categories, setCategories] = useState([]);
  const [form, setForm] = useState({ title: '', description: '', categoryId: '', priceRupees: '', stock: 0, language: 'English' });
  const [file, setFile] = useState(null);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const load = () => api('/manuscripts').then(setPage).catch((err) => setError(err.message));
  useEffect(() => {
    load();
    api('/categories').then((data) => setCategories(data.categories || [])).catch((err) => setError(err.message));
  }, []);

  const submit = async (event) => {
    event.preventDefault();
    setError('');
    setMessage('');
    try {
      if (!file) throw new Error('Choose a PDF manuscript');
      const documentDataUrl = await fileToDataUrl(file);
      const created = await api('/manuscripts', {
        method: 'POST',
        body: {
          title: form.title,
          description: form.description,
          categoryId: form.categoryId,
          metadata: { priceRupees: form.priceRupees, stock: Number(form.stock), language: form.language },
          documentDataUrl,
        },
      });
      await api(`/manuscripts/${created.id}/transition`, { method: 'POST', body: { status: 'SUBMITTED' } });
      setMessage('Manuscript submitted for review.');
      setForm({ title: '', description: '', categoryId: '', priceRupees: '', stock: 0, language: 'English' });
      setFile(null);
      load();
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <div className="split">
      <form className="card form" onSubmit={submit}>
        <h1>Submit a manuscript</h1>
        <input className="field" placeholder="Title" value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} required />
        <textarea placeholder="Description" value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} required />
        <select className="select" value={form.categoryId} onChange={(event) => setForm({ ...form, categoryId: event.target.value })} required>
          <option value="">Category</option>
          {categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}
        </select>
        <input className="field" placeholder="Selling price in rupees" value={form.priceRupees} onChange={(event) => setForm({ ...form, priceRupees: event.target.value })} required />
        <input className="field" type="number" min="0" placeholder="Opening stock" value={form.stock} onChange={(event) => setForm({ ...form, stock: Number(event.target.value) })} />
        <input className="field" placeholder="Language" value={form.language} onChange={(event) => setForm({ ...form, language: event.target.value })} />
        <input type="file" accept="application/pdf" onChange={(event) => setFile(event.target.files?.[0] || null)} />
        <Banner kind="error">{error}</Banner>
        <Banner kind="ok">{message}</Banner>
        <button className="btn" type="submit">Submit for review</button>
      </form>
      <div className="stack">
        <h2>Your manuscripts</h2>
        {(page?.items || []).map((item) => (
          <Link key={item.id} to={`/author/manuscripts/${item.id}`} className="card">
            <strong>{item.title}</strong>
            <p className="muted">{item.status}</p>
          </Link>
        ))}
        {page && !page.items.length ? <Empty>No manuscripts yet.</Empty> : null}
      </div>
    </div>
  );
}

export function ManuscriptDetail() {
  const { id } = useParams();
  const [item, setItem] = useState(null);
  const [note, setNote] = useState('');
  const [error, setError] = useState('');

  const load = () => api(`/manuscripts/${id}`).then(setItem).catch((err) => setError(err.message));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { load(); }, [id]);

  const move = async (status) => {
    setError('');
    try {
      setItem(await api(`/manuscripts/${id}/transition`, { method: 'POST', body: { status, note } }));
      setNote('');
    } catch (err) {
      setError(err.message);
    }
  };

  if (!item && !error) return <p className="muted">Loading manuscript…</p>;
  return (
    <div className="stack">
      <div className="section-title"><h1>{item?.title}</h1><span className="badge">{item?.status}</span></div>
      <p>{item?.description}</p>
      <Banner kind="error">{error}</Banner>
      <textarea placeholder="Note for this update" value={note} onChange={(event) => setNote(event.target.value)} />
      <div className="row">
        {(item?.allowedTransitions || []).map((status) => (
          <button className="btn" key={status} type="button" onClick={() => move(status)}>{status.replaceAll('_', ' ')}</button>
        ))}
      </div>
      <div className="timeline">
        {(item?.events || []).map((event) => (
          <article key={event.id}><strong>{event.fromStatus || 'Start'} → {event.toStatus}</strong><p className="muted">{event.note}</p></article>
        ))}
      </div>
    </div>
  );
}

export function Portfolio() {
  const [page, setPage] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    api('/me').then((me) => api(`/books?authorUserId=${me.id}&limit=50`)).then(setPage).catch((err) => setError(err.message));
  }, []);
  return (
    <div className="stack">
      <h1>Published books</h1>
      <Banner kind="error">{error}</Banner>
      <div className="grid">
        {(page?.items || []).map((book) => (
          <Link key={book.id} className="card" to={`/books/${book.id}`}><strong>{book.title}</strong><p>{inr(book.pricePaise)} · stock {book.stock}</p></Link>
        ))}
      </div>
      {page && !page.items.length ? <Empty>Nothing published yet.</Empty> : null}
    </div>
  );
}

export function Sales() {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => { api('/analytics/author').then(setData).catch((err) => setError(err.message)); }, []);
  return (
    <div className="stack">
      <h1>Sales</h1>
      <Banner kind="error">{error}</Banner>
      <Table
        rows={(data?.salesByBook || []).map((row) => ({ ...row, id: row.bookId }))}
        empty="No sales yet."
        columns={[
          { key: 'title', label: 'Book' },
          { key: 'quantity', label: 'Copies' },
          { key: 'revenue', label: 'Revenue', render: (row) => inr(row.revenuePaise) },
        ]}
      />
    </div>
  );
}

export function Royalties() {
  const [ledger, setLedger] = useState(null);
  const [statements, setStatements] = useState([]);
  const [balance, setBalance] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    Promise.all([api('/royalties/ledger'), api('/royalties/statements'), api('/royalties/balance')])
      .then(([rows, statementData, balanceData]) => {
        setLedger(rows);
        setStatements(statementData.statements || []);
        setBalance(balanceData);
      })
      .catch((err) => setError(err.message));
  }, []);
  const download = () => {
    const lines = ['month,gross_paise,royalty_paise,entries', ...statements.map((row) => `${row.month},${row.grossPaise},${row.royaltyPaise},${row.entries}`)];
    const blob = new Blob([lines.join('\n')], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'royalty-statements.csv';
    link.click();
    URL.revokeObjectURL(url);
  };
  return (
    <div className="stack">
      <div className="section-title"><h1>Royalties</h1><button className="btn secondary" type="button" onClick={download}>Download statements</button></div>
      <Banner kind="error">{error}</Banner>
      {balance ? <Stats items={[{ label: 'Available', value: inr(balance.availablePaise) }, { label: 'Reserved', value: inr(balance.reservedPaise) }, { label: 'Net ledger', value: inr(balance.earnedPaise) }]} /> : null}
      <Table
        rows={ledger?.items || []}
        empty="No royalty entries yet."
        columns={[
          { key: 'type', label: 'Type' },
          { key: 'amount', label: 'Royalty', render: (row) => inr(row.amountPaise) },
          { key: 'rate', label: 'Rate', render: (row) => `${(row.rateBps / 100).toFixed(2)}%` },
          { key: 'createdAt', label: 'Date', render: (row) => row.createdAt.slice(0, 10) },
        ]}
      />
    </div>
  );
}

export function Payouts() {
  const [page, setPage] = useState(null);
  const [amount, setAmount] = useState('');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const load = () => api('/payouts').then(setPage).catch((err) => setError(err.message));
  useEffect(() => { load(); }, []);
  const request = async (event) => {
    event.preventDefault();
    setError('');
    setMessage('');
    try {
      await api('/payouts', { method: 'POST', body: { amountRupees: amount } });
      setMessage('Payout request submitted.');
      setAmount('');
      load();
    } catch (err) {
      setError(err.message);
    }
  };
  return (
    <div className="stack">
      <h1>Payouts</h1>
      <form className="row" onSubmit={request}>
        <input className="field" placeholder="Amount in rupees" value={amount} onChange={(event) => setAmount(event.target.value)} required />
        <button className="btn" type="submit">Request payout</button>
      </form>
      <Banner kind="error">{error}</Banner>
      <Banner kind="ok">{message}</Banner>
      <Table
        rows={page?.items || []}
        empty="No payout requests."
        columns={[
          { key: 'amount', label: 'Amount', render: (row) => inr(row.amountPaise) },
          { key: 'status', label: 'Status' },
          { key: 'reference', label: 'Reference', render: (row) => row.reference || '—' },
        ]}
      />
    </div>
  );
}

export function Notifications() {
  const [items, setItems] = useState([]);
  const [error, setError] = useState('');
  const load = () => api('/notifications').then((data) => setItems(data.notifications || [])).catch((err) => setError(err.message));
  useEffect(() => { load(); }, []);
  const read = async (id) => {
    await api(`/notifications/${id}/read`, { method: 'POST' });
    load();
  };
  return (
    <div className="stack">
      <h1>Notifications</h1>
      <Banner kind="error">{error}</Banner>
      {items.map((item) => (
        <article className="card" key={item.id}>
          <strong>{item.title}</strong>
          <p>{item.body}</p>
          {!item.read ? <button className="btn ghost" type="button" onClick={() => read(item.id)}>Mark read</button> : <p className="muted">Read</p>}
        </article>
      ))}
      {!items.length ? <Empty>You are up to date.</Empty> : null}
    </div>
  );
}
