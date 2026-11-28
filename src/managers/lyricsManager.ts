import fs from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { alignLyrics } from '../modules/lyricsAligner.ts'
import type { NodelinkConfig } from '../typings/config/config.types.ts'
import type { SourceResult } from '../typings/sources/source.types.ts'
import { logger } from '../utils.ts'

/**
 * Minimal decoded track payload accepted by {@link LyricsManager.loadLyrics}.
 * @public
 */
export interface DecodedTrack {
  /** Parsed track info block. */
  info?: TrackInfoLike
}

/**
 * Minimal track information required by lyrics providers.
 * @public
 */
export interface TrackInfoLike {
  /** Track source key (e.g. youtube, spotify). */
  sourceName?: string
  /** Track URL used for source re-resolution. */
  uri?: string
  /** Human-readable track title. */
  title?: string
  /** Track artist. */
  author?: string
  /** Duration in milliseconds. */
  length?: number
  /** International Standard Recording Code. */
  isrc?: string | null
  /** Provider identifier (for example a YouTube video ID). */
  identifier?: string
  /** Album name when known. */
  albumName?: string | null
  /** Album artwork URL. */
  artworkUrl?: string | null
}

/**
 * Distinguishes full lyrics from video captions.
 * @public
 */
export type LyricsRequestType = 'onlyCaptions' | 'lyrics'

/**
 * Format mode for lyrics requests.
 * @public
 */
export type LyricsFormat = 'synced' | 'plain'

/**
 * Single line in a lyrics document with timing information.
 * @public
 */
export interface LyricsLine {
  /** Text content of the line. */
  text: string
  /** Start time in milliseconds. */
  time: number
  /** Duration in milliseconds. */
  duration: number
  /** Optional word-level timing breakdown. */
  words?: unknown[]
  /** Optional classification of the line. */
  kind?: 'lyric' | 'instrumental'
  /** Optional structural section tag. */
  section?: string
  /** Whether the line is a background vocal. */
  isBackground?: boolean
}

/**
 * Unified lyrics payload returned by providers.
 * @public
 */
export interface LyricsData {
  /** Name of the song. */
  name?: string
  /** Whether line timings are available. */
  synced?: boolean
  /** Array of timed lyrics lines. */
  lines?: LyricsLine[]
  /** Source provider name. */
  provider?: string
  /** Target language code if applicable. */
  lang?: string
  /** Available language options for captions. */
  langs?: unknown[]
  /** Classification of the text. */
  kind?: 'lyrics' | 'captions'
  /** End timestamp of the instrumental intro in milliseconds. */
  introEndMs?: number
  /** Start timestamp of the instrumental outro in milliseconds. */
  outroStartMs?: number
  [key: string]: unknown
}

/**
 * Error detail payload for failed lyrics lookups.
 * @public
 */
export interface LyricsErrorData {
  message?: string
  severity?: string
}

/**
 * Result variant for lyrics operations.
 * @public
 */
export type LyricsLoadResult =
  | { loadType: 'lyrics'; data: LyricsData }
  | { loadType: 'empty'; data: Record<string, never> }
  | { loadType: 'error'; data: LyricsErrorData }

/**
 * Application context required by the lyrics manager.
 * @public
 */
export interface LyricsManagerContext {
  options: NodelinkConfig
  sources?: {
    resolve?: (identifier: string, sourceName?: string) => Promise<SourceResult>
  } | null
  sourceHealthManager?: unknown
}

/**
 * Runtime instance shape for a lyrics provider.
 * @public
 */
export interface LyricsSourceInstance {
  /** Initializes the source instance. */
  setup: () => Promise<boolean>
  /** Fetches lyrics for a track. */
  getLyrics: (
    trackInfo: TrackInfoLike,
    language?: string,
    format?: LyricsFormat
  ) => Promise<LyricsLoadResult>
}

/**
 * Constructor signature for dynamically imported lyrics providers.
 * @public
 */
type LyricsSourceConstructor = new (
  nodelink: LyricsManagerContext
) => LyricsSourceInstance

