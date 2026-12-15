/**
 * The chip's collapsed line: the newest activity, then the machine's figures.
 *
 * The figures used to live only inside the opened card, so a reader had to open
 * it to learn something the header could have said. The composition lives here
 * rather than in the component because a rendered string cannot be inspected
 * without a whole client (the metrics seat is a module singleton): a spec can
 * say what a reading produces, and what the ABSENCE of one produces, only where
 * the composition is a function.
 *
 * Two rules the component relied on, now owned here:
 *
 *  - No reading, no segment. A session that has not taken its first input has no
 *    machine yet, and a device that could not be read has no figure to report —
 *    a dash there would announce a measurement that never happened. A reading
 *    that merely lacks ONE of the two figures (this host has no CPU counter, a
 *    device's first poll has no delta) does print the dash, which is the honest
 *    answer and what the expanded panel shows.
 *  - One reading, one poll: the segment is built from the SAME reading the
 *    expanded panel draws, so the two surfaces cannot disagree about a machine.
 */

import type { DshellDeviceMetrics } from '../device-metrics-protocol.js'
import { cpuPercent, memoryPercent } from './device-metrics.js'

/**
 * The one dictionary call this module needs.
 *
 * Narrow on purpose: the segment is the only thing it interpolates, and a wider
 * type would let a future edit reach for copy this module has no business
 * printing.
 */
export type HeadlineCopy = (
  key: 'status.headline.resources',
  params: { readonly cpu: string; readonly memory: string },
) => string

/**
 * The machine segment, or undefined when there is no reading to report.
 * @param reading - the session's latest metrics; undefined before the first poll.
 * @param t - this surface's bound copy.
 * @returns the interpolated segment, without the separator that joins it.
 */
export function resourcesSegment(
  reading: DshellDeviceMetrics | undefined,
  t: HeadlineCopy,
): string | undefined {
  if (reading === undefined) return undefined
  return t('status.headline.resources', {
    cpu: cpuPercent(reading.cpu),
    memory: memoryPercent(reading.memory),
  })
}

/**
 * The whole collapsed line.
 * @param activity - what the session is doing, already composed.
 * @param reading - the session's latest metrics; undefined before the first poll.
 * @param t - this surface's bound copy.
 * @returns the activity alone, or the activity and the figures joined by a dot.
 */
export function statusHeadline(
  activity: string,
  reading: DshellDeviceMetrics | undefined,
  t: HeadlineCopy,
): string {
  const resources = resourcesSegment(reading, t)
  return resources === undefined ? activity : `${activity} · ${resources}`
}
