/**
 * The device form's effect is keyed on state that a pure spec cannot see.
 *
 * `credentialStep` has a spec of its own, but that spec calls the rule directly:
 * it stays green if the effect stops being keyed on the vault, so the form
 * keeps a credential the vault has lost — or never picks the only one — with
 * every unit test passing. React's dependency array is the part no unit test
 * here can reach, and this package has no DOM renderer. So the contract is read
 * off the source, the same way the sibling packages pin the contracts that live
 * in code rather than in a return value.
 */

import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const source = readFileSync(new URL('../src/client/card.ts', import.meta.url), 'utf8')

describe('the device form effect', () => {
  it('is keyed on the vault and on the form it rewrites', () => {
    // The effect that hands the form to `credentialStep`; its dependency array
    // is what decides when the rule is asked again.
    const effect = /useEffect\(\(\) => \{[\s\S]*?\n  \}, (\[[^\]]*\])\)/u.exec(source)
    expect(effect, 'the form effect and its dependency array must still be findable').not.toBeNull()
    const deps = effect?.[1] ?? ''
    // Every credential change must re-run the rule, or a pick the vault no
    // longer holds stays in the form.
    expect(deps).toContain('snapshot.credentials')
    // A different form is a different question: switching rows must re-ask.
    expect(deps).toContain('form.id')
    // The effect writes the reference, so it must see the reference it wrote;
    // that is also what makes the empty-then-pick chain run its second step.
    expect(deps).toContain('form.credentialId')
  })

  it('applies the step the pure rule returns', () => {
    // The effect must ask `credentialStep` rather than spell the conditions
    // again: one rule, one spec, and no second copy to drift.
    expect(source).toContain('credentialStep(')
  })
})
