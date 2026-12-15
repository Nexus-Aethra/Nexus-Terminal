/**
 * What a device row says about its helper, and what its tooltip adds.
 *
 * The card draws both, so neither is visible in markup: the line is a string
 * and the tooltip is an attribute a reader only opens when the line was not
 * enough. The states that matter are the ones a device's answer produces — a
 * deployment that matches, one that does not, and one that cannot exist here
 * because the device has no Node — so they are asked of the composers directly.
 */

import { describe, expect, it } from 'vitest'
import { helperDetail, helperLine } from '../src/client/helper-copy.js'
import { en, zh } from '../src/client/locales.js'
import { zh as hostZh } from '../src/host-locales.js'
import type { DeviceHelperStatus } from '../src/protocol.js'

/**
 * The card's copy, in the language these assertions read.
 *
 * Two dictionaries on purpose: the card draws from the client one, and the
 * status `message` is written by the host half — asserting a host sentence
 * against the client dictionary would only prove a key is missing.
 */
const t = (key: keyof typeof zh): string => zh[key]

describe('the helper line on a device row', () => {
  it('is the label alone once a deployment matches this build', () => {
    const status: DeviceHelperStatus = {
      state: 'present', onDevice: 'abcd', expected: 'abcd', path: '/home/pi/.dshell/helper/helper-abcd.mjs',
      message: hostZh['test.helperPresent'],
    }

    expect(helperLine(t, status)).toBe(zh['device.helperState.present'])
  })

  it('keeps the reason when a deployment is absent for an ordinary cause', () => {
    const status: DeviceHelperStatus = {
      state: 'absent', expected: 'abcd', path: '/home/pi/.dshell/helper/helper-abcd.mjs',
      message: hostZh['test.helperAbsent'],
    }

    expect(helperLine(t, status)).toBe(`${zh['device.helperState.absent']} · ${hostZh['test.helperAbsent']}`)
  })

  it('says what still works when the device has no node', () => {
    const status: DeviceHelperStatus = {
      state: 'absent', expected: 'abcd', message: hostZh['install.noNode'], reason: 'noNode',
    }

    const line = helperLine(t, status)

    // One sentence with all three facts, because a reader scanning rows is
    // deciding whether this device is usable at all.
    expect(line).toBe(zh['device.helperNoNode'])
    expect(line).toContain('文件面板')
    expect(line).toContain('RPC')
    expect(line).toContain('shell')
  })

  it('does not fall back to the prose when a reason is recorded', () => {
    // The line is chosen from the STRUCTURED field: a status that carries the
    // reason reads as noNode whatever words the host happened to write.
    const status: DeviceHelperStatus = {
      state: 'absent', expected: 'abcd', message: 'something else entirely', reason: 'noNode',
    }

    expect(helperLine(t, status)).toBe(zh['device.helperNoNode'])
    expect(helperLine(t, status)).not.toContain('something else entirely')
  })

  it('says the state is unknown when the probe failed, whatever was read last', () => {
    // The state beside the reason is the last one actually read, not a fresh
    // conclusion: pairing "helper deployed" or "not deployed" with a message
    // that says the state is unknown would answer the same question twice.
    const status: DeviceHelperStatus = {
      state: 'present', onDevice: 'abcd', expected: 'abcd', path: '/home/pi/.dshell/helper/helper-abcd.mjs',
      message: hostZh['test.probeNoHome'], reason: 'probeFailed',
    }

    const line = helperLine(t, status)

    expect(line).toBe(zh['device.helperUnknown'])
    expect(line).not.toContain(zh['device.helperState.absent'])
    expect(line).not.toContain('未部署')
  })
})

describe('the tooltip behind that line', () => {
  it('carries the result, the path and both digests', () => {
    const status: DeviceHelperStatus = {
      state: 'mismatch', onDevice: 'ffff', expected: 'abcd', path: '/home/pi/.dshell/helper/helper-abcd.mjs',
      message: hostZh['install.mismatch'],
    }

    expect(helperDetail(t, status)).toBe([
      hostZh['install.mismatch'],
      '/home/pi/.dshell/helper/helper-abcd.mjs',
      'expected abcd',
      'on device ffff',
    ].join('\n'))
  })

  it('adds the remedy a device with no node needs, because the button refuses', () => {
    const status: DeviceHelperStatus = {
      state: 'absent', expected: 'abcd', message: hostZh['install.noNode'], reason: 'noNode',
    }

    const detail = helperDetail(t, status)

    expect(detail).toContain(hostZh['install.noNode'])
    expect(detail).toContain(zh['device.helperNoNodeHint'])
    // The remedy names the command, so it can be run rather than looked up.
    expect(detail).toContain('sudo apt install -y nodejs')
  })

  it('adds no remedy to a status that carries no reason', () => {
    const status: DeviceHelperStatus = { state: 'absent', expected: 'abcd', message: hostZh['test.helperAbsent'] }

    expect(helperDetail(t, status)).not.toContain(zh['device.helperNoNodeHint'])
  })

  it('keeps the last path and says why the state is only the last one read', () => {
    const status: DeviceHelperStatus = {
      state: 'present', onDevice: 'abcd', expected: 'abcd', path: '/home/pi/.dshell/helper/helper-abcd.mjs',
      message: hostZh['test.probeNoHome'], reason: 'probeFailed',
    }

    const detail = helperDetail(t, status)

    expect(detail).toContain(hostZh['test.probeNoHome'])
    expect(detail).toContain(zh['device.helperUnknownHint'])
    expect(detail).toContain('/home/pi/.dshell/helper/helper-abcd.mjs')
  })
})

describe('the copy itself', () => {
  it('is complete in both languages, and the new keys are not shared prose', () => {
    // The English dictionary is typed against the Chinese key set, so a missing
    // key would not compile; this pins that the new copy exists in both rather
    // than only in the language the card was tried in.
    for (const key of [
      'device.helperNoNode', 'device.helperNoNodeHint', 'device.helperUnknown',
      'device.helperUnknownHint', 'device.installDisabledNoNode', 'device.installDisabledProbe',
    ] as const) {
      expect(zh[key].length).toBeGreaterThan(0)
      expect(en[key].length).toBeGreaterThan(0)
      expect(en[key]).not.toBe(zh[key])
    }
  })
})
