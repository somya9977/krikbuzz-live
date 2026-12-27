import { useEffect, useRef, useState } from 'react'
import { API_URL } from '../../lib/constants'

export async function api(path, { body, token } = {}) {
  const res = await fetch(`${API_URL}${path}`, {
    method: body ? 'POST' : 'GET',
    headers: {
      ...(body && { 'Content-Type': 'application/json' }),
      ...(token && { Authorization: `Bearer ${token}` }),
    },
    body: body && JSON.stringify(body),
  })
  const data = await res.json().catch(() => null)
  if (!res.ok) {
    const error = new Error(data?.error?.message || `Request failed: ${res.status}`)
    error.status = res.status
    throw error
  }
  return data
}

const addUnique = (list, item, key) =>
  list.some((x) => x[key] === item[key]) ? list : [...list, item]

export function useLiveMatch(id) {
  const [match, setMatch] = useState(null)
  const [balls, setBalls] = useState([])
  const [chat, setChat] = useState([])
  const [leaderboard, setLeaderboard] = useState([])
  const [connected, setConnected] = useState(false)
  const [error, setError] = useState('')
  const lastSeq = useRef(0)

  useEffect(() => {
    let stopped = false
    let ws
    let timer
    let delay = 1000
    let cycle = null

    const applyMatch = (data) => {
      cycle = data.cycle
      setMatch((old) =>
        // purana REST response naye ball ko overwrite na kare
        old && old.lastSeq > data.lastSeq
          ? { ...old, teams: data.teams, title: data.title, queue: data.queue }
          : data
      )
    }

    function connect() {
      if (stopped) return
      const url = new URL('/ws', API_URL)
      url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:'
      url.search = new URLSearchParams({ matchId: id, since: lastSeq.current })
      ws = new WebSocket(url)

      ws.onopen = () => {
        delay = 1000
        setConnected(true)
      }
      ws.onmessage = (event) => {
        const msg = JSON.parse(event.data)
        if (msg.type === 'ball') {
          if (msg.seq <= lastSeq.current) return
          lastSeq.current = msg.seq
          setBalls((old) => [...old, msg].slice(-400))
          setMatch((old) => ({
            ...old,
            score: msg.score,
            innings: msg.innings,
            cycle: msg.cycle,
            battingIndex: msg.battingTeam,
            lastSeq: msg.seq,
            lastResult: msg.matchEnd ? msg.result : old.lastResult,
          }))
          if (msg.cycle !== cycle) {
            cycle = msg.cycle
            api(`/api/matches/${id}`).then((d) => !stopped && applyMatch(d)).catch(() => {})
          }
        }
        if (msg.type === 'commentary') {
          setBalls((old) =>
            old.map((b) => (b.seq === msg.ballSeq ? { ...b, commentary: msg.commentary } : b))
          )
        }
        if (msg.type === 'chat') setChat((old) => addUnique(old, msg.message, 'id').slice(-50))
        if (msg.type === 'leaderboard') setLeaderboard(msg.leaderboard)
        if (msg.type === 'sync_reset') {
          lastSeq.current = msg.lastSeq
          setBalls([])
        }
      }
      ws.onclose = () => {
        if (stopped) return
        setConnected(false)
        timer = setTimeout(connect, delay)
        delay = Math.min(delay * 2, 10000)
      }
    }

    async function load() {
      try {
        const data = await api(`/api/matches/${id}`)
        const since = Math.max(0, data.lastSeq - 300)
        const [{ balls: ballList }, messages, board] = await Promise.all([
          api(`/api/matches/${id}/balls?since=${since}`),
          api(`/api/matches/${id}/chat?limit=30`).catch(() => []),
          api(`/api/matches/${id}/leaderboard`).catch(() => []),
        ])
        if (stopped) return
        lastSeq.current = Math.max(data.lastSeq, ballList.at(-1)?.seq ?? 0)
        applyMatch(data)
        setBalls(ballList)
        setChat(messages)
        setLeaderboard(board)
        connect()
      } catch (err) {
        if (!stopped) setError(err.message)
      }
    }

    load()
    return () => {
      stopped = true
      clearTimeout(timer)
      ws?.close()
    }
  }, [id])

  const addChat = (message) => setChat((old) => addUnique(old, message, 'id'))

  return { match, balls, chat, addChat, leaderboard, connected, error }
}