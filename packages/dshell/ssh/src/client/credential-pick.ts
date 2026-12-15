/**
 * The device form's credential decisions, as functions.
 *
 * Each answers a question the card can only ask while it renders, and all are
 * pure, so a spec can ask them without a DOM and without clicking: the rule
 * that selects the vault's single credential on its own, the rule that steps a
 * reference whose credential left the vault, and the rule that keeps a form
 * with no credential from being submitted.
 *
 * The rules are the whole point, so they are stated once, here:
 *
 *  - A NEW device whose vault holds exactly one credential gets it selected.
 *    The chips are the only way to pick one, and with a credential in the vault
 *    nothing said a pick was still owed — the device was created with an empty
 *    reference and the first sign of it was a failed connection test.
 *  - Nothing else is picked automatically. An edit keeps whatever the device
 *    already points at, and a vault with several credentials is the reader's
 *    choice rather than a coin toss between them.
 *  - A CREATE form whose reference left the vault is put back to "nothing
 *    picked", so the rule above can select whatever is left there; an edit is
 *    never rewritten, because clearing a saved device's reference is the
 *    reader's act.
 *  - A new device with no credential cannot be submitted: the host refuses it
 *    too, and a request that is known to be refused is not worth sending.
 */

import type { CredentialKind, CredentialView, DeviceAuth } from '../protocol.js'

/**
 * What the form currently holds about the credential it would submit.
 *
 * A projection rather than the form itself, so the rules can be asked of a form
 * a reader is halfway through filling in — and so a test can pose a case (an
 * edit, a second credential) that the card's own state machine would take
 * several interactions to reach.
 */
export interface CredentialFormState {
  /** The device being edited; undefined means the form is creating one. */
  readonly deviceId: string | undefined
  /** The reference the form holds; the empty string means none is picked. */
  readonly credentialId: string
}

/**
 * The credential the form may select on its own, if any.
 *
 * The login method travels with it rather than being read off the form: a
 * password credential means password auth, and a pick that left the form's old
 * method behind would submit the pair the host has to correct.
 *
 * @param form - the device id and the reference the form holds.
 * @param credentials - the vault's credentials, in the order the card draws them.
 * @returns the reference and its login method, or undefined to leave the form alone.
 */
export function autoPickedCredential(
  form: CredentialFormState,
  credentials: readonly CredentialView[],
): { readonly credentialId: string; readonly auth: DeviceAuth } | undefined {
  if (form.deviceId !== undefined) return undefined
  if (form.credentialId !== '') return undefined
  const only: CredentialView | undefined = credentials.length === 1 ? credentials[0] : undefined
  if (only === undefined) return undefined
  const auth: CredentialKind = only.kind
  return { credentialId: only.id, auth }
}

/**
 * One step the card's effect should apply to the form's credential reference.
 *
 * A step exists only when the reference, or the explanation behind it, has to
 * change; `undefined` from {@link credentialStep} means the form already agrees
 * with the vault.
 */
export interface CredentialStep {
  /** The reference the form should hold from now on; empty means none. */
  readonly credentialId: string
  /** The login method that travels with a pick; absent when a reference is cleared. */
  readonly auth?: DeviceAuth
  /** Whether the card filled the reference in rather than the reader. */
  readonly autoPicked: boolean
}

/**
 * The credential step a form should take after the vault changed, if any.
 *
 * A pick and a clear are the only two ways the card may touch a reference the
 * reader did not just click, and they are answered in that order: a pick only
 * fills an EMPTY reference, so a create form whose reference left the vault has
 * to be emptied first, and the effect's next pass — on the reference this one
 * wrote — is what selects the vault's only remaining credential. Two passes are
 * deliberate, and the form a pass leaves behind is settled: every later pass
 * answers "nothing to do", which is what keeps the effect from spinning.
 *
 * An edit is never rewritten. A saved device pointing at a credential someone
 * rotated out of the vault keeps that reference and its login method until the
 * reader clears it; changing what a device authenticates with is not something
 * an automatic rule gets to do.
 *
 * @param form - the device id and the reference the form holds.
 * @param credentials - the vault's credentials, in the order the card draws them.
 * @returns the step to apply, or undefined when the form is already settled.
 */
export function credentialStep(
  form: CredentialFormState,
  credentials: readonly CredentialView[],
): CredentialStep | undefined {
  const pick = autoPickedCredential(form, credentials)
  // A pick carries its login method: the credential's kind decides how the
  // device logs in, and the form's older method would submit the pair the host
  // then has to correct.
  if (pick !== undefined) return { ...pick, autoPicked: true }
  // Only a reader may change what a saved device authenticates with.
  if (form.deviceId !== undefined) return undefined
  if (form.credentialId === '') return undefined
  if (credentials.some(credential => credential.id === form.credentialId)) return undefined
  // The reference left the vault while the form was open. Handing back an empty
  // one is what lets the next pass pick whatever is left — the second half of
  // the two-pass rule above.
  return { credentialId: '', autoPicked: false }
}

/**
 * Why the form may not be submitted, in the order its fields are drawn.
 *
 * `fields` covers the two the form has always required (a host and a user);
 * `credential` is the new-device rule above. An EDIT with no reference is
 * allowed on purpose — clearing one is how a device that keeps its own inline
 * secret stays reachable — so that arm is create-only.
 *
 * `credentialMissing` is the other half of "a reference has to be usable": the
 * form can hold an id the vault no longer contains — the automatic pick was made
 * while the vault held exactly one credential and the reader then deleted it, or
 * the device was saved before someone rotated the vault. Submitting that
 * reference stores a device pointing at nothing, which reads as holding a secret
 * and fails at the first connection, so it is refused on an edit too: clearing a
 * reference (the empty string) stays allowed, because that is a deliberate act.
 */
export type SubmitRefusal =
  /** A host or a user is missing. */
  | 'fields'
  /** A new device has no credential to log in with. */
  | 'credential'
  /** The held reference is no longer in the vault. */
  | 'credentialMissing'

/**
 * @param form - the fields the submit button depends on.
 * @param credentials - the vault's credentials, as the form was drawn from them.
 * @returns the refusal, or undefined when the form may be submitted.
 */
export function submitRefusal(
  form: CredentialFormState & {
    readonly host: string
    readonly user: string
  },
  credentials: readonly CredentialView[],
): SubmitRefusal | undefined {
  if (form.host.trim() === '' || form.user.trim() === '') return 'fields'
  if (form.deviceId === undefined && form.credentialId === '') return 'credential'
  if (form.credentialId !== '' && !credentials.some(credential => credential.id === form.credentialId)) {
    return 'credentialMissing'
  }
  return undefined
}
