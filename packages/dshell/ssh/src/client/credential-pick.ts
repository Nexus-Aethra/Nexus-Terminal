/**
 * The device form's two credential decisions, as functions.
 *
 * Both answer a question the card can only ask while it renders, and both are
 * pure, so a spec can ask them without a DOM and without clicking: the rule
 * that selects the vault's single credential on its own, and the rule that
 * keeps a form with no credential from being submitted.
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
 * Why the form may not be submitted, in the order its fields are drawn.
 *
 * `fields` covers the two the form has always required (a host and a user);
 * `credential` is the new-device rule above. An EDIT with no reference is
 * allowed on purpose — clearing one is how a device that keeps its own inline
 * secret stays reachable — so the credential arm is create-only.
 */
export type SubmitRefusal =
  /** A host or a user is missing. */
  | 'fields'
  /** A new device has no credential to log in with. */
  | 'credential'

/**
 * @param form - the fields the submit button depends on.
 * @returns the refusal, or undefined when the form may be submitted.
 */
export function submitRefusal(form: CredentialFormState & {
  readonly host: string
  readonly user: string
}): SubmitRefusal | undefined {
  if (form.host.trim() === '' || form.user.trim() === '') return 'fields'
  if (form.deviceId === undefined && form.credentialId === '') return 'credential'
  return undefined
}
