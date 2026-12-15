/**
 * The name a copy lands under.
 *
 * baseName decides the name of every entry a transfer writes. It used to split
 * on a bare slash alone: on a Windows host the source of a 本机→设备 copy is
 * C:\Users\reader\…\报告.txt, so the device received ONE file named after that
 * whole Windows path, and the same name could not be fetched back.
 *
 * The fix has a second half that matters just as much: the separator set is the
 * SOURCE world's, not the union of both. A device tree is POSIX, where a
 * backslash is an ordinary character — cutting at it renames a\b.txt to b.txt,
 * which is the same class of bug pointing the other way.
 */
import { describe, expect, it } from 'vitest'
import { baseName, hostSeparators, POSIX_SEPARATORS, WINDOWS_SEPARATORS } from '../src/transfer.js'

describe('baseName', () => {
  it('keeps the last segment of a POSIX path', () => {
    expect(baseName('/home/reader/notes/a.txt', POSIX_SEPARATORS)).toBe('a.txt')
  })

  it('cuts a Windows path at its backslash, because that world separates there', () => {
    expect(baseName('C:\\Users\\reader\\a\\b.txt', WINDOWS_SEPARATORS)).toBe('b.txt')
    expect(baseName('C:\\Users\\reader\\中文 文件名 测试.txt', WINDOWS_SEPARATORS)).toBe('中文 文件名 测试.txt')
  })

  it('keeps a backslash that is part of a POSIX name', () => {
    // The half the first release of this fix got wrong: a\\b.txt is ONE file
    // name on a device, and cutting at the backslash copied it to the
    // destination as b.txt — a silent rename, and a collision waiting for the
    // second such file.
    expect(baseName('/home/reader/a\\b.txt', POSIX_SEPARATORS)).toBe('a\\b.txt')
    expect(baseName('C:\\Users\\a\\b.txt', POSIX_SEPARATORS)).toBe('C:\\Users\\a\\b.txt')
  })

  it('honours the LAST separator of the set it was given', () => {
    expect(baseName('C:\\Users\\reader/mixed\\name.txt', WINDOWS_SEPARATORS)).toBe('name.txt')
    expect(baseName('/home/reader\\odd/name.txt', POSIX_SEPARATORS)).toBe('name.txt')
  })

  it('drops trailing separators before cutting', () => {
    expect(baseName('/home/reader/中文 文件名 测试/', POSIX_SEPARATORS)).toBe('中文 文件名 测试')
    expect(baseName('C:\\Users\\reader\\a\\', WINDOWS_SEPARATORS)).toBe('a')
  })

  it('answers a bare name unchanged, and a root with nothing', () => {
    expect(baseName('b.txt', POSIX_SEPARATORS)).toBe('b.txt')
    // The root names no entry of its own; the transfer refuses it by that
    // empty name rather than by a special case.
    expect(baseName('/', POSIX_SEPARATORS)).toBe('')
  })

  it('answers a drive root with nothing, because a disk has no name of its own', () => {
    // A whole drive dragged into a copy used to arrive as a directory named
    // `C:` — illegal on the very platform that spelled it. `C:\` and `C:/` are
    // the same place and `d:` names none either, so all three answer the same
    // empty name the POSIX root does, and `run` refuses them by one rule.
    expect(baseName('C:\\', WINDOWS_SEPARATORS)).toBe('')
    expect(baseName('C:/', WINDOWS_SEPARATORS)).toBe('')
    expect(baseName('d:', WINDOWS_SEPARATORS)).toBe('')
  })

  it('answers a device-prefixed drive root with nothing too', () => {
    // `\\?\` is Windows' escape hatch that turns the following path literal;
    // realpath hands roots out as `\\?\C:\`, and the old answer `C:` built the
    // same illegal directory as the bare root did. A longer path keeps its
    // last segment with or without the prefix — the prefix only shifts the
    // root.
    expect(baseName('\\\\?\\C:\\', WINDOWS_SEPARATORS)).toBe('')
    expect(baseName('\\\\.\\C:\\', WINDOWS_SEPARATORS)).toBe('')
    expect(baseName('\\\\?\\C:\\Users', WINDOWS_SEPARATORS)).toBe('Users')
  })

  it('still names the first directory under a drive', () => {
    // The guard must not eat a path that merely STARTS like a drive root:
    // `C:\Users` is an entry called `Users`, not the drive itself.
    expect(baseName('C:\\Users', WINDOWS_SEPARATORS)).toBe('Users')
  })

  it(
    // The drive-root rule above reads a WINDOWS root. A device tree may own a
    // file named `C:` — the colon is an ordinary character there — and
    // answering '' would refuse to copy it as if it were the filesystem root,
    // which is the same class of world-confusion as cutting a POSIX name at a
    // backslash.
    'leaves a POSIX name that looks like a drive alone',
    () => {
      expect(baseName('C:', POSIX_SEPARATORS)).toBe('C:')
      expect(baseName('/home/reader/C:', POSIX_SEPARATORS)).toBe('C:')
      expect(baseName('D:', WINDOWS_SEPARATORS)).toBe('')
    },
  )

  it("takes this machine's separators from the platform", () => {
    // On a POSIX host a backslash is legal in a name, so hostSeparators() must
    // not offer it as structure; on Windows both characters really separate.
    expect(hostSeparators()).toEqual(process.platform === 'win32' ? WINDOWS_SEPARATORS : POSIX_SEPARATORS)
  })
})
