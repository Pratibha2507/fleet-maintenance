import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider, useAuth } from './AuthContext';
import Layout from './components/Layout';
import Login from './pages/Login';
import Dashboard from './pages/Dashboard';
import Vehicles from './pages/Vehicles';
import VehicleDetail from './pages/VehicleDetail';
import Records from './pages/Records';
import RecordDetail from './pages/RecordDetail';
import Alerts from './pages/Alerts';
import Odometer from './pages/Odometer';

// Only logged-in people may see the pages inside
function RequireAuth({ children }) {
  const { user } = useAuth();
  return user ? children : <Navigate to="/login" replace />;
}

// Sends technicians away from manager pages. This is for convenience only:
// the server is what really enforces the roles.
function RequireManager({ children }) {
  const { user } = useAuth();
  return user.role === 'manager' ? children : <Navigate to="/records" replace />;
}

// Managers land on the dashboard; technicians land on their own work list
function Home() {
  const { user } = useAuth();
  return user.role === 'manager' ? <Dashboard /> : <Navigate to="/records" replace />;
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <Routes>
          <Route path="/login" element={<Login />} />
          <Route element={<RequireAuth><Layout /></RequireAuth>}>
            <Route index element={<Home />} />
            <Route path="vehicles" element={<RequireManager><Vehicles /></RequireManager>} />
            <Route path="vehicles/:id" element={<RequireManager><VehicleDetail /></RequireManager>} />
            <Route path="records" element={<Records />} />
            <Route path="records/:id" element={<RecordDetail />} />
            <Route path="alerts" element={<RequireManager><Alerts /></RequireManager>} />
            <Route path="odometer" element={<RequireManager><Odometer /></RequireManager>} />
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </AuthProvider>
    </BrowserRouter>
  );
}