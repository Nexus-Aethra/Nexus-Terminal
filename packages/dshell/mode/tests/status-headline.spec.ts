/**
 * The collapsed status line, asked of the function that composes it.
 *
 * The chip used to keep the machine's figures inside the opened card, so a
 * reader had to open it to learn something the header could have said. This
 * spec states the two rules that decide what the line says — the figures are
 * appended after the activity, and a session with no reading gets no segment at
 * all — by calling the composition rather than by matching its source text: a
 * regex over status-card.ts passed while the separator could be moved anywhere,
 * which made it a check that the code still LOOKED a certain way.
 */
import { describe, expect, it } from 'vitest'
import type { DshellDeviceMetrics } from '../src/device-metrics-protocol.js'
import { resourcesSegment, statusHeadline, type HeadlineCopy } from '../src/client/status-headline.js'
import { en, zh } from '../src/client/locales.js'

/** The dictionary call, stubbed: the wording is the dictionaries' business. */
const copy: HeadlineCopy = (_key, params) => `${params.cpu} / ${params.memory}`

/** One machine's reading, with everything plausible unless a case overrides it. */
const reading = (over: Partial<DshellDeviceMetrics> = {}): DshellDeviceMetrics => ({
  device: { kind: 'local' },
  cpu: { used: 0.03, cores: 8, load1: 0.2 },
  memory: { used: 1_500_000_000, total: 8_000_000_000 },
  at: 0,
  ...over,
})

describe('the collapsed status line', () => {
  it('appends the machine figures to the activity text', () => {
    // 3% of all cores and 19% of 8 GB: the same denominators the expanded
    // panel divides by, so the two surfaces cannot read differently.
    expect(statusHeadline('● 空闲', reading(), copy)).toBe('● 空闲 · 3% / 19%')
  })

  it('says nothing about resources until there is a reading', () => {
    // A session that has not taken its first input has no machine yet: a dash
    // here would announce a measurement that never happened.
    expect(statusHeadline('▚ 终端运行中', undefined, copy)).toBe('▚ 终端运行中')
    expect(resourcesSegment(undefined, copy)).toBeUndefined()
  })

  it('prints the dash for a figure the platform did not measure', () => {
    // A host with no cumulative CPU counter, and a device whose first poll has
    // no delta yet: one figure missing, the other real.
    expect(statusHeadline('● 空闲', reading({ cpu: { used: undefined, cores: 8, load1: 0.4 } }), copy))
      .toBe('● 空闲 · — / 19%')
    expect(statusHeadline('● 空闲', reading({ memory: { used: 0, total: 0 } }), copy))
      .toBe('● 空闲 · 3% / —')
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
