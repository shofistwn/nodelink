import type { AudioProcessingMode } from '../../playback/processing/audioContract.ts'
import type { AdmissionConfig } from '../admission/admission.types.ts'
import type { DosProtectionConfig } from '../api/dosProtection.types.ts'
import type { RateLimitConfig } from '../api/rateLimit.types.ts'
import type { RoutePlannerIpBlockEntry } from '../api/routeplanner.types.ts'
import type { MusixmatchConfig } from '../lyrics/musixmatch.types.ts'
import type { SourceHealthConfig } from '../sources/sourceHealth.types.ts'

/**
 * Selection of the internal engine used for networking and protocol handling.
 */
export type ServerEngine = 'default' | 'bun'

/**
 * Represents any valid JSON value.
 * @public
 */
export type JsonValue =
  | string
  | number
  | boolean
  | null
  | { [key: string]: JsonValue }
  | JsonValue[]

/**
 * Threshold configuration for a specific rolling time window.
 */
export interface LimitRule {
  /** The maximum numerical threshold allowed within the window. */
  count: number

  /** The duration of the rolling sliding time window in milliseconds. */
  windowMs: number
}

/**
 * Technical parameters for a smooth audio ramp, volume fade, or filter transition.
 */
export interface AudioTransition {
  /** The total duration of the transition effect in milliseconds. */
  duration: number

  /** The identifier of the mathematical curve applied to the transition. */
  curve: string

  /** The technical logic type applied during the transition. */
  type: 'volume' | 'tape' | 'scratch' | 'both'
}

/**
 * Connection and authentication details for an external proxy server.
 */
export interface ProxyEndpoint {
  /** The full destination URL of the proxy server. */
  url: string

  /** The username required for proxies using authentication. */
  username?: string

  /** The secret password associated with the username for proxy authentication. */
  password?: string
}

/**
 * A standard boolean toggle for enabling or disabling internal system components.
 */
export interface FeatureToggle {
  /** Set to 'true' to activate the component or 'false' to completely bypass it. */
  enabled: boolean
}

/**
 * Shared runtime fields consumed by several source implementations.
 */
export interface SourceConfigBase {
  /** Master switch for the source plugin. */
  enabled: boolean

  /** Shared network/proxy options read by source internals. */
  network?: {
    proxy?: ProxyEndpoint
  }

  /** Global search options read by source internals. */
  search?: {
    maxResults?: number
    defaultSource?: string | string[]
    unifiedSources?: string[]
    resolveExternalLinks?: boolean
    fetchChannelInfo?: boolean
  }

  /** Shared playback options read by source internals. */
  playback?: {
    maxPlaylistLength?: number
    trackStuckThresholdMs?: number
    playerUpdateInterval?: number
    eventTimeoutMs?: number
    audio?: Record<string, unknown>
    sponsorblock?: Record<string, unknown>
  }

  /** Allow additional source-specific properties. */
  [key: string]: unknown
}

/**
 * Configuration for the YouTube and YouTube Music provider.
 */
export interface YouTubeSourceConfig {
  /** Master switch for the YouTube source plugin. */
  enabled: boolean

  /** List of specific YouTube 'itag' numbers allowed for audio selection. */
  allowItag: number[]

  /** Hard-code a specific 'itag' for all audio streams. */
  targetItag: number | null

  /** If true, utilize OAuth2 refresh tokens for private content access. */
  getOAuthToken: boolean

  /** The 'hl' (Host Language) parameter for metadata localization. */
  hl: string

  /** The 'gl' (Geographic Location) parameter for regional content availability. */
  gl: string

  /** Pool of proxy endpoints used exclusively for YouTube traffic. */
  proxies: ProxyEndpoint[]

  /** Ordered list of alternative sources tried if YouTube resolution fails. */
  fallbackSources: string[]

  /** Configuration for InnerTube clients. */
  clients: {
    /** Ordered priority of clients used for search. */
    search: string[]

    /** Ordered priority of clients used for audio streaming. */
    playback: string[]

    /** Ordered priority of clients used for metadata resolution. */
    resolve: string[]

    /** Granular settings for individual client groups. */
    settings: {
      /** Settings for the 'YouTube on TV' client. */
      TV: {
        /** OAuth2 refresh tokens for session rotation. */
        refreshToken: string[]
      }
    }
  }

