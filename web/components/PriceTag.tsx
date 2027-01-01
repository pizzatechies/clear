import { ksh } from '../format.ts'

/** The shop price card: what it was, struck through, and what it costs now. */
export function PriceTag({ price, original, large }: { price: number; original: number; large?: boolean }) {
  return (
    <p className={large ? 'tag tag-large' : 'tag'}>
      <s className="tag-was">
        <span className="sr-only">Was </span>
        {ksh(original)}
      </s>
      <strong className="tag-now">
        <span className="sr-only">Now </span>
        {ksh(price)}
      </strong>
    </p>
  )
}
