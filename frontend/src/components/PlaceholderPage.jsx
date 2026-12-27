export default function PlaceholderPage({ title }) {
  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-3 p-6">
      <h1 className="text-2xl font-bold">{title}</h1>
      <div className="rounded-2xl border border-border bg-surface p-8 text-muted">
        Ye page agle steps mein banega.
      </div>
    </div>
  )
}