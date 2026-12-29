import type { Inspection, Item, Photo, PhotoCheck, PhotoFinding } from '../types'

/** An invented apartment for tests. */
export function item(number: number, room: string, name: string, more: Partial<Item> = {}): Item {
  const made: Item = {
    id: number, number, room, name, age: '2 years', addedByHand: false,
    inRating: 4, inNote: '', inPhotos: [],
    outStatus: 'NOT_ENTERED', outRating: null, outNote: '', outPhotos: [], outSavedAt: null,
    outcome: null, unsafe: false, job: null, needsDecision: false, suggestion: null, decision: null,
    checkingPhotos: false, photoCheck: null, outNoteFromPhotoCheck: false,
    ...more,
  }
  if (made.outRating !== null) made.outStatus = 'RECORDED'
  if (made.outStatus !== 'NOT_ENTERED') {
    made.outcome = made.inRating === null || made.outRating === null ? 'CANNOT_COMPARE'
      : made.outRating < made.inRating ? 'WORSE' : made.outRating > made.inRating ? 'BETTER' : 'SAME'
    made.needsDecision = made.outcome === 'WORSE' || (made.outcome === 'SAME' && made.outNote !== '')
    made.unsafe = made.outRating === 1
  }
  return made
}

export const photo = (id: string, more: Partial<Photo> = {}): Photo => ({ id, width: 800, height: 600, standIn: false, ...more })

export const finding = (id: number, photoId: string, seen: string, more: Partial<PhotoFinding> = {}): PhotoFinding =>
  ({ id, number: id, photoId, box: { x: 0.25, y: 0.5, w: 0.1, h: 0.2 }, seen, check: 'Feel the edge', noteQuote: null, readings: 2, state: 'OPEN', ...more })

export const checked = (findings: PhotoFinding[], more: Partial<PhotoCheck> = {}): PhotoCheck =>
  ({ status: 'BOTH_READINGS', view: 'NO_MOVE_IN_PHOTO', message: null, createdAt: '2026-01-02T10:00:00Z', findings, ...more })

export const decided = (finalLabel: NonNullable<Item['decision']>['finalLabel']): Item['decision'] =>
  ({ finalLabel, aiLabel: null, aiStatus: null, note: '', decidedAt: '2026-01-02T10:00:00Z' })

export function inspection(items: Item[], more: Partial<Inspection> = {}): Inspection {
  const names = [...new Set(items.map((i) => i.room))]
  const having = (outcome: Item['outcome']) => items.filter((i) => i.outcome === outcome).length
  return {
    loaded: true, property: 'Birch House 7', moveInDate: '2023-01-01', moveOutDate: '2024-02-03', sourceFile: 'x.xlsx',
    finalizedAt: null,
    ai: { available: true, model: 'test', running: false, done: 0, total: 0, waiting: 0 },
    photoChecks: {
      running: items.some((i) => i.checkingPhotos), done: 0, total: 1,
      waiting: items.filter((i) => i.outPhotos.length > 0 && !i.photoCheck).length,
      openFindings: items.flatMap((i) => i.photoCheck?.findings ?? []).filter((f) => f.state === 'OPEN').length,
    },
    counts: {
      items: items.length, entered: items.filter((i) => i.outcome !== null).length,
      worse: having('WORSE'), same: having('SAME'), better: having('BETTER'), cannotCompare: having('CANNOT_COMPARE'),
      needDecision: items.filter((i) => i.needsDecision).length, decided: items.filter((i) => i.decision).length,
    },
    rooms: names.map((name) => ({ name, items: items.filter((i) => i.room === name) })),
    blockers: [],
    ...more,
  }
}
