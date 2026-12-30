export type ResultKind = 'win' | 'draw' | 'loss' | 'unknown'
export type PlayerStatus = 'available' | 'injured' | 'leave'
export type PlayerPosition = '' | '门将' | '后卫' | '中场' | '前锋'
export type PageId = 'dashboard' | 'squad' | 'matches' | 'stats' | 'attendance'
export type MetricKey = 'goals' | 'assists' | 'involvements' | 'attendance'

export interface RawPlayer {
  id: string
  name: string
  goals: number
  assists: number
  attendance: number
}

export interface Contribution {
  playerId: string
  name: string
  value: number
}

export interface AttendanceMark {
  playerId: string
  name: string
  value: number
}

export interface RawMatch {
  id: string
  seq: number
  date: string
  venue: string
  format: string
  attendanceRaw: string
  opponent: string
  resultRaw: string
  result: ResultKind
  goalsFor: number | null
  goalsAgainst: number | null
  guests: string[]
  scorers: Contribution[]
  assisters: Contribution[]
  attendees: AttendanceMark[]
  hasPlayerStats: boolean
}

export interface TeamMeta {
  teamName: string
  teamNameEn: string
  season: string
  sourceFile: string
  generatedAt: string
  totalMatches: number
  statsMatches: number
  untrackedDates: string[]
  completeScoreMatches: number
  totalPlayerGoals: number
  totalPlayerAssists: number
  totalAttendance: number
}

export interface TeamData {
  meta: TeamMeta
  players: RawPlayer[]
  matches: RawMatch[]
}

export interface PlayerProfile {
  name?: string
  number?: string
  position?: PlayerPosition
  status?: PlayerStatus
  note?: string
}

export interface Player extends RawPlayer {
  number: string
  position: PlayerPosition
  status: PlayerStatus
  note: string
  custom: boolean
  createdAt?: string
}

export interface CurrentUser {
  username: string
  displayName: string
  role: 'player' | 'guest'
  playerId: string | null
  player: Player | null
}

export interface CustomPlayerRecord {
  id: string
  createdAt: string
}

export interface Fixture {
  id: string
  opponent: string
  date: string
  time: string
  venue: string
  format: string
  note: string
  createdAt: string
}

export type SeasonSource = 'builtin' | 'imported' | 'created'

export interface SeasonRecord {
  id: string
  season: string
  source: SeasonSource
  fileName: string
  createdAt: string
  importedAt: string
  data: TeamData
  profiles: Record<string, PlayerProfile>
  customPlayers: CustomPlayerRecord[]
  fixtures: Fixture[]
}

export interface ImportBackup {
  savedAt: string
  sourceLabel: string
  state: {
    activeSeasonId: string
    seasons: SeasonRecord[]
  }
}

export interface PersistedState {
  version: 2
  activeSeasonId: string
  seasons: SeasonRecord[]
  importBackup: ImportBackup | null
}

export interface CreateSeasonInput {
  season: string
  carryRoster: boolean
}

export interface CreateSeasonResult {
  ok: boolean
  error?: string
}

export interface PlayerInput {
  name: string
  number: string
  position: PlayerPosition
  status: PlayerStatus
  note: string
}

export interface FixtureInput {
  opponent: string
  date: string
  time: string
  venue: string
  format: string
  note: string
}

export type ToastTone = 'success' | 'info' | 'warning'
