import { useRef, type ReactNode } from 'react'
import { api } from '../api'
import { useAction, useFocusAfter, useInspection } from '../state'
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
const touch = (a: Rect, b: Rect) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h

/**
 * Where each number goes: on a corner of its outline, inside the photo, never on another number, and not on another
 * outline if that can be avoided. Measured in pixels for the smallest size a photo with outlines has.
 *
 * @param shape the photo's width divided by its height
 * @returns the middle of the number as a part of the photo, and the space it takes in pixels
 */
export function placeTags(boxes: Rect[], shape: number): { x: number; y: number; tag: Rect }[] {
  const [width, height, size] = [260 * shape, 260, 30]
  const inside = (at: number, end: number) => Math.min(Math.max(at, size / 2), end - size / 2)
  const real = boxes.map((b) => ({ x: b.x * width, y: b.y * height, w: b.w * width, h: b.h * height }))
  const placed: { x: number; y: number; tag: Rect }[] = []
  real.forEach((b, n) => {
    const at = (x: number, y: number) => {
      const [middleX, middleY] = [inside(x, width), inside(y, height)]
      return { x: middleX / width, y: middleY / height, tag: { x: middleX - size / 2, y: middleY - size / 2, w: size, h: size } }
    }
    const corners = [at(b.x, b.y), at(b.x + b.w, b.y), at(b.x + b.w, b.y + b.h), at(b.x, b.y + b.h)]
    // Beside the outline, for places so small or so close together that every corner is taken.
    const beside = [1, -1, 2, -2].flatMap((step) => [at(b.x + step * size, b.y), at(b.x, b.y + step * size)])
    const free = [...corners, ...beside].filter((o) => placed.every((p) => !touch(p.tag, o.tag)))
    placed.push(free.find((o) => real.every((other, m) => m === n || !touch(other, o.tag))) ?? free[0] ?? corners[0])
  })
  return placed
}

/** The number of a finding, the same on the photo and beside its words. */
const NUMBER = 'inline-flex size-[1.55rem] shrink-0 items-center justify-center rounded-full bg-ai text-[0.88rem] leading-none font-semibold text-white tabular-nums'

/** The numbered places on one photo. They are drawn over it. The photo itself is never changed. */
export function Outlines({ findings, shape }: { findings: PhotoFinding[]; shape: number }) {
  const percent = (part: number) => `${part * 100}%`
  const within = (part: number) => `clamp(0.95rem, ${percent(part)}, 100% - 0.95rem)`
  const tags = placeTags(findings.map((f) => f.box), shape)
  return (
    <>
      {findings.map(({ id, number, box }) => (
        <span
          key={id}
          aria-hidden="true"
          data-outline={number}
          style={{ left: percent(box.x), top: percent(box.y), width: percent(box.w), height: percent(box.h) }}
          className="pointer-events-none absolute rounded-[0.45rem] border-2 border-ai shadow-[0_0_0_1.5px_rgb(255_255_255/0.85),0_2px_10px_rgb(0_0_0/0.25)]"
        />
      ))}
      {findings.map(({ id, number }, n) => (
        <span
          key={id}
          aria-hidden="true"
          style={{ left: within(tags[n].x), top: within(tags[n].y) }}
          className={`pointer-events-none absolute -translate-1/2 shadow-[0_0_0_2px_#fff,0_2px_8px_rgb(0_0_0/0.35)] ${NUMBER}`}
        >
          {number}
        </span>
      ))}
    </>
  )
}

/**
 * The button, what the AI pointed to, and what the person does with it. A finding becomes part of the record only
 * when somebody adds its words to the note and saves the note.
 *
 * @param added       findings whose words are in the note that is being edited
 * @param beforeCheck saves a note that is still being typed, so the AI gets the current one
 */
