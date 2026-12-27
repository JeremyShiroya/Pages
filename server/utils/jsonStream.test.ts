import { describe, expect, it } from 'vitest'
import { createJsonObjectReader } from './jsonStream'

const frame = (word: string) => JSON.stringify({ Metadata: [{ Type: 'WordBoundary', Data: { text: { Text: word } } }] }, null, 2)
const words = (items: any[]) => items.map((item) => item.Metadata[0].Data.text.Text)

describe('word timings from the speech stream', () => {
  it('reads several messages that arrived as one chunk', () => {
    expect(words(createJsonObjectReader()(Buffer.from(frame('The') + frame('harbour') + frame('lights'))))).toEqual(['The', 'harbour', 'lights'])
  })
  it('reads messages cut anywhere, even inside a character, brace or quote', () => {
    const list = ['café', 'a}b{', 'say "hi"', 'back\\slash', 'end']
    const bytes = Buffer.from(list.map(frame).join('\r\n'))
    for (const size of [1, 2, 3, 7, 50, 1000]) {
      const read = createJsonObjectReader()
      const out: any[] = []
      for (let i = 0; i < bytes.length; i += size) out.push(...read(bytes.subarray(i, i + size)))
      expect(words(out)).toEqual(list)
    }
  })
})
