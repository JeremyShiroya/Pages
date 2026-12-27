import { describe, expect, it } from 'vitest'
import { actionLabel, calendarCells, changeFrom, monthSpan, pageName, rankPages } from './appInsights'

describe('app stats calendar', () => {
  it('shows every day with its rise or drop, across the month edge', () => {
    const daily = [{ day: '2026-11-30', devices: 4 }, { day: '2026-12-01', devices: 6 }, { day: '2026-12-02', devices: 3 }, { day: '2026-12-03', devices: 5 }]
    const cells = calendarCells({ year: 2026, month: 11, daily, today: '2026-12-03' }).filter((cell) => !cell.blank)
    expect(cells).toHaveLength(31)
    expect(cells.slice(0, 2).map((cell) => cell.change)).toEqual([2, -3])
    // An unfinished day is not a drop, and days to come have nothing.
    expect(cells[2]).toMatchObject({ change: null, isToday: true })
    expect(cells[3]).toMatchObject({ future: true, change: null })
    expect(cells[0].level).toBe(100)
  })
  it('knows month lengths and changes', () => {
    expect(monthSpan(2028, 1)).toEqual({ from: '2028-02-01', to: '2028-02-29' })
    expect(changeFrom(5, 4)).toEqual({ direction: 'up', text: '+25%' })
    expect(changeFrom(0, 0)).toBeNull()
  })
})

describe('app stats screens', () => {
  const pages = [{ page: '/books', opens: 10, seconds: 50, crashes: 0 }, { page: '/reader/:id', opens: 2, seconds: 900, crashes: 1 }]
  it('ranks most and least opened, longest and crashing', () => {
    expect(rankPages(pages).map((row) => row.page)).toEqual(['/books', '/reader/:id'])
    expect(rankPages(pages, 'fewest')[0].page).toBe('/reader/:id')
    expect(rankPages(pages, 'average')[0].average).toBe(450)
    expect(rankPages(pages, 'crashes')).toHaveLength(1)
  })
  it('names screens and controls in words', () => {
    expect(pageName('/settings/storage')).toBe('Settings: Storage')
    expect(pageName('/serie/:id')).toBe('A series')
    expect(actionLabel('ri-heart-3-line')).toBe('Heart 3 icon')
  })
})
