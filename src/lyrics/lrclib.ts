import type {
  LyricsFormat,
  LyricsLine,
  LyricsResult,
  TrackInfo
} from '../typings/lyrics/lyrics.types.ts'
import type { HttpProxyConfig } from '../typings/utils.types.ts'
import { logger, makeRequest } from '../utils.ts'

const CLEAN_PATTERNS = [
  /\s*\([^)]*(?:official|lyrics?|video|audio|mv|visualizer|color\s*coded|hd|4k|prod\.)[^)]*\)/gi,
  /\s*\[[^\]]*(?:official|lyrics?|video|audio|mv|visualizer|color\s*coded|hd|4k|prod\.)[^\]]*\]/gi,
  /\s*-\s*Topic$/i,
  /VEVO$/i
] as const

const FEAT_PATTERN = /\s*[([]\s*(?:ft\.?|feat\.?|featuring)\s+[^)\]]+[)\]]/gi
const TIME_TAG_PATTERN = /\[(\d+):(\d{2})(?:\.(\d{2,3}))?\]/g
const SEPARATORS = [' - ', ' – ', ' — '] as const

/**
 * Primitive JSON-compatible data types.
 */
type JsonValue = string | number | boolean | null | JsonRecord | JsonValue[]

/**
 * Key-value mapping of JSON serializable data.
 */
interface JsonRecord {
  [key: string]: JsonValue | undefined
}

/**
 * Normalized track payload structure returned by LRCLIB search responses.
 */
interface LRCLibSearchItem {
  /**
   * Unique track identifier assigned by LRCLIB.
   */
  id: number

  /**
   * Primary title of the resolved song.
   */
  trackName: string

  /**
   * Display name of the performing artist.
   */
  artistName: string

  /**
   * Associated album title if available.
   */
  albumName?: string

  /**
   * Track playback duration in whole seconds.
   */
  duration?: number

  /**
   * Whether the track is classified as purely instrumental without lyrics.
   */
  instrumental: boolean

  /**
   * Raw LRC string with bracketed timestamps for synchronized display.
   */
  syncedLyrics?: string

  /**
   * Plain text representation of the song lyrics.
   */
  plainLyrics?: string
}

/**
 * Intermediate extraction result when analyzing a raw query for artist/title components.
 */
interface ParsedTrackQuery {
  /**
   * Cleaned title string without decorator brackets.
   */
  title: string

  /**
   * Discovered artist name if separated by delimiter patterns.
   */
  artist?: string
}

/**
 * Minimal NodeLink application context required for LRCLIB requests.
 */
type LRCLibNodeLink = {
  options: {
    lyrics?: {
      lrclib?: {
        proxy?: HttpProxyConfig | HttpProxyConfig[] | string
      }
    }
  }
}

/**
 * Cleans arbitrary noise from track metadata strings.
 *
 * @param text - Raw text to clean.
 * @param aggressive - Whether to apply noise tags removal.
 * @returns Sanitized string.
 */
function cleanMetadata(text: string, aggressive = true): string {
  let result = text.trim()
  if (aggressive) {
    for (const pattern of CLEAN_PATTERNS) {
      result = result.replace(pattern, '')
    }
  }
  result = result.replace(FEAT_PATTERN, '')
  return result.replace(/\s+/g, ' ').trim()
}

/**
 * Extracts and isolates the artist from title strings containing separators.
 *
 * @param raw - Raw title string potentially holding artist prefix.
 * @returns Cleaned title and resolved artist string if found.
 */
function parseTrackQuery(raw: string): ParsedTrackQuery {
  const cleaned = cleanMetadata(raw, true)

  for (const sep of SEPARATORS) {
    const index = cleaned.indexOf(sep)
    if (index !== -1) {
      const artist = cleaned.slice(0, index).trim()
      const title = cleaned.slice(index + sep.length).trim()
      if (artist.length > 0 && title.length > 0) {
        return {
          title: cleanMetadata(title, true),
          artist: cleanMetadata(artist, false)
        }
      }
    }
  }

  return { title: cleanMetadata(cleaned, true) }
}

/**
 * Converts a text string into an alphanumeric lowercase form for loose equality tests.
 *
 * @param text - Candidate string.
 * @returns Normalized token string.
 */
function normalizeComparableText(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
}

/**
 * Evaluates whether a raw candidate value qualifies as a generic JSON record.
 *
 * @param value - Candidate input.
 * @returns Guarded record or null.
 */
