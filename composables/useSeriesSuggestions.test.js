import { describe, expect, test } from 'vitest'
import { computed, ref } from 'vue'
import { cleanRosterTitle, indexRoster, missingSeriesInstallments, saveAuthorGroup, useSeriesSuggestions } from './useSeriesSuggestions'

describe('roster hygiene', () => {
  test('leftover series parentheticals are cleaned from titles', () => {
    expect(cleanRosterTitle('Hidden Prey (Lucas Davenport, #15)')).toBe('Hidden Prey')
    expect(cleanRosterTitle('Hidden Prey (Lucas Davenport')).toBe('Hidden Prey')
    expect(cleanRosterTitle('Cvlt: a Lonely Motel Novel')).toBe('Cvlt: a Lonely Motel Novel')
  })

  test('a series with no numbering anywhere gets no invented placeholders', () => {
    expect(missingSeriesInstallments({ books: [{ seriesInstallment: null }], total: 8, installments: {} })).toEqual([])
  })
})

describe('choosing a roster', () => {
  const roster = (series, list) => ({ series, books: list.map(([installment, title]) => ({ installment: String(installment), title })) })

  test('foreign split editions never take a slot', () => {
    const map = indexRoster(roster('The Inheritance Cycle', [[1, 'Eragon'], [3, 'Brisingr'], [8, 'ブリジンガー―炎に誓う絆〈1〉'], [9, 'ブリジンガー―炎に誓う絆〈2〉']]), 'The Inheritance Cycle')
    expect(Object.keys(map)).toEqual(['1', '3'])
  })

  test('a "universe" listing with three numberings is not used', () => {
    const map = indexRoster(roster('Revelation Space universe', [
      [1, 'The Prefect'], [2, 'Elysium Fire'], [3, 'Machine Vendetta'],
      [1, 'Revelation Space'], [2, 'Redemption Ark'], [3, 'Absolution Gap'], [4, 'Inhibitor Phase'],
      [1, 'Odhalený vesmír 1'], [2, 'Archa 1'],
    ]), 'Revelation Space universe')
    expect(map).toEqual({})
  })

  test('one stray translation keeps the roster, and the English title wins', () => {
    const map = indexRoster(roster('Red Rising Saga', [[1, 'Amanecer rojo'], [1, 'Red Rising'], [2, 'Golden Son'], [3, 'Morning Star']]), 'Red Rising')
    expect(map[2].title).toBe('Golden Son')
    expect(Object.keys(map)).toEqual(['1', '2', '3'])
  })
})

describe('the live store', () => {
  // A write that fails (it once called a helper that did not exist) still
  // reaches localStorage, so only the page — not the stored data — shows it.
  test("an author's books reach the page, not just localStorage", () => {
    const group = ref('author:Test Writer')
    const { installments } = useSeriesSuggestions(group)
    expect(() => saveAuthorGroup('Test Writer', [{ slug: 'first-book', title: 'First Book' }])).not.toThrow()
    expect(computed(() => installments.value['first-book']?.title).value).toBe('First Book')
  })
})