export function PhotoCheck({ item, className = '', added, onAdd, beforeCheck, inReview = false }: {
  item: Item
  className?: string
  /** Review also offers to check the photos of every other item. */
  inReview?: boolean
  added: number[]
  onAdd: (finding: PhotoFinding) => void
  beforeCheck?: () => Promise<void>
}) {
  const { view } = useInspection()
  const { run, busy, error } = useAction()
  const { photoCheck: check, outPhotos } = item
  const locked = view.finalizedAt !== null
  const section = useRef<HTMLElement>(null)
  useFocusAfter(() => (busy ? null : section.current), [busy, added.length, item.checkingPhotos])
  if (outPhotos.length === 0 || (locked && !check)) return null

  const shown = check?.findings.filter((f) => f.state !== 'CLOSED') ?? []
  const start = async () => {
    await beforeCheck?.()
    await run(() => api.checkPhotos(item.id))
  }
  const checkable = !item.checkingPhotos && !locked && view.ai.available
  const again = checkable && (
    <Button
      kind={check && check.status !== 'FAILED' ? 'quiet' : 'plain'}
      className="min-h-9! shrink-0 text-[0.95rem] whitespace-nowrap"
      disabled={busy || added.length > 0}
      onClick={start}
      aria-label={`Check photo of ${item.name} with AI`}
    >
      {!check ? 'Check photo with AI' : check.status === 'FAILED' ? 'Try again' : 'Check again'}
    </Button>
  )
  return (
    <section ref={section} tabIndex={-1} aria-label={`Photo check of ${item.name}`} className={`space-y-3 ${className}`}>
      {item.checkingPhotos ? (
        <p role="status" className="font-semibold">Checking the {outPhotos.length > 1 ? 'photos' : 'photo'}…</p>
      ) : check && (
        <>
          <div className="flex flex-wrap items-start justify-between gap-x-6 sm:flex-nowrap"><Result item={item} />{again}</div>
          <ol className="space-y-2.5">
            {shown.map((finding) => (
              <Finding key={finding.id} item={item} finding={finding} inDraft={added.includes(finding.id)}>
                {!locked && (
                  <div className="flex flex-wrap gap-2 max-sm:ml-9">
                    <Button className="px-3! text-[0.95rem] sm:min-h-9!" onClick={() => onAdd(finding)} aria-label={`Add finding ${finding.number} of ${item.name} to the note`}>Add to note</Button>
                    <Button
                      className="px-3! text-[0.95rem] sm:min-h-9!"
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
      {checkable && !check && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          {again}
          {inReview && view.photoChecks.waiting > 1 && !view.photoChecks.running && (
            <Button kind="quiet" className="min-h-9! text-[0.95rem]" disabled={busy} onClick={() => run(api.checkAllPhotos)}>Check photos of {view.photoChecks.waiting} items with AI</Button>
          )}
          <p className="text-[0.92rem] text-soft">
            {!inReview && 'Optional. '}{PHOTOS_SENT} It says where to look{inReview && ', not what the label is'}.
            {Math.max(outPhotos.length, item.inPhotos.length) > PHOTOS_PER_DATE && ' Only the first two photos of each date are used.'}
          </p>
        </div>
      )}
      {!item.checkingPhotos && !locked && !view.ai.available && (
        <p className="text-[0.92rem] text-soft">The photo check is unavailable because no API key is set.</p>
      )}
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
  const open = !saved && !inDraft
  return (
    <li className="flex gap-3 max-sm:flex-wrap sm:items-start">
      <span className={NUMBER}>{finding.number}</span>
      <div className="min-w-0 flex-1 space-y-1 max-sm:basis-[calc(100%-2.5rem)]">
        <p className="font-semibold">{item.outPhotos.length > 1 && `Photo ${photo + 1}: `}{finding.seen}</p>
        {saved || inDraft ? <p>{saved ? 'Added to the note.' : 'In the note, not saved yet.'}</p> : (
          <div className="text-soft">
            <p className="inline">Check: {finding.check.replace(/\.?\s*$/, '.')}</p>{' '}
            <p className="inline">{finding.noteQuote ? <>Already in the note: “{finding.noteQuote}”.</> : 'Not in the note.'}</p>
            {finding.readings === 1 && item.photoCheck!.status === 'BOTH_READINGS' && <>{' '}<p className="inline">Only one reading saw this.</p></>}
          </div>
        )}
      </div>
      {open && children}
    </li>
  )
}

/** What saving the edited note does to the findings that are still open. */
export function savingClears(item: Item, added: number[], note: string): string | null {
  if (onlyAddsWords(item.outNote, note.trim())) return null
  const left = openFindings(item).filter((f) => !added.includes(f.id)).length
  return left === 0 ? null : `Saving also clears the ${left === 1 ? 'finding' : `${left} findings`} you haven’t used, because the old note changed.`
}
