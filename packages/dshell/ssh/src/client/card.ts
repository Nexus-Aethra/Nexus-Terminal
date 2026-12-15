/**
 * The dshell-ssh page in the Plugins panel: the device list and the form that
 * adds one.
 *
 * The card shape is the one dsh's settings surfaces use (header disclosure,
 * collapsed first) and needs no save button for the list itself — every action
 * posts immediately — but the add/edit form is staged, because a half-typed
 * host must not be committed by a stray keystroke.
 */

import {
  createElement, useCallback, useEffect, useState, useSyncExternalStore,
  type CSSProperties, type ChangeEvent, type ReactElement,
} from 'react'
import type { PropsLocale, TranslateNS } from '@deepseek-ai/dsh-client-ui-slots'
import type { DeviceAuth, DeviceView, TrustedHostKey } from '../protocol.js'
import type { SshClientService } from './service.js'
import { credentialStep, submitRefusal } from './credential-pick.js'
import { helperDetail, helperLine } from './helper-copy.js'
import { VaultCard } from './vault-card.js'
import { actionGroupStyle, actionStyle, bodyStyle, cardStyle, Chevron, descStyle, headTextStyle, headerStyle, helperStyle, openCardStyle, rowStyle, rowTitleStyle, titleStyle } from './card-styles.js'
// Type-only: pulls this namespace's key merge (`PropsLocale<'dshellSsh'>`).
import type {} from './locales.js'

const formStyle: CSSProperties = { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }
const fieldStyle: CSSProperties = {
  width: '100%', boxSizing: 'border-box', background: 'var(--dsw-alias-bg-module-platform)',
  border: '0.5px solid var(--dsw-alias-border-l4)', borderRadius: 8, color: 'inherit',
  padding: '7px 9px', fontSize: 13, outline: 'none',
}
const noteStyle: CSSProperties = { fontSize: 12, opacity: 0.65, gridColumn: '1 / -1' }
/** A requirement still unmet, and the note that explains an automatic pick. */
const hintStyle: CSSProperties = { fontSize: 12, opacity: 0.65 }
/** The pick restated in words, one step louder than a hint: it is the state. */
const echoStyle: CSSProperties = { fontSize: 12, opacity: 0.9 }
/** The test result: two lines (what answered, then the host key) worth keeping apart. */
const resultStyle: CSSProperties = {
  ...noteStyle, whiteSpace: 'pre-wrap', overflowWrap: 'break-word',
}
const errorStyle: CSSProperties = { fontSize: 12, color: '#f87171', gridColumn: '1 / -1' }
const primaryStyle: CSSProperties = {
  border: 'none', background: 'var(--dsw-alias-button-primary-fill, #4f6bed)',
  color: 'var(--dsw-alias-label-primary-foreground, #fff)',
  cursor: 'pointer', borderRadius: 8, padding: '7px 14px', fontSize: 13, gridColumn: '2 / -1', justifySelf: 'end',
}

/** The credential chips, wrapping: the vault is a library, not a short list. */
const chipRowStyle: CSSProperties = {
  display: 'flex', flexWrap: 'wrap', gap: 6, gridColumn: '1 / -1',
}
/** One credential in the picker: the name, its kind, and the pick made visible. */
const credentialChipStyle = (selected: boolean): CSSProperties => ({
  border: `0.5px solid ${selected ? 'var(--dsw-alias-brand-primary)' : 'var(--dsw-alias-border-l4)'}`,
  background: selected ? 'var(--dsw-alias-bg-layer-2)' : 'transparent',
  color: 'inherit', cursor: 'pointer', borderRadius: 8, padding: '4px 10px',
  fontSize: 12, whiteSpace: 'nowrap',
})

/** The trust row under a device: label, fingerprint, and the two actions. */
const trustStyle: CSSProperties = {
  flexBasis: '100%', minWidth: 0, display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8,
  fontSize: 12, opacity: 0.85,
}
const trustLabelStyle: CSSProperties = { opacity: 0.6 }
const trustValueStyle: CSSProperties = {
  fontFamily: 'monospace', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
  maxWidth: 260,
}
const trustBadgeStyle: CSSProperties = {
  border: '0.5px solid var(--dsw-alias-border-l4)', borderRadius: 999, padding: '1px 7px', opacity: 0.7,
}
const confirmStyle: CSSProperties = {
  flexBasis: '100%', display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8,
  border: '1px solid #f87171', borderRadius: 8, padding: '8px 10px', opacity: 1,
}
const dangerActionStyle: CSSProperties = {
  border: '1px solid #f87171', background: 'transparent', color: '#f87171', cursor: 'pointer',
  borderRadius: 8, padding: '3px 10px', fontSize: 12, whiteSpace: 'nowrap', flexShrink: 0,
}