  /** Configuration for signature deciphering. */
  cipher: {
    /** Base URL of the deciphering service. */
    url: string

    /** Optional private access token. */
    token: string | null
  }

  /** Initial visitor data for InnerTube requests. */
  visitorData?: string

  /**
   * Allow additional unknown configuration keys.
   */
  [key: string]: unknown

  /** When true, official albums (OLAK) are resolved via an internal audio-only mirror search to ensure gapless playback. */
  mirrorOfficialAlbums?: boolean
}

/**
 * Configuration for the Spotify metadata resolution provider.
 */
export interface SpotifySourceConfig {
  /** Enables the Spotify resolution plugin. */
  enabled: boolean

  /** Official Spotify Application Client ID. */
  clientId: string

  /** Official Spotify Application Client Secret. */
  clientSecret: string

  /** URL of an external service for automated token generation. */
  externalAuthUrl: string

  /** Default market code (ISO 3166-1 alpha-2) for track availability. */
  market: string

  /** Maximum pages to load from a playlist (0 = no limit). */
  playlistLoadLimit: number

  /** Simultaneous requests allowed when fetching playlist pages. */
  playlistPageLoadConcurrency: number

  /** Maximum pages to load from an album. */
  albumLoadLimit: number

  /** Simultaneous requests allowed when fetching album pages. */
  albumPageLoadConcurrency: number

  /** If false, attempts to resolve a non-explicit version of the track. */
  allowExplicit: boolean

  /** If true, keeps 'Local Files' as placeholder tracks. */
  allowLocalFiles: boolean

  /** The 'sp_dc' cookie for mobile token generation. */
  sp_dc: string

  /** If true, extracts cover art color palettes for single tracks. Default: false. */
  extractColors?: boolean
}

/**
 * Configuration for the Apple Music resolution provider.
 */
export interface AppleMusicSourceConfig {
  /** Enables the Apple Music resolution plugin. */
  enabled: boolean

  /** Developer Media API Token. */
  mediaApiToken: string

  /** Target storefront market code (ISO 3166-1 alpha-2). */
  market: string

  /** Hard limit for tracks from a playlist. */
  playlistLoadLimit: number

  /** Hard limit for tracks from an album. */
  albumLoadLimit: number

  /** Simultaneous connections for playlist fetching. */
  playlistPageLoadConcurrency: number

  /** Simultaneous connections for album fetching. */
  albumPageLoadConcurrency: number

  /** Whether to allow tracks marked as explicit. */
  allowExplicit: boolean
}

/**
 * Configuration for the Deezer media provider.
 */
export interface DeezerSourceConfig {
  /** Enables the Deezer source plugin. */
  enabled: boolean

  /** User 'arl' cookie for authenticated requests. */
  arl: string

  /** Optional manual decryption key for streams. */
  decryptionKey: string
}

/**
 * Voice receive configuration for receiving audio from Discord
 * @public
 */
export interface VoiceReceiveConfig {
  /**
   * Whether voice receiving is enabled
   * @defaultValue false
   */
  enabled: boolean

  /**
   * The format to receive audio in
   * @defaultValue 'pcm'
   */
  format: 'pcm' | 'opus'
}

/**
 * Registry of all available content provider configurations.
 */
export interface SourcesRegistry {
  /** YouTube and YouTube Music. */
  youtube: YouTubeSourceConfig

  /** Spotify metadata resolution. */
  spotify: SpotifySourceConfig

  /** Apple Music resolution. */
  applemusic: AppleMusicSourceConfig

  /** Deezer resolution. */
  deezer: DeezerSourceConfig

  /** SoundCloud resolution. */
  soundcloud: FeatureToggle & {
    /** Optional SoundCloud API Client ID. */
    clientId: string
  }

  /** Allow dynamic indexing of sources. */
  [key: string]: FeatureToggle | SourceConfigBase | undefined
}

/**
 * Infrastructure settings for the core server.
 */
export interface ServerSection {
  /** Bind host address. */
  host: string

  /** API/WebSocket port. */
  port: number

  /** Master auth password. */
  password?: string

  /** Enable experimental Bun server engine. */
  useBunServer: boolean

  /** Allow browser web players from any origin (permissive CORS). */
  cors: boolean

  /** Maximum request body size in bytes. */
  maxBodySize?: number

  /** Request body timeout in milliseconds. */
  bodyTimeout?: number

