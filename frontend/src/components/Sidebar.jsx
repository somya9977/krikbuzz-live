import { useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import {
  Activity,
  PanelLeftClose,
  PanelLeftOpen,
  LogIn,
} from 'lucide-react'
import { NAV_ITEMS } from '../lib/constants'

const KEY = 'kb:sidebar-collapsed'

function readCollapsed() {
  try {
    return localStorage.getItem(KEY) === '1'
  } catch {
    return false
  }
}

export default function Sidebar() {
  const { pathname } = useLocation()
  const [collapsed, setCollapsed] = useState(readCollapsed)

  const toggle = () => {
    const next = !collapsed
    setCollapsed(next)

    try {
      localStorage.setItem(KEY, next ? '1' : '0')
    } catch {}
  }

  return (
    <aside
      className={`hidden md:flex h-screen shrink-0 flex-col
      border-r border-border bg-[#111a2e] transition-all duration-300
      ${collapsed ? 'w-[76px]' : 'w-[240px]'}`}
    >
      {/* Logo */}
      <div className="flex h-[76px] items-center gap-3 border-b border-border px-5">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-accent text-[#071b16]">
          <Activity size={22} strokeWidth={2.5} />
        </div>

        {!collapsed && (
          <div className="flex items-center gap-2">
            <span className="text-lg font-bold tracking-tight">
              Krikbuzz Live
            </span>
            <span className="rounded-md bg-accent/15 px-2 py-0.5 text-[10px] font-bold text-accent">
              LIVE
            </span>
          </div>
        )}
      </div>

      {/* Navigation */}
      <nav className="flex-1 space-y-2 overflow-y-auto px-3 py-6">
        {!collapsed && (
          <p className="mb-4 px-3 text-[10px] font-semibold uppercase tracking-[2px] text-muted">
            Menu
          </p>
        )}

        {NAV_ITEMS.map((item) => {
          const active = item.isActive(pathname)
          const Icon = item.icon

          return (
            <Link
              key={item.to}
              to={item.to}
              title={collapsed ? item.label : undefined}
              className={`group relative flex h-11 items-center gap-3 rounded-lg px-3 transition-all
                ${
                  active
                    ? 'bg-accent/10 text-accent'
                    : 'text-muted hover:bg-white/5 hover:text-white'
                }`}
            >
              {active && (
                <span className="absolute -left-3 top-2 h-7 w-[3px] rounded-r-full bg-accent" />
              )}

              <Icon size={19} strokeWidth={1.8} className="shrink-0" />

              {!collapsed && (
                <span className="text-[13px] font-medium">
                  {item.label}
                </span>
              )}
            </Link>
          )
        })}
      </nav>

      {/* Footer */}
      <div className="border-t border-border p-3">
        <Link
          to="/auth"
          className="flex h-11 items-center gap-3 rounded-lg px-3 text-muted transition hover:bg-white/5 hover:text-white"
        >
          <LogIn size={19} />
          {!collapsed && (
            <span className="text-[13px] font-medium">
              Login / Sign up
            </span>
          )}
        </Link>

        <button
          onClick={toggle}
          className="mt-2 flex h-11 w-full items-center gap-3 rounded-lg px-3 text-muted transition hover:bg-white/5 hover:text-white"
        >
          {collapsed ? (
            <PanelLeftOpen size={19} />
          ) : (
            <PanelLeftClose size={19} />
          )}

          {!collapsed && (
            <span className="text-[13px] font-medium">Collapse</span>
          )}
        </button>
      </div>
    </aside>
  )
}