import { Navigate, Outlet } from 'react-router-dom'
import { getAuth } from '../lib/auth'
import Sidebar from '../components/Sidebar'
import BottomNav from '../components/BottomNav'
import TopNavbar from '../components/TopNavbar'

export default function AppShell() {
  const auth = getAuth()
  // bina login ke koi page nahi khulega
  if (!auth) return <Navigate to="/auth" replace />

  return (
    <div className="flex h-screen overflow-hidden bg-bg text-white">
      <Sidebar />

      <div className="flex min-w-0 flex-1 flex-col">
        <TopNavbar userName={auth.user.name} />

        <main className="min-h-0 flex-1 overflow-y-auto p-4 pb-24 md:p-7 md:pb-7">
          <Outlet />
        </main>

        <BottomNav />
      </div>
    </div>
  )
}