  /** HTTP socket headers timeout in milliseconds. */
  headersTimeout?: number

  /** HTTP keep-alive timeout in milliseconds. */
  keepAliveTimeout?: number

  /** Automatic server self-update settings. */
  autoUpdate?: AutoUpdateSection
}

export interface AutoUpdateSection {
  /** Enable automatic self-updating of the server code. */
  enabled?: boolean

  /** Target update channel: 'dev' or 'stable'. Defaults to 'dev'. */
  channel?: 'dev' | 'stable'

  /** Whether to check for updates on server boot. Defaults to true. */
  checkOnBoot?: boolean

  /** Interval in milliseconds to check for updates in background (e.g. 3600000 = 1 hour). Set 0 to disable. */
  checkInterval?: number

  /** Automatically restart the server to apply the update. Defaults to true. */
  autoRestart?: boolean

  /** If false, waits for active players to drop to 0 before restarting. If true, disconnects players with code 5002. Defaults to false. */
  forceRestart?: boolean

  /** Timeout in milliseconds to wait for WebSockets to disconnect gracefully after sending code 5002. Defaults to 2000. */
  drainTimeout?: number
}

/**
 * System-wide security and mitigations.
 */
export interface SecuritySection {
  /** Master auth password. */
  password?: string

  /** Trust proxy headers (X-Forwarded-For, CF-Connecting-IP, etc). */
  trustProxy: boolean

  /** Anti-flooding and DoS protection. */
  dosProtection: DosProtectionConfig

  /** Fair-use API and WebSocket rate limiting. */
  rateLimit: RateLimitConfig

  /** Adaptive admission control and multi-layer resource protection. */
  admission?: AdmissionConfig

  /** Allow additional security-specific properties. */
  [key: string]: unknown
}

/**
 * Stream processing stage delivered by the Source Worker over StreamTransport.
 */
export const StreamOutputMode = {
  /** Source Worker fetches (and decrypts if needed) and forwards raw stream bytes. */
  RAW: 'raw',
  /** Source Worker assembles segmented protocols (HLS/DASH) or strips container framing (e.g. fMP4/MPEG-TS -> AAC). */
  DEMUXED: 'demuxed',
  /** Source Worker decodes audio all the way to 48kHz stereo PCM (~192 KB/s per stream). */
  PCM: 'pcm'
} as const
export type StreamOutputMode =
  (typeof StreamOutputMode)[keyof typeof StreamOutputMode]

/**
 * Simplified preset modes for StreamTransport routing.
 */
export const StreamTransportPreset = {
  /** Disables StreamTransport routing regardless of rules. */
  OFF: 'off',
  /** Offloads only continuously decrypted streams (e.g. Deezer Blowfish, NicoVideo/HLS AES) in `raw` mode. */
  ENCRYPTED_ONLY: 'encrypted-only',
  /** Offloads live streams (`demuxed`), encrypted streams (`raw`), and segmented protocols (`hls`, `sabr`, `dash` -> `demuxed`). */
  BALANCED: 'balanced',
  /** Offloads all eligible sources in `demuxed` mode. */
  FULL_OFFLOAD: 'full-offload',
  /** Offloads all eligible sources decoded to `pcm` (reduces Player CPU at higher pipe bandwidth). */
  CPU_SAVER: 'cpu-saver',
  /** Ignores built-in presets and evaluates `rules` in order, falling back to `defaultAction`. */
  CUSTOM: 'custom'
} as const
export type StreamTransportPreset =
  (typeof StreamTransportPreset)[keyof typeof StreamTransportPreset]

/**
 * Named reserve buffer profiles for StreamTransport.
 */
export const StreamBufferProfileName = {
  /** Low-memory buffer (`32 KB` / `96 KB` / `192 KB`). */
  COMPACT: 'compact',
  /** Balanced buffer for compressed streams (`64 KB` / `192 KB` / `384 KB`). */
  STANDARD: 'standard',
  /** High-throughput buffer for `pcm` or jittery live streams (`128 KB` / `512 KB` / `1024 KB`). */
  LARGE: 'large'
} as const
export type StreamBufferProfileName =
  (typeof StreamBufferProfileName)[keyof typeof StreamBufferProfileName]

/**
 * Watermark thresholds for a StreamTransport reserve buffer profile.
 */