function getRecordFromValue(value: unknown): JsonRecord | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return null
  }

  return value as JsonRecord
}

/**
 * Safely extracts a nested member from an unknown record.
 *
 * @param record - Target object.
 * @param key - Property lookup identifier.
 * @returns Value or undefined if missing.
 */
function getRecordValue(
  record: JsonRecord | null,
  key: string
): JsonValue | undefined {
  if (!record || !(key in record)) {
    return undefined
  }

  return record[key]
}

/**
 * Extracts string values while ensuring string type narrowing.
 *
 * @param value - Candidate input.
 * @returns Concrete string or undefined.
 */
function getString(value: unknown): string | undefined {
  return typeof value === 'string' ? value : undefined
}

/**
 * Extracts boolean values while ensuring boolean type narrowing.
 *
 * @param value - Candidate input.
 * @returns Concrete boolean or undefined.
 */
function getBoolean(value: unknown): boolean | undefined {
  return typeof value === 'boolean' ? value : undefined
}

/**
 * Deserializes an HTTP search payload into an array of strictly typed items.
 *
 * @param payload - Raw search response body.
 * @returns Collection of normalized LRCLIB items.
 */
function parseSearchResults(payload: unknown): LRCLibSearchItem[] {
  const rawList = Array.isArray(payload)
    ? payload
    : typeof payload === 'string'
      ? (JSON.parse(payload) as unknown[])
      : []

  const results: LRCLibSearchItem[] = []

  for (const entry of rawList) {
    const record = getRecordFromValue(entry)
    const trackName = getString(getRecordValue(record, 'trackName'))
    const artistName = getString(getRecordValue(record, 'artistName'))

    if (!record || !trackName || !artistName) {
      continue
    }

    results.push({
      id: Number(getRecordValue(record, 'id') ?? 0),
      trackName,
      artistName,
      albumName: getString(getRecordValue(record, 'albumName')),
      duration: Number(getRecordValue(record, 'duration') ?? 0),
      instrumental: getBoolean(getRecordValue(record, 'instrumental')) ?? false,
      syncedLyrics: getString(getRecordValue(record, 'syncedLyrics')),
      plainLyrics: getString(getRecordValue(record, 'plainLyrics'))
    })
  }

  return results
}

/**
 * Flattens thrown errors into simple readable string messages.
 *
 * @param error - Thrown failure.
 * @returns Human-readable message.
 */
function getErrorMessage(error: Error | string): string {
  return error instanceof Error ? error.message : String(error)
}

/**
 * LRCLIB lyrics provider implementation.
 */
export default class LRCLIBLyrics {
  /**
   * Reference to the parent NodeLink instance configuration.
   */
  public readonly nodelink: LRCLibNodeLink
  private proxyIndex = 0

  /**
   * Creates an instance of the LRCLIB lyrics provider.
   *
   * @param nodelink - Application runtime options.
   */
  public constructor(nodelink: LRCLibNodeLink) {
    this.nodelink = nodelink
  }

  /**
   * Prepares and initializes the provider.
   *
   * @returns Always resolves to true.
   */
  public async setup(): Promise<boolean> {
    return true
  }

  private getProxy(): HttpProxyConfig | undefined {
    const sourceConfig = this.nodelink.options.lyrics?.lrclib
    const custom =
      typeof sourceConfig === 'object' && sourceConfig !== null
        ? (
            sourceConfig as {
              proxy?: HttpProxyConfig | HttpProxyConfig[] | string
            }
          ).proxy
        : undefined

    if (Array.isArray(custom)) {
      if (custom.length === 0) return undefined
      const selected = custom[this.proxyIndex % custom.length]
      this.proxyIndex = (this.proxyIndex + 1) % custom.length
      return typeof selected === 'string' ? { url: selected } : selected
    }

    if (typeof custom === 'string') return { url: custom }
    if (custom) return custom
    return undefined
  }

  private reportProxy(
    _proxy: HttpProxyConfig | undefined,
    _success: boolean,
    _statusCode: number
  ): void {
    // LRCLIB proxy reporting placeholder
  }

