import { useState } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import { clearUser } from '../store/userSlice';
import { toggleTheme } from '../store/themeSlice';
import { api } from '../lib/api';

const linksFor = (role) => {
  if (role === 'finance') {
    return [
      ['/finance', 'Finance'],
      ['/finance/ledger', 'Ledger'],
      ['/finance/payouts', 'Payouts'],
      ['/finance/payments', 'Payments'],
      ['/finance/reports', 'Reports'],
    ];
  }
  const links = [
    ['/admin', 'Dashboard'],
    ['/admin/authors', 'Authors'],
    ['/admin/manuscripts', 'Manuscripts'],
    ['/admin/books', 'Books'],
    ['/admin/inventory', 'Inventory'],
    ['/admin/orders', 'Orders'],
    ['/admin/royalties', 'Royalties'],
    ['/admin/payouts', 'Payouts'],
    ['/admin/analytics', 'Analytics'],
  ];
  if (role === 'super_admin') links.push(['/admin/settings', 'Settings'], ['/finance', 'Finance']);
  return links;
};

export default function Frame({ children }) {
  const { user, role } = useSelector((state) => state.user);
  const theme = useSelector((state) => state.theme.theme);
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const logout = async () => {
    await api('/logout', { method: 'POST' }).catch(() => {});
    dispatch(clearUser());
    navigate('/admin/login');
  };
  return (
    <div className="shell">
      <header className="nav">
        <NavLink to={role === 'finance' ? '/finance' : '/admin'} className="brand">
          <strong>PublishFlow</strong>
          <span>{role || 'Staff desk'}</span>
        </NavLink>
        <button className="btn secondary menu-btn" type="button" onClick={() => setOpen((value) => !value)}>Menu</button>
        <nav className={`nav-links ${open ? 'open' : ''}`}>
          {linksFor(role).map(([to, label]) => <NavLink key={to} to={to} end>{label}</NavLink>)}
        </nav>
        <div className="nav-spacer">
          <span className="muted">{user}</span>
          <button className="btn ghost" type="button" onClick={() => dispatch(toggleTheme())}>{theme === 'dark' ? 'Light' : 'Dark'}</button>
          <button className="btn secondary" type="button" onClick={logout}>Log out</button>
        </div>
      </header>
      <main className="main">{children}</main>
    </div>
  );
}