export interface StreamTransportBufferProfile {
  /** Resume threshold (bytes): server resumes reading from socket once reserve drops below this value. */
  lowWatermarkBytes: number
  /** Target steady-state reserve level (bytes). */
  targetWatermarkBytes: number
  /** Pause threshold (bytes): server applies backpressure to the socket when reserve reaches this limit. */
  highWatermarkBytes: number
}

/**
 * Action taken when a StreamTransport routing rule matches.
 */
export interface StreamTransportAction {
  /** `'worker'` routes production through a Source Worker pipe; `'direct'` keeps local/Player streaming. */
  transport: 'worker' | 'direct'
  /** Processing stage delivered by the Source Worker (`'raw'`, `'demuxed'`, or `'pcm'`). */
  output: StreamOutputMode
  /** Reserve buffer profile applied to this stream (`'compact'`, `'standard'`, or `'large'`). @default 'standard' */
  bufferProfile?: StreamBufferProfileName
}

/**
 * Match criteria evaluated against track metadata, source capabilities, and resolved URL.
 */
export interface StreamTransportRuleMatch {
  /** Source names to match (e.g. `['youtube', 'deezer']` or `['*']`). */
  sources?: string[]
  /** Match live broadcasts (`true`) or VOD/on-demand tracks (`false`). */
  isLive?: boolean
  /** Match streams requiring continuous chunk decryption (`true`) or unencrypted streams (`false`). */
  encrypted?: boolean
  /** Resolved stream protocols to match (e.g. `['hls', 'sabr', 'dash', 'https']`). */
  protocols?: string[]
  /** Raw container/stream formats before normalization (e.g. `['mp4', 'm4a', 'fmp4', 'mpegts']`). */
  formats?: string[]
  /** Normalized audio codecs from `normalizeFormat()` (e.g. `['aac', 'opus', 'flac', 'mpeg']`). */
  codecs?: string[]
  /** Minimum track duration in milliseconds. */
  minDurationMs?: number
  /** Maximum track duration in milliseconds (`0` = no upper bound). */
  maxDurationMs?: number
}

/**
 * Single ordered routing layer in StreamTransport configuration.
 */
export interface StreamTransportRule {
  /** Optional rule label used in debug logs and diagnostics. */
  name?: string
  /** Whether this rule is active. @default true */
  enabled?: boolean
  /** Conditions that must all match for this rule to apply. */
  match: StreamTransportRuleMatch
  /** Routing action and output stage applied when `match` succeeds. */
  action: StreamTransportAction
}

/**
 * Configuration for dedicated binary stream transport between Source Workers and Players.
 */
export interface StreamTransportConfig {
  /** Enables dedicated Unix Domain Socket / Named Pipe stream offloading to Source Workers. @default false */
  enabled: boolean
  /** Routing preset (`'off'`, `'encrypted-only'`, `'balanced'`, `'full-offload'`, `'cpu-saver'`, or `'custom'`). @default 'off' */
  preset: StreamTransportPreset
  /** Global source allowlist (e.g. `['*']` for all sources, or `['deezer', 'youtube']`). @default ['*'] */
  sources: string[]
  /** Sources excluded from offloading even when `sources` is `['*']`. @default ['local'] */
  excludeSources?: string[]
  /** Fallback action used in `'custom'` preset when no rule in `rules` matches. */
  defaultAction?: StreamTransportAction
  /** Ordered routing layers evaluated top-to-bottom (first match wins) when `preset` is `'custom'`. */
  rules?: StreamTransportRule[]
  /** Custom watermark overrides for `'compact'`, `'standard'`, and `'large'` buffer profiles. */
  bufferProfiles?: Partial<
    Record<StreamBufferProfileName, StreamTransportBufferProfile>
  >
  /** Global memory and concurrency limits for active transport sessions. */
  limits?: {
    /** Maximum combined reserve memory across all active transport streams in bytes. @default 67108864 */
    maxGlobalReserveBytes?: number
    /** Maximum concurrent Source Worker transport pipes (`0` = unlimited). @default 0 */
    maxConcurrentTransports?: number
  }
  /** Resilience settings when Source Workers are unavailable or saturated. */
  fallback?: {
    /** Behavior when worker transport fails or hits limits: `'direct'` falls back to Player streaming; `'error'` fails the track. @default 'direct' */
    onWorkerUnavailable?: 'direct' | 'error'
    /** Handshake authorization timeout in milliseconds. @default 5000 */
    handshakeTimeoutMs?: number
  }
}