/** Disclosure chevron, drawn to match the sibling cards without importing dsh icons. */

/**
 * The blank form's state.
 *
 * The device itself holds no secret: `credentialId` points into the vault, and
 * the login method follows whichever credential is picked. A device with no
 * credential at all has NO identity to offer — the transport never reaches for
 * an ambient one — so it can only fail to log in.
 */
const BLANK = {
  id: undefined as string | undefined,
  name: '', host: '', port: '22', user: '', remoteRoot: '',
  auth: 'key' as DeviceAuth,
  credentialId: '' as string,
  /** Whether {@link credentialId} was filled in by the card rather than clicked. */
  autoPicked: false,
}

/** Field label above the credential picker. */
const labelStyle: CSSProperties = { fontSize: 12, opacity: 0.7, gridColumn: '1 / -1' }

/**
 * The card's composed props: the device service this package injects into the
 * slot, plus the framework-synthesized `t` seat for the declared namespace.
 */
export type DshellSshCardProps = { ssh: SshClientService } & PropsLocale<'dshellSsh'>

/** The card's props as the Plugins panel hands them over, including its view. */
export type DshellSshConfigProps = DshellSshCardProps & {
  /** `summary` is the one-liner the panel falls back to; `page` is the card. */
  readonly view?: 'summary' | 'page' | undefined
}

/**
 * The `dshell-ssh` row's configuration page.
 *
 * The panel renders one entry per row it was handed a page for, and asks it
 * twice: once as the row's one-liner (`summary`, used when the package itself
 * carries no description) and once as the page itself. There is no form to
 * stage here — the device registry writes through its own route — so the page
 * is simply the card, which draws its own chrome.
 *
 * @param props - the device service, the locale seat, and which view to draw.
 * @returns the summary line, or the card.
 */
export function DshellSshConfigPage({ view, ...card }: DshellSshConfigProps): ReactElement {
  if (view === 'summary') return createElement('span', null, card.t('row.summary'))
  // Two cards, stacked, each with its own chrome: the device registry and the
  // credential library it draws from. They are one page because a device row
  // that names a credential is unreadable without knowing what is in it.
  return createElement('ul', {
    style: { listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 10 },
  },
    createElement(DshellSshCard, card),
    createElement(VaultCard, card),
  )
}

