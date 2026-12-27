import { createBrowserRouter, Navigate } from 'react-router-dom'
import AppShell from './AppShell'
import AuthPage from '../features/auth/AuthPage'
import ProfilePage from '../features/auth/ProfilePage'
import HomePage from '../features/home/pages/HomePage'
import LivePage from '../features/live/LivePage'
import ChatPage from '../features/chat/ChatPage'
import LeaderboardPage from '../features/leaderboard/LeaderboardPage'
import AskPage from '../features/ask/AskPage'
import AdminRoute from './AdminRoute'
import AdminLoginPage from '../features/auth/AdminLoginPage'
import AdminDashboard from '../features/admin/AdminDashboard'

export const router = createBrowserRouter([
  {
    path: '/',
    element: <AppShell />,
    children: [
      { index: true, element: <HomePage /> },
      { path: 'live', element: <LivePage /> },
      { path: 'match/:id', element: <LivePage /> },
      { path: 'chat', element: <ChatPage /> },
      { path: 'leaderboard', element: <LeaderboardPage /> },
      { path: 'ask', element: <AskPage /> },
      { path: 'profile', element: <ProfilePage /> },
    ],
  },
  { path: '/auth', element: <AuthPage /> },
  { path: '/admin/login', element: <AdminLoginPage /> },
  { path: '/admin', element: <AdminRoute />, children: [
    { index: true, element: <AdminDashboard /> },
  ] },
  { path: '*', element: <Navigate to="/" replace /> },
])