import assert from 'node:assert/strict'
import test from 'node:test'
import { getFormatFromQuery, getTypeFromQuery } from '../api/loadLyrics.ts'
import type {
  LyricsLoadResult,
  LyricsManagerContext,
  LyricsSourceInstance
} from './lyricsManager.ts'
import LyricsManager from './lyricsManager.ts'

const createMockContext = (trackSource = 'spotify'): LyricsManagerContext => ({
  options: {
    lyrics: {
      preferredSources: ['lrcRed', 'lrclib', 'youtube']
    }
  } as unknown as LyricsManagerContext['options'],
  sources: {
    resolve: async () => ({
      loadType: 'track',
      data: {
        info: {
          title: 'Test Song',
          author: 'Test Artist',
          length: 180000,
          sourceName: trackSource,
          uri: `${trackSource}:track:test`
        }
      }
    })
  } as unknown as LyricsManagerContext['sources']
})

const createMockSource = (
  result: LyricsLoadResult,
  onCall?: () => void
): LyricsSourceInstance => ({
  setup: async () => true,
  getLyrics: async () => {
    onCall?.()
    return result
  }
})

test('LyricsManager - format and type parameter support', async (t) => {
  const getSyncedResult = (name = 'Synced Lyrics'): LyricsLoadResult => ({
    loadType: 'lyrics',
    data: {
      name,
      synced: true,
      lines: [
        { text: 'Line 1', time: 5000, duration: 3000 },
        { text: 'Line 2', time: 8000, duration: 4000 }
      ]
    }
  })

  const getPlainResult = (name = 'Plain Lyrics'): LyricsLoadResult => ({
    loadType: 'lyrics',
    data: {
      name,
      synced: false,
      lines: [
        { text: 'Line 1', time: 0, duration: 0 },
        { text: 'Line 2', time: 0, duration: 0 }
      ]
    }
  })

  await t.test('returns synced lyrics when format="synced"', async () => {
    const manager = new LyricsManager(createMockContext())
    manager.lyricsSources.set('lrclib', createMockSource(getSyncedResult()))

    const result = await manager.loadLyrics(
      {
        info: {
          title: 'Test Song',
          author: 'Test Artist',
          sourceName: 'spotify',
          uri: 'spotify:track:test'
        }
      },
      undefined,
      false,
      undefined,
      'lyrics',
      'synced'
    )

    assert.equal(result.loadType, 'lyrics')
    if (result.loadType === 'lyrics') {
      assert.equal(result.data.synced, true)
      assert.equal(result.data.lines?.[0]?.time, 5000)
    }
  })

  await t.test(
    'returns empty when format="synced" and only plain lyrics exist',
    async () => {
      const manager = new LyricsManager(createMockContext())
      manager.lyricsSources.set('custom', createMockSource(getPlainResult()))

      const result = await manager.loadLyrics(
        {
          info: {
            title: 'Test Song',
            author: 'Test Artist',
            sourceName: 'spotify',
            uri: 'spotify:track:test'
          }
        },
        undefined,
        false,
        undefined,
        'lyrics',
        'synced'
      )

      assert.equal(result.loadType, 'empty')
    }
  )

  await t.test(
    'converts synced lyrics to plain when format="plain"',
    async () => {
      const manager = new LyricsManager(createMockContext())
      manager.lyricsSources.set('lrclib', createMockSource(getSyncedResult()))

      const result = await manager.loadLyrics(
        {
          info: {
            title: 'Test Song',
            author: 'Test Artist',
            sourceName: 'spotify',
            uri: 'spotify:track:test'
          }
        },
        undefined,
        false,
        undefined,
        'lyrics',
        'plain'
      )

      assert.equal(result.loadType, 'lyrics')
      if (result.loadType === 'lyrics') {
        assert.equal(result.data.synced, false)
        assert.equal(result.data.introEndMs, undefined)
        assert.equal(result.data.outroStartMs, undefined)
        assert.equal(result.data.lines?.[0]?.text, 'Line 1')
        assert.equal(result.data.lines?.[0]?.time, 0)
        assert.equal(result.data.lines?.[0]?.duration, 0)
      }
    }
  )

  await t.test(
    'defaults to synced lyrics when format is not specified',
    async () => {
      const manager = new LyricsManager(createMockContext())
      manager.lyricsSources.set('lrclib', createMockSource(getSyncedResult()))

      const result = await manager.loadLyrics({
        info: {
          title: 'Test Song',
          author: 'Test Artist',
          sourceName: 'spotify',
          uri: 'spotify:track:test'
        }
      })

      assert.equal(result.loadType, 'lyrics')
      if (result.loadType === 'lyrics') {
        assert.equal(result.data.synced, true)
        assert.equal(result.data.lines?.[0]?.time, 5000)
      }
    }
  )

  await t.test(
    'prioritizes synced lyrics and falls back to next provider if first is plain',
    async () => {
      const manager = new LyricsManager(createMockContext())
      let lrcRedCalled = false
      let lrclibCalled = false

      // lrcRed only has plain lyrics
      manager.lyricsSources.set(
        'lrcRed',
        createMockSource(getPlainResult('LrcRed Plain'), () => {
          lrcRedCalled = true
        })
      )
      // lrclib has synced lyrics
      manager.lyricsSources.set(
        'lrclib',
        createMockSource(getSyncedResult('LRCLIB Synced'), () => {
          lrclibCalled = true
        })
      )

      const result = await manager.loadLyrics(
        {
          info: {
            title: 'Test Song',
            author: 'Test Artist',
            sourceName: 'spotify',
            uri: 'spotify:track:test'
          }
        },
        undefined,
        false,
        undefined,
        'lyrics',
        'synced'
      )

      assert.equal(lrcRedCalled, true)
      assert.equal(lrclibCalled, true)
      assert.equal(result.loadType, 'lyrics')
      if (result.loadType === 'lyrics') {
        assert.equal(result.data.provider, 'lrclib')
        assert.equal(result.data.synced, true)
        assert.equal(result.data.lines?.[0]?.time, 5000)
      }
    }
  )

  await t.test(
    'stops at first provider when synced format is satisfied',
    async () => {
      const manager = new LyricsManager(createMockContext())
      let lrclibCalled = false

      manager.lyricsSources.set(
        'lrcRed',
        createMockSource(getSyncedResult('LrcRed Synced'))
      )
      manager.lyricsSources.set(
        'lrclib',
        createMockSource(getSyncedResult('LRCLIB Synced'), () => {
          lrclibCalled = true
        })
      )

      const result = await manager.loadLyrics(
        {
          info: {
            title: 'Test Song',
            author: 'Test Artist',
            sourceName: 'spotify',
            uri: 'spotify:track:test'
          }
        },
        undefined,
        false,
        undefined,
        'lyrics',
        'synced'
      )

      assert.equal(lrclibCalled, false)
      assert.equal(result.loadType, 'lyrics')
      if (result.loadType === 'lyrics') {
        assert.equal(result.data.provider, 'lrcRed')
        assert.equal(result.data.synced, true)
      }
    }
  )

  await t.test(
    'converts onlyCaptions to plain when format="plain"',
    async () => {
      const manager = new LyricsManager(createMockContext('youtube'))
      manager.lyricsSources.set('youtube', createMockSource(getSyncedResult()))

      const result = await manager.loadLyrics(
        {
          info: {
            title: 'Test Video',
            author: 'Test Creator',
            sourceName: 'youtube',
            uri: 'youtube:video:test'
          }
        },
        undefined,
        false,
        undefined,
        'onlyCaptions',
        'plain'
      )

      assert.equal(result.loadType, 'lyrics')
      if (result.loadType === 'lyrics') {
        assert.equal(result.data.kind, 'captions')
        assert.equal(result.data.synced, false)
        assert.equal(result.data.lines?.[0]?.time, 0)
      }
    }
  )
})

