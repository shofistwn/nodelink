import LrcRedLyrics from "../lyrics/lrcRed.js";
import LRCLIBLyrics from "../lyrics/lrclib.js";
import assert from 'node:assert/strict';
import test from 'node:test';
import { getLoadLyricsRuntime, getTypeFromQuery } from '../api/loadLyrics.js';
import LyricsManager from './lyricsManager.js';
const createMockContext = (trackSource = 'spotify') => ({
    options: {
        lyrics: {
            preferredSources: ['lrcRed', 'lrclib', 'youtube']
        }
    },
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
    }
});
const createMockSource = (result, onCall) => ({
    setup: async () => true,
    getLyrics: async () => {
        onCall?.();
        return result;
    }
});
test('LyricsManager - synced prioritization and plain fallback', async (t) => {
    const getSyncedResult = (name = 'Synced Lyrics') => ({
        loadType: 'lyrics',
        data: {
            name,
            synced: true,
            lines: [
                { text: 'Line 1', time: 5000, duration: 3000 },
                { text: 'Line 2', time: 8000, duration: 4000 }
            ]
        }
    });
    const getPlainResult = (name = 'Plain Lyrics') => ({
        loadType: 'lyrics',
        data: {
            name,
            synced: false,
            lines: [
                { text: 'Line 1', time: 0, duration: 0 },
                { text: 'Line 2', time: 0, duration: 0 }
            ]
        }
    });
    await t.test('stops at first provider when synced lyrics exist', async () => {
        const manager = new LyricsManager(createMockContext());
        let lrclibCalled = false;
        manager.lyricsSources.set('lrcRed', createMockSource(getSyncedResult('LrcRed Synced')));
        manager.lyricsSources.set('lrclib', createMockSource(getSyncedResult('LRCLIB Synced'), () => {
            lrclibCalled = true;
        }));
        const result = await manager.loadLyrics({
            info: {
                title: 'Test Song',
                author: 'Test Artist',
                sourceName: 'spotify',
                uri: 'spotify:track:test'
            }
        });
        assert.equal(lrclibCalled, false);
        assert.equal(result.loadType, 'lyrics');
        if (result.loadType === 'lyrics') {
            assert.equal(result.data.provider, 'lrcRed');
            assert.equal(result.data.synced, true);
            assert.equal(result.data.lines?.[0]?.time, 5000);
        }
    });
    await t.test('prioritizes synced lyrics and falls back to next provider if first is plain', async () => {
        const manager = new LyricsManager(createMockContext());
        let lrcRedCalled = false;
        let lrclibCalled = false;
        // lrcRed only has plain lyrics
        manager.lyricsSources.set('lrcRed', createMockSource(getPlainResult('LrcRed Plain'), () => {
            lrcRedCalled = true;
        }));
        // lrclib has synced lyrics
        manager.lyricsSources.set('lrclib', createMockSource(getSyncedResult('LRCLIB Synced'), () => {
            lrclibCalled = true;
        }));
        const result = await manager.loadLyrics({
            info: {
                title: 'Test Song',
                author: 'Test Artist',
                sourceName: 'spotify',
                uri: 'spotify:track:test'
            }
        });
        assert.equal(lrcRedCalled, true);
        assert.equal(lrclibCalled, true);
        assert.equal(result.loadType, 'lyrics');
        if (result.loadType === 'lyrics') {
            assert.equal(result.data.provider, 'lrclib');
            assert.equal(result.data.synced, true);
            assert.equal(result.data.lines?.[0]?.time, 5000);
        }
    });
    await t.test('falls back to plain lyrics if no provider has synced lyrics', async () => {
        const manager = new LyricsManager(createMockContext());
        let lrcRedCalled = false;
        let lrclibCalled = false;
        // lrcRed has plain lyrics
        manager.lyricsSources.set('lrcRed', createMockSource(getPlainResult('LrcRed Plain'), () => {
            lrcRedCalled = true;
        }));
        // lrclib has empty lyrics
        manager.lyricsSources.set('lrclib', createMockSource({ loadType: 'empty', data: {} }, () => {
            lrclibCalled = true;
        }));
        const result = await manager.loadLyrics({
            info: {
                title: 'Test Song',
                author: 'Test Artist',
                sourceName: 'spotify',
                uri: 'spotify:track:test'
            }
        });
        assert.equal(lrcRedCalled, true);
        assert.equal(lrclibCalled, true);
        assert.equal(result.loadType, 'lyrics');
        if (result.loadType === 'lyrics') {
            assert.equal(result.data.provider, 'lrcRed');
            assert.equal(result.data.synced, false);
            assert.equal(result.data.lines?.[0]?.text, 'Line 1');
        }
    });
    await t.test('returns empty when all providers return empty', async () => {
        const manager = new LyricsManager(createMockContext());
        manager.lyricsSources.set('lrcRed', createMockSource({ loadType: 'empty', data: {} }));
        manager.lyricsSources.set('lrclib', createMockSource({ loadType: 'empty', data: {} }));
        const result = await manager.loadLyrics({
            info: {
                title: 'Test Song',
                author: 'Test Artist',
                sourceName: 'spotify',
                uri: 'spotify:track:test'
            }
        });
        assert.equal(result.loadType, 'empty');
    });
    await t.test('supports onlyCaptions request', async () => {
        const manager = new LyricsManager(createMockContext('youtube'));
        manager.lyricsSources.set('youtube', createMockSource(getSyncedResult()));
        const result = await manager.loadLyrics({
            info: {
                title: 'Test Video',
                author: 'Test Creator',
                sourceName: 'youtube',
                uri: 'youtube:video:test'
            }
        }, undefined, false, undefined, 'onlyCaptions');
        assert.equal(result.loadType, 'lyrics');
        if (result.loadType === 'lyrics') {
            assert.equal(result.data.kind, 'captions');
            assert.equal(result.data.synced, true);
            assert.equal(result.data.lines?.[0]?.time, 5000);
        }
    });
    await t.test('requestedSource is case-insensitive (e.g. "lrcred" matches "lrcRed")', async () => {
        const manager = new LyricsManager(createMockContext());
        manager.lyricsSources.set('lrcRed', createMockSource(getSyncedResult('LrcRed Result')));
        const result = await manager.loadLyrics({
            info: {
                title: 'Test Song',
                author: 'Test Artist',
                sourceName: 'spotify',
                uri: 'spotify:track:test'
            }
        }, undefined, false, 'lrcred');
        assert.equal(result.loadType, 'lyrics');
        if (result.loadType === 'lyrics') {
            assert.equal(result.data.name, 'LrcRed Result');
            assert.equal(result.data.provider, 'lrcred');
        }
    });
    await t.test('supports onlyCaptions for ytmusic tracks by resolving to youtube provider', async () => {
        const manager = new LyricsManager(createMockContext('ytmusic'));
        manager.lyricsSources.set('youtube', createMockSource(getSyncedResult()));
        const result = await manager.loadLyrics({
            info: {
                title: 'Test Music Video',
                author: 'Test Artist',
                sourceName: 'ytmusic',
                uri: 'ytmusic:video:test'
            }
        }, undefined, false, undefined, 'onlyCaptions');
        assert.equal(result.loadType, 'lyrics');
        if (result.loadType === 'lyrics') {
            assert.equal(result.data.provider, 'youtube');
            assert.equal(result.data.kind, 'captions');
            assert.equal(result.data.synced, true);
        }
    });
    await t.test('skips youtube provider for non-youtube tracks during fallback loop without calling it', async () => {
        const manager = new LyricsManager(createMockContext('spotify'));
        let youtubeCalled = false;
        manager.lyricsSources.set('youtube', createMockSource(getSyncedResult('YT'), () => {
            youtubeCalled = true;
        }));
        const result = await manager.loadLyrics({
            info: {
                title: 'Test Track',
                author: 'Test Artist',
                sourceName: 'spotify',
                uri: 'spotify:track:test'
            }
        });
        assert.equal(youtubeCalled, false);
        assert.equal(result.loadType, 'empty');
    });
});
test('loadLyrics - getTypeFromQuery parameter parsing', async (t) => {
    await t.test('getTypeFromQuery only handles onlycaptions and lyrics', () => {
        assert.equal(getTypeFromQuery(new URL('http://localhost/loadlyrics?type=onlycaptions')), 'onlyCaptions');
        assert.equal(getTypeFromQuery(new URL('http://localhost/loadlyrics?type=captions')), 'onlyCaptions');
        assert.equal(getTypeFromQuery(new URL('http://localhost/loadlyrics?type=lyrics')), 'lyrics');
        assert.equal(getTypeFromQuery(new URL('http://localhost/loadlyrics?format=plain')), undefined);
        assert.equal(getTypeFromQuery(new URL('http://localhost/loadlyrics?type=synced')), undefined);
        assert.equal(getTypeFromQuery(new URL('http://localhost/loadlyrics?type=plain')), undefined);
    });
});
test('loadLyrics - getLoadLyricsRuntime contract validation', async (t) => {
    await t.test('accepts cluster primary runtime with sourceWorkerManager only', () => {
        const runtime = getLoadLyricsRuntime({
            sourceWorkerManager: { delegate: () => true },
            workerManager: null,
            lyrics: null
        });
        assert.ok(runtime !== null);
    });
    await t.test('accepts cluster worker runtime with workerManager only', () => {
        const runtime = getLoadLyricsRuntime({
            sourceWorkerManager: null,
            workerManager: { execute: async () => ({}) },
            lyrics: null
        });
        assert.ok(runtime !== null);
    });
    await t.test('accepts standalone runtime with lyrics manager only', () => {
        const runtime = getLoadLyricsRuntime({
            sourceWorkerManager: null,
            workerManager: null,
            lyrics: { loadLyrics: async () => ({}) }
        });
        assert.ok(runtime !== null);
    });
    await t.test('rejects runtime when all lyrics execution mechanisms are missing', () => {
        const runtime = getLoadLyricsRuntime({
            sourceWorkerManager: null,
            workerManager: null,
            lyrics: null
        });
        assert.equal(runtime, null);
    });
});
test('loadLyrics - static text field preservation from provider', async (t) => {
    await t.test('preserves provider-supplied data.text with natural stanzas', async () => {
        const manager = new LyricsManager(createMockContext());
        const providerText = 'Line 1\nLine 2\n\nLine 3\nLine 4';
        manager.lyricsSources.set('mock', createMockSource({
            loadType: 'lyrics',
            data: {
                name: 'Test Song',
                synced: true,
                lines: [
                    { text: 'Line 1', time: 1000, duration: 2000 },
                    { text: 'Line 2', time: 3000, duration: 2000 },
                    { text: 'Line 3', time: 5000, duration: 2000 },
                    { text: 'Line 4', time: 7000, duration: 2000 }
                ],
                text: providerText
            }
        }));
        const result = await manager.loadLyrics({
            info: {
                title: 'Test Song',
                author: 'Test Artist',
                sourceName: 'spotify',
                uri: 'spotify:track:test'
            }
        });
        assert.equal(result.loadType, 'lyrics');
        if (result.loadType === 'lyrics') {
            assert.equal(result.data.text, providerText);
        }
    });
});
test("lyrics providers - static text and stanza extraction", async (t) => {
    await t.test("LrcRedLyrics parses TTML stanzas and sections directly from provider markup", () => {
        const provider = new LrcRedLyrics({ options: {} });
        const ttml = `<tt xmlns="http://www.w3.org/ns/ttml" xmlns:lrc="https://lrc.red/ns">
<body>
<div begin="00:01.000" end="00:05.000" lrc:songPart="Verse">
  <p begin="00:01.000" end="00:03.000"><span>Line 1</span></p>
  <p begin="00:03.000" end="00:05.000"><span>Line 2</span></p>
</div>
<div begin="00:06.000" end="00:10.000" lrc:songPart="Chorus">
  <p begin="00:06.000" end="00:08.000"><span>Line 3</span></p>
  <p begin="00:08.000" end="00:10.000"><span>Line 4</span></p>
</div>
</body>
</tt>`;
        const parsed = provider._parseTtml(ttml);
        assert.equal(parsed.text, "Line 1\nLine 2\n\nLine 3\nLine 4");
        assert.equal(parsed.lines.length, 4);
        assert.equal(parsed.lines[0].section, "Verse");
        assert.equal(parsed.lines[2].section, "Chorus");
    });
    await t.test("LrcRedLyrics parses bare seconds and nested background spans", () => {
        const provider = new LrcRedLyrics({ options: {} });
        const ttml = `<tt xmlns="http://www.w3.org/ns/ttml" xmlns:ttm="http://www.w3.org/ns/ttml#metadata" xmlns:lrc="https://lrc.red/ns">
<body>
<div begin="5.752" end="10.500" lrc:songPart="Verse">
  <p begin="5.752" end="8.000">
    <span begin="5.752" end="6.500">Take</span>
    <span ttm:role="x-bg"><span begin="6.500" end="8.000">(me)</span></span>
  </p>
</div>
</body>
</tt>`;
        const parsed = provider._parseTtml(ttml);
        assert.equal(parsed.lines.length, 1);
        assert.equal(parsed.lines[0].time, 5752);
        assert.equal(parsed.lines[0].duration, 2248);
        assert.equal(parsed.lines[0].words?.length, 2);
        assert.equal(parsed.lines[0].words?.[0]?.text, "Take");
        assert.equal(parsed.lines[0].words?.[0]?.time, 5752);
        assert.equal(parsed.lines[0].words?.[1]?.text, "(me)");
        assert.equal(parsed.lines[0].words?.[1]?.time, 6500);
    });
    await t.test("LRCLIBLyrics extracts plainLyrics as static text with natural stanzas", () => {
        const provider = new LRCLIBLyrics({ options: {} });
        const result = provider.buildLyricsResult({
            id: 123,
            trackName: "Song",
            artistName: "Artist",
            instrumental: false,
            syncedLyrics: "[00:01.00] Line 1\n[00:03.00] Line 2",
            plainLyrics: "Line 1\nLine 2\n\nLine 3\nLine 4"
        });
        assert.equal(result.loadType, "lyrics");
        assert.equal(result.data.text, "Line 1\nLine 2\n\nLine 3\nLine 4");
    });
    await t.test("LRCLIBLyrics does not synthesize text when plainLyrics is absent", () => {
        const provider = new LRCLIBLyrics({ options: {} });
        const result = provider.buildLyricsResult({
            id: 123,
            trackName: "Song",
            artistName: "Artist",
            instrumental: false,
            syncedLyrics: "[00:01.00] Line 1\n[00:03.00] Line 2"
        });
        assert.equal(result.loadType, "lyrics");
        assert.equal(result.data.text, undefined);
    });
});
