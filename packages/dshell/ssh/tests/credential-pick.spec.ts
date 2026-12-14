/**
 * The two credential rules the device form applies, asked directly.
 *
 * They are the parts of the form a reader cannot check by looking: whether the
 * card is allowed to select something on its own, and whether a submission is
 * allowed at all. Rendering the card only shows one moment — the state before
 * any effect has run — so the rules live in a module and the cases are posed
 * here, including the ones the card cannot reach without several clicks (an
 * edit, a vault that gained a second credential).
 */

import { describe, expect, it } from 'vitest'
import { autoPickedCredential, submitRefusal } from '../src/client/credential-pick.js'
import type { CredentialView } from '../src/protocol.js'

/** One vault credential; the fields the rules never read are filled plausibly. */
function credential(id: string, kind: 'key' | 'password' = 'key'): CredentialView {
  return { id, group: 'plain', name: `${id} 的凭据`, kind, hasSecret: true, hasPassphrase: false }
}

/** A form that is creating a device and has not picked anything. */
const CREATING = { deviceId: undefined, credentialId: '' }

/** A form that is editing `build-box` and holds no reference. */
const EDITING = { deviceId: 'build-box', credentialId: '' }

describe('the credential a new device is given without asking', () => {
  it('is the vault\'s only credential, and brings its own login method', () => {
    // The bug this closes: with one credential in the vault the publisher saw
    // chips and no signal, clicked nothing, and the device was created with an
    // empty reference — a device that can only fail to log in.
    expect(autoPickedCredential(CREATING, [credential('deploy', 'password')]))
      .toEqual({ credentialId: 'deploy', auth: 'password' })
    expect(autoPickedCredential(CREATING, [credential('deploy', 'key')]))
      .toEqual({ credentialId: 'deploy', auth: 'key' })
  })

  it('is nothing at all when the vault holds several', () => {
    // Two credentials are a choice, and a silent pick would be a guess about
    // which machine this is. The form says one must be picked instead.
    expect(autoPickedCredential(CREATING, [credential('a'), credential('b')])).toBeUndefined()
  })

  it('is nothing when the vault is empty', () => {
    expect(autoPickedCredential(CREATING, [])).toBeUndefined()
  })

  it('never overrides a pick the reader already made', () => {
    expect(autoPickedCredential({ deviceId: undefined, credentialId: 'b' }, [credential('a')]))
      .toBeUndefined()
  })

  it('never happens on an edit', () => {
    // An edited device may legitimately hold no reference: that is how a device
    // that authenticates with its own inline secret stays reachable.
    expect(autoPickedCredential(EDITING, [credential('a')])).toBeUndefined()
  })
})

describe('what stops the form from being submitted', () => {
  const fields = { host: '10.0.0.2', user: 'root' }

  it('is the missing credential, on a device that does not exist yet', () => {
    expect(submitRefusal({ ...CREATING, ...fields })).toBe('credential')
  })

  it('is nothing once that device has one', () => {
    expect(submitRefusal({ deviceId: undefined, credentialId: 'deploy', ...fields })).toBeUndefined()
  })

  it('is still the host and the user, which every device needs', () => {
    expect(submitRefusal({ deviceId: undefined, credentialId: 'deploy', host: '  ', user: 'root' }))
      .toBe('fields')
    expect(submitRefusal({ deviceId: undefined, credentialId: 'deploy', host: '10.0.0.2', user: '' }))
      .toBe('fields')
    // The fields are reported first: they are the ones the reader can see
    // empty, and a credential complaint about a form with no host would send
    // them looking in the wrong place.
    expect(submitRefusal({ ...CREATING, host: '', user: '' })).toBe('fields')
  })

  it('is never the credential on an edit, which may clear one', () => {
    expect(submitRefusal({ ...EDITING, ...fields })).toBeUndefined()
  })
})
