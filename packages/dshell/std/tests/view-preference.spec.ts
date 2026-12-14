/**
 * The document dsh keeps for one Session, written back with one member changed.
 *
 * The rule exists because activating a View is memory-only: dsh changes what
 * the page shows and stores nothing, so a surface that steers a Session onto
 * its own View has to write the preference down — into the SAME key dsh keeps
 * the reader's draft in. That is the whole risk this function removes, so the
 * cases here are about the document shape: what survives, what wins, and what a
 * key that is not a document at all means.
 */

import { describe, expect, it } from 'vitest'
import { mergeViewPreference } from '../src/view-preference.js'

/** The text dsh would have written for a document. */
const stored = (document: unknown): string => JSON.stringify(document)

describe('mergeViewPreference', () => {
  it('keeps the draft stored beside the preference', () => {
    // The reader's unsent text lives under the same key; a write that dropped
    // it would be indistinguishable from the reader clearing it.
    const text = mergeViewPreference(stored({ draft: 'half a question', view: null, viewRequest: null }), 'terminal')
    expect(JSON.parse(text)).toEqual({ draft: 'half a question', view: 'terminal', viewRequest: null })
  })

  it('moves an existing preference and keeps the document order', () => {
    const text = mergeViewPreference(stored({ draft: '', view: 'chat' }), 'terminal')
    // In-place overwrite rather than an append: one field changes, nothing moves.
    expect(text).toBe('{"draft":"","view":"terminal"}')
  })

  it('rewrites the same choice byte-identically', () => {
    // Every page load steers again, so a second write must not churn the key.
    const once = mergeViewPreference(stored({ draft: 'x' }), 'terminal')
    expect(mergeViewPreference(once, 'terminal')).toBe(once)
  })

  it('treats an absent key as no document', () => {
    // A Session dsh has not written yet: the preference is all there is.
    expect(JSON.parse(mergeViewPreference(null, 'terminal'))).toEqual({ view: 'terminal' })
    expect(JSON.parse(mergeViewPreference(undefined, 'terminal'))).toEqual({ view: 'terminal' })
    expect(JSON.parse(mergeViewPreference('', 'terminal'))).toEqual({ view: 'terminal' })
  })

  it('refuses to preserve anything that is not a document', () => {
    // Hand-edited, truncated, or left by a different writer: there is nothing
    // in there whose loss would be a surprise.
    expect(JSON.parse(mergeViewPreference('not json', 'terminal'))).toEqual({ view: 'terminal' })
    expect(JSON.parse(mergeViewPreference(stored(['terminal']), 'terminal'))).toEqual({ view: 'terminal' })
    expect(JSON.parse(mergeViewPreference(stored('terminal'), 'terminal'))).toEqual({ view: 'terminal' })
    expect(JSON.parse(mergeViewPreference('null', 'terminal'))).toEqual({ view: 'terminal' })
  })

  it('carries members this layer has never heard of', () => {
    // A later dsh version adding a member must not lose it to our next write.
    const text = mergeViewPreference(stored({ draft: 'd', scroll: { at: 12 } }), 'terminal')
    expect(JSON.parse(text)).toEqual({ draft: 'd', scroll: { at: 12 }, view: 'terminal' })
  })
})
