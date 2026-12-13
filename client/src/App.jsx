import { Routes, Route, Navigate, Link, useNavigate } from 'react-router-dom';
import { useAuth } from './auth.jsx';
import LoginPage from './pages/LoginPage.jsx';
import OwnerDashboard from './pages/OwnerDashboard.jsx';
import DailyEntryPage from './pages/DailyEntryPage.jsx';
import CustomersPage from './pages/CustomersPage.jsx';
import CustomerDetailPage from './pages/CustomerDetailPage.jsx';
import PaymentsPage from './pages/PaymentsPage.jsx';
import BillsPage from './pages/BillsPage.jsx';
import BillPrintPage from './pages/BillPrintPage.jsx';
import IssuesPage from './pages/IssuesPage.jsx';
import CustomerPortalPage from './pages/CustomerPortalPage.jsx';

function Shell({ children }) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  return (
    <div className="shell">
      <aside className="sidebar">
        <div className="brand">🥛 DairyDesk</div>
        <nav>
          <Link to="/">Dashboard</Link>
          <Link to="/daily-entry">Daily Entry</Link>
          <Link to="/customers">Customers</Link>
          <Link to="/payments">Payments</Link>
          <Link to="/bills">Bills</Link>
          <Link to="/issues">Issues</Link>
        </nav>
        <div className="sidebar-user">
          <div>{user?.name}</div>
          <button
            className="btn btn-ghost"
            onClick={async () => { await logout(); navigate('/login'); }}
          >
            Logout
          </button>
        </div>
      </aside>
      <main className="content">{children}</main>
    </div>
  );
}

function RequireOwner({ children }) {
  const { user, loading } = useAuth();
  if (loading) return <div className="center-note">Loading…</div>;
  if (!user) return <Navigate to="/login" replace />;
  if (user.role !== 'owner') return <Navigate to="/my" replace />;
  return <Shell>{children}</Shell>;
}

function RequireCustomer({ children }) {
  const { user, loading } = useAuth();
  if (loading) return <div className="center-note">Loading…</div>;
  if (!user) return <Navigate to="/login" replace />;
  if (user.role !== 'customer') return <Navigate to="/" replace />;
  return children;
}

export default function App() {
  const { user, loading } = useAuth();
  if (loading) return <div className="center-note">Loading…</div>;

  return (
    <Routes>
      <Route path="/login" element={user ? <Navigate to={user.role === 'owner' ? '/' : '/my'} replace /> : <LoginPage />} />

      <Route path="/" element={<RequireOwner><OwnerDashboard /></RequireOwner>} />
      <Route path="/daily-entry" element={<RequireOwner><DailyEntryPage /></RequireOwner>} />
      <Route path="/customers" element={<RequireOwner><CustomersPage /></RequireOwner>} />
      <Route path="/customers/:id" element={<RequireOwner><CustomerDetailPage /></RequireOwner>} />
      <Route path="/payments" element={<RequireOwner><PaymentsPage /></RequireOwner>} />
      <Route path="/bills" element={<RequireOwner><BillsPage /></RequireOwner>} />
      <Route path="/bills/:id/print" element={<RequireOwner><BillPrintPage /></RequireOwner>} />
      <Route path="/issues" element={<RequireOwner><IssuesPage /></RequireOwner>} />

      <Route path="/my" element={<RequireCustomer><CustomerPortalPage /></RequireCustomer>} />

      <Route path="*" element={<Navigate to={user?.role === 'customer' ? '/my' : '/'} replace />} />
    </Routes>
  );
}
