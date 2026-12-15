/**
 * What a device row says about its helper, and what its tooltip adds.
 *
 * Two composers, both pure: the line a reader scans in a list, and the block
 * they open when the line is not enough. They live beside the card rather than
 * inside it for the same reason `card-styles` does — the card is a component
 * with state, so the only way to ask "what would this say about THAT device" is
 * to render it, and a rendered string cannot be inspected for a tooltip.
 *
 * The no-Node case earns its own sentence. The generic shape — `<label> ·
 * <message>` — buries the one fact that decides what the reader does next: the
 * device still works, but every file operation and command costs its own shell
 * round trip, because the helper IS the Node process this device cannot run.
 * A deployment offered on such a device is a loop that ends where it started,
 * which is what the row's button is disabled for.
 */

import type { DshellSshKey } from './locales.js'
import type { DeviceHelperStatus } from '../protocol.js'

/** Pick the right key per state, since template-literal keys are not typed. */
function helperLabel(
  t: (key: DshellSshKey) => string,
  state: 'absent' | 'present' | 'mismatch',
): string {
  return t(`device.helperState.${state}` as DshellSshKey)
}

/**
 * The helper line the row shows.
 *
 * A successful deployment shows only its label: `已部署到 <path>` restates the
 * label and then spends the line on a path, which is what a reader needs only
 * when something is wrong. Every other state shows its reason, because that is
 * the part that tells the reader what to do next — except a device with no
 * Node, whose reason is not "a deployment is missing" but "a deployment cannot
 * work here", and which therefore gets the sentence written for it.
 *
 * @param t - this card's bound copy.
 * @param status - the recorded deployment status.
 * @returns the one-line summary.
 */
export function helperLine(
  t: (key: DshellSshKey) => string,
  status: DeviceHelperStatus,
): string {
  if (status.reason === 'noNode') return t('device.helperNoNode')
  // A failed probe leaves the last state that was actually read in place (or
  // `absent` when nothing ever was), so the label alone would answer "not
  // deployed" and "state unknown" in one line. Like noNode, this line is
  // decided by the reason.
  if (status.reason === 'probeFailed') return t('device.helperUnknown')
  const label = helperLabel(t, status.state)
  return status.state === 'present' ? label : `${label} · ${status.message}`
}

/**
 * The diagnostic behind one helper status, for the line's tooltip.
 *
 * The check's own result verbatim, then whatever the reader can act on — for a
 * device with no Node or an unread probe that is the remedy, because the row's
 * button refuses the action it used to offer — and then the on-device path and
 * both digests.
 * Composed from the fields rather than reusing `message`, so the visible line
 * can stay short without dropping anything a reader might need.
 *
 * @param t - this card's bound copy, for the remedy line.
 * @param status - the recorded deployment status.
 * @returns one block of text, one fact per line.
 */
export function helperDetail(
  t: (key: DshellSshKey) => string,
  status: DeviceHelperStatus,
): string {
  return [
    status.message,
    ...status.reason === 'noNode' ? [t('device.helperNoNodeHint')] : [],
    ...status.reason === 'probeFailed' ? [t('device.helperUnknownHint')] : [],
    ...status.path === undefined ? [] : [status.path],
    ...status.expected === undefined ? [] : [`expected ${status.expected}`],
    ...status.onDevice === undefined ? [] : [`on device ${status.onDevice}`],
  ].join('\n')
}
