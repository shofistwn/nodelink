export type LyricsFormat = 'synced' | 'plain'

export interface LyricsLine {
  text: string
  time: number
  duration: number
  words?: unknown[]
  kind?: 'lyric' | 'instrumental'
  section?: string
  isBackground?: boolean
  [key: string]: unknown
}

export interface TrackInfo {
  title: string
  author: string
  length: number
  identifier?: string
  isrc?: string
  uri?: string
  albumName?: string
  [key: string]: unknown
}

export interface LyricsResultData {
  name?: string
  synced?: boolean
  lines?: LyricsLine[]
  provider?: string
  attribution?: {
    name: string
    url: string
    submitter?: { name: string; url: string }
  }
  message?: string
  severity?: string
}

export interface LyricsResult {
  loadType: string
  data: LyricsResultData
}