/**
 * Multi-process cluster and scaling settings.
 */
export interface ClusterSection {
  /** Active cluster mode. */
  enabled: boolean

  /** Dedicated playback workers count (0 = auto). */
  workers: number

  /** Standby workers pool size. */
  minWorkers: number

  /** Runtime flags for worker processes. */
  runtime: {
    workerMaxOldSpaceMb: number
    workerExposeGc: boolean
    workerExecArgv: string[]
    sourceWorkerMaxOldSpaceMb: number
    sourceWorkerExposeGc: boolean
    sourceWorkerExecArgv: string[]
  }

  /** Offloads heavy metadata tasks to dedicated processes. */
  specializedSourceWorker: {
    enabled: boolean
    count: number
    microWorkers: number
    tasksPerWorker: number
    silentLogs: boolean
  }

  /** Optional dedicated binary stream transport from Source Workers to Players. */
  streamTransport?: StreamTransportConfig

  /** Heavy command timeout (ms). */
  commandTimeout: number

  /** Player control command timeout (ms). */
  fastCommandTimeout: number

  /** Hierarchical timeout aliases for migration compatibility. */
  timeouts?: {
    heavyMs: number
    fastMs: number
  }

  /** IPC retry attempts. */
  maxRetries: number

  /** Process suspension logic. */
  hibernation: {
    enabled: boolean
    timeoutMs: number
  }

  /** Load balancer orchestration. */
  scaling: {
    maxPlayersPerWorker: number
    targetUtilization: number
    scaleUpThreshold: number
    scaleDownThreshold: number
    checkIntervalMs: number
    idleWorkerTimeoutMs: number
    queueLengthScaleUpFactor: number
    lagPenaltyLimit: number
    cpuPenaltyLimit: number
  }

  /** cluster control API. */
  endpoint: {
    patchEnabled: boolean
    allowExternalPatch: boolean
    code: string
  }
}

/**
 * System-wide logging and debugging engine.
 */
export interface LoggingSection {
  /** log level (e.g. 'info', 'debug'). */
  level: string

  /** Sensitive data redaction configuration. */
  redaction?: {
    enabled?: boolean
    mode?: 'mask' | 'trace' | 'off'
    ips?: boolean
    tokens?: boolean
    passwords?: boolean
    userPaths?: boolean
    networkInfo?: boolean
    cookies?: boolean
    emails?: boolean
    discordIds?: boolean
    accountInfo?: boolean
  }

  /** Disk logging settings. */
  file: {
    enabled: boolean
    path: string
    rotation: string
    ttlDays: number
    redactSensitive?: boolean
  }

  /** Granular debug flags. */
  debug: {
    all: boolean
    request: boolean
    session: boolean
    player: boolean
    filters: boolean
    sources: boolean
    lyrics: boolean
    youtube: boolean
    'youtube-cipher': boolean
    sabr: boolean
    potoken: boolean
  }
}

/**
 * Connectivity health and multi-IP rotation.
 */
export interface NetworkSection {
  [key: string]: unknown
  /** Shared outbound proxy for sources and internals. */
  proxy: {
    enabled: boolean
    strategy: string
    retries: number
    timeout: number
    shuffleOnStart: boolean
    list: ProxyEndpoint[]
  }

  /** Background connection probing. */
  connection: {
    logAllChecks: boolean
    interval: number
    timeout: number
    thresholds: {
      bad: number
      average: number
    }
  }

  /** Outbound IP rotation. */
  routePlanner: {
    strategy: string
    bannedIpCooldown: number
    ipBlocks: RoutePlannerIpBlockEntry[]
  }
}

/**
 * Configuration for audio filters.
 */
export interface FilterConfig {
  /**
   * Toggles for individual audio filters.
   */
  enabled: {
    /** tremolo filter. */
    tremolo: boolean
    /** vibrato filter. */
    vibrato: boolean
    /** lowpass filter. */
    lowpass: boolean
    /** highpass filter. */
    highpass: boolean
    /** rotation filter. */
    rotation: boolean
    /** karaoke filter. */
    karaoke: boolean
    /** distortion filter. */
    distortion: boolean
    /** channelMix filter. */
    channelMix: boolean
    /** equalizer filter. */
    equalizer: boolean
    /** chorus filter. */
    chorus: boolean
    /** compressor filter. */
    compressor: boolean
    /** echo filter. */
    echo: boolean
    /** phaser filter. */
    phaser: boolean
    /** timescale filter. */
    timescale: boolean
  }
}

