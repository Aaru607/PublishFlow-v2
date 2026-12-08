import { useEffect } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { useSelector } from 'react-redux';
import useAuthHydration from './services/authServices';
import Shell from './components/Shell';
import { BookDetail, Catalog, Landing, Login, Register } from './pages/PublicPages';
import { Cart, Checkout, OrderDetail, Orders } from './pages/ShopPages';
import { AuthorHome, AuthorProfile, ManuscriptDetail, Manuscripts, Notifications, Payouts, Portfolio, Royalties, Sales } from './pages/AuthorPages';
import './styles/publishflow.css';

function Guarded({ roles, children }) {
  const { user, role } = useSelector((state) => state.user);
  const normalized = role === 'user' ? 'customer' : role;
  if (!user) return <Navigate to="/login" replace />;
  if (roles && !roles.includes(normalized)) return <Navigate to="/" replace />;
  return children;
}

export default function App() {
  const theme = useSelector((state) => state.theme.theme);
  const { isLoading } = useAuthHydration();

  useEffect(() => {
    document.documentElement.dataset.theme = theme || 'light';
  }, [theme]);

  if (isLoading) return <p className="main">Checking your session…</p>;

  return (
    <BrowserRouter>
      <Shell>
        <Routes>
          <Route path="/" element={<Landing />} />
          <Route path="/catalog" element={<Catalog />} />
          <Route path="/books/:id" element={<BookDetail />} />
          <Route path="/login" element={<Login />} />
          <Route path="/register" element={<Register />} />
          <Route path="/cart" element={<Guarded roles={['customer', 'author']}><Cart /></Guarded>} />
          <Route path="/checkout" element={<Guarded roles={['customer', 'author']}><Checkout /></Guarded>} />
          <Route path="/orders" element={<Guarded roles={['customer', 'author']}><Orders /></Guarded>} />
          <Route path="/orders/:id" element={<Guarded roles={['customer', 'author']}><OrderDetail /></Guarded>} />
          <Route path="/author" element={<Guarded roles={['author']}><AuthorHome /></Guarded>} />
          <Route path="/author/profile" element={<Guarded roles={['author']}><AuthorProfile /></Guarded>} />
          <Route path="/author/manuscripts" element={<Guarded roles={['author']}><Manuscripts /></Guarded>} />
          <Route path="/author/manuscripts/:id" element={<Guarded roles={['author']}><ManuscriptDetail /></Guarded>} />
          <Route path="/author/books" element={<Guarded roles={['author']}><Portfolio /></Guarded>} />
          <Route path="/author/sales" element={<Guarded roles={['author']}><Sales /></Guarded>} />
          <Route path="/author/royalties" element={<Guarded roles={['author']}><Royalties /></Guarded>} />
          <Route path="/author/payouts" element={<Guarded roles={['author']}><Payouts /></Guarded>} />
          <Route path="/author/notifications" element={<Guarded roles={['author']}><Notifications /></Guarded>} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Shell>
    </BrowserRouter>
  );
}
