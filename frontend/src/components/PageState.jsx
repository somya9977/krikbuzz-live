import { useEffect, useState } from 'react'

// Data aane tak skeleton; der lage to user ko batao ki server jaag raha hai
export function PageLoader({ text = 'Loading...' }) {
  const [slow, setSlow] = useState(false)

  useEffect(() => {
    const timer = setTimeout(() => setSlow(true), 4000)
    return () => clearTimeout(timer)
  }, [])

  return (
    <div role="status" className="mx-auto max-w-5xl space-y-4">
      <div className="flex items-center gap-3 text-sm text-muted">
        <span className="h-5 w-5 animate-spin rounded-full border-2 border-accent border-t-transparent" />
        {slow ? 'Server jaag raha hai, thoda aur rukiye...' : text}
      </div>
      {['h-40', 'h-24', 'h-64'].map((height) => (
        <div key={height} className={`${height} animate-pulse rounded-xl border border-border bg-surface`} />
      ))}
    </div>
  )
}

export function PageError({ message }) {
  return (
    <div role="alert" className="mx-auto max-w-md rounded-xl border border-danger/40 bg-surface p-6 text-center">
      <p className="font-bold">Data load nahi ho paya</p>
      <p className="mt-1 text-sm text-muted">{message}</p>
      <button onClick={() => window.location.reload()} className="btn-primary mt-4 px-4 py-2 text-sm">
        Retry
      </button>
    </div>
  )
}
