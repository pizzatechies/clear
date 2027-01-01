export type PushRequest = { phone: string; amount: number; reference: string }
export type PaymentResult = { state: 'pending' } | { state: 'paid' } | { state: 'failed'; reason: string }

export type Mpesa = {
  /** Asks the customer's phone to show the M-Pesa PIN prompt. Returns Safaricom's id for it. */
  push(request: PushRequest): Promise<{ checkoutId: string }>
  query(checkoutId: string): Promise<PaymentResult>
}
