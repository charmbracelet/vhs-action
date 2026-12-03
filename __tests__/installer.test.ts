import {describe, expect, test} from '@jest/globals'
import {majorVersion, pickLatest} from '../src/installer'

const release = (
  tag_name: string,
  extra: {draft?: boolean; prerelease?: boolean} = {}
): {tag_name: string; draft: boolean; prerelease: boolean} => ({
  tag_name,
  draft: false,
  prerelease: false,
  ...extra
})

describe('majorVersion', () => {
  test('reads the major version with or without the v prefix', () => {
    expect(majorVersion('v2.0.0')).toBe(2)
    expect(majorVersion('2.1.3')).toBe(2)
    expect(majorVersion('v0.12.1')).toBe(0)
    expect(majorVersion('nightly')).toBe(0)
  })
})

describe('pickLatest', () => {
  test('picks the newest stable v2+ release', () => {
    const releases = [
      release('v2.1.0', {prerelease: true}),
      release('v2.0.1', {draft: true}),
      release('v2.0.0'),
      release('v0.12.1')
    ]
    expect(pickLatest(releases)?.tag_name).toBe('v2.0.0')
  })

  test('ignores pre-v2 releases', () => {
    expect(pickLatest([release('v0.12.1'), release('v0.12.0')])).toBe(undefined)
  })
})
