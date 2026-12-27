import { useQueryClient } from '@tanstack/react-query'
import { useEffect } from 'react'

/** Reloads what is on screen whenever anyone at the salon changes something. */
export function useLive(on: boolean) {
  const qc = useQueryClient()
  useEffect(() => {
    if (!on) return
    let ws: WebSocket | null = null
    let stop = false
    let wait = 1000
    let again: ReturnType<typeof setTimeout> | undefined
    let soon: ReturnType<typeof setTimeout> | undefined
    const refresh = () => { clearTimeout(soon); soon = setTimeout(() => void qc.invalidateQueries({ predicate: (q) => q.queryKey[0] !== '/catalog' }), 250) }
    const open = () => {
      if (stop) return
      ws = new WebSocket(`${location.origin.replace('http', 'ws')}/api/live`)
      ws.onopen = () => { if (wait > 1000) refresh(); wait = 1000 }
      ws.onmessage = (e) => { if (e.data === 'changed') refresh() }
      ws.onclose = () => { if (!stop) { again = setTimeout(open, wait); wait = Math.min(wait * 2, 30_000) } }
    }
    open()
    const ping = setInterval(() => { if (ws?.readyState === 1) ws.send('ping') }, 40_000)
    const seen = () => { if (document.visibilityState === 'visible') refresh() }
    document.addEventListener('visibilitychange', seen)
    return () => { stop = true; clearTimeout(again); clearTimeout(soon); clearInterval(ping); document.removeEventListener('visibilitychange', seen); ws?.close() }
  }, [on, qc])
}
