import { useEffect } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { useSelector } from 'react-redux';
import useAuthHydration from './services/authServices';
import Frame from './components/Frame';
import { Authors, Books, Dashboard, FinanceHome, Inventory, ManuscriptDesk, OrdersDesk, Payments, PayoutDesk, Reports, RoyaltiesDesk, Settings, StaffLogin } from './pages/Desk';
import './styles/publishflow.css';

function Guarded({ roles, children }) {
  const { user, role } = useSelector((state) => state.user);
  if (!user) return <Navigate to="/admin/login" replace />;
  if (roles && role !== 'super_admin' && !roles.includes(role)) return <Navigate to={role === 'finance' ? '/finance' : '/admin'} replace />;
  return <Frame>{children}</Frame>;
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
      <Routes>
        <Route path="/" element={<Navigate to="/admin/login" replace />} />
        <Route path="/admin/login" element={<StaffLogin />} />
        <Route path="/admin" element={<Guarded roles={['admin', 'super_admin']}><Dashboard /></Guarded>} />
        <Route path="/admin/authors" element={<Guarded roles={['admin', 'super_admin']}><Authors /></Guarded>} />
        <Route path="/admin/manuscripts" element={<Guarded roles={['admin', 'super_admin']}><ManuscriptDesk /></Guarded>} />
        <Route path="/admin/books" element={<Guarded roles={['admin', 'super_admin']}><Books /></Guarded>} />
        <Route path="/admin/inventory" element={<Guarded roles={['admin', 'super_admin']}><Inventory /></Guarded>} />
        <Route path="/admin/orders" element={<Guarded roles={['admin', 'super_admin']}><OrdersDesk /></Guarded>} />
        <Route path="/admin/royalties" element={<Guarded roles={['admin', 'super_admin', 'finance']}><RoyaltiesDesk /></Guarded>} />
        <Route path="/admin/payouts" element={<Guarded roles={['admin', 'super_admin', 'finance']}><PayoutDesk /></Guarded>} />
        <Route path="/admin/analytics" element={<Guarded roles={['admin', 'super_admin']}><Dashboard /></Guarded>} />
        <Route path="/admin/settings" element={<Guarded roles={['super_admin']}><Settings /></Guarded>} />
        <Route path="/finance" element={<Guarded roles={['finance', 'admin', 'super_admin']}><FinanceHome /></Guarded>} />
        <Route path="/finance/ledger" element={<Guarded roles={['finance', 'admin', 'super_admin']}><RoyaltiesDesk /></Guarded>} />
        <Route path="/finance/payouts" element={<Guarded roles={['finance', 'admin', 'super_admin']}><PayoutDesk /></Guarded>} />
        <Route path="/finance/payments" element={<Guarded roles={['finance', 'admin', 'super_admin']}><Payments /></Guarded>} />
        <Route path="/finance/reports" element={<Guarded roles={['finance', 'admin', 'super_admin']}><Reports /></Guarded>} />
        <Route path="*" element={<Navigate to="/admin/login" replace />} />
      </Routes>
    </BrowserRouter>
  );
}
