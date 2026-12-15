/**
 * The directory a Tab reads, and the world it is read in.
 *
 * Reported from a real session: in a shell tab bound to a device, completion
 * offered the device's HOME whichever directory the shell had moved to — a `cd`
 * into a subdirectory changed the prompt and nothing else, and the next Tab
 * listed the children of the home again.
 *
 * The cause was one translation applied to the wrong value. A completion starts
 * from the composer's MIRROR of the shell's directory, and that mirror is filled
 * from the world itself (the shell's OSC 3008 report, or a `cd` this route
 * resolved through the seam), so for a device session it is a DEVICE path. It was
 * passed through `sessionDirectory`, whose rule is "a directory this machine
 * could not have placed in the device's world is the device's root" — true of the
 * session's recorded directory, false of a directory the device named itself, and
 * a device path is never under the local mount. So every answer was the device's
 * home.
 *
 * These cases drive the `complete` action the browser actually calls, so what they
 * pin down is the answer a reader sees: which directory was read, and which names
 * came back from it.
 */

import { describe, expect, it } from 'vitest'
import type { Context } from '@deepseek-ai/cordis'
import { createFilesRoute } from '../src/route.js'
import type { DshellFilesResponse } from '../src/protocol.js'
import type { TransferRoutingSeat } from '../src/transfer.js'

/** The one session every case completes for. */
const SESSION = 'session-1'

/**
 * The session's directory as THIS machine spells it.
 *
 * A harness creates a session here and cannot move it, so this is the value that
 * legitimately needs translating into the device's world — and, being outside the
 * mount, it translates to the device's root.
 */
const HEADER_CWD = 'C:\\Users\\reader'

/** The device's home, which is also the root its binding was recorded with. */
const DEVICE_ROOT = '/home/reader'

/** The local directory standing in for the device's tree. */
const MOUNT = 'C:\\Users\\reader\\.dsh\\dshell\\mnt\\dev-a\\home-reader'

/** The device's tree, as the fake filesystem below serves it. */
const TREE: Record<string, readonly { name: string; type: 'file' | 'directory' }[]> = {
  [DEVICE_ROOT]: [{ name: 'app', type: 'directory' }, { name: 'README.md', type: 'file' }],
  '/home/reader/app': [
    { name: 'logs', type: 'directory' },
    { name: '中文 目录', type: 'directory' },
    { name: 'main.ts', type: 'file' },
  ],
  '/home/reader/app/logs': [{ name: 'build.log', type: 'file' }],
}

/** A routing seat with one assignment, or none at all. */
function seat(target?: { remoteRoot: string; mount?: string }): () => TransferRoutingSeat | undefined {
  if (target === undefined) return () => undefined
  return () => ({
    targetForSession: (sessionId: string) => sessionId === SESSION
      ? { device: { id: 'dev-a', name: 'A' }, remoteRoot: target.remoteRoot, ...target.mount === undefined ? {} : { mount: target.mount } }
      : undefined,
  })
}

/** POSIX path arithmetic, which is the spelling the device understands. */
function normalize(path: string): string {
  const parts: string[] = []
  for (const part of path.split('/')) {
    if (part.length === 0 || part === '.') continue
    if (part === '..') { parts.pop(); continue }
    parts.push(part)
  }
  return `/${parts.join('/')}`
}

/**
 * What the completion path asked its world for.
 *
 * Kept because the read is the evidence: a candidate list alone cannot say
 * whether the right directory was listed or a wrong one happened to have a name
 * that matched.
 */
interface Reads {
  /** Every path the route resolved, in order. */
  readonly targets: string[]
  /** Every directory it actually listed. */
  readonly dirs: string[]
}

/**
 * One host context, with the services the completion path reads.
 *
 * A real composition supplies far more; these are the ones this route's `complete`
 * action touches, and the filesystem below is a tree rather than a mock so a case
 * can say "it listed the wrong directory" and mean it.
 */
function host(): { ctx: Context; reads: Reads } {
  const reads: Reads = { targets: [], dirs: [] }
  const agent = { id: SESSION, session: { header: { cwd: HEADER_CWD } } }
  const ctx = {
    sessionController: { resolveAgent: async () => ({ agent }) },
    agents: { withInitiator: <T>(_agent: unknown, run: () => T): T => run() },
    fs: {
      resolve: (path: string, resolveOptions?: { cwd?: string }) => {
        const targetKey = normalize(path.startsWith('/') ? path : `${resolveOptions?.cwd ?? '/'}/${path}`)
        reads.targets.push(targetKey)
        return { targetKey }
      },
      stat: (target: { targetKey: string }) =>
        TREE[String(target.targetKey)] === undefined ? undefined : { type: 'directory' },
      listDir: (target: { targetKey: string }) => {
        reads.dirs.push(String(target.targetKey))
        return TREE[String(target.targetKey)] ?? []
      },
    },
    // No shell service: the completion oracle and the PATH walk both answer
    // "nothing", which is what a device that is not asked would answer.
    get: () => undefined,
  } as unknown as Context
  return { ctx, reads }
}

