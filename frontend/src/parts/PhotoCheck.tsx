import type { ReactNode } from 'react'
import { api } from '../api'
import { useAction, useInspection } from '../state'
import type { Item, PhotoFinding } from '../types'
import { count } from '../words'
import { Button, ErrorNotice } from './basics'

export const PHOTOS_SENT = 'The photos and notes are sent to the AI.'
const PHOTOS_PER_DATE = 2

/** Findings that nobody has added or closed yet. */
export const openFindings = (item: Item): PhotoFinding[] =>
  item.photoCheck?.findings.filter((f) => f.state === 'OPEN') ?? []

/** The note with a finding's words at the end, ready to be edited. */
export function withWords(note: string, words: string): string {
  const before = note.trimEnd()
  return before ? `${before}${/[.!?;,:]$/.test(before) ? '' : '.'} ${words}` : words
}

/** Whether the whole old note is still in the new one, word for word. The server uses the same rule. */
export function onlyAddsWords(oldNote: string, newNote: string): boolean {
  if (oldNote === '') return true
  for (let at = newNote.indexOf(oldNote); at >= 0; at = newNote.indexOf(oldNote, at + 1)) {
    if (/(^|\s)$/.test(newNote.slice(0, at)) && /^[.,;:!?]*(\s|$)/.test(newNote.slice(at + oldNote.length))) return true
  }
  return false
}

type Rect = { x: number; y: number; w: number; h: number }
const PLACES = {
  above: '-left-1 bottom-full mb-1', aboveRight: '-right-1 bottom-full mb-1',
  right: '-top-1 left-full ml-1', left: '-top-1 right-full mr-1',
  below: '-left-1 top-full mt-1', belowRight: '-right-1 top-full mt-1',
}
type Place = keyof typeof PLACES
const touch = (a: Rect, b: Rect) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h

/**
 * Where each number goes: inside the photo, never on another number, and not on another outline if that can be
 * avoided. Measured in pixels for the smallest size a photo with outlines has.
 *
 * @param shape the photo's width divided by its height
 */
export function placeTags(boxes: Rect[], shape: number): { place: Place; tag: Rect }[] {
  const [width, height, w, h, gap] = [260 * shape, 260, 22, 24, 4]
  const real = boxes.map((b) => ({ x: b.x * width, y: b.y * height, w: b.w * width, h: b.h * height }))
  const placed: { place: Place; tag: Rect }[] = []
  real.forEach((b, n) => {
    const [leftmost, rightmost] = [b.x - gap, b.x + b.w + gap - w]
    const at = (place: Place, x: number, y: number) => ({ place, tag: { x, y, w, h } })
    const options = [
      at('above', leftmost, b.y - gap - h), at('aboveRight', rightmost, b.y - gap - h),
      at('right', b.x + b.w + gap, b.y - gap), at('left', b.x - gap - w, b.y - gap),
      at('below', leftmost, b.y + b.h + gap), at('belowRight', rightmost, b.y + b.h + gap),
    ]
    const inside = ({ tag }: { tag: Rect }) => tag.x >= -gap && tag.y >= -gap && tag.x + w <= width + gap && tag.y + h <= height + gap
    const free = options.filter((o) => inside(o) && placed.every((p) => !touch(p.tag, o.tag)))
    placed.push(free.find((o) => real.every((other, m) => m === n || !touch(other, o.tag))) ?? free[0] ?? options[0])
  })
  return placed
}

/** The numbered places on one photo. They are drawn over it. The photo itself is never changed. */
export function Outlines({ findings, shape }: { findings: PhotoFinding[]; shape: number }) {
  const percent = (part: number) => `${part * 100}%`
  const tags = placeTags(findings.map((f) => f.box), shape)
  return findings.map(({ id, number, box }, n) => (
    <span
      key={id}
      aria-hidden="true"
      data-outline={number}
      style={{ left: percent(box.x), top: percent(box.y), width: percent(box.w), height: percent(box.h) }}
      className="pointer-events-none absolute border-2 border-white outline-2 outline-ink"
    >
      <span className={`absolute z-1 bg-ink px-1.5 text-[0.95rem] leading-6 font-semibold text-white ${PLACES[tags[n].place]}`}>
        {number}
      </span>
    </span>
  ))
}

/**
 * The button, what the AI pointed to, and what the person does with it. A finding becomes part of the record only
 * when somebody adds its words to the note and saves the note.
 *
 * @param added       findings whose words are in the note that is being edited
 * @param beforeCheck saves a note that is still being typed, so the AI gets the current one
 */
