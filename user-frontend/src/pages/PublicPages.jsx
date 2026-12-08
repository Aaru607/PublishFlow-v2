import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useDispatch } from 'react-redux';
import { api, inr } from '../lib/api';
import { catalogBooks, catalogCategories, offlineCatalog } from '../data/catalog';
import { setUser } from '../store/userSlice';
import { Banner, Empty } from '../components/ui';

function Cover({ book }) {
  return (
    <div className="book-cover">
      {book.coverUrl ? <img src={book.coverUrl} alt="" /> : <strong>{book.title}</strong>}
    </div>
  );
}

export function Landing() {
  const [books, setBooks] = useState([]);
  const [error, setError] = useState('');

  useEffect(() => {
    api('/books?limit=4')
      .then((data) => setBooks(Array.isArray(data.items) ? data.items : catalogBooks.slice(0, 4)))
      .catch(() => setBooks(catalogBooks.slice(0, 4)));
  }, []);

  return (
    <div className="stack">
      <section className="hero">
        <div>
          <p className="badge">Publishing management</p>
          <h1>Empowering authors. Simplifying publishing.</h1>
          <p className="lede">PublishFlow connects publishers, authors, and readers. Submit manuscripts, run the publishing desk, sell books, and pay royalties from one ledger.</p>
          <div className="actions" style={{ marginTop: 22 }}>
            <Link className="btn" to="/catalog">Browse books</Link>
            <Link className="btn secondary" to="/register">Open an account</Link>
          </div>
        </div>
        <aside className="hero-card">
          <h3>What teams run here</h3>
          <p>Manuscript review, inventory, orders, royalty agreements, and author payouts.</p>
          <p className="muted">Payments are verified on the server. Test mode, manual finance records, and Razorpay stay distinct.</p>
        </aside>
      </section>
      <div className="section-title"><h2>Now in print</h2><Link to="/catalog">View catalog</Link></div>
      <Banner kind="error">{error}</Banner>
      {!books.length && !error ? <Empty>No published books yet.</Empty> : null}
      <div className="grid">
        {books.map((book) => (
          <Link key={book.id} to={`/books/${book.id}`} className="card stack">
            <Cover book={book} />
            <div>
              <strong>{book.title}</strong>
              <p className="muted">{book.authorName}</p>
              <p>{inr(book.pricePaise)}</p>
            </div>
          </Link>
        ))}
      </div>
    </div>
  );
}

export function Catalog() {
  const [query, setQuery] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [categories, setCategories] = useState([]);
  const [books, setBooks] = useState([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api('/categories')
      .then((data) => setCategories(Array.isArray(data.categories) ? data.categories : catalogCategories))
      .catch(() => setCategories(catalogCategories));
  }, []);

  useEffect(() => {
    setLoading(true);
    const params = new URLSearchParams();
    if (query) params.set('q', query);
    if (categoryId) params.set('categoryId', categoryId);
    api(`/books?${params.toString()}`)
      .then((data) => {
        if (!Array.isArray(data.items)) {
          setCategories(catalogCategories);
          setBooks(offlineCatalog(query, categoryId));
          return;
        }
        setBooks(data.items);
      })
      .catch(() => {
        setCategories(catalogCategories);
        setBooks(offlineCatalog(query, categoryId));
      })
      .finally(() => setLoading(false));
  }, [query, categoryId]);

  return (
    <div className="stack">
      <div className="section-title"><h1>Catalog</h1></div>
      <div className="row">
        <input className="field" placeholder="Search title, author, or ISBN" value={query} onChange={(event) => setQuery(event.target.value)} />
        <select className="select" value={categoryId} onChange={(event) => setCategoryId(event.target.value)}>
          <option value="">All categories</option>
          {categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}
        </select>
      </div>
      <Banner kind="error">{error}</Banner>
      {loading ? <p className="muted">Loading catalog…</p> : null}
      {!loading && !books.length ? <Empty>No books match those filters.</Empty> : null}
      <div className="grid">
        {books.map((book) => (
          <Link key={book.id} to={`/books/${book.id}`} className="card stack">
            <Cover book={book} />
            <div>
              <strong>{book.title}</strong>
              <p className="muted">{book.authorName} · {book.categoryName || 'Uncategorised'}</p>
              <p>{inr(book.pricePaise)}</p>
            </div>
          </Link>
        ))}
      </div>
    </div>
  );
}

