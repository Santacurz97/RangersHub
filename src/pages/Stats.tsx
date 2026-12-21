import { useMemo, useState } from 'react'
import {
  ChevronRight,
  ClipboardCheck,
  Crown,
  Download,
  Goal,
  Search,
  Sparkles,
  Target,
  Trophy,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import type { MetricKey, Player, RawMatch } from '../types'
import { useTeam } from '../store'
import {
  attendanceRate,
  getHighestScoringGame,
  getLeaderboard,
  METRIC_LABEL,
  type RankedPlayer,
} from '../lib/analytics'
import {
  downloadTextFile,
  formatMonthDay,
  formatNumber,
  formatPercent,
  toCsv,
} from '../lib/format'
import { Avatar, EmptyState, Eyebrow } from '../components/ui'

interface StatsProps {
  onOpenPlayer: (playerId: string) => void
  onOpenMatch: (matchId: string) => void
}

interface MetricConfig {
  key: MetricKey
  label: string
  unit: string
  icon: LucideIcon
  title: string
}

const METRIC_CONFIGS: MetricConfig[] = [
  { key: 'goals', label: '进球', unit: '球', icon: Goal, title: '射手榜' },
  { key: 'assists', label: '助攻', unit: '次', icon: Target, title: '助攻榜' },
  {
    key: 'involvements',
    label: '参与进球',
    unit: '球',
    icon: Sparkles,
    title: '参与进球榜',
  },
  {
    key: 'attendance',
    label: '出勤',
    unit: '出勤值',
    icon: ClipboardCheck,
    title: '出勤榜',
  },
]

function podiumMeta(player: Player, metric: MetricKey, totalMatches: number): string {
  if (metric === 'goals') {
    return `助攻 ${formatNumber(player.assists)} · 出勤 ${formatNumber(player.attendance)}`
  }
  if (metric === 'assists') {
    return `进球 ${formatNumber(player.goals)} · 出勤 ${formatNumber(player.attendance)}`
  }
  if (metric === 'involvements') {
    return `进球 ${formatNumber(player.goals)} + 助攻 ${formatNumber(player.assists)}`
  }
  return `出勤率 ${formatPercent(attendanceRate(player.attendance, totalMatches), 1)} · 共 ${totalMatches} 场`
}

interface AssistRecord {
  match: RawMatch
  value: number
  people: { playerId: string; name: string }[]
}

interface WinRecord {
  match: RawMatch
  margin: number
}

function findBiggestWin(matches: RawMatch[]): WinRecord | null {
  let best: WinRecord | null = null
  for (const match of matches) {
    if (
      match.result !== 'win' ||
      match.goalsFor === null ||
      match.goalsAgainst === null
    ) {
      continue
    }
    const margin = match.goalsFor - match.goalsAgainst
    if (!best || margin > best.margin) best = { match, margin }
  }
  return best
}

function findTopAssistGame(matches: RawMatch[]): AssistRecord | null {
  let bestValue = 0
  let bestMatch: RawMatch | null = null
  let people: { playerId: string; name: string }[] = []
  for (const match of matches) {
    for (const entry of match.assisters) {
      if (entry.value > bestValue) {
        bestValue = entry.value
        bestMatch = match
        people = [{ playerId: entry.playerId, name: entry.name }]
      } else if (entry.value === bestValue && entry.value > 0 && bestMatch?.id === match.id) {
        if (!people.some((person) => person.playerId === entry.playerId)) {
          people.push({ playerId: entry.playerId, name: entry.name })
        }
      }
    }
  }
  return bestMatch && bestValue > 0
    ? { match: bestMatch, value: bestValue, people }
    : null
}

export function Stats({ onOpenPlayer, onOpenMatch }: StatsProps) {
  const { data, players, matches, playersById, notify } = useTeam()
  const [metric, setMetric] = useState<MetricKey>('goals')
  const [query, setQuery] = useState('')

  const config = METRIC_CONFIGS.find((item) => item.key === metric) ?? METRIC_CONFIGS[0]
  const leaderboard = useMemo(() => getLeaderboard(players, metric), [players, metric])
  const hasMetricData = leaderboard.some((row) => row.value > 0)
  const top3 = leaderboard.filter((row) => row.value > 0).slice(0, 3)
  const top10 = leaderboard.filter((row) => row.value > 0).slice(0, 10)
  const maxValue = top10[0]?.value ?? 1
  const attendanceTop = useMemo(() => {
    const top = getLeaderboard(players, 'attendance')[0]
    return top && top.value > 0 ? top : undefined
  }, [players])

  const tableRows = useMemo(() => {
    const term = query.trim().toLowerCase()
    if (!term) return leaderboard
    return leaderboard.filter(({ player }) =>
      `${player.name} ${player.number} ${player.position}`.toLowerCase().includes(term),
    )
  }, [leaderboard, query])

  const highlights = useMemo(() => {
    const biggestWin = findBiggestWin(matches)
    const topScoring = getHighestScoringGame(matches)
    const topAssisting = findTopAssistGame(matches)
    return { biggestWin, topScoring, topAssisting }
  }, [matches])

  const totalLabel =
    metric === 'goals'
      ? `全队 ${formatNumber(data.meta.totalPlayerGoals)} 球`
      : metric === 'assists'
        ? `全队 ${formatNumber(data.meta.totalPlayerAssists)} 次`
        : metric === 'involvements'
          ? `全队 ${formatNumber(data.meta.totalPlayerGoals + data.meta.totalPlayerAssists)} 球`
          : `全队 ${formatNumber(data.meta.totalAttendance)} 出勤值`

  const handleExport = () => {
    const rows: (string | number)[][] = [
      ['排名', '球员', '进球', '助攻', '参与进球', '出勤'],
      ...leaderboard.map((row) => [
        row.rank,
        row.player.name,
        row.player.goals,
        row.player.assists,
        row.player.goals + row.player.assists,
        row.player.attendance,
      ]),
    ]
    downloadTextFile(
      `流浪者FC-${data.meta.season}-${METRIC_LABEL[metric]}排行.csv`,
      toCsv(rows),
      'text/csv;charset=utf-8',
    )
    notify(`已导出${config.label}排行榜 CSV`, 'success')
  }

  const nameOf = (playerId: string, fallback: string) =>
    playersById.get(playerId)?.name ?? fallback

  const podiumOrder = [top3[1], top3[0], top3[2]].filter(
    (row): row is RankedPlayer => Boolean(row),
  )
  const hasHighlights = Boolean(
    highlights.biggestWin ||
      highlights.topScoring ||
      highlights.topAssisting ||
      attendanceTop,
  )

  return (
    <div className="page page--stats">
      <div className="page-heading">
        <div className="page-heading__copy">
          <Eyebrow>DATA ROOM · {data.meta.season}</Eyebrow>
          <h1>
            数据排行<span className="heading-dot">.</span>
          </h1>
          <p>
            用数字回看赛季。进球与助攻明细覆盖 {data.meta.statsMatches} 场，出勤覆盖全部{' '}
            {data.meta.totalMatches} 场。
          </p>
        </div>
        <div className="page-heading__actions">
          <button type="button" className="btn btn--ghost" onClick={handleExport}>
            <Download size={17} />
            导出榜单
          </button>
        </div>
      </div>

      <div className="metric-tabs" role="group" aria-label="选择排行榜指标">
        {METRIC_CONFIGS.map((item) => {
          const Icon = item.icon
          const active = item.key === metric
          const total =
            item.key === 'goals'
              ? data.meta.totalPlayerGoals
              : item.key === 'assists'
                ? data.meta.totalPlayerAssists
                : item.key === 'involvements'
                  ? data.meta.totalPlayerGoals + data.meta.totalPlayerAssists
                  : data.meta.totalAttendance
          return (
            <button
              key={item.key}
              type="button"
              className={`metric-tab ${active ? 'is-active' : ''}`}
              aria-pressed={active}
              onClick={() => setMetric(item.key)}
            >
              <span className="metric-tab__icon">
                <Icon size={19} />
              </span>
              <span className="metric-tab__copy">
                <strong>{item.label}</strong>
                <small>
                  全队 {formatNumber(total)} {item.key === 'attendance' ? '出勤值' : item.unit}
                </small>
              </span>
              <i aria-hidden="true" />
            </button>
          )
        })}
      </div>

      <section className="podium-section" aria-label={`${config.title}前三名`}>
        <div className="podium-heading">
          <div>
            <span className="section-kicker">TOP PERFORMERS</span>
            <h2>{config.title} · 前三名</h2>
          </div>
          <p>{totalLabel}</p>
        </div>
        {podiumOrder.length > 0 ? (
          <div className="podium-grid">
            {podiumOrder.map((row) => {
            const isFirst = row.rank === 1
            return (
              <button
                type="button"
                key={row.player.id}
                className={`podium-card podium-card--rank-${row.rank} ${
                  isFirst ? 'podium-card--first' : ''
                }`}
                onClick={() => onOpenPlayer(row.player.id)}
                aria-label={`${config.title}第 ${row.rank} 名，${row.player.name}，${formatNumber(
                  row.value,
                )} ${config.unit}`}
              >
                <span className="podium-card__top">
                  <span className="podium-card__rank">
                    {isFirst ? <Crown size={17} /> : null}
                    {String(row.rank).padStart(2, '0')}
                  </span>
                  <span className="podium-card__open">
                    查看资料
                    <ChevronRight size={15} />
                  </span>
                </span>
                <span className="podium-card__person">
                  <span className="podium-card__avatar">
                    <Avatar name={row.player.name} seed={row.player.id} size="lg" />
                    {row.player.number ? (
                      <em>#{row.player.number}</em>
                    ) : null}
                  </span>
                  <span className="podium-card__name">
                    <strong>{row.player.name}</strong>
                    <small>{podiumMeta(row.player, metric, data.meta.totalMatches)}</small>
                  </span>
                </span>
                <span className="podium-card__value">
                  <strong>{formatNumber(row.value)}</strong>
                  <small>{config.unit}</small>
                </span>
                <span className="podium-card__accent" aria-hidden="true" />
              </button>
            )
            })}
          </div>
        ) : (
          <div className="card">
            <EmptyState
              compact
              icon={<Trophy size={24} />}
              title={`${config.title}暂无数据`}
              description={`本赛季还没有${config.label}统计。导入该赛季 Excel 数据后，这里会出现前三名。`}
            />
          </div>
        )}
      </section>

      <div className="stats-grid">
        <section className="card rank-bars-card">
          <div className="card__head">
            <div>
              <h2>前十名</h2>
              <p>{config.label} · 队内前 10 名</p>
            </div>
            <span className="card-chip">
              <Trophy size={14} />
              {config.title}
            </span>
          </div>
          {top10.length > 0 ? (
            <div className="rank-bars">
              {top10.map((row) => (
              <button
                type="button"
                key={row.player.id}
                className="rank-bar-row"
                onClick={() => onOpenPlayer(row.player.id)}
                aria-label={`第 ${row.rank} 名 ${row.player.name}，${formatNumber(row.value)} ${config.unit}`}
              >
                <span className={`rank-bar-row__rank ${row.rank <= 3 ? 'is-top' : ''}`}>
                  {String(row.rank).padStart(2, '0')}
                </span>
                <Avatar name={row.player.name} seed={row.player.id} size="xs" />
                <span className="rank-bar-row__name">{row.player.name}</span>
                <span className="rank-bar-row__track" aria-hidden="true">
                  <i style={{ width: `${Math.max(2, (row.value / maxValue) * 100)}%` }} />
                </span>
                <strong className="rank-bar-row__value">{formatNumber(row.value)}</strong>
              </button>
              ))}
            </div>
          ) : (
            <EmptyState
              compact
              icon={<Trophy size={22} />}
              title="暂无排行数据"
              description="本赛季还没有球员统计，导入数据后会自动计算。"
            />
          )}
        </section>

        <section className="card highlight-card">
          <div className="card__head">
            <div>
              <h2>赛季高光</h2>
              <p>那些值得记住的瞬间</p>
            </div>
            <span className="card-chip card-chip--lime">
              <Sparkles size={14} />
              SEASON BEST
            </span>
          </div>
          {hasHighlights ? (
            <div className="highlight-list">
            {highlights.biggestWin ? (
              <button
                type="button"
                className="highlight-row"
                onClick={() => onOpenMatch(highlights.biggestWin!.match.id)}
              >
                <span className="highlight-row__icon highlight-row__icon--lime">
                  <Trophy size={19} />
                </span>
                <span className="highlight-row__copy">
                  <small>最大比分胜利</small>
                  <strong>
                    {highlights.biggestWin.match.goalsFor} :{' '}
                    {highlights.biggestWin.match.goalsAgainst}{' '}
                    <em>vs</em> {highlights.biggestWin.match.opponent}
                  </strong>
                  <span>
                    {formatMonthDay(highlights.biggestWin.match.date)} · 净胜{' '}
                    {highlights.biggestWin.margin} 球
                  </span>
                </span>
                <ChevronRight size={17} />
              </button>
            ) : null}
            {highlights.topScoring ? (
              <button
                type="button"
                className="highlight-row"
                onClick={() => onOpenPlayer(highlights.topScoring!.playerId)}
              >
                <span className="highlight-row__icon highlight-row__icon--orange">
                  <Goal size={19} />
                </span>
                <span className="highlight-row__copy">
                  <small>单场进球之最</small>
                  <strong>
                    {nameOf(highlights.topScoring.playerId, highlights.topScoring.playerName)} ·{' '}
                    {formatNumber(highlights.topScoring.value)} 球
                  </strong>
                  <span>
                    {formatMonthDay(highlights.topScoring.match.date)} vs{' '}
                    {highlights.topScoring.match.opponent}
                  </span>
                </span>
                <ChevronRight size={17} />
              </button>
            ) : null}
            {highlights.topAssisting ? (
              <button
                type="button"
                className="highlight-row"
                onClick={() =>
                  onOpenPlayer(highlights.topAssisting!.people[0]?.playerId ?? '')
                }
              >
                <span className="highlight-row__icon highlight-row__icon--blue">
                  <Target size={19} />
                </span>
                <span className="highlight-row__copy">
                  <small>单场助攻之最</small>
                  <strong>
                    {highlights.topAssisting.people
                      .map((person) => nameOf(person.playerId, person.name))
                      .join('、')}{' '}
                    · {highlights.topAssisting.people.length > 1 ? '各 ' : ''}
                    {formatNumber(highlights.topAssisting.value)} 次
                  </strong>
                  <span>
                    {formatMonthDay(highlights.topAssisting.match.date)} vs{' '}
                    {highlights.topAssisting.match.opponent}
                  </span>
                </span>
                <ChevronRight size={17} />
              </button>
            ) : null}
            {attendanceTop ? (
              <button
                type="button"
                className="highlight-row"
                onClick={() => onOpenPlayer(attendanceTop.player.id)}
              >
                <span className="highlight-row__icon highlight-row__icon--green">
                  <ClipboardCheck size={19} />
                </span>
                <span className="highlight-row__copy">
                  <small>出勤之最</small>
                  <strong>
                    {attendanceTop.player.name} · {formatNumber(attendanceTop.value)} 出勤值
                  </strong>
                  <span>
                    出勤率{' '}
                    {formatPercent(
                      attendanceRate(attendanceTop.value, data.meta.totalMatches),
                      1,
                    )}{' '}
                    · {data.meta.totalMatches} 场
                  </span>
                </span>
                <ChevronRight size={17} />
              </button>
            ) : null}
            </div>
          ) : (
            <EmptyState
              compact
              icon={<Sparkles size={22} />}
              title="赛季高光待书写"
              description="本赛季还没有比赛记录，导入数据后这里会自动汇总值得记住的瞬间。"
            />
          )}
          <p className="highlight-footnote">
            {hasHighlights
              ? '以上高光均由原始比赛记录自动计算。'
              : '当赛季开始录入比分与球员数据后，高光会自动更新。'}
          </p>
        </section>
      </div>

      <section className="card ranking-card">
        <div className="card__head ranking-card__head">
          <div>
            <h2>完整排行榜</h2>
            <p>
              全部 {players.length} 名队员 · 按{config.label}从高到低排列
            </p>
          </div>
          <div className="search-field search-field--compact ranking-search">
            <Search size={17} aria-hidden="true" />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="搜索球员…"
              aria-label="在排行榜中搜索球员"
            />
            {query ? (
              <button type="button" onClick={() => setQuery('')} aria-label="清空搜索">
                清空
              </button>
            ) : null}
          </div>
        </div>

        {players.length === 0 ? (
          <EmptyState
            compact
            icon={<Trophy size={24} />}
            title={`${data.meta.season} 赛季还没有球员`}
            description="导入包含球员名单的 Excel，或在新建赛季时选择沿用上赛季阵容。"
          />
        ) : !hasMetricData ? (
          <EmptyState
            compact
            icon={<Trophy size={24} />}
            title={`本赛季还没有${config.label}统计`}
            description="导入该赛季的比赛数据后，排行榜会自动生成；也可以先在其他榜单查看已有的数据。"
          />
        ) : tableRows.length > 0 ? (
          <div className="ranking-table-scroll">
            <div className="ranking-table">
              <div className="ranking-row ranking-row--head" aria-hidden="true">
                <span>排名</span>
                <span>球员</span>
                <span
                  className={`ranking-row__metric ${metric === 'goals' ? 'is-metric' : ''}`}
                >
                  进球
                </span>
                <span
                  className={`ranking-row__metric ${metric === 'assists' ? 'is-metric' : ''}`}
                >
                  助攻
                </span>
                <span
                  className={`ranking-row__metric ${
                    metric === 'involvements' ? 'is-metric' : ''
                  }`}
                >
                  参与进球
                </span>
                <span
                  className={`ranking-row__metric ${
                    metric === 'attendance' ? 'is-metric' : ''
                  }`}
                >
                  出勤
                </span>
                <span className="ranking-row__rate">出勤率</span>
              </div>
              <div className="ranking-table__body">
                {tableRows.map((row) => (
                  <button
                    type="button"
                    key={row.player.id}
                    className={`ranking-row ${row.rank <= 3 ? 'is-podium' : ''}`}
                    onClick={() => onOpenPlayer(row.player.id)}
                    aria-label={`${config.label}第 ${row.rank} 名，${row.player.name}`}
                  >
                    <span className="ranking-row__rank">
                      {row.rank <= 3 ? <i aria-hidden="true" /> : null}
                      {String(row.rank).padStart(2, '0')}
                    </span>
                    <span className="ranking-row__player">
                      <Avatar name={row.player.name} seed={row.player.id} size="xs" />
                      <span>
                        <strong>{row.player.name}</strong>
                        <small>
                          {row.player.position || '球队成员'}
                          {row.player.custom ? ' · 新加入' : ''}
                        </small>
                      </span>
                    </span>
                    <span
                      className={`ranking-row__metric ${
                        metric === 'goals' ? 'is-metric' : ''
                      }`}
                    >
                      {formatNumber(row.player.goals)}
                    </span>
                    <span
                      className={`ranking-row__metric ${
                        metric === 'assists' ? 'is-metric' : ''
                      }`}
                    >
                      {formatNumber(row.player.assists)}
                    </span>
                    <span
                      className={`ranking-row__metric ${
                        metric === 'involvements' ? 'is-metric' : ''
                      }`}
                    >
                      {formatNumber(row.player.goals + row.player.assists)}
                    </span>
                    <span
                      className={`ranking-row__metric ${
                        metric === 'attendance' ? 'is-metric' : ''
                      }`}
                    >
                      {formatNumber(row.player.attendance)}
                    </span>
                    <span className="ranking-row__rate">
                      {formatPercent(
                        attendanceRate(row.player.attendance, data.meta.totalMatches),
                        1,
                      )}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        ) : (
          <EmptyState
            compact
            icon={<Search size={24} />}
            title="没有找到这位球员"
            description="试试输入其他姓名或号码。"
            action={
              <button type="button" className="btn btn--ghost btn--sm" onClick={() => setQuery('')}>
                清空搜索
              </button>
            }
          />
        )}
        <p className="ranking-card__note">
          <Sparkles size={15} />
          统计说明：个人排行基于原始统计表，部分未分配进球或助攻不会影响球队比分与战绩。
        </p>
      </section>
    </div>
  )
}