const getErrorMessage = (error: unknown): string =>
  error instanceof Error ? error.message : String(error)

const isTrackInfoLike = (value: unknown): value is TrackInfoLike =>
  typeof value === 'object' && value !== null

const getTrackInfoFromResolve = (
  result: SourceResult,
  fallback: TrackInfoLike
): TrackInfoLike => {
  if (result.loadType === 'error') return fallback

  const data = result.data
  if (!isTrackInfoLike(data)) return fallback

  const maybeInfo = (data as { info?: unknown }).info
  if (isTrackInfoLike(maybeInfo)) return maybeInfo

  return data as TrackInfoLike
}

const isLyricsSourceEnabled = (
  lyricsConfig: Record<string, unknown> | undefined,
  sourceName: string
): boolean => {
  const sourceConfig = lyricsConfig?.[sourceName]
  if (typeof sourceConfig !== 'object' || sourceConfig === null) return false

  const enabled = (sourceConfig as { enabled?: unknown }).enabled
  return enabled === true
}

const enrichTemporalMetadata = (
  data: LyricsData,
  trackLengthMs?: number
): void => {
  const lines = data.lines
  if (!lines || lines.length === 0) return

  const first = lines[0]
  if (first && first.time > 0 && data.introEndMs === undefined) {
    data.introEndMs = first.time
  }

  const last = lines[lines.length - 1]
  if (last && data.outroStartMs === undefined) {
    const lastEnd = last.time + Math.max(0, last.duration || 0)
    if (trackLengthMs && trackLengthMs > lastEnd && lastEnd > 0) {
      data.outroStartMs = lastEnd
    } else if (!last.duration && last.time > 0) {
      data.outroStartMs = last.time
    }
  }
}

const toPlainLyrics = (data: LyricsData): LyricsData => {
  return {
    ...data,
    synced: false,
    introEndMs: undefined,
    outroStartMs: undefined,
    lines: data.lines?.map((line) => {
      const { text, section, kind, isBackground } = line
      return {
        text,
        time: 0,
        duration: 0,
        ...(section ? { section } : {}),
        ...(kind ? { kind } : {}),
        ...(isBackground !== undefined ? { isBackground } : {})
      }
    })
  }
}

/**
 * Manages lyrics provider discovery, loading, and fallback lookups.
 * @public
 */
export default class LyricsManager {
  public nodelink: LyricsManagerContext
  public lyricsSources: Map<string, LyricsSourceInstance>

  constructor(nodelink: LyricsManagerContext) {
    this.nodelink = nodelink
    this.lyricsSources = new Map()
  }

  async loadFolder(): Promise<void> {
    const __filename = fileURLToPath(import.meta.url)
    const __dirname = path.dirname(__filename)
    const lyricsDir = path.join(__dirname, '../lyrics')

    try {
      await fs.access(lyricsDir)
      const files = await fs.readdir(lyricsDir, { withFileTypes: true })

      const jsFiles = files
        .filter((file) => file.isFile() && /\.(js|ts)$/.test(file.name))
        .map((file) => file.name)

      const toLoad = jsFiles.filter((file) => {
        const name = path.basename(file, path.extname(file))
        return isLyricsSourceEnabled(this.nodelink.options.lyrics, name)
      })

      for (const file of toLoad) {
        const name = path.basename(file, path.extname(file))
        const filePath = path.join(lyricsDir, file)
        const fileUrl = `${filePath}?t=${Date.now()}`
        const importedModule = (await import(fileUrl)) as {
          default?: LyricsSourceConstructor
        }
        const Mod = importedModule.default

        if (!Mod) {
          logger(
            'warn',
            'Lyrics',
            `Invalid lyrics source module export for: ${name}`
          )
          continue
        }

        const instance = new Mod(this.nodelink)

        if (instance.setup && (await instance.setup())) {
          this.lyricsSources.set(name, instance)
          logger('info', 'Lyrics', `Loaded lyrics source: ${name}`)
        }
      }
    } catch {
      logger(
        'info',
        'Lyrics',
        `Lyrics directory not found, creating at: ${lyricsDir}`
      )
      await fs.mkdir(lyricsDir, { recursive: true })
    }
  }