test('loadLyrics - getFormatFromQuery and getTypeFromQuery parameter parsing', async (t) => {
  await t.test('detects format=synced and format=sync', () => {
    assert.equal(
      getFormatFromQuery(new URL('http://localhost/loadlyrics?format=synced')),
      'synced'
    )
    assert.equal(
      getFormatFromQuery(new URL('http://localhost/loadlyrics?format=sync')),
      'synced'
    )
  })

  await t.test('detects format=plain', () => {
    assert.equal(
      getFormatFromQuery(new URL('http://localhost/loadlyrics?format=plain')),
      'plain'
    )
  })

  await t.test('getTypeFromQuery only handles onlycaptions and lyrics', () => {
    assert.equal(
      getTypeFromQuery(
        new URL('http://localhost/loadlyrics?type=onlycaptions')
      ),
      'onlyCaptions'
    )
    assert.equal(
      getTypeFromQuery(new URL('http://localhost/loadlyrics?type=captions')),
      'onlyCaptions'
    )
    assert.equal(
      getTypeFromQuery(new URL('http://localhost/loadlyrics?type=lyrics')),
      'lyrics'
    )
    assert.equal(
      getTypeFromQuery(new URL('http://localhost/loadlyrics?format=plain')),
      undefined
    )
    assert.equal(
      getTypeFromQuery(new URL('http://localhost/loadlyrics?type=synced')),
      undefined
    )
    assert.equal(
      getTypeFromQuery(new URL('http://localhost/loadlyrics?type=plain')),
      undefined
    )
  })
})
