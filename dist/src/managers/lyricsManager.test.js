import { getFormatFromQuery, getTypeFromQuery } from '../api/loadLyrics.js';
import assert from 'node:assert/strict';
import test from 'node:test';
import LyricsManager from './lyricsManager.js';
const createMockContext = (trackSource = 'spotify') => ({
    options: {
        lyrics: {
            preferredSources: ['lrclib', 'youtube']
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
const createMockSource = (result) => ({
    setup: async () => true,
    getLyrics: async () => result
});
test('LyricsManager - format and type parameter support', async (t) => {
    const getSyncedResult = () => ({
        loadType: 'lyrics',
        data: {
            name: 'Synced Lyrics',
            synced: true,
            lines: [
                { text: 'Line 1', time: 5000, duration: 3000 },
                { text: 'Line 2', time: 8000, duration: 4000 }
            ]
        }
    });
    const getPlainResult = () => ({
        loadType: 'lyrics',
        data: {
            name: 'Plain Lyrics',
            synced: false,
            lines: [
                { text: 'Line 1', time: 0, duration: 0 },
                { text: 'Line 2', time: 0, duration: 0 }
            ]
        }
    });
    await t.test('returns synced lyrics when format="synced"', async () => {
        const manager = new LyricsManager(createMockContext());
        manager.lyricsSources.set('lrclib', createMockSource(getSyncedResult()));
        const result = await manager.loadLyrics({
            info: {
                title: 'Test Song',
                author: 'Test Artist',
                sourceName: 'spotify',
                uri: 'spotify:track:test'
            }
        }, undefined, false, undefined, 'lyrics', 'synced');
        assert.equal(result.loadType, 'lyrics');
        if (result.loadType === 'lyrics') {
            assert.equal(result.data.synced, true);
            assert.equal(result.data.lines?.[0]?.time, 5000);
        }
    });
    await t.test('returns empty when format="synced" and only plain lyrics exist', async () => {
        const manager = new LyricsManager(createMockContext());
        manager.lyricsSources.set('genius', createMockSource(getPlainResult()));
        const result = await manager.loadLyrics({
            info: {
                title: 'Test Song',
                author: 'Test Artist',
                sourceName: 'spotify',
                uri: 'spotify:track:test'
            }
        }, undefined, false, undefined, 'lyrics', 'synced');
        assert.equal(result.loadType, 'empty');
    });
    await t.test('converts synced lyrics to plain when format="plain"', async () => {
        const manager = new LyricsManager(createMockContext());
        manager.lyricsSources.set('lrclib', createMockSource(getSyncedResult()));
        const result = await manager.loadLyrics({
            info: {
                title: 'Test Song',
                author: 'Test Artist',
                sourceName: 'spotify',
                uri: 'spotify:track:test'
            }
        }, undefined, false, undefined, 'lyrics', 'plain');
        assert.equal(result.loadType, 'lyrics');
        if (result.loadType === 'lyrics') {
            assert.equal(result.data.synced, false);
            assert.equal(result.data.introEndMs, undefined);
            assert.equal(result.data.outroStartMs, undefined);
            assert.equal(result.data.lines?.[0]?.text, 'Line 1');
            assert.equal(result.data.lines?.[0]?.time, 0);
            assert.equal(result.data.lines?.[0]?.duration, 0);
        }
    });
    await t.test('converts onlyCaptions to plain when format="plain"', async () => {
        const manager = new LyricsManager(createMockContext('youtube'));
        manager.lyricsSources.set('youtube', createMockSource(getSyncedResult()));
        const result = await manager.loadLyrics({
            info: {
                title: 'Test Video',
                author: 'Test Creator',
                sourceName: 'youtube',
                uri: 'youtube:video:test'
            }
        }, undefined, false, undefined, 'onlyCaptions', 'plain');
        assert.equal(result.loadType, 'lyrics');
        if (result.loadType === 'lyrics') {
            assert.equal(result.data.kind, 'captions');
            assert.equal(result.data.synced, false);
            assert.equal(result.data.lines?.[0]?.time, 0);
        }
    });
});
test('loadLyrics - getFormatFromQuery and getTypeFromQuery parameter parsing', async (t) => {
    await t.test('detects format=synced and format=sync', () => {
        assert.equal(getFormatFromQuery(new URL('http://localhost/loadlyrics?format=synced')), 'synced');
        assert.equal(getFormatFromQuery(new URL('http://localhost/loadlyrics?format=sync')), 'synced');
    });
    await t.test('detects format=plain', () => {
        assert.equal(getFormatFromQuery(new URL('http://localhost/loadlyrics?format=plain')), 'plain');
    });
    await t.test('getTypeFromQuery only handles onlycaptions and lyrics', () => {
        assert.equal(getTypeFromQuery(new URL('http://localhost/loadlyrics?type=onlycaptions')), 'onlyCaptions');
        assert.equal(getTypeFromQuery(new URL('http://localhost/loadlyrics?type=captions')), 'onlyCaptions');
        assert.equal(getTypeFromQuery(new URL('http://localhost/loadlyrics?type=lyrics')), 'lyrics');
        assert.equal(getTypeFromQuery(new URL('http://localhost/loadlyrics?format=plain')), undefined);
        assert.equal(getTypeFromQuery(new URL('http://localhost/loadlyrics?type=synced')), undefined);
        assert.equal(getTypeFromQuery(new URL('http://localhost/loadlyrics?type=plain')), undefined);
    });
});
