import { Navigate, Route, Routes } from 'react-router-dom'
import { AuthProvider, homePath, useAuth } from './auth'
import Layout from './components/Layout'
import { Loading, ResultProvider, ToastProvider } from './components/ui'
import Login from './pages/Login'
import Dashboard from './pages/Dashboard'
import Goals from './pages/Goals'
import Review from './pages/Review'
import Team from './pages/Team'
import Org from './pages/Org'
import Talent from './pages/Talent'
import HR from './pages/HR'
import Setup from './pages/Setup'
import Inbox from './pages/Inbox'

function Protected({ children, allow }) {
  const { user, loading } = useAuth()
  if (loading) return <Loading />
  if (!user) return <Navigate to="/login" replace />
  if (allow && !allow(user)) return <Navigate to={homePath(user)} replace />
  return <Layout>{children}</Layout>
}

const employee = u => !u.is_board

export default function App() {
  return (
    <AuthProvider>
      <ToastProvider>
       <ResultProvider>
        <Routes>
          <Route path="/login" element={<Login />} />
          <Route path="/" element={<Protected allow={employee}><Dashboard /></Protected>} />
          <Route path="/goals" element={<Protected allow={employee}><Goals /></Protected>} />
          <Route path="/review/:phase" element={<Protected allow={employee}><Review /></Protected>} />
          <Route path="/team" element={<Protected allow={u => u.has_team}><Team /></Protected>} />
          <Route path="/team/:empId/:phase" element={<Protected allow={u => u.has_team}><Team /></Protected>} />
          <Route path="/org" element={<Protected allow={u => u.can_view_talent}><Org /></Protected>} />
          <Route path="/talent" element={<Protected allow={u => u.can_view_talent}><Talent /></Protected>} />
          <Route path="/hr" element={<Protected allow={u => u.is_hr}><HR /></Protected>} />
          <Route path="/setup" element={<Protected allow={u => u.is_hr}><Setup /></Protected>} />
          <Route path="/inbox" element={<Protected><Inbox /></Protected>} />
          <Route path="*" element={<Protected><Navigate to="/" replace /></Protected>} />
        </Routes>
       </ResultProvider>
      </ToastProvider>
    </AuthProvider>
  )
}
