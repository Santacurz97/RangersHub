import type {
  Fixture,
  MetricKey,
  Player,
  PlayerStatus,
  RawMatch,
  ResultKind,
} from '../types'

export interface TeamSummary {
  total: number
  wins: number
  draws: number
  losses: number
  unknown: number
  winRate: number
  completeMatches: number
  goalsFor: number
  goalsAgainst: number
  avgGoalsFor: number
  avgGoalsAgainst: number
  goalDifference: number
  statsMatches: number
}

export function getTeamSummary(matches: RawMatch[]): TeamSummary {
  const total = matches.length
  const count = (kind: ResultKind) => matches.filter((m) => m.result === kind).length
  const wins = count('win')
  const draws = count('draw')
  const losses = count('loss')
  const unknown = count('unknown')
  const complete = matches.filter(
    (m) => m.goalsFor !== null && m.goalsAgainst !== null,
  )
  const goalsFor = complete.reduce((sum, m) => sum + (m.goalsFor ?? 0), 0)
  const goalsAgainst = complete.reduce((sum, m) => sum + (m.goalsAgainst ?? 0), 0)
  return {
    total,
    wins,
    draws,
    losses,
    unknown,
    winRate: total ? (wins / total) * 100 : 0,
    completeMatches: complete.length,
    goalsFor,
    goalsAgainst,
    avgGoalsFor: complete.length ? goalsFor / complete.length : 0,
    avgGoalsAgainst: complete.length ? goalsAgainst / complete.length : 0,
    goalDifference: goalsFor - goalsAgainst,
    statsMatches: matches.filter((m) => m.hasPlayerStats).length,
  }
}

export interface MonthTrendPoint {
  month: number
  label: string
  played: number
  goalsForAvg: number
  goalsAgainstAvg: number
}

export function getMonthlyPerformance(matches: RawMatch[]): MonthTrendPoint[] {
  const map = new Map<number, RawMatch[]>()
  for (const match of matches) {
    if (match.goalsFor === null || match.goalsAgainst === null) continue
    const month = Number(match.date.slice(5, 7))
    const bucket = map.get(month) ?? []
    bucket.push(match)
    map.set(month, bucket)
  }
  return Array.from(map.entries())
    .sort(([a], [b]) => a - b)
    .map(([month, bucket]) => ({
      month,
      label: `${month}月`,
      played: bucket.length,
      goalsForAvg: bucket.reduce((s, m) => s + (m.goalsFor ?? 0), 0) / bucket.length,
      goalsAgainstAvg:
        bucket.reduce((s, m) => s + (m.goalsAgainst ?? 0), 0) / bucket.length,
    }))
}

export interface RecentTrendPoint {
  matchId: string
  label: string
  opponent: string
  goalsFor: number
  goalsAgainst: number
  result: ResultKind
}

export function getRecentPerformance(matches: RawMatch[], count = 10): RecentTrendPoint[] {
  return matches
    .filter((m) => m.goalsFor !== null && m.goalsAgainst !== null)
    .slice(-count)
    .map((m) => ({
      matchId: m.id,
      label: m.date.slice(5).replace('-', '/'),
      opponent: m.opponent,
      goalsFor: m.goalsFor as number,
      goalsAgainst: m.goalsAgainst as number,
      result: m.result,
    }))
}

export const METRIC_LABEL: Record<MetricKey, string> = {
  goals: '进球',
  assists: '助攻',
  involvements: '参与进球',
  attendance: '出勤',
}

export function metricValue(player: Player, metric: MetricKey): number {
  if (metric === 'goals') return player.goals
  if (metric === 'assists') return player.assists
  if (metric === 'involvements') return player.goals + player.assists
  return player.attendance
}

export interface RankedPlayer {
  rank: number
  player: Player
  value: number
}

export function getLeaderboard(players: Player[], metric: MetricKey): RankedPlayer[] {
  const sorted = [...players].sort((a, b) => {
    const delta = metricValue(b, metric) - metricValue(a, metric)
    if (delta !== 0) return delta
    return a.name.localeCompare(b.name, 'zh-Hans-CN')
  })
  let lastValue: number | null = null
  let lastRank = 0
  return sorted.map((player, index) => {
    const value = metricValue(player, metric)
    const rank = lastValue !== null && value === lastValue ? lastRank : index + 1
    lastValue = value
    lastRank = rank
    return { rank, player, value }
  })
}

export function getTopPlayers(
  players: Player[],
  metric: MetricKey,
  count = 3,
): RankedPlayer[] {
  return getLeaderboard(players, metric)
    .filter((row) => row.value > 0)
    .slice(0, count)
}

export function attendanceRate(attendance: number, totalMatches: number): number {
  return totalMatches ? (attendance / totalMatches) * 100 : 0
}

