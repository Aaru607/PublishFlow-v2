import { useState } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import { clearUser } from '../store/userSlice';
import { toggleTheme } from '../store/themeSlice';
import { api } from '../lib/api';

const linksFor = (role) => {
  const shop = [
    ['/', 'Home'],
    ['/catalog', 'Catalog'],
  ];
  if (role === 'customer' || role === 'author' || role === 'user') shop.push(['/cart', 'Cart'], ['/orders', 'Orders']);
  if (role === 'author') {
    shop.push(
      ['/author', 'Studio'],
      ['/author/profile', 'Profile'],
      ['/author/manuscripts', 'Manuscripts'],
      ['/author/books', 'Books'],
      ['/author/sales', 'Sales'],
      ['/author/royalties', 'Royalties'],
      ['/author/payouts', 'Payouts'],
      ['/author/notifications', 'Alerts'],
    );
  }
  return shop;
};

export default function Shell({ children }) {
  const { user, role } = useSelector((state) => state.user);
  const theme = useSelector((state) => state.theme.theme);
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);

  const logout = async () => {
    await api('/logout', { method: 'POST' }).catch(() => {});
    dispatch(clearUser());
    navigate('/login');
  };

  return (
    <div className="shell">
      <header className="nav">
        <NavLink to="/" className="brand">
          <strong>PublishFlow</strong>
          <span>Publishing, simplified</span>
        </NavLink>
        <button className="btn secondary menu-btn" type="button" onClick={() => setOpen((value) => !value)}>Menu</button>
        <nav className={`nav-links ${open ? 'open' : ''}`} onClick={() => setOpen(false)}>
          {linksFor(role).map(([to, label]) => (
            <NavLink key={to} to={to} end={to === '/' || to === '/author'}>{label}</NavLink>
          ))}
        </nav>
        <div className="nav-spacer">
          <button className="btn ghost" type="button" onClick={() => dispatch(toggleTheme())}>{theme === 'dark' ? 'Light' : 'Dark'}</button>
          {user ? <button className="btn secondary" type="button" onClick={logout}>Log out</button> : <NavLink className="btn" to="/login">Sign in</NavLink>}
        </div>
      </header>
      <main className="main">{children}</main>
    </div>
  );
}