/** One answer, with the reads that produced it. */
interface Answer {
  readonly body: DshellFilesResponse
  readonly reads: Reads
}

/** The `complete` action, as the composer sends it. */
async function completeAt(args: {
  readonly cwd?: string
  readonly line: string
  readonly bound: boolean
}): Promise<Answer> {
  const { ctx, reads } = host()
  const route = createFilesRoute(
    ctx,
    () => undefined,
    args.bound ? seat({ remoteRoot: DEVICE_ROOT, mount: MOUNT }) : seat(),
  )
  const response = await route.fetch(new Request('http://127.0.0.1/api/dshell/files', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      action: 'complete',
      sessionId: SESSION,
      line: args.line,
      cursor: args.line.length,
      ...args.cwd === undefined ? {} : { cwd: args.cwd },
    }),
  }))
  return { body: await response.json() as DshellFilesResponse, reads }
}

/** The candidate names of one answer, as a set the order cannot flake on. */
function names(body: DshellFilesResponse): readonly string[] {
  return (body.completion?.candidates ?? []).map(candidate => candidate.name).sort()
}

describe('the directory a completion reads', () => {
  it('is the shell mirror for a session bound to a device', async () => {
    // The reported bug, exactly: the shell is in `/home/reader/app`, and Tab
    // must answer from there — not from the device's home, which is what the
    // session's RECORDED directory translates to.
    const { body, reads } = await completeAt({ bound: true, cwd: '/home/reader/app', line: 'cd ' })
    expect(body.completion?.dir).toBe('/home/reader/app')
    // The read, not just the label: the mirror was listed, and the home — what
    // the session's recorded directory translates to — was never asked for.
    expect(reads.dirs).toContain('/home/reader/app')
    expect(reads.dirs).not.toContain(DEVICE_ROOT)
    // `cd` takes a directory, so the file beside them is not offered — and the
    // home's own children are nowhere in the answer.
    expect(names(body)).toEqual(['logs', '中文 目录'].sort())
  })

  it('is the device root for a session that has not reported a directory yet', async () => {
    // The translation the mirror must NOT get is still the right answer for the
    // session's own directory: it is a path on this machine and names no place
    // on the device, so the device's root is where its shell starts.
    const { body, reads } = await completeAt({ bound: true, line: 'cd ' })
    expect(body.completion?.dir).toBe(DEVICE_ROOT)
    expect(reads.dirs).toContain(DEVICE_ROOT)
    expect(names(body)).toEqual(['app'])
  })

  it('resolves a relative path against the mirror, not against the home', async () => {
    // The half of the same bug a shorter path shows: `ls logs/` asks the mirror
    // for its `logs`, so a base of the home answers "no directory" instead of
    // this file.
    const { body, reads } = await completeAt({ bound: true, cwd: '/home/reader/app', line: 'ls logs/' })
    expect(body.completion?.dir).toBe('/home/reader/app/logs')
    expect(reads.dirs).toContain('/home/reader/app/logs')
    expect(reads.dirs).not.toContain('/home/reader/logs')
    expect(names(body)).toEqual(['build.log'])
  })

  it('keeps a name the filesystem spells with a space', async () => {
    // The candidate is spelled by the filesystem, space and all: nothing here
    // renames it, and the reader's next keystroke replaces the segment.
    const { body } = await completeAt({ bound: true, cwd: '/home/reader/app', line: 'cd 中文' })
    expect(body.completion?.dir).toBe('/home/reader/app')
    expect(names(body)).toEqual(['中文 目录'])
  })

  it('is the mirror unchanged for a session that runs on this machine', async () => {
    // Nothing to translate, and nothing that may start translating: an unbound
    // session's mirror is a local path and is used as it is.
    const { body, reads } = await completeAt({ bound: false, cwd: '/home/reader/app/logs', line: 'cd ' })
    expect(body.completion?.dir).toBe('/home/reader/app/logs')
    expect(reads.dirs).toContain('/home/reader/app/logs')
  })
})