export function BookDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [book, setBook] = useState(null);
  const [quantity, setQuantity] = useState(1);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  useEffect(() => {
    api(`/books/${id}`).then(setBook).catch(() => {
      const sample = catalogBooks.find((item) => item.id === id);
      if (sample) setBook(sample);
      else setError('That book is not in the catalog.');
    });
  }, [id]);

  const add = async (event) => {
    event.preventDefault();
    setError('');
    setMessage('');
    try {
      await api('/add-to-cart', { method: 'POST', body: { bookId: id, quantity: Number(quantity) } });
      setMessage('Added to cart.');
      navigate('/cart');
    } catch (err) {
      setError(err.status === 401 ? 'Sign in as a customer to add books.' : (err.message === 'Failed to fetch' ? 'The shop could not reach the server. Try again in a moment.' : err.message));
    }
  };

  if (!book && !error) return <p className="muted">Loading book…</p>;
  if (!book) return <Banner kind="error">{error}</Banner>;

  return (
    <div className="split">
      <div className="card"><Cover book={book} /></div>
      <form className="stack" onSubmit={add}>
        <p className="badge">{book.categoryName || book.language}</p>
        <h1>{book.title}</h1>
        <p className="muted">{book.subtitle}</p>
        <p>{book.description}</p>
        <p>By {book.authorName}</p>
        <p>{inr(book.pricePaise)} · {book.stock} in stock</p>
        <label className="label">Quantity
          <input className="field" type="number" min="1" max={book.stock || 1} value={quantity} onChange={(event) => setQuantity(event.target.value)} />
        </label>
        <Banner kind="error">{error}</Banner>
        <Banner kind="ok">{message}</Banner>
        <button className="btn" type="submit" disabled={!book.stock}>Add to cart</button>
      </form>
    </div>
  );
}

export function Login() {
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const [form, setForm] = useState({ email: '', password: '' });
  const [error, setError] = useState('');

  const submit = async (event) => {
    event.preventDefault();
    setError('');
    try {
      const user = await api('/login', { method: 'POST', body: form });
      dispatch(setUser(user));
      navigate(user.role === 'author' ? '/author' : '/catalog');
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <form className="card form" onSubmit={submit} style={{ maxWidth: 460, margin: '40px auto' }}>
      <h1>Sign in</h1>
      <p className="muted">Authors and customers use this entrance. Publishing staff use the admin desk.</p>
      <input className="field" type="email" placeholder="Email" value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} required />
      <input className="field" type="password" placeholder="Password" value={form.password} onChange={(event) => setForm({ ...form, password: event.target.value })} required />
      <Banner kind="error">{error}</Banner>
      <button className="btn" type="submit">Continue</button>
      <Link to="/register">Create an account</Link>
    </form>
  );
}

export function Register() {
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const [form, setForm] = useState({ username: '', email: '', password: '', role: 'customer' });
  const [error, setError] = useState('');

  const submit = async (event) => {
    event.preventDefault();
    setError('');
    try {
      const user = await api('/register', { method: 'POST', body: form });
      dispatch(setUser(user));
      navigate(user.role === 'author' ? '/author' : '/catalog');
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <form className="card form" onSubmit={submit} style={{ maxWidth: 460, margin: '40px auto' }}>
      <h1>Create your account</h1>
      <input className="field" placeholder="Username" value={form.username} onChange={(event) => setForm({ ...form, username: event.target.value })} required />
      <input className="field" type="email" placeholder="Email" value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} required />
      <input className="field" type="password" placeholder="Password" value={form.password} onChange={(event) => setForm({ ...form, password: event.target.value })} required />
      <select className="select" value={form.role} onChange={(event) => setForm({ ...form, role: event.target.value })}>
        <option value="customer">I want to buy books</option>
        <option value="author">I am an author</option>
      </select>
      <Banner kind="error">{error}</Banner>
      <button className="btn" type="submit">Create account</button>
    </form>
  );
}
