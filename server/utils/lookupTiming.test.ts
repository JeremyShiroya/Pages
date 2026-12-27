import { describe, expect, it, vi } from 'vitest'
import { firstUseful, hedge, once, settleUntilEnough, timeBox } from './lookupTiming'

const after = <T>(ms: number, value: T) => new Promise<T>((resolve) => setTimeout(() => resolve(value), ms))

describe('lookup timing', () => {
  it('leaves stragglers behind once there is enough, keeping order', async () => {
    const started = Date.now()
    const values = await settleUntilEnough([after(400, 'slow'), after(10, 'fast'), Promise.reject(new Error('x'))], (found) => (found[1] ? 20 : null))
    expect(values).toEqual([undefined, 'fast', undefined])
    expect(Date.now() - started).toBeLessThan(300)
  })
  it('waits for everything while nothing is enough', async () => {
    expect(await settleUntilEnough([after(20, 1), after(5, 2)], () => null)).toEqual([1, 2])
    expect(await settleUntilEnough([], () => null)).toEqual([])
  })
  it('moves on from an empty or slow source', async () => {
    const third = vi.fn(async () => 'third')
    expect(await firstUseful([async () => null, async () => 'second', third], 1000)).toBe('second')
    expect(third).not.toHaveBeenCalled()
    expect(await firstUseful([() => after(500, 'late'), async () => 'quick'], 10)).toBe('quick')
    expect(await firstUseful([async () => null, async () => { throw new Error('x') }], 10)).toBeNull()
  })
  it('starts the next tier early only when the first is slow', async () => {
    const early = vi.fn()
    await hedge(after(5, 1), 200, early)
    expect(early).not.toHaveBeenCalled()
    await hedge(after(60, 1), 5, early)
    expect(early).toHaveBeenCalledTimes(1)
    const start = vi.fn(() => 7)
    const run = once(start)
    expect([run(), run()]).toEqual([7, 7])
    expect(start).toHaveBeenCalledTimes(1)
  })
  it('falls back when a provider fails or stalls', async () => {
    expect(await timeBox(after(200, 'x'), 'fallback', 10)).toBe('fallback')
    expect(await timeBox(Promise.reject(new Error('x')), 'fallback', 10)).toBe('fallback')
  })
})
