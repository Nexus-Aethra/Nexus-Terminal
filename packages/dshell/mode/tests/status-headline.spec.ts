/**
 * The status chip's collapsed line.
 *
 * The chip used to keep the machine's figures inside the opened card, so a
 * reader had to open it to learn something the header could have said. The
 * claim here is about where those figures are COMPOSED, which a rendered string
 * cannot show without a whole client (the metrics seat is a module singleton),
 * so the composition is checked where it is written, next to the pure rules it
 * uses.
 */
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { en, zh } from '../src/client/locales.js'

const chip = readFileSync(fileURLToPath(new URL('../src/client/status-card.ts', import.meta.url)), 'utf8')

describe('the collapsed status line', () => {
  it('appends the machine figures to the activity text', () => {
    expect(chip).toMatch(/const activityLine =/u)
    expect(chip).toMatch(/const headline = resources === undefined \? activityLine :/u)
  })

  it('says nothing about resources until there is a reading', () => {
    expect(chip).toMatch(/const resources = reading === undefined\s*\? undefined/u)
  })

  it('keeps the expanded panel drawing the same values', () => {
    expect(chip).toMatch(/'data-dshell-meters'/u)
    expect(chip).toMatch(/memoryPercent\(reading\.memory\)/u)
  })

  it('has one dictionary entry for the segment, in both languages', () => {
    for (const dict of [zh, en]) {
      const line = dict['status.headline.resources']
      expect(line).toContain('{cpu}')
      expect(line).toContain('{memory}')
    }
    expect(zh['status.headline.resources']).toContain('内存')
  })
})
