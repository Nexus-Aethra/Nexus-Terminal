/**
 * The default View preference dshell writes, and — more importantly — the case
 * it refuses to write.
 *
 * Activating a View is memory-only in dsh, so a surface that steers a Session
 * onto its own View records a preference in the SAME key dsh keeps the reader's
 * draft in. Two things went wrong when that write existed in a simpler form:
 * it stored the conversation TARGET id (`terminal`), which `resolveActiveView`
 * can never match against registered View ids, and it overwrote whatever View
 * the reader had picked. The cases below are those two rules, plus the document
 * shape that makes the write safe at all.
 */

import { describe, expect, it } from 'vitest'
import { defaultViewPreference } from '../src/view-preference.js'

/** The text dsh would have written for a document. */
const stored = (document: unknown): string => JSON.stringify(document)

/** The registered View id dshell-mode's terminal tab uses. */
const TERMINAL_TAB = 'chat'

describe('defaultViewPreference', () => {
  it('records the terminal tab when the document has no preference', () => {
    // The id is the REGISTERED tab id. The target id this layer used to write
    // matched no tab, so dsh fell back and the write was cosmetic.
    expect(JSON.parse(defaultViewPreference(stored({ draft: '', view: null, viewRequest: null }), TERMINAL_TAB) ?? 'null'))
      .toEqual({ draft: '', view: TERMINAL_TAB, viewRequest: null })
  })

  it('keeps the draft stored beside the preference', () => {
    // The reader's unsent text lives under the same key; a write that dropped
    // it would be indistinguishable from the reader clearing it.
    const text = defaultViewPreference(stored({ draft: 'half a question' }), TERMINAL_TAB)
    expect(JSON.parse(text ?? 'null')).toEqual({ draft: 'half a question', view: TERMINAL_TAB })
  })

  it('leaves a View the reader picked exactly where it is', () => {
    // The refusal is the point: steering an opted-in Session sets a default,
    // and a reader who opened the trajectory tab must not find it replaced on
    // the next load by a surface that only meant to land on the terminal.
    expect(defaultViewPreference(stored({ draft: '', view: 'trajectory' }), TERMINAL_TAB)).toBeUndefined()
  })

  it('writes nothing when the document already names the terminal tab', () => {
    // Every page load steers again; a second identical write would churn the
    // key for no change.
    expect(defaultViewPreference(stored({ draft: 'x', view: TERMINAL_TAB }), TERMINAL_TAB)).toBeUndefined()
  })

  it('treats an absent or unusable document as no document', () => {
    for (const absent of [null, undefined, '']) {
      expect(JSON.parse(defaultViewPreference(absent, TERMINAL_TAB) ?? 'null')).toEqual({ view: TERMINAL_TAB })
    }
    for (const unusable of ['not json', JSON.stringify([TERMINAL_TAB]), JSON.stringify(TERMINAL_TAB), 'null']) {
      expect(JSON.parse(defaultViewPreference(unusable, TERMINAL_TAB) ?? 'null')).toEqual({ view: TERMINAL_TAB })
    }
  })

  it('carries members this layer has never heard of', () => {
    // A later dsh version adding a member must not lose it to our next write.
    const text = defaultViewPreference(stored({ draft: 'd', scroll: { at: 12 } }), TERMINAL_TAB)
    expect(JSON.parse(text ?? 'null')).toEqual({ draft: 'd', scroll: { at: 12 }, view: TERMINAL_TAB })
  })

  it('appends the preference without moving what is already there', () => {
    const text = defaultViewPreference(stored({ draft: '', viewRequest: null }), TERMINAL_TAB)
    expect(text).toBe('{"draft":"","viewRequest":null,"view":"chat"}')
  })
})
