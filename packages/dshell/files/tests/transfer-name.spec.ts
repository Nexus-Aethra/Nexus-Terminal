/**
 * The name a copy lands under.
 *
 * `baseName` decides the name of every entry a transfer writes, and it split on
 * `/` alone: on a Windows host the source of a 本机→设备 copy is
 * `C:\Users\reader\…\报告.txt`, so the device received ONE file named after that
 * whole Windows path, and the same name could not be fetched back.
 *
 * The cases below are the two worlds' spellings, plus the shapes that were
 * previously accidental: a trailing separator, a bare name, and the root.
 */
import { describe, expect, it } from 'vitest'
import { baseName } from '../src/transfer.js'

describe('baseName', () => {
  it('keeps the last segment of a POSIX path', () => {
    expect(baseName('/home/reader/notes/a.txt')).toBe('a.txt')
  })

  it('cuts a Windows path at its backslash', () => {
    expect(baseName('C:\\Users\\reader\\a\\b.txt')).toBe('b.txt')
  })

  it('honours the LAST separator of either kind', () => {
    expect(baseName('C:\\Users\\reader/mixed\\name.txt')).toBe('name.txt')
    expect(baseName('/home/reader\\odd/name.txt')).toBe('name.txt')
  })

  it('drops trailing separators before cutting', () => {
    expect(baseName('/home/reader/中文 文件名 测试/')).toBe('中文 文件名 测试')
    expect(baseName('C:\\Users\\reader\\a\\')).toBe('a')
  })

  it('answers a bare name unchanged, and the root with nothing', () => {
    expect(baseName('b.txt')).toBe('b.txt')
    expect(baseName('/')).toBe('')
  })
})
