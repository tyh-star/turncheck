import { expect, test } from 'vitest'
import { labelCount } from '../words'
import { decided, item } from './inspection'

const worse = (n: number, label?: 'DAMAGE') => item(n, 'Hallway', `Thing ${n}`, { outRating: 2, outNote: 'Bent', decision: label ? decided(label) : null })
const same = (n: number) => item(n, 'Office', `Thing ${n}`, { outRating: 4, outNote: 'Chipped', decision: decided('DAMAGE') })

test('the label count adds up at every stage', () => {
  expect(labelCount([worse(1)])).toBe('No item has a label yet.')
  expect(labelCount([worse(1, 'DAMAGE'), worse(2)])).toBe('1 item has a label: 1 of the 2 that got worse.')
  expect(labelCount([worse(1, 'DAMAGE')])).toBe('1 item has a label: the 1 that got worse.')
  expect(labelCount([worse(1), same(2), same(3)])).toBe('2 items have a label: 2 with the same rating (Office, Thing 2; Office, Thing 3).')
})