export interface MonthAttendancePoint {
  month: number
  label: string
  matches: number
  total: number
  average: number
}

export function getMonthlyAttendance(matches: RawMatch[]): MonthAttendancePoint[] {
  const map = new Map<number, RawMatch[]>()
  for (const match of matches) {
    const month = Number(match.date.slice(5, 7))
    const bucket = map.get(month) ?? []
    bucket.push(match)
    map.set(month, bucket)
  }
  return Array.from(map.entries())
    .sort(([a], [b]) => a - b)
    .map(([month, bucket]) => {
      const total = bucket.reduce(
        (sum, match) => sum + match.attendees.reduce((s, a) => s + a.value, 0),
        0,
      )
      return {
        month,
        label: `${month}月`,
        matches: bucket.length,
        total,
        average: total / bucket.length,
      }
    })
}

export interface AttendanceBucket {
  key: string
  label: string
  count: number
}

export function getAttendanceBuckets(
  players: Player[],
  totalMatches: number,
): AttendanceBucket[] {
  const buckets: AttendanceBucket[] = [
    { key: 'elite', label: '90% 以上', count: 0 },
    { key: 'high', label: '70% – 90%', count: 0 },
    { key: 'mid', label: '40% – 70%', count: 0 },
    { key: 'low', label: '1% – 40%', count: 0 },
    { key: 'zero', label: '暂未出勤', count: 0 },
  ]
  for (const player of players) {
    const rate = attendanceRate(player.attendance, totalMatches)
    if (rate >= 90) buckets[0].count += 1
    else if (rate >= 70) buckets[1].count += 1
    else if (rate >= 40) buckets[2].count += 1
    else if (rate > 0) buckets[3].count += 1
    else buckets[4].count += 1
  }
  return buckets
}

export interface PlayerMatchLog {
  match: RawMatch
  goals: number
  assists: number
  attendance: number
}

export function getPlayerMatchLogs(playerId: string, matches: RawMatch[]): PlayerMatchLog[] {
  const logs: PlayerMatchLog[] = []
  for (const match of matches) {
    const goals = match.scorers.find((entry) => entry.playerId === playerId)?.value ?? 0
    const assists =
      match.assisters.find((entry) => entry.playerId === playerId)?.value ?? 0
    const attendance =
      match.attendees.find((entry) => entry.playerId === playerId)?.value ?? 0
    if (goals > 0 || assists > 0 || attendance > 0) {
      logs.push({ match, goals, assists, attendance })
    }
  }
  return logs.reverse()
}

export function getHighestScoringGame(matches: RawMatch[]): {
  match: RawMatch
  playerName: string
  playerId: string
  value: number
} | null {
  let best: {
    match: RawMatch
    playerName: string
    playerId: string
    value: number
  } | null = null
  for (const match of matches) {
    for (const entry of match.scorers) {
      if (!best || entry.value > best.value) {
        best = { match, playerName: entry.name, playerId: entry.playerId, value: entry.value }
      }
    }
  }
  return best
}

export function getHighestAssistingGame(matches: RawMatch[]): {
  match: RawMatch
  playerName: string
  playerId: string
  value: number
} | null {
  let best: {
    match: RawMatch
    playerName: string
    playerId: string
    value: number
  } | null = null
  for (const match of matches) {
    for (const entry of match.assisters) {
      if (!best || entry.value > best.value) {
        best = { match, playerName: entry.name, playerId: entry.playerId, value: entry.value }
      }
    }
  }
  return best
}

export function getStatusCounts(players: Player[]): Record<PlayerStatus, number> {
  return players.reduce<Record<PlayerStatus, number>>(
    (acc, player) => {
      acc[player.status] += 1
      return acc
    },
    { available: 0, injured: 0, leave: 0 },
  )
}

export function sortFixtures(fixtures: Fixture[]): Fixture[] {
  return [...fixtures].sort((a, b) => {
    const aKey = `${a.date} ${a.time || '23:59'}`
    const bKey = `${b.date} ${b.time || '23:59'}`
    return aKey.localeCompare(bKey)
  })
}

export function daysUntil(iso: string, from = new Date()): number {
  const target = new Date(`${iso}T00:00:00`)
  const base = new Date(from.getFullYear(), from.getMonth(), from.getDate())
  return Math.round((target.getTime() - base.getTime()) / 86_400_000)
}

export function fixtureCountdownLabel(iso: string, from = new Date()): string {
  const days = daysUntil(iso, from)
  if (days === 0) return '就是今天'
  if (days === 1) return '明天开赛'
  if (days > 1) return `${days} 天后`
  if (days === -1) return '昨天'
  return `已过 ${Math.abs(days)} 天`
}
