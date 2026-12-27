import { House, Radio, MessageCircle, Trophy, Sparkles, User } from 'lucide-react'

export const API_URL = import.meta.env.VITE_API_URL ?? 'http://localhost:8000'

// Sidebar ke Chat / Leaderboard / Ask tabs isi match par chalte hain
export const DEFAULT_MATCH_ID = 'demo'

export const NAV_ITEMS = [
  { to: '/', label: 'Home', short: 'Home', icon: House, isActive: (p) => p === '/' },
  {
    to: '/live', label: 'Live Matches', short: 'Live', icon: Radio,
    isActive: (p) => p.startsWith('/live') || p.startsWith('/match'),
  },
  { to: '/chat', label: 'Fan Chat', short: 'Chat', icon: MessageCircle, isActive: (p) => p.startsWith('/chat') },
  { to: '/leaderboard', label: 'Leaderboard', short: 'Ranks', icon: Trophy, isActive: (p) => p.startsWith('/leaderboard') },
  { to: '/ask', label: 'Ask AI', short: 'Ask AI', icon: Sparkles, isActive: (p) => p.startsWith('/ask') },
  { to: '/profile', label: 'Profile', short: 'Profile', icon: User, isActive: (p) => p.startsWith('/profile') },
]

// Mobile bottom bar: 4 tabs + "More" (Ask AI, Profile)
export const MOBILE_PRIMARY = ['/', '/live', '/chat', '/leaderboard']
export const MOBILE_MORE = ['/ask', '/profile']