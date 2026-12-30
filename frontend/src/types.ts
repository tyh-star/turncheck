export type Outcome = 'WORSE' | 'SAME' | 'BETTER' | 'CANNOT_COMPARE'
export type Label = 'NORMAL_WEAR' | 'DAMAGE' | 'MAINTENANCE'
export type FinalLabel = Label | 'NO_NEW_ISSUE'
export type EntryStatus = 'NOT_ENTERED' | 'RECORDED' | 'COULD_NOT_CHECK'
export type SuggestionStatus = 'SUGGESTED' | 'REPEATS_EXISTING' | 'READINGS_DIFFER' | 'NO_SUGGESTION' | 'READING_FAILED'
export type ReadingStatus = 'LABEL' | 'NOTHING_NEW' | 'REJECTED' | 'FAILED'
export type PhotoDate = 'MOVE_IN' | 'MOVE_OUT'

export interface Photo {
  id: string
  width: number
  height: number
  /** Set for a demo photo, which stands in for this apartment. */
  standIn: PhotoCredit | null
}

/** Who took a demo photo, as demo/photos/credits.json says it. */
export interface PhotoCredit {
  file: string
  photographer: string
  photographerLink: string | null
  licence: string
  licenceLink: string
  source: string
  cropped: boolean
}

export interface Suggestion {
  id: number
  status: SuggestionStatus
  /** The label both readings gave, or null when there is nothing to suggest. */
  label: Label | null
  message: string | null
  model: string
  createdAt: string
  readings: Reading[]
}

export interface Reading {
  number: number
  status: ReadingStatus
  label: Label | null
  reason: string | null
  quotes: string[]
  message: string | null
  rejectedAnswers: number
}

/** One place on a move-out photo that the AI pointed to. The box is in fractions of the photo. */
export interface PhotoFinding {
  id: number
  number: number
  photoId: string
  box: { x: number; y: number; w: number; h: number }
  seen: string
  check: string
  noteQuote: string | null
  /** How many of the two readings saw it. */
  readings: number
  state: 'OPEN' | 'ADDED' | 'CLOSED'
}

export interface PhotoCheck {
  status: 'BOTH_READINGS' | 'ONE_READING' | 'FAILED'
  /** Null when the two readings disagree, or when there is no result. */
  view: 'SAME_SPOT' | 'DIFFERENT_SPOT' | 'NO_MOVE_IN_PHOTO' | null
  message: string | null
  createdAt: string
  findings: PhotoFinding[]
}

export interface Decision {
  finalLabel: FinalLabel
  aiLabel: Label | null
  aiStatus: SuggestionStatus | null
  note: string
  decidedAt: string
}

export interface Item {
  id: number
  number: number
  room: string
  name: string
  age: string
  addedByHand: boolean
  inRating: number | null
  inNote: string
  inPhotos: Photo[]
  outStatus: EntryStatus
  outRating: number | null
  outNote: string
  outPhotos: Photo[]
  outSavedAt: string | null
  outcome: Outcome | null
  unsafe: boolean
  job: 'LABEL_WORSE_ITEM' | 'COMPARE_NOTES' | null
  needsDecision: boolean
  suggestion: Suggestion | null
  decision: Decision | null
  checkingPhotos: boolean
  photoCheck: PhotoCheck | null
  /** Words from a photo check were added to the move-out note. */
  outNoteFromPhotoCheck: boolean
}

export interface Room {
  name: string
  items: Item[]
}

export interface Inspection {
  loaded: boolean
  property: string | null
  moveInDate: string | null
  moveOutDate: string | null
  sourceFile: string | null
  finalizedAt: string | null
  ai: { available: boolean; model: string; running: boolean; done: number; total: number; waiting: number }
  photoChecks: { running: boolean; done: number; total: number; waiting: number; openFindings: number }
  counts: {
    items: number
    entered: number
    worse: number
    same: number
    better: number
    cannotCompare: number
    needDecision: number
    decided: number
  }
  rooms: Room[]
  blockers: string[]
}

export interface LoggedAttempt {
  task: 'LABEL' | 'PHOTO_CHECK'
  id: number
  itemNumber: number
  room: string
  item: string
  reading: number
  number: number
  outcome: 'PASSED' | 'REJECTED' | 'CALL_FAILED'
  rawOutput: string
  stopReason: string | null
  model: string
  failures: { check: string; detail: string }[]
  createdAt: string
  current: boolean
}
