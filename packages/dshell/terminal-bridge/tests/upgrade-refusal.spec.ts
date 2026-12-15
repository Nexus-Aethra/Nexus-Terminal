/**
 * The refusal an upgrade is given, byte for byte.
 *
 * These specs stand where a websocket client stands. The status line is the only
 * thing a failed upgrade shows a reader, so the phrase beside the code is
 * pinned; the response is the whole exchange, so the close and the byte count
 * are pinned with it. None of that needs a route, a session or a real socket.
 */

import { describe, expect, it } from 'vitest'
import { rejectUpgrade, type UpgradeRefusalStatus } from '../src/upgrade-refusal.js'

/** Each refusal, with the phrase its status line has to carry. */
const REFUSALS: readonly (readonly [UpgradeRefusalStatus, string])[] = [
  [401, 'Unauthorized'],
  [403, 'Forbidden'],
  [503, 'Service Unavailable'],
]

/** A socket that keeps what it was told to send; a refusal never reads one. */
function recordingSocket(): { socket: { end(chunk: string): void }; sent: string[] } {
  const sent: string[] = []
  return { socket: { end: (chunk: string): void => { sent.push(chunk) } }, sent }
}

describe('rejectUpgrade', () => {
  it('answers each status with its own reason phrase', () => {
    // The status line pairs the code with the phrase that code defines. A
    // borrowed phrase misreports the cause — 503 is a check that could not run,
    // not credentials that were refused — and that pair is what a failed-socket
    // log shows a reader.
    for (const [status, reason] of REFUSALS) {
      const { socket, sent } = recordingSocket()
      rejectUpgrade(socket, status)
      const text = sent.join('')
      expect(text.startsWith(`HTTP/1.1 ${String(status)} ${reason}\r\n`)).toBe(true)
      expect(text).not.toContain('503 Forbidden')
    }
  })

  it('sends the lowercase phrase as the body, after an empty line', () => {
    // Headers end at the first empty line and the body follows it. A response
    // that stopped at the headers would leave a reader waiting for a body whose
    // length it was already given.
    for (const [status, reason] of REFUSALS) {
      const { socket, sent } = recordingSocket()
      rejectUpgrade(socket, status)
      const parts = sent.join('').split('\r\n\r\n')
      expect(parts).toHaveLength(2)
      expect(parts[1]).toBe(reason.toLowerCase())
    }
  })

  it('counts the body in bytes', () => {
    // Content-Length is a byte count, not a character count: the two part ways
    // on any non-ASCII body, and a client would then read the wrong amount.
    for (const [status] of REFUSALS) {
      const { socket, sent } = recordingSocket()
      rejectUpgrade(socket, status)
      const text = sent.join('')
      const body = text.slice(text.indexOf('\r\n\r\n') + 4)
      expect(text).toContain(`Content-Length: ${String(Buffer.byteLength(body))}\r\n`)
    }
  })

  it('closes the connection instead of keeping it alive', () => {
    // The refusal is the entire exchange: there is nothing to reuse the socket
    // for, and leaving it open would hold a client on a route it will never be
    // admitted to.
    for (const [status] of REFUSALS) {
      const { socket, sent } = recordingSocket()
      rejectUpgrade(socket, status)
      expect(sent.join('')).toContain('Connection: close\r\n')
    }
  })

  it('ends the socket exactly once', () => {
    // One response per upgrade: a second end would append a second status line
    // to the same connection.
    const { socket, sent } = recordingSocket()
    rejectUpgrade(socket, 403)
    expect(sent).toHaveLength(1)
  })
})
