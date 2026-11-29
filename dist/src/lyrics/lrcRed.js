import { logger, makeRequest } from '../utils.js';
const CLEAN_PATTERNS = [
    /\s*\([^)]*(?:official|lyrics?|video|audio|mv|visualizer|color\s*coded|hd|4k|prod\.)[^)]*\)/gi,
    /\s*\[[^\]]*(?:official|lyrics?|video|audio|mv|visualizer|color\s*coded|hd|4k|prod\.)[^\]]*\]/gi,
    /\s*-\s*Topic$/i,
    /VEVO$/i
];
const safeParseJson = (value) => {
    if (typeof value !== 'string')
        return value;
    try {
        return JSON.parse(value);
    }
    catch {
        return null;
    }
};
const cleanMetadata = (text) => {
    let result = (text ?? '').trim();
    for (const pattern of CLEAN_PATTERNS) {
        result = result.replace(pattern, '');
    }
    result = result.replace(/\s*[([]\s*(?:ft\.?|feat\.?|featuring)\s+[^)\]]+[)\]]/gi, '');
    return result.replace(/\s+/g, ' ').trim();
};
export default class LrcRedLyrics {
    nodelink;
    proxyIndex = 0;
    constructor(nodelink) {
        this.nodelink = nodelink;
    }
    _getProxy() {
        const sourceConfig = this.nodelink.options.lyrics?.lrcRed;
        const custom = typeof sourceConfig === 'object' && sourceConfig !== null
            ? sourceConfig.proxy
            : undefined;
        if (Array.isArray(custom)) {
            if (custom.length === 0)
                return undefined;
            const item = custom[this.proxyIndex % custom.length];
            this.proxyIndex = (this.proxyIndex + 1) % custom.length;
            return typeof item === 'string' ? { url: item } : item;
        }
        if (typeof custom === 'string')
            return { url: custom };
        if (custom)
            return custom;
        return this.nodelink.proxyManager?.getBestProxy('lrcRed')?.target;
    }
    _reportProxy(proxy, success, statusCode) {
        if (proxy?.url) {
            this.nodelink.proxyManager?.report?.(proxy.url, success, statusCode);
        }
    }
    _parseTtml(ttml) {
        const decode = (value) => value.replace(/&(#x[\da-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (entity, token) => {
            const named = {
                amp: '&',
                lt: '<',
                gt: '>',
                quot: '"',
                apos: "'"
            };
            if (token[0] !== '#')
                return named[token.toLowerCase()] ?? entity;
            const code = token[1]?.toLowerCase() === 'x'
                ? Number.parseInt(token.slice(2), 16)
                : Number.parseInt(token.slice(1), 10);
            return Number.isFinite(code) ? String.fromCodePoint(code) : entity;
        });
        const timeMs = (value) => {
            if (!value)
                return null;
            const raw = value.trim();
            if (/^\d+(?:\.\d+)?ms$/i.test(raw))
                return Math.round(Number.parseFloat(raw));
            if (/^\d+(?:\.\d+)?s$/i.test(raw))
                return Math.round(Number.parseFloat(raw) * 1000);
            const parts = raw.split(':').map(Number);
            if (parts.some((part) => !Number.isFinite(part)))
                return null;
            if (parts.length === 1 && parts[0] !== undefined)
                return Math.round(parts[0] * 1000);
            const [hoursOrMinutes, minutesOrSeconds, seconds] = parts;
            if (parts.length === 2 &&
                hoursOrMinutes !== undefined &&
                minutesOrSeconds !== undefined)
                return Math.round((hoursOrMinutes * 60 + minutesOrSeconds) * 1000);
            if (parts.length === 3 &&
                hoursOrMinutes !== undefined &&
                minutesOrSeconds !== undefined &&
                seconds !== undefined)
                return Math.round((hoursOrMinutes * 3600 + minutesOrSeconds * 60 + seconds) * 1000);
            return null;
        };
        const lines = [];
        const stanzas = [];
        let currentStanza = [];
        const sectionStack = [];
        const tokens = /<div\b([^>]*)>|<\/div>|<p\b([^>]*)>([\s\S]*?)<\/p>/gi;
        let token = tokens.exec(ttml);
        while (token) {
            if (token[0].startsWith('</div')) {
                sectionStack.pop();
                if (currentStanza.length > 0) {
                    stanzas.push(currentStanza.join('\n'));
                    currentStanza = [];
                }
                token = tokens.exec(ttml);
                continue;
            }
            if (token[1] !== undefined && token[2] === undefined) {
                if (currentStanza.length > 0) {
                    stanzas.push(currentStanza.join('\n'));
                    currentStanza = [];
                }
                if (!token[1].trimEnd().endsWith('/')) {
                    const songPart = token[1].match(/\b(?:itunes|lrc):songPart=["']([^"']+)["']/i)?.[1];
                    sectionStack.push(songPart?.trim() || undefined);
                }
                token = tokens.exec(ttml);
                continue;
            }
            const attrs = token[2] ?? '';
            const body = token[3] ?? '';
            const start = timeMs(attrs.match(/\bbegin=['"]([^'"]+)['"]/i)?.[1]) ?? 0;
            const end = timeMs(attrs.match(/\bend=['"]([^'"]+)['"]/i)?.[1]);
            const section = attrs.match(/\b(?:itunes|lrc):songPart=["']([^"']+)["']/i)?.[1]?.trim() ||
                [...sectionStack].reverse().find(Boolean);
            const isBackground = /\bttm:role=["']x-bg["']/i.test(attrs);
            const words = [];
            let text = '';
            let cursor = 0;
            const spans = /<span\b([^>]*)>([^<]+)<\/span>/gi;
            let span = spans.exec(body);
            while (span) {
                text += decode(body.slice(cursor, span.index).replace(/<[^>]+>/g, ''));
                const rawWord = decode((span[2] ?? '').replace(/<[^>]+>/g, ''));
                const wordText = rawWord.trim();
                const spanAttrs = span[1] ?? '';
                const wordStart = timeMs(spanAttrs.match(/\bbegin=['"]([^'"]+)['"]/i)?.[1]);
                const wordEnd = timeMs(spanAttrs.match(/\bend=['"]([^'"]+)['"]/i)?.[1]);
                if (wordText) {
                    text += rawWord;
                    if (wordStart !== null)
                        words.push({
                            text: wordText,
                            time: wordStart,
                            duration: wordEnd === null ? 0 : Math.max(0, wordEnd - wordStart)
                        });
                }
                cursor = span.index + span[0].length;
                span = spans.exec(body);
            }
            text += decode(body.slice(cursor).replace(/<[^>]+>/g, ''));
            text = text.replace(/\s+/g, ' ').trim();
            if (text) {
                lines.push({
                    text,
                    time: start,
                    duration: end === null ? 0 : Math.max(0, end - start),
                    ...(words.length ? { words } : {}),
                    ...(section ? { section } : {}),
                    ...(isBackground ? { isBackground: true } : {})
                });
                currentStanza.push(text);
            }
            token = tokens.exec(ttml);
        }
        if (currentStanza.length > 0) {
            stanzas.push(currentStanza.join('\n'));
        }
        const sortedLines = lines.sort((left, right) => left.time - right.time);
        const text = stanzas.length > 0 ? stanzas.join('\n\n') : undefined;
        return { lines: sortedLines, text };
    }
    async setup() {
        return true;
    }
    async getLyrics(track, _language) {
        const proxy = this._getProxy();
        const headers = {
            accept: 'application/json, text/plain, */*',
            'accept-language': 'pt-BR,pt;q=0.9,en-US;q=0.8,en;q=0.7',
            'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
            'sec-fetch-dest': 'empty',
            'sec-fetch-mode': 'cors',
            'sec-fetch-site': 'same-origin'
        };
        const request = async (url, referer = 'https://lrc.red/') => makeRequest(url, {
            method: 'GET',
            headers: { ...headers, Referer: referer },
            proxy,
            network: proxy ? { proxy } : undefined
        });
        try {
            let isrc = track.isrc?.trim();
            if (!isrc) {
                const cleanTitle = cleanMetadata(track.title);
                const cleanAuthor = cleanMetadata(track.author);
                const q = encodeURIComponent(`${cleanAuthor} ${cleanTitle}`.trim());
                const search = await request(`https://lrc.red/search.json?q=${q}`);
                if (search.error || search.statusCode !== 200) {
                    this._reportProxy(proxy, false, search.statusCode ?? 0);
                    return { loadType: 'empty', data: {} };
                }
                this._reportProxy(proxy, true, search.statusCode ?? 200);
                const payload = safeParseJson(search.body);
                const hits = payload?.hits ?? [];
                const norm = (s) => (s ?? '')
                    .toLowerCase()
                    .replace(/[^\p{L}\p{N}]+/gu, ' ')
                    .trim();
                const normTitle = norm(cleanTitle);
                const normAuthor = norm(cleanAuthor);
                const best = hits.find((hit) => norm(hit.title) === normTitle &&
                    norm(hit.artist) === normAuthor) ??
                    hits.find((hit) => norm(hit.title) === normTitle ||
                        norm(hit.title) === norm(track.title));
                isrc = best?.isrc;
            }
            if (!isrc)
                return { loadType: 'empty', data: {} };
            const pageUrl = `https://lrc.red/s/${encodeURIComponent(isrc)}`;
            const detailResponse = await request(`${pageUrl}.json`, pageUrl);
            if (detailResponse.error || detailResponse.statusCode !== 200) {
                this._reportProxy(proxy, false, detailResponse.statusCode ?? 0);
                return { loadType: 'empty', data: {} };
            }
            this._reportProxy(proxy, true, detailResponse.statusCode ?? 200);
            const detail = safeParseJson(detailResponse.body);
            if (!detail?.files?.ttml)
                return { loadType: 'empty', data: {} };
            const lyricsResponse = await request(detail.files.ttml, pageUrl);
            if (lyricsResponse.error ||
                lyricsResponse.statusCode !== 200 ||
                typeof lyricsResponse.body !== 'string') {
                this._reportProxy(proxy, false, lyricsResponse.statusCode ?? 0);
                return { loadType: 'empty', data: {} };
            }
            this._reportProxy(proxy, true, lyricsResponse.statusCode ?? 200);
            const { lines, text } = this._parseTtml(lyricsResponse.body);
            if (!lines.length)
                return { loadType: 'empty', data: {} };
            const isSynced = typeof detail?.sync === 'string' && detail.sync.toLowerCase() !== 'none'
                ? true
                : lines.some((line) => line.time > 0 || (line.duration !== undefined && line.duration > 0));
            return {
                loadType: 'lyrics',
                data: {
                    name: detail?.title ?? track.title,
                    synced: isSynced,
                    lines,
                    ...(text ? { text } : {}),
                    attribution: {
                        name: 'lrc.red',
                        url: detail?.page ?? `https://lrc.red/s/${encodeURIComponent(isrc)}`
                    }
                }
            };
        }
        catch (error) {
            logger('debug', 'Lyrics', `lrc.red lookup failed: ${error instanceof Error ? error.message : String(error)}`);
            return { loadType: 'empty', data: {} };
        }
    }
}
