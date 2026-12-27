import { useEffect, useRef, useState } from 'react'
import { Send, Sparkles } from 'lucide-react'
import { DEFAULT_MATCH_ID } from '../../lib/constants'
import { getAuth } from '../../lib/auth'
import { api } from '../live/useLiveMatch'

const SUGGESTIONS = [
  'What is the score?',
  'Who is the top scorer?',
  'Who is the best bowler?',
  'How many sixes so far?',
  'What is the run rate?',
  'What was the last ball?',
]

export default function AskPage() {
  const auth = getAuth()
  const [question, setQuestion] = useState('')
  const [messages, setMessages] = useState([])
  const [busy, setBusy] = useState(false)
  const bottom = useRef(null)

  useEffect(() => {
    bottom.current?.scrollIntoView({ block: 'nearest' })
  }, [messages, busy])

  async function ask(text) {
    const q = text.trim()
    if (q.length < 2 || busy) return
    setQuestion('')
    setBusy(true)
    setMessages((old) => [...old, { from: 'me', text: q }])
    try {
      const data = await api(`/api/matches/${DEFAULT_MATCH_ID}/ask`, { token: auth.token, body: { question: q } })
      setMessages((old) => [
        ...old,
        { from: 'ai', text: data.answer, source: data.source === 'ai' ? 'Gemini AI' : 'Match data rules' },
      ])
    } catch (err) {
      setMessages((old) => [...old, { from: 'ai', text: err.message, failed: true }])
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="mx-auto flex h-[calc(100vh-190px)] min-h-96 max-w-3xl flex-col rounded-xl border border-border bg-surface md:h-[calc(100vh-132px)]">
      <div className="border-b border-border p-4">
        <h1 className="flex items-center gap-2 text-lg font-bold"><Sparkles className="text-accent" /> Ask Match AI</h1>
        <p className="text-xs text-muted">Sirf is match ke data se jawab milta hai</p>
      </div>

      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4" aria-live="polite">
        {!messages.length && <p className="py-10 text-center text-sm text-muted">Neeche se koi sawal chunein ya apna likhein.</p>}
        {messages.map((m, i) => (
          <div key={i} className={`flex ${m.from === 'me' ? 'justify-end' : 'justify-start'}`}>
            <div className={`max-w-[85%] rounded-xl px-4 py-2.5 text-sm ${m.from === 'me' ? 'bg-accent text-bg' : 'bg-surface-2'} ${m.failed ? 'text-danger' : ''}`}>
              <p className="whitespace-pre-wrap break-words">{m.text}</p>
              {m.source && <p className="mt-1 text-[10px] uppercase text-muted">{m.source}</p>}
            </div>
          </div>
        ))}
        {busy && <p className="text-sm text-muted">Soch raha hai...</p>}
        <div ref={bottom} />
      </div>

      <div className="border-t border-border p-3">
        <div className="mb-2 flex gap-2 overflow-x-auto pb-1">
          {SUGGESTIONS.map((s) => (
            <button key={s} onClick={() => ask(s)} disabled={busy} className="shrink-0 rounded-full border border-border px-3 py-1.5 text-xs hover:border-accent disabled:opacity-50">
              {s}
            </button>
          ))}
        </div>
        <form
          onSubmit={(e) => {
            e.preventDefault()
            ask(question)
          }}
          className="flex gap-2"
        >
          <input value={question} maxLength={300} onChange={(e) => setQuestion(e.target.value)} placeholder="Match ke bare mein puchhein..." className="min-w-0 flex-1 rounded-lg border border-border bg-bg px-3 py-2.5 text-sm outline-none focus:border-accent" />
          <button disabled={busy || question.trim().length < 2} aria-label="Ask" className="btn-primary px-4 disabled:opacity-50">
            <Send size={16} />
          </button>
        </form>
      </div>
    </div>
  )
}