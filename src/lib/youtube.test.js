import { describe, expect, it } from 'vitest'
import { parseYouTube } from './youtube'

describe('parseYouTube', () => {
  const id = 'abcDEF12_-9'

  it('finds the video in the usual link shapes', () => {
    for (const link of [
      `https://www.youtube.com/watch?v=${id}`,
      `https://youtu.be/${id}?si=xyz`,
      `https://www.youtube.com/live/${id}?feature=share`,
      `youtube.com/embed/${id}`,
      `https://m.youtube.com/shorts/${id}`,
    ]) expect(parseYouTube(link).id).toBe(id)
  })

  it('keeps a channel live page as a link without an embed', () => {
    expect(parseYouTube('https://www.youtube.com/@spartanleague/live')).toEqual({ url: 'https://www.youtube.com/@spartanleague/live', id: null })
  })

  it('rejects anything that is not YouTube', () => {
    for (const bad of ['', 'hello', 'javascript:alert(1)', 'https://evil.com/watch?v=abcDEF12_-9', 'https://youtube.com.evil.com/watch?v=abcDEF12_-9']) {
      expect(parseYouTube(bad)).toBeNull()
    }
  })
})
