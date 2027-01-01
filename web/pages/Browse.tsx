import { type FormEvent, useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { CATEGORIES, COUNTIES, SELLER_KINDS, SORTS } from '../../shared/catalog.ts'
import { useData } from '../api.ts'
import { Options } from '../components/Form.tsx'
import { Icon } from '../components/Icon.tsx'
import { Problem, useTitle } from '../components/Page.tsx'
import { ProductCard } from '../components/ProductCard.tsx'
import { Shelf } from '../components/Shelf.tsx'
import { ksh } from '../format.ts'
import { useSession } from '../session.tsx'
import type { Card } from '../types.ts'

type Listing = { items: Card[]; total: number; page: number; pages: number }
const FILTERS = ['q', 'category', 'county', 'kind', 'maxPrice']
/** Below this the rows on the home screen would only repeat the same few listings. */
const ENOUGH_FOR_SHELVES = 12

export function Browse() {
  useTitle('Clearance stock straight from the seller')
  const { user, config } = useSession()
  const [params, setParams] = useSearchParams()
  const { data, error, reload } = useData<Listing>(`/api/products?${params}`)
  const [words, setWords] = useState(params.get('q') ?? '')
  const [most, setMost] = useState(params.get('maxPrice') ?? '')
  const [open, setOpen] = useState(false)
  useEffect(() => {
    setWords(params.get('q') ?? '')
    setMost(params.get('maxPrice') ?? '')
  }, [params])

  const value = (name: string) => params.get(name) ?? ''
  const change = (changes: Record<string, string>) =>
    setParams(
      (old) => {
        const next = new URLSearchParams(old)
        for (const [name, to] of Object.entries(changes)) to ? next.set(name, to) : next.delete(name)
        next.delete('page')
        return next
      },
      { preventScrollReset: true },
    )
  const page = (number: number) => {
    const next = new URLSearchParams(params)
    number > 1 ? next.set('page', String(number)) : next.delete('page')
    return `/?${next}`
  }
  const search = (event: FormEvent) => {
    event.preventDefault()
    change({ q: words.trim(), maxPrice: most.replace(/\D/g, '') })
  }
  const filtered = FILTERS.some((name) => params.has(name))
  const shelves = params.size === 0 && !!data && data.total >= ENOUGH_FOR_SHELVES
  const narrowed = ['county', 'kind', 'maxPrice', 'sort'].filter((name) => params.has(name)).length

  return (
    <>
      <section className="hero">
        <div className="wrap">
          <h1>Stock that has to go, straight from the seller</h1>
          <form className="search" role="search" onSubmit={search}>
            <Icon name="search" />
            <input type="search" name="q" aria-label="Search stock" placeholder="Try shoes, flour, tiles" value={words} onChange={(e) => setWords(e.target.value)} enterKeyHint="search" />
            <button className="button">Search</button>
          </form>
          {!user?.hasAccess && (
            <p className="hero-note">
              Browsing is free. {ksh(config?.pricePerDay ?? 50)} a day gets you every seller’s number. <Link to="/sell">Selling is free too</Link>.
            </p>
          )}
        </div>
      </section>

      <div className="wrap">
        <nav className="categories" aria-label="Categories">
          {Object.entries(CATEGORIES).map(([key, label]) => (
            <button key={key} aria-pressed={value('category') === key} onClick={() => change({ category: value('category') === key ? '' : key })}>
              <img src={`${import.meta.env.BASE_URL}categories/${key}.jpg`} alt="" width="76" height="76" />
              <span>{label}</span>
            </button>
          ))}
        </nav>

        {shelves && (
          <>
            <Shelf title="Closing soon" query="sort=closing" />
            <Shelf title="Biggest price cuts" query="sort=discount" />
            <h2 className="all-stock">All stock</h2>
          </>
        )}

        <button className="button quiet filters-toggle" aria-expanded={open} aria-controls="filters" onClick={() => setOpen(!open)}>
          {open ? 'Hide filters' : 'Filter and sort'}{narrowed > 0 && ` (${narrowed})`}
        </button>
        <form id="filters" className={open ? 'filters open' : 'filters'} onSubmit={search} aria-label="Filters">
          <label>
            <span>County</span>
            <select value={value('county')} onChange={(e) => change({ county: e.target.value })}><Options labels={COUNTIES} blank="All counties" /></select>
          </label>
          <label>
            <span>Seller</span>
            <select value={value('kind')} onChange={(e) => change({ kind: e.target.value })}><Options labels={SELLER_KINDS} blank="All sellers" /></select>
          </label>
          <label>
            <span>Most you’ll pay</span>
            <input inputMode="numeric" placeholder="Any price" value={most} onChange={(e) => setMost(e.target.value)} onBlur={() => most !== value('maxPrice') && change({ maxPrice: most.replace(/\D/g, '') })} />
          </label>
          <label>
            <span>Order</span>
            <select value={value('sort') || 'newest'} onChange={(e) => change({ sort: e.target.value === 'newest' ? '' : e.target.value })}><Options labels={SORTS} /></select>
          </label>
        </form>

        {error && <Problem error={error} retry={reload} />}
        {!data && !error && <Skeleton />}
        {data && (
          <>
            <p className="count" role="status">
              {data.total === 1 ? '1 listing' : `${data.total.toLocaleString('en-KE')} listings`}
              {filtered && <button className="link" onClick={() => setParams({}, { preventScrollReset: true })}>Clear filters</button>}
            </p>
            {data.items.length === 0 && (
              <div className="empty">
                <p>{filtered ? 'Nothing matches that yet. Try fewer filters or another word.' : 'No stock is listed yet. Be the first to put some up.'}</p>
                {!filtered && <Link className="button" to="/sell">List your stock free</Link>}
              </div>
            )}
            <ul className="grid">{data.items.map((product) => <ProductCard key={product.id} product={product} />)}</ul>
            {data.pages > 1 && (
              <nav className="pages" aria-label="Pages">
                {data.page > 1 && <Link className="button quiet" to={page(data.page - 1)}>Previous</Link>}
                <span>Page {data.page} of {data.pages}</span>
                {data.page < data.pages && <Link className="button quiet" to={page(data.page + 1)}>Next</Link>}
              </nav>
            )}
          </>
        )}
      </div>
    </>
  )
}

function Skeleton() {
  return (
    <ul className="grid" aria-label="Loading listings">
      {Array.from({ length: 8 }, (_, i) => <li key={i} className="card waiting"><div className="card-photo" /><p /><p /></li>)}
    </ul>
  )
}
