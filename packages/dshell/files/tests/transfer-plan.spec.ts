/**
 * The part of a path a copy keeps, once it is placed under the dragged root.
 *
 * This file guards the regression that emptied a whole directory copy: on a
 * Windows host the local side's `realpath` answers with backslashes
 * (`E:\dshell\x\packages\dshell\files`), while relativeUnder used to assume
 * the root only ever grows a `/`. Every child then failed the prefix test,
 * `walk` skipped all of them with `continue`, the plan came back empty, and the
 * job settled `done` — a copy that reported success and moved nothing. A POSIX
 * device source never hit it, because there `/` really is the separator.
 *
 * The cases also pin the two traps around the arithmetic: the separators must be
 * the SOURCE world's (a backslash inside a POSIX name stays part of the name),
 * and a shared prefix must not pass for a child (`E:\a\bc` is not under
 * `E:\a\b`).
 */

import { describe, expect, it } from 'vitest'
import { POSIX_SEPARATORS, relativeUnder, WINDOWS_SEPARATORS } from '../src/transfer.js'

/**
 * What `walk` does with one directory level, reduced to its arithmetic: turn the
 * children its source world lists into the plan's `dirs` and `files`.
 *
 * The engine's own `walk` is private and needs a context, a session and a bound
 * device; this is the part the bug lived in — a `relative` of undefined for
 * every child, which is exactly an empty plan and a `done` job.
 */
function planOf(
  root: string,
  children: readonly { readonly path: string; readonly kind: 'file' | 'directory' }[],
  separators: readonly string[],
): { dirs: string[]; files: string[] } {
  const dirs: string[] = []
  const files: string[] = []
  for (const child of children) {
    const relative = relativeUnder(root, child.path, separators)
    // Mirrors `walk`'s skip verbatim, including `''`: a directory that
    // resolves to the root itself is not an entry of the copy, and pushing it
    // would re-enqueue the root forever.
    if (relative === undefined || relative === '') continue
    if (child.kind === 'directory') dirs.push(relative)
    else files.push(relative)
  }
  return { dirs, files }
}

describe('relativeUnder', () => {
  it('keeps every child of a Windows-host directory, so the plan is not empty', () => {
    const root = 'E:\\dshell\\x\\packages'
    const directory = 'E:\\dshell\\x\\packages\\dshell'
    const file = 'E:\\dshell\\x\\packages\\dshell\\files\\a.ts'
    // The exact strings matter twice over: `''` would mean "this is the root",
    // and a surviving backslash would become a character of a name in the POSIX
    // destination, which `joinPath` composes with `/`.
    expect(relativeUnder(root, directory, WINDOWS_SEPARATORS)).toBe('dshell')
    expect(relativeUnder(root, file, WINDOWS_SEPARATORS)).toBe('dshell/files/a.ts')

    // The symptom itself: the same children through `walk`'s collection, which
    // before the fix produced `{ dirs: [], files: [] }` and a `done` job.
    const plan = planOf(root, [
      { path: directory, kind: 'directory' },
      { path: file, kind: 'file' },
    ], WINDOWS_SEPARATORS)
    expect(plan.dirs).toEqual(['dshell'])
    expect(plan.files).toEqual(['dshell/files/a.ts'])
  })

  it('cuts a drive root off its children, whichever separator spelled it', () => {
    // Dragging a whole drive is legal, and both characters separate on Windows,
    // so `E:/` and `E:\` have to answer alike.
    expect(relativeUnder('E:\\', 'E:\\a.txt', WINDOWS_SEPARATORS)).toBe('a.txt')
    expect(relativeUnder('E:/', 'E:/a.txt', WINDOWS_SEPARATORS)).toBe('a.txt')
    expect(relativeUnder('E:\\', 'E:/a.txt', WINDOWS_SEPARATORS)).toBe('a.txt')
  })

  it('refuses a sibling that merely shares the root as a prefix', () => {
    // `startsWith` alone said yes here and dragged the sibling's tree into the
    // copy, under a name that had lost the root's last character.
    expect(relativeUnder('E:\\a\\b', 'E:\\a\\bc\\x', WINDOWS_SEPARATORS)).toBe(undefined)
    expect(relativeUnder('/home/reader/docs', '/home/reader/docsx', POSIX_SEPARATORS)).toBe(undefined)
  })

  it('tolerates a root that ends with a separator of its own world', () => {
    // `resolve` may or may not leave the trailing separator on the root; both
    // spellings name the same directory and must cut the same children.
    expect(relativeUnder('E:\\a\\b\\', 'E:\\a\\b\\a.txt', WINDOWS_SEPARATORS)).toBe('a.txt')
    expect(relativeUnder('/home/reader/docs/', '/home/reader/docs/a.txt', POSIX_SEPARATORS)).toBe('a.txt')
  })

  it('keeps a backslash that belongs to a POSIX name', () => {
    expect(relativeUnder('/home/reader/docs', '/home/reader/docs/a.txt', POSIX_SEPARATORS)).toBe('a.txt')
    // `b\c.txt` is ONE file on a device; replacing separators globally would
    // land it as `b/c.txt`, a directory the source never had.
    expect(relativeUnder('/home/reader/docs', '/home/reader/docs/b\\c.txt', POSIX_SEPARATORS)).toBe('b\\c.txt')
  })

  it('does not enqueue a directory that resolves to the root itself', () => {
    // The listings follow symlinks: a `loop -> .` link comes back as a
    // directory whose realpath IS the root, so `relativeUnder` answers '' for
    // it. Treating that as a normal directory pushed the root back into the
    // walk queue, which listed it again, pushed it again, and a one-file copy
    // died on the 20000-entry cap. `walk` now skips the root itself exactly
    // like anything outside it; the real file beside the link still copies.
    const plan = planOf('/home/reader/docs', [
      { path: '/home/reader/docs', kind: 'directory' },
      { path: '/home/reader/docs/a.txt', kind: 'file' },
    ], POSIX_SEPARATORS)
    expect(plan.dirs).toEqual([])
    expect(plan.files).toEqual(['a.txt'])
    // The Windows spelling has to survive the same alias.
    const windows = planOf('E:\\docs', [
      { path: 'E:\\docs', kind: 'directory' },
      { path: 'E:\\docs\\a.txt', kind: 'file' },
    ], WINDOWS_SEPARATORS)
    expect(windows.dirs).toEqual([])
    expect(windows.files).toEqual(['a.txt'])
  })

  it('answers the empty part for the root itself', () => {
    // `''` is what `run` refuses as "the filesystem root": a copy's root is not
    // an entry of its own copy, or the destination would nest into itself.
    expect(relativeUnder('/home/reader/docs', '/home/reader/docs', POSIX_SEPARATORS)).toBe('')
    expect(relativeUnder('E:\\a\\b\\', 'E:\\a\\b', WINDOWS_SEPARATORS)).toBe('')
    // The POSIX root prefixes everything and still has no name; its children
    // come back without the leading slash, which is all `joinPath` can take.
    expect(relativeUnder('/', '/home/reader/a.txt', POSIX_SEPARATORS)).toBe('home/reader/a.txt')
  })
})
