export type Outcome = 'WORSE' | 'SAME' | 'BETTER' | 'CANNOT_COMPARE'
export type Label = 'NORMAL_WEAR' | 'DAMAGE' | 'MAINTENANCE'
export type FinalLabel = Label | 'NO_NEW_ISSUE'
export type EntryStatus = 'NOT_ENTERED' | 'RECORDED' | 'COULD_NOT_CHECK'
export type SuggestionStatus = 'SUGGESTED' | 'REPEATS_EXISTING' | 'NO_SUGGESTION'
export type PhotoDate = 'MOVE_IN' | 'MOVE_OUT'

export interface Photo {
  id: string
  width: number
  height: number
}

export interface Suggestion {
  id: number
  status: SuggestionStatus
  label: Label | null
  reason: string | null
  quotes: string[]
  message: string | null
  model: string
  createdAt: string
  rejectedAnswers: number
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
  id: number
  itemNumber: number
  room: string
  item: string
  job: 'LABEL_WORSE_ITEM' | 'COMPARE_NOTES'
  number: number
  outcome: 'PASSED' | 'REJECTED' | 'CALL_FAILED'
  rawOutput: string
  stopReason: string | null
  model: string
  failures: { check: string; detail: string }[]
  createdAt: string
  current: boolean
}
