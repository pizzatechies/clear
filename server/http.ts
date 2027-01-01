import type { ZodType } from 'zod'

/** An error whose message is written for the person using the app. */
export class HttpError extends Error {
  status: number
  field?: string
  constructor(status: number, message: string, field?: string) {
    super(message)
    this.status = status
    this.field = field
  }
}

export function parse<T>(schema: ZodType<T>, input: unknown): T {
  const result = schema.safeParse(input ?? {})
  if (result.success) return result.data
  const issue = result.error.issues[0]!
  throw new HttpError(400, issue.message, issue.path.length ? String(issue.path[0]) : undefined)
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export function parseId(params: unknown): string {
  const id = (params as { id?: string }).id ?? ''
  if (!UUID.test(id)) throw new HttpError(404, 'Not found')
  return id
}
