import { useEffect, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { Ellipsis } from 'lucide-react'
import { NAV_ITEMS, MOBILE_PRIMARY, MOBILE_MORE } from '../lib/constants'

const primary = NAV_ITEMS.filter((i) => MOBILE_PRIMARY.includes(i.to))
const more = NAV_ITEMS.filter((i) => MOBILE_MORE.includes(i.to))

export default function BottomNav() {
  const { pathname } = useLocation()
  const [open, setOpen] = useState(false)

  useEffect(() => setOpen(false), [pathname])

  const moreActive = more.some((i) => i.isActive(pathname))
  const tab = (active) =>
    `flex w-full flex-col items-center gap-1 py-2.5 text-[11px] font-medium transition-colors ${
      active ? 'text-accent' : 'text-muted'
    }`

  return (
    <>
      {open && (
        <button
          type="button"
          aria-label="Close menu"
          className="fixed inset-0 z-30 md:hidden"
          onClick={() => setOpen(false)}
        />
      )}

      <nav className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-surface/95 backdrop-blur md:hidden">
        {open && (
          <div className="absolute bottom-full right-3 mb-2 w-48 rounded-xl border border-border bg-surface p-1.5 shadow-xl">
            {more.map((item) => {
              const Icon = item.icon
              const active = item.isActive(pathname)
              return (
                <Link
                  key={item.to}
                  to={item.to}
                  className={`flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium ${
                    active ? 'bg-accent/10 text-accent' : 'text-white hover:bg-surface-2'
                  }`}
                >
                  <Icon size={18} />
                  {item.label}
                </Link>
              )
            })}
            <Link
              to="/auth"
              className="flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium text-white hover:bg-surface-2"
            >
              Login / Sign up
            </Link>
          </div>
        )}

        <ul className="flex items-stretch pb-[env(safe-area-inset-bottom)]">
          {primary.map((item) => {
            const Icon = item.icon
            const active = item.isActive(pathname)
            return (
              <li key={item.to} className="flex-1">
                <Link to={item.to} aria-current={active ? 'page' : undefined} className={tab(active)}>
                  <Icon size={22} />
                  {item.short}
                </Link>
              </li>
            )
          })}
          <li className="flex-1">
            <button
              type="button"
              onClick={() => setOpen((o) => !o)}
              aria-expanded={open}
              className={tab(moreActive || open)}
            >
              <Ellipsis size={22} />
              More
            </button>
          </li>
        </ul>
      </nav>
    </>
  )
}