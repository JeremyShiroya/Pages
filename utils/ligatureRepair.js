// Putting back ligature letters a PDF lost.
//
// Some PDFs set "ff", "fi", "fl", "ffi" and "ffl" as one ligature glyph with
// no text behind it, so the extracted text has a gap where the letters were:
// "di erent", "e ort", "brie y", "o ered", "to nd", "turned o the light".
// A gap is repaired only when filling it with a ligature makes a word real
// books use (LIGATURE_WORDS), and only in a book that plainly has the defect —
// so ordinary text is never touched.

import { LIGATURE_WORDS, LIGATURE_FRAGMENT_WORDS } from './ligatureWords.js'

const LIGATURES = ['ffi', 'ffl', 'ff', 'fi', 'fl']
const RANK = new Map(LIGATURE_WORDS.map((word, index) => [word, index]))
// Real words a fragment can be, which must never be glued to a ligature.
const SHORT_WORDS = new Set('a an and are as at be by do go he her his i if in is it its me my no not of oh on or our she so the to up us we who you'.split(' '))
// …and longer ones a word's-start or word's-end gap could be mistaken for.
const FRAGMENT_WORDS = new Set([...SHORT_WORDS, ...LIGATURE_FRAGMENT_WORDS])

function bestWord(make) {
  let best = null
  let bestRank = Infinity
  for (const lig of LIGATURES) {
    const word = make(lig)
    const rank = RANK.get(word.toLowerCase())
    if (rank !== undefined && rank < bestRank) { best = word; bestRank = rank }
  }
  return best
}

// "Di" + "erent" → "Different" (the case of the first fragment is kept).
const join = (a, lig, b) => `${a}${/^[A-Z]+$/.test(a) && a.length > 1 ? lig.toUpperCase() : lig}${b}`

// Gaps inside a word: both sides are fragments.
const MID = /\b([A-Za-z]+) ([a-z]+)\b/g

/** How many inside-a-word gaps the text has, and how many different words. */
export function countLigatureGaps(text) {
  let count = 0
  const words = new Set()
  for (const match of String(text).matchAll(MID)) {
    const [, a, b] = match
    if (SHORT_WORDS.has(a.toLowerCase()) && SHORT_WORDS.has(b)) continue
    const word = bestWord((lig) => join(a, lig, b))
    if (word) { count += 1; words.add(word.toLowerCase()) }
  }
  return { count, words: words.size }
}

/** Whether a book's text shows the defect clearly enough to repair it. */
export function hasLigatureGaps(text) {
  const { count, words } = countLigatureGaps(text)
  return count >= 8 && words >= 3
}

/** Repair one run of text (no markup). */
export function repairLigatures(text) {
  // Words and what lies between them, walked left to right so a fragment is
  // tried with its right neighbour first ("o ice" → "office"), then alone.
  const parts = String(text).split(/([A-Za-z]+)/)
  // parts: [sep, word, sep, word, …, sep]
  for (let i = 1; i < parts.length; i += 2) {
    const a = parts[i]
    const lower = a.toLowerCase()
    const after = parts[i + 1]
    const b = parts[i + 2]
    // Inside a word: "di" + " " + "erent".
    // ("the rst" is "the first", not one word, when the right side makes a
    // word by itself.)
    const rightAlone = SHORT_WORDS.has(lower) && b && bestWord((lig) => `${lig}${b}`)
    // (Never the tail of a contraction: "they’re ne" is "they’re fine".)
    const contraction = i > 1 && /['’]$/.test(parts[i - 1])
    if (after === ' ' && b && /^[a-z]/.test(b) && !(SHORT_WORDS.has(lower) && SHORT_WORDS.has(b)) && !rightAlone && !contraction) {
      const word = bestWord((lig) => join(a, lig, b))
      if (word) { parts[i] = word; parts.splice(i + 1, 2); i -= 2; continue }
    }
    if (FRAGMENT_WORDS.has(lower) || RANK.has(lower)) continue
    // At a word's end: "o" + " the".
    if (after === ' ' && b) {
      const word = bestWord((lig) => join(a, lig, ''))
      if (word) { parts[i] = word; continue }
    }
    // At a word's start: "to " + "nd".
    if (/^[a-z]/.test(a) && a.length >= 2 && (i === 1 ? true : /[\s“"‘'(—–-]$/.test(parts[i - 1]))) {
      const word = bestWord((lig) => `${lig}${a}`)
      if (word) parts[i] = word
    }
  }
  return parts.join('')
}

/** Repair the text between tags of an XHTML fragment. */
export function repairLigaturesInHtml(html) {
  return String(html).replace(/>([^<]+)</g, (match, text) => `>${repairLigatures(text)}<`)
}
