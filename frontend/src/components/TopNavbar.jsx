
import { useLocation } from 'react-router-dom'
import { Bell, Settings, ChevronRight } from 'lucide-react'
import { NAV_ITEMS } from '../lib/constants'

export default function TopNavbar({
  userName = 'Alex M.',
  isConnected = true,
  watchingCount,
}) {
  const { pathname } = useLocation()

  const currentPage = NAV_ITEMS.find(item =>
    item.isActive(pathname)
  )

  const pageTitle = pathname.startsWith('/match/')
    ? 'Match Centre'
    : pathname === '/'
      ? 'Home Dashboard'
      : currentPage?.label || 'Dashboard'

  return (
    <header className="h-[76px] shrink-0 border-b border-border bg-[#111a2e] px-5 md:px-8 flex items-center justify-between">

      {/* Left section */}
      <div className="min-w-0">
        <div className="flex items-center gap-2 text-sm flex-wrap">
          <span className="font-bold text-white">
            Krikbuzz Live
          </span>

          <span className="text-muted">·</span>

          <span className="text-muted">
            Welcome back, {userName}
          </span>

          <ChevronRight size={13} className="text-muted" />

          <span className="font-medium text-white">
            {pageTitle}
          </span>
        </div>

        {/* Live status */}
        <div className="mt-1.5 flex items-center gap-2 text-[11px]">
          <span className="flex items-center gap-1 rounded-full bg-accent/10 px-2 py-0.5 font-semibold text-accent">
            <span className="h-1.5 w-1.5 rounded-full bg-accent animate-pulse" />
            LIVE
          </span>

          <span className="text-muted">
            {isConnected ? 'Connected' : 'Connecting...'}
          </span>

          {watchingCount != null && (
            <>
              <span className="text-muted">·</span>
              <span className="text-muted">
                {watchingCount} watching
              </span>
            </>
          )}
        </div>
      </div>

      {/* Right section */}
      <div className="flex items-center gap-3 shrink-0">
        <button className="hidden sm:flex items-center gap-2 rounded-lg border border-border bg-white/[0.03] px-3 py-1.5 hover:bg-white/[0.07]">
          <span className="flex h-6 w-6 items-center justify-center rounded-full bg-surface-2 text-xs">
            {userName.charAt(0).toUpperCase()}
          </span>

          <span className="text-xs font-semibold text-white">
            {userName}
          </span>

          <span className="text-accent text-xs">●</span>
        </button>

        <button
          aria-label="Notifications"
          className="rounded-lg p-2 text-muted hover:bg-white/5 hover:text-white"
        >
          <Bell size={18} />
        </button>

        <button
          aria-label="Settings"
          className="rounded-lg p-2 text-muted hover:bg-white/5 hover:text-white"
        >
          <Settings size={18} />
        </button>
      </div>
    </header>
  )
}
