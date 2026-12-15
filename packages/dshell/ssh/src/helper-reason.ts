/**
 * What one helper survey's answer means, as a tag rather than a sentence.
 *
 * The survey is one exec that answers three things at once — the device's home,
 * its Node, and the digest of the helper file this build would deploy — and the
 * card draws a different remedy for each way that answer comes back short.
 * Reading the shape here rather than inside the router keeps the rule where a
 * spec can pose all four answers without a device: the branch that produced
 * them used to collapse "the probe did not read the device" into "there is no
 * Node", which is the one confusion that makes the card WRONG rather than
 * merely terse — it told a reader to install node on a machine whose real
 * problem was a failed exec.
 */
import type { DeviceHelperStatus } from '@nexus-aethra/dshell-std'

/** The reasons a survey can record, as DeviceHelperStatus.reason spells them. */
export type HelperSurveyReason = NonNullable<DeviceHelperStatus['reason']>

/** The three lines a survey's stdout carries, trimmed by this module's callers. */
export interface HelperSurveyAnswer {
  /** The home directory the probe reported; a POSIX device answers an absolute path. */
  readonly home: string
  /** The Node executable it found, or the empty string when there is none. */
  readonly node: string
  /** The digest of the helper file at the deploy path, or the empty string when absent. */
  readonly digest: string
}

/**
 * The reason a survey's answer leaves the helper unusable, or undefined when it
 * is fine as far as the probe can tell.
 *
 * The order is the reading order of the device's own state: a probe that named
 * no usable home read nothing it can be trusted on (so its "no Node" is not a
 * fact about the device), a device with no Node cannot run the helper at all,
 * and a device with Node but no file at the deploy path simply has no helper
 * deployed yet — which is the only one of the three a deploy can fix.
 *
 * @param answer - the three lines the survey read.
 * @returns the recorded reason, or undefined when the helper may be usable.
 */
export function helperReasonOf(answer: HelperSurveyAnswer): HelperSurveyReason | undefined {
  if (!answer.home.trim().startsWith('/')) return 'probeFailed'
  if (answer.node.trim() === '') return 'noNode'
  if (answer.digest.trim() === '') return 'digestMissing'
  return undefined
}

/**
 * The status a failed probe records, given what was known before it.
 *
 * One unread device is not a new fact about it, so a failed probe may not
 * replace a state that was actually read: a device last seen `present` or
 * `mismatch` keeps that state, its digests and its path, and only `message`
 * and `reason` move to this attempt's — the row still says what is known, with
 * the failure beside it. A device with no such reading (never surveyed, or last
 * surveyed as `absent`) is recorded as `absent`, which then means "as far as we
 * know, nothing is deployed"; a previous `absent`'s reason is dropped too,
 * because this attempt established nothing about the cause it named.
 *
 * @param previous - the status already recorded for the device, if any.
 * @param expected - digest of the artifact this build ships.
 * @param message - the host's copy for a probe that read no home directory.
 * @returns the status the failed probe should leave behind.
 */
export function statusAfterProbeFailure(
  previous: DeviceHelperStatus | undefined,
  expected: string,
  message: string,
): DeviceHelperStatus {
  if (previous !== undefined && previous.state !== 'absent') {
    return {
      ...previous,
      ...previous.expected === undefined ? { expected } : {},
      message,
      reason: 'probeFailed',
    }
  }
  return { state: 'absent', expected, message, reason: 'probeFailed' }
}
