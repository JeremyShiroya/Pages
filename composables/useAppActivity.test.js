import { describe, expect, test } from 'vitest'
import { DEVICE_ID_KEY, checkInKey, deviceId, resolveDeviceId, utcDay } from './useAppActivity'

const memoryStorage = () => {
  const data = new Map()
  return {
    getItem: (key) => (data.has(key) ? data.get(key) : null),
    setItem: (key, value) => data.set(key, String(value)),
  }
}

describe('anonymous daily check-in', () => {
  test('a device keeps one random id', () => {
    const storage = memoryStorage()
    const first = deviceId(storage)
    expect(first).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/)
    expect(deviceId(storage)).toBe(first)
    expect(storage.getItem(DEVICE_ID_KEY)).toBe(first)
  })

  test('a corrupt stored id is replaced', () => {
    const storage = memoryStorage()
    storage.setItem(DEVICE_ID_KEY, 'not-a-uuid')
    expect(deviceId(storage)).not.toBe('not-a-uuid')
  })

  test('a phone keeps the same id after its data is cleared', async () => {
    const before = memoryStorage()
    const old = deviceId(before)
    const first = await resolveDeviceId(before, async () => 'abc123')
    expect(first.id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/)
    expect(first.previous).toBe(old)
    expect((await resolveDeviceId(before, async () => 'abc123')).previous).toBe(null)
    const afterReset = await resolveDeviceId(memoryStorage(), async () => 'abc123')
    expect(afterReset).toEqual({ id: first.id, previous: null })
    expect((await resolveDeviceId(memoryStorage(), async () => 'other')).id).not.toBe(first.id)
  })

  test('without the native key the stored random id is used', async () => {
    const storage = memoryStorage()
    const old = deviceId(storage)
    expect(await resolveDeviceId(storage, async () => null)).toEqual({ id: old, previous: null })
  })

  test('the once-a-day gate is per UTC day and per person', () => {
    expect(utcDay(new Date('2026-11-30T23:30:00-05:00'))).toBe('2026-12-01')
    expect(checkInKey('2026-11-30', null)).not.toBe(checkInKey('2026-11-30', 'user-1'))
    expect(checkInKey('2026-11-30', 'user-1')).toBe('2026-11-30|user-1')
  })
})