/**
 * The consolidated NodeLink configuration schema.
 */
export interface NodelinkConfig {
  [key: string]: unknown
  server: ServerSection
  cluster: ClusterSection
  logging: LoggingSection
  connection: NetworkSection['connection']
  rateLimit: SecuritySection['rateLimit']
  dosProtection: SecuritySection['dosProtection']
  admission?: AdmissionConfig
  sourceHealth?: SourceHealthConfig
  trustProxy: boolean
  network: NetworkSection
  search: {
    maxResults: number
    defaultSource: string | string[]
    unifiedSources: string[]
    resolveExternalLinks: boolean
    fetchChannelInfo: boolean
  }
  playback: {
    maxPlaylistLength: number
    playerUpdateInterval: number
    statsUpdateInterval: number
    trackStuckThresholdMs: number
    eventTimeoutMs: number
    zombieThresholdMs: number
    sponsorblock: {
      enabled: boolean
      api: string
      categories: string[]
      actionTypes: string[]
      skipMarginMs: number
    }
    filters: FilterConfig
    audio: {
      /** Audio processing path; defaults to the unchanged legacy pipeline. */
      processingMode?: AudioProcessingMode
      quality: string
      encryption: string
      resamplingQuality: string
      opusComplexity?: number
      loudnessNormalizer: boolean
      lookaheadMs: number
      gateThresholdLUFS: number
      fading: {
        enabled: boolean
        trackStart: AudioTransition
        trackEnd: AudioTransition
        trackStop: AudioTransition
        seek: AudioTransition
        pause: AudioTransition
        resume: AudioTransition
        ducking: {
          enabled: boolean
          duration: number
          targetVolume: number
          curve: string
        }
      }
      crossfade: {
        enabled: boolean
        duration: number
        curve: string
        mode: 'preload' | 'stream' | 'smart'
        minBufferMs: number
        bufferMs: number
      }
    }
    voiceReceive: VoiceReceiveConfig
    mix: {
      enabled: boolean
      defaultVolume: number
      maxLayersMix: number
      autoCleanup: boolean
    }
  }
  api: {
    enableTrackStreamEndpoint: boolean
    enableLoadStreamEndpoint: boolean
    enableHlsEndpoint: boolean
    metrics: {
      enabled: boolean
      authorization: {
        type: 'Bearer' | 'Basic'
        username: string
        password: string
      }
    }
  }
  experimental: {
    enableHoloTracks: boolean
  }

  /** provider-specific configurations. */
  sources: SourcesRegistry

  /** Lyrics extraction settings. */
  lyrics: {
    fallbackSource: string
    /** Ordered lyrics providers tried after the track's native provider. */
    preferredSources?: string[]
    /** Musixmatch lyrics provider configuration. */
    musixmatch?: MusixmatchConfig
    /** Provider-specific proxy settings and identifiers are supported. */
    unison?: FeatureToggle & {
      proxy?:
        | import('../utils.types.ts').HttpProxyConfig
        | string
        | Array<import('../utils.types.ts').HttpProxyConfig | string>
    }
    lrcRed?: FeatureToggle & {
      proxy?:
        | import('../utils.types.ts').HttpProxyConfig
        | string
        | Array<import('../utils.types.ts').HttpProxyConfig | string>
    }
    lrclib?: FeatureToggle & {
      proxy?:
        | import('../utils.types.ts').HttpProxyConfig
        | string
        | Array<import('../utils.types.ts').HttpProxyConfig | string>
    }
    [source: string]: unknown
  }

  /** track meaning providers. */
  meanings: {
    [key: string]: FeatureToggle | undefined
  }

  /** scraper metrics endpoint. */
  metrics: {
    enabled: boolean
    authorization: {
      type: 'Bearer' | 'Basic' | string
      username: string
      password: string
    }
  }

  /** Registry of addons to load. */
  plugins: Array<{
    name: string
    source: string
    path?: string
  }>

  /** Configuration for disk caching. */
  cache?: {
    diskEnabled?: boolean
  }

  /** Passthrough addon settings. */
  pluginConfig: Record<string, Record<string, unknown>>
}