  /**
   * Parses an LRC string into structured line objects.
   *
   * @param lrcText - Raw bracketed LRC string.
   * @returns Formatted lines with relative durations.
   */
  private parseLrc(lrcText?: string): LyricsLine[] {
    if (!lrcText) return []

    const lines: LyricsLine[] = []
    const rawLines = lrcText.split('\n')

    for (const rawLine of rawLines) {
      const timestamps: number[] = []
      let match: RegExpExecArray | null

      TIME_TAG_PATTERN.lastIndex = 0
      while ((match = TIME_TAG_PATTERN.exec(rawLine)) !== null) {
        const minutes = Number.parseInt(match[1] || '0', 10)
        const seconds = Number.parseInt(match[2] || '0', 10)
        const millisecondsText = match[3] || '0'
        const milliseconds = Number.parseInt(
          millisecondsText.padEnd(3, '0').slice(0, 3),
          10
        )

        timestamps.push(minutes * 60 * 1000 + seconds * 1000 + milliseconds)
      }

      if (timestamps.length === 0) continue

      const text = rawLine.replace(TIME_TAG_PATTERN, '').trim()
      const isInstrumental =
        text.toLowerCase() === 'instrumental' ||
        text.toLowerCase() === '[instrumental]' ||
        text.length === 0

      for (const time of timestamps) {
        lines.push({
          time,
          duration: 0,
          text,
          kind: isInstrumental ? 'instrumental' : 'lyric'
        })
      }
    }

    return this.applyLineDurations(lines)
  }

  /**
   * Parses flat line-break separated text into untimed lyric lines.
   *
   * @param plainText - Unformatted lyrics.
   * @returns Array of lines with zero timestamps.
   */
  private parsePlainLyrics(plainText?: string): LyricsLine[] {
    if (!plainText) return []

    return plainText
      .split('\n')
      .map((line) => line.trim())
      .filter((line) => line.length > 0)
      .map((text) => ({
        time: 0,
        duration: 0,
        text,
        kind: 'lyric'
      }))
  }

  /**
   * Derives line durations based on intervals to following lines.
   *
   * @param lines - Ordered input lines.
   * @returns Lines with enriched duration attributes.
   */
  private applyLineDurations(lines: LyricsLine[]): LyricsLine[] {
    const sortedLines = [...lines].sort((a, b) => a.time - b.time)

    for (let index = 0; index < sortedLines.length; index++) {
      const currentLine = sortedLines[index]
      const nextLine = sortedLines[index + 1]

      if (!currentLine) continue

      currentLine.duration = nextLine
        ? Math.max(0, nextLine.time - currentLine.time)
        : 5000
    }

    return sortedLines
  }

  /**
   * Evaluates and picks the most relevant result item from a search result list.
   *
   * @param results - Array of parsed search items.
   * @param title - Query title.
   * @param artist - Query artist.
   * @returns Match with highest title and artist relevance.
   */
  private selectBestMatch(
    results: LRCLibSearchItem[],
    title: string,
    artist: string
  ): LRCLibSearchItem | null {
    const normalizedTitle = normalizeComparableText(title)
    const normalizedArtist = normalizeComparableText(artist)

    const exactTrackAndArtist = results.find(
      (item) =>
        normalizeComparableText(item.trackName) === normalizedTitle &&
        normalizeComparableText(item.artistName) === normalizedArtist &&
        !item.instrumental
    )
    if (exactTrackAndArtist) return exactTrackAndArtist

    const exactTrack = results.find(
      (item) =>
        normalizeComparableText(item.trackName) === normalizedTitle &&
        !item.instrumental
    )
    if (exactTrack) return exactTrack

    return results[0] ?? null
  }

  /**
   * Converts a resolved search item into a standard lyrics result payload.
   *
   * @param match - Chosen LRCLIB search item.
   * @param format - Requested output format (synced or plain).
   * @returns Lyrics result or an empty payload when the item has no lyrics.
   */
  private buildLyricsResult(
    match: LRCLibSearchItem,
    format: LyricsFormat = 'synced'
  ): LyricsResult {
    if (format === 'synced') {
      if (match.syncedLyrics) {
        const lines = this.parseLrc(match.syncedLyrics)

        if (lines.length > 0) {
          return {
            loadType: 'lyrics',
            data: {
              name: match.trackName,
              synced: true,
              lines
            }
          }
        }
      }

      return { loadType: 'empty', data: {} }
    }

    if (match.plainLyrics) {
      const lines = this.parsePlainLyrics(match.plainLyrics)

      if (lines.length > 0) {
        return {
          loadType: 'lyrics',
          data: {
            name: match.trackName,
            synced: false,
            lines
          }
        }
      }
    }

    if (match.syncedLyrics) {
      const lines = this.parseLrc(match.syncedLyrics)

      if (lines.length > 0) {
        return {
          loadType: 'lyrics',
          data: {
            name: match.trackName,
            synced: false,
            lines: lines.map((line) => ({
              ...line,
              time: 0,
              duration: 0,
              words: []
            }))
          }
        }
      }
    }

    return { loadType: 'empty', data: {} }
  }

