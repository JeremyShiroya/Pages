import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { effectScope, nextTick, ref } from 'vue'
import { SILENT_FALLBACK_MS, estimateWordTimeline, useNarratorActivity, wordAt, wordEnvelope } from './useNarratorActivity'

describe('narrator activity', () => {
  test('estimates one slot per word, with pauses after punctuation', () => {
    const timeline = estimateWordTimeline('Hello there, friend. Bye')
    expect(timeline).toHaveLength(4)
    const gapAfterComma = timeline[2].start - timeline[1].end
    const gapAfterStop = timeline[3].start - timeline[2].end
    const plainGap = timeline[1].start - timeline[0].end
    expect(plainGap).toBe(0)
    expect(gapAfterComma).toBeGreaterThan(0.1)
    expect(gapAfterStop).toBeGreaterThan(gapAfterComma)
  })

  test('finds the word being spoken at a time', () => {
    const timeline = estimateWordTimeline('one two three')
    expect(wordAt(timeline, -1)).toBe(-1)
    expect(wordAt(timeline, 0)).toBe(0)
    expect(wordAt(timeline, timeline[2].start + 0.01)).toBe(2)
    expect(wordAt(timeline, 999)).toBe(2)
  })

  test('the orb is still in a pause and moves inside a word', () => {
    expect(wordEnvelope(0.5, 0, 0.4)).toBe(0)
    expect(wordEnvelope(0.2, 0, 0.4)).toBeGreaterThan(0.5)
    expect(wordEnvelope(-0.1, 0, 0.4)).toBe(0)
  })

  describe('the orb never sits still while the narrator is reading', () => {
    let now = 0
    let queued = []
    beforeEach(() => {
      now = 0
      queued = []
      vi.stubGlobal('performance', { now: () => now })
      vi.stubGlobal('requestAnimationFrame', (cb) => { queued.push(cb); return queued.length })
      vi.stubGlobal('cancelAnimationFrame', () => {})
    })
    afterEach(() => vi.unstubAllGlobals())

    const run = (ms) => {
      for (let t = 0; t < ms; t += 16) {
        now += 16
        const frames = queued
        queued = []
        frames.forEach((cb) => cb())
      }
    }

    const setup = (clockState) => {
      const values = []
      const target = ref({ style: { setProperty: (_, v) => values.push(Number(v)) } })
      const playing = ref(true)
      const scope = effectScope()
      scope.run(() => useNarratorActivity({
        clock: () => clockState(),
        playing,
        text: ref('The lamps came on along the river, and nobody looked up.'),
        boundaries: ref([]),
        speed: ref(1),
        target,
      }))
      return { values, playing, scope }
    }

    test('an engine with no timings and no loudness still moves it', async () => {
      // A stream that never reports loudness and whose clock does not advance.
      const { values, scope } = setup(() => ({ time: 0, kind: 'stream', paused: false, level: 0 }))
      await nextTick()
      run(SILENT_FALLBACK_MS + 2000)
      expect(Math.max(...values.slice(-90))).toBeGreaterThan(0.15)
      scope.stop()
    })

    test('a paused narrator keeps it still', async () => {
      const { values, scope } = setup(() => ({ time: 3, kind: 'timed', paused: true, level: null }))
      await nextTick()
      run(SILENT_FALLBACK_MS + 2000)
      expect(Math.max(0, ...values)).toBe(0)
      scope.stop()
    })

    test('a frame that throws does not end the animation', async () => {
      let calls = 0
      const { values, scope } = setup(() => {
        calls += 1
        if (calls === 2) throw new Error('engine hiccup')
        return { time: 0, kind: 'stream', paused: false, level: 0 }
      })
      await nextTick()
      run(SILENT_FALLBACK_MS + 2000)
      expect(Math.max(...values.slice(-90))).toBeGreaterThan(0.15)
      scope.stop()
    })
  })
})
