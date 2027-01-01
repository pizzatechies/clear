import { useState } from 'react'
import { Link } from 'react-router'
import { api, type ApiError, photoUrl, useData } from '../api.ts'
import { Icon } from '../components/Icon.tsx'
import { Loading, Problem, useTitle } from '../components/Page.tsx'
import { amount, closing, ksh } from '../format.ts'
import { useSession } from '../session.tsx'
import type { Card } from '../types.ts'
import { SellerFields } from './SellerForm.tsx'

export default function Sell() {
  useTitle('Sell your stock free')
  const { user, error, refresh } = useSession()
  if (user === undefined) return error ? <Problem error={error} retry={refresh} /> : <Loading />
  if (!user) return <Pitch />
  if (!user.seller) {
    return (
      <div className="wrap narrow">
        <h1>Who is selling?</h1>
        <p>Set this up once. Subscribed buyers see it on all your listings. Selling on Clear costs nothing.</p>
        <SellerFields save="Save and add a product" then="/sell/new" />
      </div>
    )
  }
  return <MyStock />
}

function Pitch() {
  return (
    <div className="wrap narrow">
      <h1>Clear your stock, free</h1>
      <p>Retailers, wholesalers and individuals list for free, as often as they like. Buyers call or WhatsApp you directly, and the full price is yours.</p>
      <ol className="steps">
        <li>Create an account and say who you are.</li>
        <li>Take photos and set your clearance price.</li>
        <li>Answer buyers, agree the deal, and mark it sold.</li>
      </ol>
      <Link className="button big" to="/signup?next=%2Fsell">Start selling</Link>
      <p>Already have an account? <Link to="/signin?next=%2Fsell">Sign in</Link></p>
    </div>
  )
}

function MyStock() {
  const { data, error, reload } = useData<{ items: Card[] }>('/api/my/products')
  return (
    <div className="wrap">
      <div className="page-head">
        <h1>My stock</h1>
        <div className="row">
          <Link className="button" to="/sell/new"><Icon name="plus" /> Add a product</Link>
          <Link className="button quiet" to="/sell/profile">Seller profile</Link>
        </div>
      </div>
      {error && <Problem error={error} retry={reload} />}
      {!data && !error && <Loading />}
      {data?.items.length === 0 && (
        <div className="empty">
          <p>You have nothing listed yet. A photo and a price is enough to start.</p>
          <Link className="button" to="/sell/new">Add your first product</Link>
        </div>
      )}
      <ul className="stock">{data?.items.map((item) => <StockRow key={item.id} item={item} onChange={reload} />)}</ul>
    </div>
  )
}

const STATUS = { active: '', closed: 'Clearance date has passed', sold: 'Sold', removed: 'Removed by an admin' }

function StockRow({ item, onChange }: { item: Card; onChange: () => void }) {
  const [busy, setBusy] = useState(false)
  const [asking, setAsking] = useState(false)
  const [problem, setProblem] = useState<string>()
  const run = async (action: () => Promise<unknown>) => {
    setBusy(true)
    setProblem(undefined)
    try {
      await action()
      onChange()
    } catch (error) {
      setProblem((error as ApiError).message)
    }
    setBusy(false)
  }
  const mark = (status: 'active' | 'sold') => run(() => api(`/api/products/${item.id}/status`, { method: 'POST', body: { status } }))

  return (
    <li className={item.status === 'active' ? 'stock-row' : 'stock-row off'}>
      <Link to={`/p/${item.id}`} className="stock-photo" aria-label={item.title} tabIndex={-1}>
        {item.photo ? <img src={photoUrl(item.photo, 'thumb')} alt="" /> : <Icon name="box" size={32} />}
      </Link>
      <div className="stock-text">
        <h2><Link to={`/p/${item.id}`}>{item.title}</Link></h2>
        <p>{ksh(item.price)}, was {ksh(item.originalPrice)}. {amount(item.quantity, item.unit)}.</p>
        <p className="small">{STATUS[item.status] || closing(item.closesOn)}</p>
        {problem && <p className="field-error" role="alert">{problem}</p>}
      </div>
      <div className="stock-actions">
        {asking ? (
          <>
            <button className="button danger" disabled={busy} onClick={() => run(() => api(`/api/products/${item.id}`, { method: 'DELETE' }))}>Delete for good</button>
            <button className="button quiet" onClick={() => setAsking(false)}>Keep</button>
          </>
        ) : (
          <>
            {item.status === 'active' && <button className="button quiet" disabled={busy} onClick={() => mark('sold')}>Mark sold</button>}
            {item.status === 'sold' && <button className="button quiet" disabled={busy} onClick={() => mark('active')}>List again</button>}
            {item.status !== 'removed' && <Link className="button quiet" to={`/sell/edit/${item.id}`}>{item.status === 'closed' ? 'Set a new date' : 'Edit'}</Link>}
            <button className="link" onClick={() => setAsking(true)}>Delete</button>
          </>
        )}
      </div>
    </li>
  )
}
