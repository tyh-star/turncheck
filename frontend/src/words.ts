import type { FinalLabel, Inspection, Item, PhotoDate } from './types'

export const RATING_WORDS: Record<number, string> = {
  5: 'Excellent',
  4: 'Good',
  3: 'Fair',
  2: 'Poor',
  1: 'Unsafe',
}

export const LABEL_WORDS: Record<FinalLabel, string> = {
  NORMAL_WEAR: 'Normal wear',
  DAMAGE: 'Damage',
  MAINTENANCE: 'Maintenance',
  NO_NEW_ISSUE: 'No new issue',
}

export const LABEL_MEANINGS = {
  NORMAL_WEAR: 'from everyday use or age',
  DAMAGE: 'caused by the tenant beyond everyday use',
  MAINTENANCE: 'something the landlord needs to fix',
}

export const NOTICE =
  'Suggested labels are not final until a person confirms them. This tool does not decide who pays.'

export function longDate(value: string | null): string {
  if (!value) return 'Date not given'
  const [year, month, day] = value.split('-').map(Number)
  return new Date(year, month - 1, day).toLocaleDateString('en-US', { dateStyle: 'long' })
}

/** For example "Move-in, September 1, 2024". */
export function photoDate(view: Inspection, date: PhotoDate): string {
  const [name, day] = date === 'MOVE_IN' ? ['Move-in', view.moveInDate] : ['Move-out', view.moveOutDate]
  return day ? `${name}, ${longDate(day)}` : name
}

export function dateTime(value: string): string {
  return new Date(value).toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' })
}

export function time(value: string): string {
  return new Date(value).toLocaleTimeString('en-US', { timeStyle: 'short' })
}

export const count = (n: number, one: string, many = one + 's') => `${n} ${n === 1 ? one : many}`

/** How many items have a label and why. The number can be higher than the number of items that got worse. */
export function labelCount(items: Item[]): string {
  const labelled = items.filter((i) => i.decision && i.decision.finalLabel !== 'NO_NEW_ISSUE')
  if (labelled.length === 0) return 'No item has a label yet.'
  const worse = items.filter((i) => i.outcome === 'WORSE').length
  const same = labelled.filter((i) => i.outcome === 'SAME')
  const got = labelled.length - same.length
  const parts = [
    got > 0 && (got === worse ? `the ${worse} that got worse` : `${got} of the ${worse} that got worse`),
    same.length > 0 && `${same.length} with the same rating (${same.map((i) => `${i.room}, ${i.name}`).join('; ')})`,
  ].filter(Boolean)
  return `${count(labelled.length, 'item has', 'items have')} a label: ${parts.join(' and ')}.`
}

/** Why an item can't be compared. Never a guess about its condition. */
export function whyNotCompared(item: Item): string {
  if (item.inRating === null && item.outRating === null) return 'There is no rating on either date.'
  if (item.inRating === null) return 'There is no move-in rating.'
  return item.outStatus === 'COULD_NOT_CHECK'
    ? 'It couldn’t be checked at move-out.'
    : 'There is no move-out rating.'
}
