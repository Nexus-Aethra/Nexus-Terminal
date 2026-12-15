/**
 * Which reason a helper survey records, asked of every answer the probe can
 * give.
 *
 * The card turns this tag into a remedy: no Node disables the deploy button and
 * says the shell lane still works, an unread device says the state is unknown,
 * and a missing file is the case the button exists for. A branch that collapsed
 * the first two into "no Node" therefore did not merely mislabel a row — it
 * sent a reader off to install Node on a device that had only failed one exec.
 */

import { describe, expect, it } from 'vitest'
import { helperReasonOf, statusAfterProbeFailure } from '../src/helper-reason.js'
import type { DeviceHelperStatus } from '../src/protocol.js'

/** One survey answer, with everything usable unless a case overrides it. */
const answer = (over: Partial<{ home: string; node: string; digest: string }> = {}) => ({
  home: '/home/reader',
  node: '/usr/bin/node',
  digest: 'a'.repeat(64),
  ...over,
})

describe('helperReasonOf', () => {
  it('reports nothing when the device can run the deployed helper', () => {
    expect(helperReasonOf(answer())).toBeUndefined()
  })

  it('blames the probe, not the device, when the home is not absolute', () => {
    // The regression: a `~`-spelled or empty answer used to be recorded as
    // noNode, so the card told the reader to install Node on a device whose
    // probe had simply not been read.
    expect(helperReasonOf(answer({ home: '~' }))).toBe('probeFailed')
    expect(helperReasonOf(answer({ home: '' }))).toBe('probeFailed')
    expect(helperReasonOf(answer({ home: 'C:/Users/reader' }))).toBe('probeFailed')
    // Even when the same answer also lacks Node: the unknown part wins, because
    // the missing Node is not a fact the probe established.
    expect(helperReasonOf(answer({ home: '', node: '' }))).toBe('probeFailed')
  })

  it('reports the missing Node once the home is usable', () => {
    expect(helperReasonOf(answer({ node: '' }))).toBe('noNode')
    expect(helperReasonOf(answer({ node: '   ' }))).toBe('noNode')
  })

  it('reports a missing helper file as the deployable case', () => {
    expect(helperReasonOf(answer({ digest: '' }))).toBe('digestMissing')
  })

  it('prefers the earlier fact when two are wrong', () => {
    expect(helperReasonOf(answer({ node: '', digest: '' }))).toBe('noNode')
  })
})

describe('the status a failed probe records', () => {
  it('keeps the state last read, and moves only the reason and the message', () => {
    // One unread device is not a new fact about it: a device whose helper was
    // seen present keeps that state, its digest and its path, with the failure
    // recorded beside them.
    const previous: DeviceHelperStatus = {
      state: 'present',
      onDevice: 'a'.repeat(64),
      expected: 'a'.repeat(64),
      path: '/home/reader/.dshell/helper/helper-aaaa.mjs',
      message: 'matches this build',
    }

    const status = statusAfterProbeFailure(previous, 'b'.repeat(64), 'the probe read no home')

    expect(status.state).toBe('present')
    expect(status.onDevice).toBe(previous.onDevice)
    expect(status.path).toBe(previous.path)
    expect(status.expected).toBe(previous.expected)
    expect(status.message).toBe('the probe read no home')
    expect(status.reason).toBe('probeFailed')
  })

  it('records absent when nothing was ever read', () => {
    // "As far as we know, nothing is deployed" is the only honest state for a
    // device no survey has reached.
    expect(statusAfterProbeFailure(undefined, 'abcd', 'the probe read no home')).toEqual({
      state: 'absent',
      expected: 'abcd',
      message: 'the probe read no home',
      reason: 'probeFailed',
    })
  })

  it('does not carry a previous absent reason this probe cannot confirm', () => {
    // A device last recorded as absent/noNode: this attempt read nothing, so it
    // cannot say again that Node is missing — the old reason belongs to the old
    // attempt.
    const previous: DeviceHelperStatus = {
      state: 'absent', expected: 'aaaa', message: 'no node', reason: 'noNode',
    }

    expect(statusAfterProbeFailure(previous, 'bbbb', 'the probe read no home')).toEqual({
      state: 'absent',
      expected: 'bbbb',
      message: 'the probe read no home',
      reason: 'probeFailed',
    })
  })
})
