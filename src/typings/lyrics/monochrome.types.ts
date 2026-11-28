export interface InstanceHealth {
  url: string
  score: number
  lastFailure: number
  failures: number
  activeRequests: number
  version?: string
}

export interface TidalLyrics {
  subtitles?: string
  lyrics?: string
}

export interface MonochromeLyricsResponse {
  version: string
  lyrics: TidalLyrics
}
