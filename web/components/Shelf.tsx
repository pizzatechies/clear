import { Link } from 'react-router'
import { useData } from '../api.ts'
import type { Card } from '../types.ts'
import { ProductCard } from './ProductCard.tsx'

type Props = {
  title: string
  /** What to show, as the browse page's own address would say it. */
  query: string
  /** A listing the person is already looking at. */
  without?: string
}

/** One sideways row of listings, with a link to all of them. Takes no room when there is nothing to show. */
export function Shelf({ title, query, without }: Props) {
  const { data } = useData<{ items: Card[] }>(`/api/products?${query}&limit=9`)
  const items = data?.items.filter((item) => item.id !== without).slice(0, 8)
  if (!items?.length) return null
  return (
    <section className="shelf" aria-label={title}>
      <div className="shelf-head">
        <h2>{title}</h2>
        <Link to={`/?${query}`}>See all</Link>
      </div>
      <ul>{items.map((product) => <ProductCard key={product.id} product={product} />)}</ul>
    </section>
  )
}