export function DshellSshCard(props: DshellSshCardProps): ReactElement {
  const { ssh, t } = props
  const [open, setOpen] = useState(false)
  const [form, setForm] = useState(BLANK)
  // The refusal the form makes on its own, before a request exists. Held beside
  // the service's `error` rather than instead of it: that one is the host's
  // answer to something that was sent, and this one is why nothing was.
  const [formError, setFormError] = useState<string | undefined>(undefined)
  const snapshot = useSyncExternalStore(ssh.subscribe, ssh.getSnapshot)
  // The registry card is about credentials and edits — exactly what a
  // provider's built-in device is not (its rows are derived, its actions are
  // refusals here), so built-ins stay out of the list; each provider surfaces
  // its own card beside this one in the 管理台.
  const devices = snapshot.devices.filter(device => device.builtin !== true)
  // The group that is actually holding a device's credential, read from the
  // current state: a refusal is a moment, and the group stays locked after any
  // other call has answered.
  const lockedGroup = snapshot.devices
    .map(device => ssh.lockedGroupForDevice(device.id))
    .find(group => group !== undefined)
  // A form that holds no usable reference is brought back in line with the
  // vault, in two steps that are deliberately separate. A create form with an
  // empty reference picks the vault's only credential — before this, a
  // credential in the vault only removed the "the vault is empty" hint: nothing
  // said a pick was still owed, the device was saved with an empty reference,
  // and the first sign of it was a connection test failing on "no
  // authentication methods". A create form whose pick was deleted is emptied
  // instead, and the effect's next run — keyed on the reference it just wrote —
  // is what picks the one credential left behind. Handing a settled form back
  // unchanged is what keeps the effect from looping: a picked or emptied form
  // makes the rule answer "nothing to do".
  useEffect(() => {
    setForm(current => {
      const step = credentialStep(
        { deviceId: current.id, credentialId: current.credentialId },
        snapshot.credentials,
      )
      if (step === undefined) return current
      return { ...current, credentialId: step.credentialId, auth: step.auth ?? current.auth, autoPicked: step.autoPicked }
    })
  }, [snapshot.credentials, form.id, form.credentialId])
  // What the form would submit, asked of the same rule the button's disabled
  // state uses, so a click and the button can never disagree.
  const isNew = form.id === undefined
  const picked = snapshot.credentials.find(credential => credential.id === form.credentialId)
  // A reference the vault no longer holds. On a create form it exists only in
  // the frame before the effect above empties it; on an edit it stays until the
  // reader clears it, because an edit is never rewritten behind their back. So
  // the clear control below is drawn for both forms.
  const stale = form.credentialId !== '' && picked === undefined
  // The pick's login method: the credential's own while the vault still holds
  // it, and the device's stored method otherwise — a credential deleted out of
  // band leaves its reference behind, and the echo below still has to name one.
  const kindName = picked?.kind ?? (form.auth === 'password' ? 'password' : 'key')
  const refusal = submitRefusal({
    deviceId: form.id, credentialId: form.credentialId, host: form.host, user: form.user,
  }, snapshot.credentials)
  // A disabled button does not explain itself, and a stale reference is the one
  // refusal the reader cannot see in the chip row — it has left the vault and
  // is no longer drawn there. The sentence therefore has to be on the page,
  // beside the button it explains.
  const refusalNote = refusal === 'credentialMissing' ? t('form.credentialMissingError') : undefined
  // `formError` is the submission the reader just made; `snapshot.error` is the
  // host's answer to its latest action (a test, a deploy), which is newer than
  // a standing note; `refusalNote` is a state rather than an event, so it comes
  // last — it explains the disabled button, and the credential block already
  // shows the "clear" control it points at.
  const errorLine = formError ?? snapshot.error ?? refusalNote
  const edit = (field: 'name' | 'host' | 'port' | 'user' | 'remoteRoot', value: string): void => {
    setForm(current => ({ ...current, [field]: value }))
    // Touching the form is the reader answering the refusal; it retires with
    // the first keystroke rather than waiting for a successful save.
    setFormError(undefined)
  }
  const pickCredential = (id: string): void => {
    // A click is the reader choosing, so the note that explains the automatic
    // pick retires with it.
    setForm(current => ({ ...current, credentialId: id, autoPicked: false }))
    setFormError(undefined)
  }
  const submit = (): void => {
    // Asked again rather than trusting the button's disabled state: a disabled
    // control is a hint, and a submission that reaches this function through
    // any other path must not put a request on the wire that the host is going
    // to refuse anyway.
    const blocked = submitRefusal({
      deviceId: form.id, credentialId: form.credentialId, host: form.host, user: form.user,
    }, snapshot.credentials)
    if (blocked === 'credential') {
      setFormError(t('form.credentialRequiredError'))
      return
    }
    if (blocked === 'credentialMissing') {
      // The reference the form holds is stale: it was picked while the vault
      // held that credential and the row is gone. Sending it would store a
      // device that reads as holding a secret and fails on first connection.
      setFormError(t('form.credentialMissingError'))
      return
    }
    if (blocked !== undefined) return
    setFormError(undefined)
    // The login method is the credential's, not the form's: a key credential
    // authenticates by key, a password credential by password. `picked` is
    // absent only on an edit whose credential the vault no longer holds, and
    // such a device keeps the method it was saved with.
    void ssh.save({
      ...form.id === undefined ? {} : { id: form.id },
      name: form.name,
      host: form.host,
      port: Number(form.port) > 0 ? Number(form.port) : 22,
      user: form.user,
      remoteRoot: form.remoteRoot,
      auth: picked?.kind ?? form.auth,
      // Still sent when empty on an edit: that is how a device goes back to
      // authenticating with its own inline secret. A create cannot be empty —
      // the refusal above is only the near half of that rule; the store holds
      // the far half.
      credentialId: form.credentialId,
    })
    setForm(BLANK)
  }
  const loadIntoForm = (device: DeviceView): void => {
    setForm({
      id: device.id,
      name: device.name,
      host: device.host,
      port: String(device.port),
      user: device.user,
      remoteRoot: device.remoteRoot,
      auth: device.auth,
      credentialId: device.credentialId ?? '',
      autoPicked: false,
    })
    setFormError(undefined)
  }

  return createElement('li', {
    style: open ? { ...cardStyle, ...openCardStyle } : cardStyle,
    'data-dshell-card': 'ssh',
  },
    createElement('button', {
      type: 'button', style: headerStyle, 'aria-expanded': open,
      onClick: () => { setOpen(value => !value) },
    },
      createElement('span', { style: headTextStyle },
        createElement('span', {
          style: titleStyle,
        }, t('card.title')),
        createElement('span', { style: descStyle },
          devices.length === 0
            ? t('card.empty')
            : t('card.summary', {
              count: devices.length,
              names: devices.map(d => d.name).join(t('card.nameSeparator')),
            })),
      ),
      createElement(Chevron, { open }),
    ),
    open
      ? createElement('div', { style: bodyStyle },
        ...devices.map(device => createElement('div', { key: device.id, style: rowStyle },
          createElement('span', { style: rowTitleStyle },
            `${device.name} · ${device.user}@${device.host}:${String(device.port)}`
            + ` · ${t('device.login', {
              method: device.auth === 'password' ? t('auth.password') : t('auth.key'),
            })}${device.hasSecret ? '' : t('device.noSecret')}`),
          // The actions travel as one unit. Flex breaks lines before it
          // shrinks anything, so four loose buttons let a long device name
          // push the last one onto its own line; grouped and unshrinkable,
          // they always stay together and the title does the yielding.
          createElement('div', { style: actionGroupStyle },
            createElement('button', {
              type: 'button', style: actionStyle, title: t('device.testTooltip'),
              // The refusal is published on the snapshot, which this card
              // renders; catching it here keeps a deliberate refusal from also
              // looking like an unhandled failure in the console.
              onClick: () => { void ssh.test(device.id).catch(() => {}) },
            }, t('device.test')),
            createElement('button', {
              type: 'button', style: actionStyle,
              // A device with no Node has nowhere for a helper to run, so a
              // deployment ends exactly where it started — and a probe that
              // never read the home would deploy to a guessed path. Neither
              // action is offered, and the tooltip says what would happen
              // rather than leaving a dead button unexplained.
              disabled: device.helper?.reason === 'noNode' || device.helper?.reason === 'probeFailed',
              title: device.helper?.reason === 'noNode'
                ? t('device.installDisabledNoNode')
                : device.helper?.reason === 'probeFailed'
                  ? t('device.installDisabledProbe')
                  : t('device.installTooltip'),
              onClick: () => { void ssh.install(device.id).catch(() => {}) },
            }, t('device.install')),
            createElement('button', {
              type: 'button', style: actionStyle, title: t('device.edit'),
              onClick: () => { loadIntoForm(device) },
            }, t('device.edit')),
            createElement('button', {
              type: 'button', style: actionStyle, title: t('device.remove'),
              onClick: () => { void ssh.remove(device.id) },
            }, t('device.remove')),
          ),
          device.helper !== undefined
            ? createElement('div', {
              style: helperStyle,
              // The tooltip carries the whole result — the on-device path and
              // both digests. It is diagnostic, so it belongs where a reader
              // goes looking for it rather than on the row.
              title: helperDetail(t, device.helper),
            }, helperLine(t, device.helper))
            : null,
          createElement(HostTrustLine, { device, ssh, t }),
        )),
        createElement('div', { style: formStyle },
          createElement('input', {
            style: fieldStyle, placeholder: t('form.namePlaceholder'),
            value: form.name,
            onChange: (event: ChangeEvent<HTMLInputElement>) => { edit('name', event.target.value) },
          }),
          createElement('input', {
            style: fieldStyle, placeholder: t('form.hostPlaceholder'),
            value: form.host,
            onChange: (event: ChangeEvent<HTMLInputElement>) => { edit('host', event.target.value) },
          }),
          createElement('input', {
            style: fieldStyle, placeholder: t('form.portPlaceholder'),
            value: form.port,
            onChange: (event: ChangeEvent<HTMLInputElement>) => { edit('port', event.target.value) },
          }),
          createElement('input', {
            style: fieldStyle, placeholder: t('form.userPlaceholder'),
            value: form.user,
            onChange: (event: ChangeEvent<HTMLInputElement>) => { edit('user', event.target.value) },
          }),
          createElement('input', {
            style: fieldStyle, placeholder: t('form.remoteRootPlaceholder'),
            value: form.remoteRoot,
            onChange: (event: ChangeEvent<HTMLInputElement>) => { edit('remoteRoot', event.target.value) },
          }),
          // The credential is the whole login story: the device stores a
          // reference, never a copy, and the method follows the credential's
          // kind. Credentials are made in the vault below — this form only
          // points at one.
          createElement('div', { style: { display: 'flex', flexDirection: 'column', gap: 6, gridColumn: '1 / -1' } },
            createElement('span', { style: labelStyle }, t('form.credentialLabel')),
            // A new device with no pick is not a device that can be saved: it
            // has no identity to offer. The chips alone never said so — with a
            // credential in the vault the old hint disappeared and nothing took
            // its place — so the requirement speaks whenever it is unmet, which
            // is also what tells a reader with two credentials that the choice
            // is theirs.
            isNew && form.credentialId === ''
              ? createElement('span', { style: hintStyle }, t('form.credentialRequired'))
              : null,
            snapshot.credentials.length === 0 && !stale
              ? null
              : createElement('div', { style: chipRowStyle },
                  ...snapshot.credentials.map(credential => createElement('button', {
                    key: credential.id,
                    type: 'button',
                    style: credentialChipStyle(credential.id === form.credentialId),
                    onClick: () => { pickCredential(credential.id) },
                  }, `${credential.name} · ${credential.kind === 'key' ? t('auth.key') : t('auth.password')}`)),
                  // Clearing only makes sense where it sticks: on an edit it
                  // sends the device back to its own inline secret, and on a
                  // create form it is offered only for a reference the vault
                  // has already lost — otherwise the effect above would pick
                  // the vault's only credential straight back and the button
                  // would look broken.
                  form.credentialId !== '' && (!isNew || stale)
                    ? createElement('button', {
                        type: 'button', style: actionStyle, onClick: () => { pickCredential('') },
                      }, t('form.clearCredential'))
                    : null,
                ),
            // What the pick MEANS, in words: the chips show which one is
            // selected, and this says that the login method follows it. It is
            // also how an automatic pick is visible instead of silent.
            form.credentialId !== ''
              ? createElement('span', { style: echoStyle }, t('form.credentialPicked', {
                name: picked?.name ?? form.credentialId,
                kind: kindName === 'key' ? t('auth.key') : t('auth.password'),
              }))
              : null,
            // The sentence says the vault holds only this one, and a second
            // credential makes it false; the reader never touched the form
            // (`autoPicked` is still true), so only this condition can take it
            // back.
            form.autoPicked && !stale && snapshot.credentials.length === 1
              ? createElement('span', { style: hintStyle }, t('form.credentialAutoPicked'))
              : null,
          ),
          // The one line the reader gets, newest first, in the order above.
          errorLine !== undefined
            ? createElement('div', { style: errorStyle }, errorLine)
            : null,
          // A locked group is the one refusal this page can act on: the vault
          // below holds the key. The button re-opens that group's unlock box,
          // because the reader may have scrolled past it — or dismissed the
          // panel — since the refusal arrived.
          // The group is read from the CURRENT state, not from the last
          // refusal: a refusal is a moment, and the group stays locked after
          // any other call has answered. A button that appears only while a
          // refusal is the newest thing on the wire disappears the moment the
          // reader touches the vault — which is where they are going.
          lockedGroup !== undefined
            ? createElement('button', {
              type: 'button', style: actionStyle,
              onClick: () => { ssh.requestUnlock(lockedGroup) },
            }, t('card.goUnlock', { name: lockedGroup.name }))
            : null,
          snapshot.testResult !== undefined ? createElement('div', { style: resultStyle }, snapshot.testResult) : null,
          createElement('button', {
            type: 'button',
            style: primaryStyle,
            // Both halves of the rule, from the one function that states them:
            // the fields every device needs, and the credential a new device
            // cannot be created without.
            disabled: refusal !== undefined,
            onClick: submit,
          }, isNew ? t('form.submitAdd') : t('form.submitSave')),
        ),
      )
      : null,
  )
}

