/**
 * Which directory a `cd` line moved the shell into.
 *
 * The composer's mirror of the shell's directory is filled from the line the
 * reader sends (§ `trackCd` in `completion.ts`), and the host resolves that
 * argument in the session's own world. Getting the ARGUMENT wrong is therefore
 * not a cosmetic error: the resolve misses, the mirror keeps the directory the
 * shell has just left, and the next Tab completes against a place the reader is
 * no longer standing in.
 *
 * That is what a quoted path did. The argument used to be split on whitespace,
 * so `cd '/tmp/dshell tab 测试'` was read as `'/tmp/dshell` — a directory that
 * exists nowhere — and every shell session on a device that walked into a
 * directory with a space in its name kept completing from the old one.
 *
 * These cases are the shell's own reading of the argument: quotes group, a
 * backslash escapes, and anything that could compute or chain (a `$(…)`, a
 * `&&`, a `;`) is refused rather than guessed at.
 */

import { describe, expect, it } from 'vitest'
import { cdTargetOf } from '../src/client/completion.js'

describe('cdTargetOf', () => {
  it('reads a plain absolute path', () => {
    expect(cdTargetOf('cd /usr/share/doc')).toBe('/usr/share/doc')
    expect(cdTargetOf('  cd   /var/log  ')).toBe('/var/log')
  })

  it('keeps a quoted path with a space in it as ONE argument', () => {
    // The reported case: a device session in `/tmp/dshell tab 测试`. Splitting on
    // whitespace produced `'/tmp/dshell`, which resolved nowhere.
    expect(cdTargetOf("cd '/tmp/dshell tab 测试'")).toBe('/tmp/dshell tab 测试')
    expect(cdTargetOf('cd "/home/reader/my notes"')).toBe('/home/reader/my notes')
    expect(cdTargetOf("cd '/tmp/a b' '/tmp/c d'")).toBe('/tmp/a b')
  })

  it('reads an escaped space the same way', () => {
    expect(cdTargetOf('cd my\\ notes')).toBe('my notes')
    expect(cdTargetOf('cd 中文\\ 目录')).toBe('中文 目录')
  })

  it('keeps a relative target relative', () => {
    // The host resolves these against the directory the mirror already holds, so
    // they must reach it as written.
    expect(cdTargetOf('cd ..')).toBe('..')
    expect(cdTargetOf('cd models/')).toBe('models/')
  })

  it('says the home for a bare cd', () => {
    expect(cdTargetOf('cd')).toBe('~')
    expect(cdTargetOf('cd   ')).toBe('~')
  })

  it('refuses a line that computes or chains, rather than guessing', () => {
    expect(cdTargetOf('cd /a && rm -rf /')).toBeNull()
    expect(cdTargetOf('cd $(pwd)')).toBeNull()
    expect(cdTargetOf('cd /a; ls')).toBeNull()
    expect(cdTargetOf('cd `pwd`')).toBeNull()
  })

  it('refuses the previous-directory shorthand it cannot resolve', () => {
    // `cd -` moves to a directory this side was never told, so there is nothing
    // honest to record.
    expect(cdTargetOf('cd -')).toBeNull()
    expect(cdTargetOf('cd -P /tmp')).toBeNull()
  })

  it('is nothing at all for a line that is not a cd', () => {
    expect(cdTargetOf('ls /tmp')).toBeNull()
    expect(cdTargetOf('echo cd /tmp')).toBeNull()
    expect(cdTargetOf('cdrom /tmp')).toBeNull()
    expect(cdTargetOf('')).toBeNull()
  })
})
