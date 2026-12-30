import type { FinalLabel, Inspection, LoggedAttempt, PhotoDate } from './types'

export class ApiError extends Error {
  readonly details: string[]
  constructor(message: string, details: string[] = []) {
    super(message)
    this.details = details
  }
}

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  const form = body instanceof FormData
  let response: Response
  try {
    response = await fetch('/api' + path, {
      method,
      headers: body && !form ? { 'Content-Type': 'application/json' } : undefined,
      body: body ? (form ? body : JSON.stringify(body)) : undefined,
      // Lets a last save finish when the page is closed. Browsers only allow this for small requests.
      keepalive: method === 'PUT',
    })
  } catch {
    throw new ApiError('TurnCheck can’t be reached. Check that it is still running, then try again.')
  }
  const data = await response.json().catch(() => null)
  if (!response.ok) {
    throw new ApiError(data?.message ?? `The request failed (HTTP ${response.status}).`, data?.details ?? [])
  }
  return data as T
}

// Changes run one after another, so an older answer never replaces a newer one on screen.
let queue: Promise<unknown> = Promise.resolve()
function inOrder<T>(work: () => Promise<T>): Promise<T> {
  const next = queue.then(work, work)
  queue = next.catch(() => undefined)
  return next
}

function form(fields: Record<string, string | Blob>): FormData {
  const data = new FormData()
  for (const [name, value] of Object.entries(fields)) data.append(name, value)
  return data
}

type Changed = Promise<Inspection>

export const api = {
  load: (): Changed => inOrder(() => request('GET', '/inspection')),
  importMoveIn: (file: File, replace: boolean): Changed =>
    inOrder(() => request('POST', '/inspection/move-in', form({ file, replace: String(replace) }))),
  addItem: (item: { room: string; name: string; age: string; rating: number | null; note: string }): Changed =>
    inOrder(() => request('POST', '/items', item)),
  saveMoveOut: (id: number, entry: { rating: number | null; note: string; couldNotCheck: boolean; addedFindings: number[] }): Changed =>
    inOrder(() => request('PUT', `/items/${id}/move-out`, entry)),
  addPhoto: (id: number, date: PhotoDate, file: File): Changed =>
    inOrder(() => request('POST', `/items/${id}/photos`, form({ date, file }))),
  deletePhoto: (id: string): Changed => inOrder(() => request('DELETE', `/photos/${id}`)),
  suggestAll: (): Changed => inOrder(() => request('POST', '/suggestions')),
  suggestOne: (id: number): Changed => inOrder(() => request('POST', `/items/${id}/suggestion`)),
  checkAllPhotos: (): Changed => inOrder(() => request('POST', '/photo-checks')),
  checkPhotos: (id: number): Changed => inOrder(() => request('POST', `/items/${id}/photo-check`)),
  closeFinding: (id: number, finding: number): Changed => inOrder(() => request('POST', `/items/${id}/findings/${finding}/close`)),
  decide: (id: number, label: FinalLabel, note: string): Changed =>
    inOrder(() => request('PUT', `/items/${id}/decision`, { label, note })),
  undoDecision: (id: number): Changed => inOrder(() => request('DELETE', `/items/${id}/decision`)),
  finalize: (): Changed => inOrder(() => request('POST', '/report/finalize')),
  reopen: (): Changed => inOrder(() => request('POST', '/report/reopen')),
  evaluation: (): Promise<{ results: unknown }> => request('GET', '/evaluation'),
  photoResults: (): Promise<{ results: unknown }> => request('GET', '/evaluation/photos'),
  photoPairs: (): Promise<{ results: unknown; truth: unknown; samePlace: unknown }> => request('GET', '/evaluation/photo-pairs'),
  log: (): Promise<LoggedAttempt[]> => request('GET', '/ai-log'),
}

export const photoUrl = (id: string) => `/api/photos/${id}`
