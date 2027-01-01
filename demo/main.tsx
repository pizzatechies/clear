import './demo.css'
import { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { demo } from './api.ts'
import type { Role } from './server.ts'

// Some viewers run the page without storage. The app only uses it for conveniences, so memory will do.
for (const name of ['localStorage', 'sessionStorage'] as const) {
  try {
    window[name].getItem('test')
  } catch {
    const kept = new Map<string, string>()
    const memory = { getItem: (key: string) => kept.get(key) ?? null, setItem: (key: string, value: string) => void kept.set(key, value), removeItem: (key: string) => void kept.delete(key) }
    Object.defineProperty(window, name, { value: memory })
  }
}

// A shared listing arrives as #p-basins, and the app's own pages are #/p/basins.
const shared = /^#p-([\w-]+)$/.exec(location.hash)
if (shared) location.replace(`#/p/${shared[1]}`)

const ROLES: Record<Role, { label: string; page: string; note: string }> = {
  visitor: { label: 'Visitor', page: '/', note: 'Sellers stay hidden until you subscribe.' },
  buyer: { label: 'Buyer', page: '/', note: 'Paid for today, so every seller shows.' },
  seller: { label: 'Seller', page: '/sell', note: 'One wholesaler’s stock. Add a product.' },
  admin: { label: 'Admin', page: '/admin', note: 'Approve payments and answer reports.' },
}

function Bar() {
  const [role, setRole] = useState<Role>('visitor')
  const [blocked, setBlocked] = useState<string>()

  useEffect(() => {
    // The sellers are made up, so a call or a message from here must never reach anybody.
    const stop = (event: MouseEvent) => {
      const href = (event.target as Element).closest('a')?.getAttribute('href') ?? ''
      if (!/^(tel:|https:\/\/wa\.me\/)/.test(href)) return
      event.preventDefault()
      event.stopPropagation()
      setBlocked(href.startsWith('tel:') ? 'In the real app this rings the seller. Nobody is called from the demo.' : 'In the real app this opens WhatsApp with a message ready to send. Nothing is sent from the demo.')
    }
    document.addEventListener('click', stop, true)
    return () => document.removeEventListener('click', stop, true)
  }, [])
  useEffect(() => {
    if (!blocked) return
    const timer = setTimeout(() => setBlocked(undefined), 5000)
    return () => clearTimeout(timer)
  }, [blocked])

  function become(next: Role) {
    demo.become(next)
    setRole(next)
    location.hash = `#${ROLES[next].page}`
    // The app asks again who is signed in whenever somebody comes back to it.
    document.dispatchEvent(new Event('visibilitychange'))
  }

  return (
    <aside className="demo-bar" aria-label="Demo">
      <div className="demo-row">
        <p><strong>Demo.</strong> Made-up sellers, no real money.</p>
        <div className="demo-roles" role="group" aria-label="See Clear as">
          {(Object.keys(ROLES) as Role[]).map((key) => <button key={key} aria-pressed={role === key} onClick={() => become(key)}>{ROLES[key].label}</button>)}
        </div>
      </div>
      <p className="demo-note" aria-live="polite">{ROLES[role].note}</p>
      {blocked && <p className="demo-toast" role="status">{blocked}</p>}
    </aside>
  )
}

createRoot(document.getElementById('demo')!).render(<Bar />)
void import('../web/main.tsx')