/**
 * What this plugin trusts for one device, and the way to change that.
 *
 * Its whole point is to be readable BEFORE anything goes wrong. A reader who
 * needs to compare a fingerprint is, by definition, in the middle of something
 * having gone wrong — so a fingerprint that is only shown when a connection
 * fails is a fingerprint nobody has written down.
 *
 * The revoke is two steps because it is irreversible in the one direction that
 * matters: once the record is gone, the next connection trusts whatever answers,
 * with no second look. The confirmation therefore states the consequence rather
 * than asking "are you sure".
 */
function HostTrustLine(props: {
  device: DeviceView
  ssh: SshClientService
  t: TranslateNS<'dshellSsh'>
}): ReactElement {
  const { device, ssh, t } = props
  const [keys, setKeys] = useState<readonly TrustedHostKey[] | undefined>(undefined)
  const [confirming, setConfirming] = useState(false)
  const load = useCallback((): void => {
    void ssh.hostKeys(device.id).then(setKeys)
  }, [device.id, ssh])
  // Asked for on mount rather than on the button: this line is the record of
  // what is trusted, and a row that showed nothing until it was clicked would
  // not be a record.
  useEffect(() => { load() }, [load])
  // A different device is a different trust decision; the panel must not survive it.
  useEffect(() => { setConfirming(false) }, [device.id])

  return createElement('div', { style: trustStyle },
    createElement('span', { style: trustLabelStyle }, t('device.trustLabel')),
    keys === undefined || keys.length === 0
      ? createElement('span', { style: trustValueStyle }, t('device.trustNone'))
      : createElement('span', { style: trustValueStyle, title: keys.map(k => k.fingerprint).join('\n') },
        // One entry is the normal case; several key types on one host would
        // otherwise wrap the row, and the full set stays in the tooltip.
        `${keys[0]?.keyType ?? ''} ${shortFingerprint(keys[0]?.fingerprint)}`),
    // The passphrase badge follows the CREDENTIAL when there is one: a device
    // that logs in through the vault keeps its passphrase in the credential, not
    // beside its own key — and the two views of the same fact must not disagree.
    (device.hasPassphrase === true
      || (device.credentialId !== undefined
        && ssh.getSnapshot().credentials.find(row => row.id === device.credentialId)?.hasPassphrase === true))
      ? createElement('span', { style: trustBadgeStyle }, t('device.passphrase')) : null,
    createElement('button', {
      type: 'button',
      style: actionStyle,
      disabled: keys === undefined || keys.length === 0,
      onClick: load,
    }, t('device.trustRefresh')),
    createElement('button', {
      type: 'button',
      style: actionStyle,
      disabled: keys === undefined || keys.length === 0,
      onClick: () => { setConfirming(true) },
    }, t('device.trustRevoke')),
    confirming
      ? createElement('span', { style: confirmStyle },
        createElement('span', { style: { flex: '1 1 180px', minWidth: 0 } }, t('device.trustRevokeConfirm')),
        createElement('button', {
          type: 'button',
          style: dangerActionStyle,
          onClick: () => {
            setConfirming(false)
            // Revoke, then re-read: the reply is the state the card renders, so
            // it must be the state the file is in after the change, not a guess.
            void ssh.revokeHostKey(device.id).then(setKeys)
          },
        }, t('device.trustRevokeNow')),
        createElement('button', {
          type: 'button',
          style: actionStyle,
          onClick: () => { setConfirming(false) },
        }, t('device.trustRevokeCancel')),
      )
      : null,
  )
}

/** The tail of a `SHA256:…` fingerprint, which is where its entropy is. */
function shortFingerprint(fingerprint: string | undefined): string {
  if (fingerprint === undefined) return ''
  return fingerprint.length <= 20 ? fingerprint : `…${fingerprint.slice(-19)}`
}