export function PhotoCheck({ item, className = '', added, onAdd, beforeCheck }: {
  item: Item
  className?: string
  added: number[]
  onAdd: (finding: PhotoFinding) => void
  beforeCheck?: () => Promise<void>
}) {
  const { view } = useInspection()
  const { run, busy, error } = useAction()
  const { photoCheck: check, outPhotos } = item
  const locked = view.finalizedAt !== null
  if (outPhotos.length === 0 || (locked && !check)) return null

  const shown = check?.findings.filter((f) => f.state !== 'CLOSED') ?? []
  const start = async () => {
    await beforeCheck?.()
    await run(() => api.checkPhotos(item.id))
  }
  return (
    <section aria-label={`Photo check of ${item.name}`} className={`space-y-3 ${className}`}>
      {item.checkingPhotos ? (
        <p role="status" className="font-semibold">Checking the {outPhotos.length > 1 ? 'photos' : 'photo'}…</p>
      ) : check && (
        <>
          <Result item={item} />
          <ol className="space-y-4">
            {shown.map((finding) => (
              <Finding key={finding.id} item={item} finding={finding} inDraft={added.includes(finding.id)}>
                {!locked && (
                  <div className="flex flex-wrap gap-2">
                    <Button onClick={() => onAdd(finding)} aria-label={`Add finding ${finding.number} of ${item.name} to the note`}>Add to note</Button>
                    <Button
                      disabled={busy}
                      aria-label={`Nothing to add for finding ${finding.number} of ${item.name}`}
                      onClick={() => run(() => api.closeFinding(item.id, finding.id))}
                    >
                      Nothing to add
                    </Button>
                  </div>
                )}
              </Finding>
            ))}
          </ol>
        </>
      )}
      {!item.checkingPhotos && !locked && (view.ai.available ? (
        <div>
          <Button kind={check && check.status !== 'FAILED' ? 'quiet' : 'plain'} disabled={busy || added.length > 0} onClick={start} aria-label={`Check photo of ${item.name} with AI`}>
            {!check ? 'Check photo with AI' : check.status === 'FAILED' ? 'Try again' : 'Check again'}
          </Button>
          <p className="mt-1 text-[0.92rem] text-soft">
            {PHOTOS_SENT}
            {Math.max(outPhotos.length, item.inPhotos.length) > PHOTOS_PER_DATE && ' Only the first two photos of each date are used.'}
          </p>
        </div>
      ) : (
        <p className="text-[0.92rem] text-soft">The photo check is unavailable because no API key is set.</p>
      ))}
      <ErrorNotice error={error} />
    </section>
  )
}

function Result({ item }: { item: Item }) {
  const { status, view, message, findings } = item.photoCheck!
  if (status === 'FAILED') {
    return (
      <div role="alert" className="border-l-4 border-alarm pl-3">
        <p className="font-semibold">The photo check failed: there is no result.</p>
        <p>{message}</p>
      </div>
    )
  }
  return (
    <div role="status" className="space-y-1">
      <p className="font-semibold">
        {findings.length === 0 ? 'The AI saw nothing to look at more closely. It can miss things.'
          : openFindings(item).length === 0 ? 'Every finding is added or closed.'
          : `The AI points to ${count(openFindings(item).length, 'place')}. Look for yourself.`}
      </p>
      {status === 'ONE_READING' && <p>Only one of the two readings gave a result. The other one: {message}</p>}
      {view === 'DIFFERENT_SPOT' && <p>The AI can’t tell that both photos show the same spot, so it doesn’t say what is new.</p>}
      {status === 'BOTH_READINGS' && view === null && (
        <p>The readings don’t agree that the photos show the same spot, so don’t rely on them for what is new.</p>
      )}
    </div>
  )
}

/** @param inDraft its words are in the note that is being edited */
function Finding({ item, finding, inDraft, children }: { item: Item; finding: PhotoFinding; inDraft: boolean; children: ReactNode }) {
  const photo = item.outPhotos.findIndex((p) => p.id === finding.photoId)
  const saved = finding.state === 'ADDED'
  return (
    <li className="flex gap-3">
      <span className="h-6 bg-ink px-1.5 leading-6 font-semibold text-white">{finding.number}</span>
      <div className="min-w-0 flex-1 space-y-1">
        <p className="font-semibold">{item.outPhotos.length > 1 && `Photo ${photo + 1}: `}{finding.seen}</p>
        {!saved && <p><span className="text-soft">Check:</span> {finding.check}</p>}
        {saved || inDraft ? <p className="font-semibold">{saved ? 'Added to the note.' : 'In the note, not saved yet.'}</p> : (
          <>
            <p>
              {finding.noteQuote ? <>Already in the note: <span className="font-serif">“{finding.noteQuote}”</span></> : 'Not in the note'}
            </p>
            {finding.readings === 1 && item.photoCheck!.status === 'BOTH_READINGS' && <p className="text-soft">Only one reading saw this</p>}
            <div className="pt-1">{children}</div>
          </>
        )}
      </div>
    </li>
  )
}

/** What saving the edited note does to the findings that are still open. */
export function savingClears(item: Item, added: number[], note: string): string | null {
  if (onlyAddsWords(item.outNote, note.trim())) return null
  const left = openFindings(item).filter((f) => !added.includes(f.id)).length
  return left === 0 ? null : `Saving also clears the ${left === 1 ? 'finding' : `${left} findings`} you haven’t used, because the old note changed.`
}