  /* INFO: A provider that throws must not abort the search, so a throw becomes an error result like any other failure */
  private async _fetchFrom(
    source: LyricsSourceInstance,
    name: string | undefined,
    trackInfo: TrackInfoLike,
    language?: string,
    format: LyricsFormat = 'synced'
  ): Promise<LyricsLoadResult> {
    try {
      return await source.getLyrics(trackInfo, language, format)
    } catch (e) {
      const message = getErrorMessage(e)
      logger('warn', 'Lyrics', `Lyrics source ${name} threw: ${message}`)
      return { loadType: 'error', data: { message, severity: 'fault' } }
    }
  }

  async loadLyrics(
    decodedTrack: DecodedTrack | null | undefined,
    language?: string,
    skipTrackSource = false,
    requestedSource?: string,
    type: LyricsRequestType = 'lyrics',
    format: LyricsFormat = 'synced'
  ): Promise<LyricsLoadResult> {
    if (!decodedTrack?.info?.sourceName || !decodedTrack.info?.uri) {
      logger(
        'warn',
        'Lyrics',
        'Invalid track object provided to loadLyrics',
        decodedTrack
      )
      return {
        loadType: 'error',
        data: { message: 'Invalid track object provided.', severity: 'common' }
      }
    }

    logger(
      'debug',
      'Lyrics',
      `Loading lyrics for track: ${decodedTrack.info.title}`
    )

    if (!this.nodelink.sources?.resolve) {
      logger(
        'warn',
        'Lyrics',
        'Source manager is unavailable for lyrics loading'
      )
      return {
        loadType: 'error',
        data: {
          message: 'Source manager is unavailable.',
          severity: 'fault'
        }
      }
    }

    const reliableTrackData = await this.nodelink.sources.resolve(
      decodedTrack.info.uri
    )

    if (reliableTrackData.loadType !== 'track') {
      logger(
        'warn',
        'Lyrics',
        `Could not re-fetch track information for ${decodedTrack.info.title}, using the provided track information instead.`
      )
    }

    const trackInfo =
      reliableTrackData.loadType === 'track'
        ? getTrackInfoFromResolve(reliableTrackData, decodedTrack.info)
        : decodedTrack.info

    if (requestedSource?.trim()) {
      const requestedName = requestedSource.trim().toLowerCase()
      const requestedLyricsSource = this.lyricsSources.get(requestedName)
      if (!requestedLyricsSource) {
        logger(
          'warn',
          'Lyrics',
          `Requested lyrics source is not available: ${requestedName}`
        )
        return {
          loadType: 'error',
          data: {
            message: `Lyrics source '${requestedName}' is not available.`,
            severity: 'common'
          }
        }
      }

      logger(
        'debug',
        'Lyrics',
        `Loading lyrics from ${requestedName} for ${trackInfo?.title || 'Unknown Title'}.`
      )
      const requestedLyrics = await requestedLyricsSource.getLyrics(
        trackInfo,
        language,
        format
      )
      if (requestedLyrics?.loadType === 'lyrics') {
        requestedLyrics.data.provider = requestedName
        requestedLyrics.data.kind = 'lyrics'
        if (format === 'synced') {
          if (!requestedLyrics.data.synced) {
            return { loadType: 'empty', data: {} }
          }
          enrichTemporalMetadata(requestedLyrics.data, trackInfo.length)
        } else {
          requestedLyrics.data = toPlainLyrics(requestedLyrics.data)
        }
      }
      return requestedLyrics
    }

    const sourceName = trackInfo.sourceName
    const lyricsSource = sourceName
      ? this.lyricsSources.get(sourceName)
      : undefined
    const isYouTube = sourceName === 'youtube' || sourceName === 'ytmusic'

    if (type === 'onlyCaptions') {
      if (!lyricsSource || skipTrackSource) {
        return { loadType: 'empty', data: {} }
      }
      const captions = await this._fetchFrom(
        lyricsSource,
        sourceName,
        trackInfo,
        language,
        format
      )
      if (captions?.loadType === 'lyrics') {
        captions.data.provider = sourceName
        captions.data.kind = 'captions'
        if (format === 'plain') {
          captions.data = toPlainLyrics(captions.data)
        } else {
          enrichTemporalMetadata(captions.data, trackInfo.length)
        }
      }
      return captions
    }

    let youtubeCaptions: LyricsLoadResult | null = null
    let lastError: LyricsLoadResult | null = null

    if (isYouTube && lyricsSource && !skipTrackSource) {
      try {
        const result = await lyricsSource.getLyrics(trackInfo, language, format)
        if (result && result.loadType === 'lyrics') {
          youtubeCaptions = result
        }
      } catch (e) {
        logger(
          'warn',
          'Lyrics',
          `Failed to fetch YouTube captions for alignment: ${getErrorMessage(e)}`
        )
      }
    }

    const sources = new Set([
      ...(this.nodelink.options.lyrics?.preferredSources ?? []),
      ...this.lyricsSources.keys()
    ])

    for (const name of sources) {
      const source = this.lyricsSources.get(name)
      if (!source) continue

      if (isYouTube && name === 'youtube') {
        if (youtubeCaptions && youtubeCaptions.loadType === 'lyrics') {
          if (format === 'synced' && !youtubeCaptions.data.synced) {
            continue
          }
          youtubeCaptions.data.provider = name
          youtubeCaptions.data.kind = 'captions'
          if (format === 'plain') {
            youtubeCaptions.data = toPlainLyrics(youtubeCaptions.data)
          } else {
            enrichTemporalMetadata(youtubeCaptions.data, trackInfo.length)
          }
          return youtubeCaptions
        }
        continue
      }

      logger(
        'debug',
        'Lyrics',
        `Trying lyrics source ${name} for ${trackInfo?.title || 'Unknown Title'}.`
      )
      const lyrics = await this._fetchFrom(
        source,
        name,
        trackInfo,
        language,
        format
      )

      if (lyrics?.loadType === 'error') {
        lastError = lyrics
        continue
      }

      if (lyrics?.loadType === 'lyrics') {
        if (format === 'synced') {
          if (!lyrics.data.synced) {
            // Not synced, lempar ke provider selanjutnya
            continue
          }

          if (
            isYouTube &&
            youtubeCaptions?.loadType === 'lyrics' &&
            Array.isArray(lyrics.data.lines) &&
            Array.isArray(youtubeCaptions.data.lines)
          ) {
            try {
              logger(
                'debug',
                'Lyrics',
                `Aligning ${name} lyrics with YouTube timing...`
              )
              const alignedLines = alignLyrics(
                lyrics.data
                  .lines as unknown as import('../typings/modules/lyricsAligner.types.ts').AlignableLyricsLine[],
                youtubeCaptions.data as unknown as import('../typings/modules/lyricsAligner.types.ts').YouTubeLyricsAlignmentData
              )
              lyrics.data.lines = alignedLines
            } catch (alignErr) {
              logger(
                'warn',
                'Lyrics',
                `Failed to align lyrics: ${getErrorMessage(alignErr)}`
              )
            }
          }

          lyrics.data.provider = name
          lyrics.data.kind = 'lyrics'
          enrichTemporalMetadata(lyrics.data, trackInfo.length)
          return lyrics
        }

        // format === 'plain' (default)
        lyrics.data.provider = name
        lyrics.data.kind = 'lyrics'
        lyrics.data = toPlainLyrics(lyrics.data)
        return lyrics
      }
    }

    if (lastError) {
      return lastError
    }

    logger(
      'debug',
      'Lyrics',
      `No lyrics found for ${trackInfo?.title || 'Unknown Track'}`
    )
    return { loadType: 'empty', data: {} }
  }
}