  /**
   * Fetches lyrics for a decoded track using LRCLIB's search API.
   *
   * The provider first normalizes the incoming title/artist, then searches
   * LRCLIB, selects the best non-instrumental match, and finally converts
   * either synced or plain lyrics into the manager's unified format.
   *
   * @param trackInfo - Minimal decoded track metadata from the player.
   * @param _language - Optional target language.
   * @param format - Desired lyrics format (synced or plain).
   * @returns Lyrics payload, empty result, or structured error response.
   */
  public async getLyrics(
    trackInfo: TrackInfo,
    _language?: string,
    format: LyricsFormat = 'synced'
  ): Promise<LyricsResult> {
    const parsedTrack = parseTrackQuery(trackInfo.title)
    const sanitizedAuthor = cleanMetadata(trackInfo.author, false)
    const artist = parsedTrack.artist ?? sanitizedAuthor
    const title = parsedTrack.artist
      ? parsedTrack.title
      : cleanMetadata(trackInfo.title, true)
    const query = `${title} ${artist}`.trim()

    try {
      const proxy = this.getProxy()
      const headers = {
        accept: 'application/json, text/plain, */*',
        'accept-language': 'pt-BR,pt;q=0.9,en-US;q=0.8,en;q=0.7',
        'user-agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
        'sec-fetch-dest': 'empty',
        'sec-fetch-mode': 'cors',
        'sec-fetch-site': 'same-origin'
      }
      const request = async (url: string) =>
        makeRequest(url, {
          method: 'GET',
          headers: { ...headers, Referer: 'https://lrclib.net/' },
          proxy,
          network: proxy ? { proxy } : undefined
        })
      let response
      const id =
        typeof trackInfo.identifier === 'string'
          ? trackInfo.identifier
          : undefined
      if (id && /^\d+$/.test(id)) {
        response = await request(`https://lrclib.net/api/get/${id}`)
      }
      if (!response || response.statusCode !== 200 || response.error) {
        const params = new URLSearchParams({
          track_name: title,
          artist_name: artist
        })
        if (trackInfo.albumName) params.set('album_name', trackInfo.albumName)
        if (trackInfo.length)
          params.set('duration', String(Math.round(trackInfo.length / 1000)))
        response = await request(`https://lrclib.net/api/get?${params}`)
      }

      if (response?.statusCode === 200 && !response.error) {
        this.reportProxy(proxy, true, response.statusCode)
        const directBody =
          typeof response.body === 'string'
            ? (JSON.parse(response.body) as JsonValue)
            : (response.body as JsonValue)
        const direct = parseSearchResults([directBody])[0]
        if (direct) {
          const directResult = this.buildLyricsResult(direct, format)
          if (directResult.loadType === 'lyrics') return directResult
        }
      }
      const searchResponse = await makeRequest(
        `https://lrclib.net/api/search?q=${encodeURIComponent(query)}`,
        {
          method: 'GET',
          headers: { ...headers, Referer: 'https://lrclib.net/' },
          proxy,
          network: proxy ? { proxy } : undefined
        }
      )

      if (searchResponse.error) {
        throw new Error(searchResponse.error)
      }

      if (searchResponse.statusCode !== 200) {
        throw new Error(
          `Unexpected LRCLIB status code: ${searchResponse.statusCode}`
        )
      }

      this.reportProxy(proxy, true, searchResponse.statusCode)
      const results = parseSearchResults(
        searchResponse.body as
          | string
          | JsonValue
          | JsonValue[]
          | null
          | undefined
      )

      if (results.length === 0) {
        return { loadType: 'empty', data: {} }
      }

      const bestMatch = this.selectBestMatch(results, title, artist)

      if (!bestMatch) {
        return { loadType: 'empty', data: {} }
      }

      return this.buildLyricsResult(bestMatch, format)
    } catch (error) {
      const message = getErrorMessage(
        error instanceof Error ? error : String(error)
      )

      logger(
        'error',
        'Lyrics',
        `Failed to fetch lyrics from LRCLIB: ${message}`
      )

      return {
        loadType: 'error',
        data: {
          message,
          severity: 'fault'
        }
      }
    }
  }
}
