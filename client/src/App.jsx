import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider, useAuth } from './AuthContext';
import Layout from './components/Layout';
import Login from './pages/Login';
import Dashboard from './pages/Dashboard';

// Only logged-in people may see the pages inside
function RequireAuth({ children }) {
  const { user } = useAuth();
  return user ? children : <Navigate to="/login" replace />;
}

// Managers land on the dashboard; technicians land on their own work list
function Home() {
  const { user } = useAuth();
  return user.role === 'manager' ? <Dashboard /> : <Navigate to="/records" replace />;
}

// Stand-in for pages we build in the next steps
function ComingSoon({ title }) {
  return (
    <div className="rounded-2xl bg-white p-10 text-center shadow-sm ring-1 ring-slate-200">
      <h1 className="text-xl font-semibold text-slate-900">{title}</h1>
      <p className="mt-2 text-slate-500">This page is built in the next step.</p>
    </div>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <Routes>
          <Route path="/login" element={<Login />} />
          <Route element={<RequireAuth><Layout /></RequireAuth>}>
            <Route index element={<Home />} />
            <Route path="vehicles" element={<ComingSoon title="Vehicles" />} />
            <Route path="records" element={<ComingSoon title="Service records" />} />
            <Route path="alerts" element={<ComingSoon title="Alerts" />} />
            <Route path="odometer" element={<ComingSoon title="Odometer and CSV" />} />
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </AuthProvider>
    </BrowserRouter>
  );
}