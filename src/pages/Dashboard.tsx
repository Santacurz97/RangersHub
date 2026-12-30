import { useMemo, useState } from 'react'
import {
  ArrowUpRight,
  CalendarDays,
  ChevronRight,
  ClipboardCheck,
  FileSpreadsheet,
  Goal,
  Plus,
  Shield,
  Target,
  UserRound,
  UsersRound,
} from 'lucide-react'
import type { Fixture, PageId } from '../types'
import { useTeam } from '../store'
import {
  attendanceRate,
  fixtureCountdownLabel,
  getLeaderboard,
  getMonthlyPerformance,
  getRecentPerformance,
  getStatusCounts,
  getTeamSummary,
  metricValue,
  type RankedPlayer,
} from '../lib/analytics'
import {
  formatMonthDay,
  formatNumber,
  formatOne,
  formatPercent,
  getWeekday,
  greetingForHour,
} from '../lib/format'
import { Avatar, EmptyState, Eyebrow, ResultBadge, Segmented } from '../components/ui'
import {
  PerformanceChart,
  WinRateRing,
  type PerformanceMode,
} from '../components/charts'

interface DashboardProps {
  onNavigate: (page: PageId) => void
  onOpenPlayer: (playerId: string) => void
  onOpenMatch: (matchId: string) => void
  onAddFixture: () => void
  onEditFixture: (fixture: Fixture) => void
  onOpenImport: () => void
}

type MiniMetric = 'goals' | 'assists'

export function Dashboard({
  onNavigate,
  onOpenPlayer,
  onOpenMatch,
  onAddFixture,
  onEditFixture,
  onOpenImport,
}: DashboardProps) {
  const { data, players, matches, fixtures, currentUser, logout } = useTeam()
  const [trendMode, setTrendMode] = useState<PerformanceMode>('monthly')
  const [miniMetric, setMiniMetric] = useState<MiniMetric>('goals')
  const canEdit = currentUser?.role === 'player'

  const summary = useMemo(() => getTeamSummary(matches), [matches])
  const statusCounts = useMemo(() => getStatusCounts(players), [players])
  const monthly = useMemo(() => getMonthlyPerformance(matches), [matches])
  const leaders = useMemo(
    () => getLeaderboard(players, miniMetric).filter((row) => row.value > 0).slice(0, 5),
    [players, miniMetric],
  )
  const attendanceLeader = useMemo(
    () => getLeaderboard(players, 'attendance').find((row) => row.value > 0),
    [players],
  )
  const topScorer = useMemo(() => getLeaderboard(players, 'goals')[0], [players])
  const topAssister = useMemo(() => getLeaderboard(players, 'assists')[0], [players])
  const recentMatches = useMemo(() => [...matches].slice(-5).reverse(), [matches])
  const nextFixture = fixtures[0]

  const bestMonth = useMemo(() => {
    if (monthly.length === 0) return null
    return [...monthly].sort((a, b) => b.goalsForAvg - a.goalsForAvg)[0]
  }, [monthly])

  const recentForm = useMemo(() => {
    const recent = getRecentPerformance(matches, 10)
    return recent.reduce(
      (acc, item) => {
        acc[item.result] += 1
        return acc
      },
      { win: 0, draw: 0, loss: 0, unknown: 0 },
    )
  }, [matches])

  const firstDate = matches[0]?.date ?? ''
  const lastDate = matches[matches.length - 1]?.date ?? ''
  const hour = new Date().getHours()
  const trendInsight =
    matches.length === 0
      ? '导入本赛季数据后，这里会出现走势图。'
      : trendMode === 'monthly' && bestMonth
      ? `${bestMonth.label}火力最旺，场均打入 ${formatOne(bestMonth.goalsForAvg)} 球。`
      : `近 10 场取得 ${recentForm.win} 胜 ${recentForm.draw} 平 ${recentForm.loss} 负。`

  const seasonRankSuffix = (metric: MiniMetric) => (metric === 'goals' ? '球' : '助')

  return (
    <div className="page page--dashboard">
      <div className="page-heading">
        <div className="page-heading__copy">
          <Eyebrow>{data.meta.season} 赛季 · 球队总览</Eyebrow>
          <h1>
            {greetingForHour(hour)}，{currentUser?.displayName ?? '访客'}
            <span className="heading-dot">.</span>
          </h1>
          <p>
            {summary.total > 0
              ? `赛季已赛 ${summary.total} 场，拿下 ${summary.wins} 场胜利。这里记录着球队的每一段进程。`
              : '新赛季已经开启，等待第一场比赛的数据。'}
          </p>
        </div>
        <div className="page-heading__actions">
          {canEdit ? (
            <button
              type="button"
              className="btn btn--ghost dashboard-import-btn"
              onClick={onOpenImport}
            >
              <FileSpreadsheet size={17} />
              导入数据表
            </button>
          ) : null}
          <button
            type="button"
            className="btn btn--ghost"
            onClick={() => onNavigate('stats')}
          >
            数据报告
            <ArrowUpRight size={17} />
          </button>
          {canEdit ? (
            <button type="button" className="btn btn--primary" onClick={onAddFixture}>
              <Plus size={18} strokeWidth={2.4} />
              添加赛程
            </button>
          ) : null}
        </div>
      </div>

      {currentUser ? (
        currentUser.role === 'player' && currentUser.player ? (
          <section className="my-season card" aria-label="我的赛季">
            <div className="my-season__person">
              <Avatar
                name={currentUser.displayName}
                seed={currentUser.playerId ?? currentUser.username}
                size="md"
              />
              <div className="my-season__copy">
                <span className="section-kicker">MY SEASON</span>
                <h2>
                  {currentUser.displayName}
                  <em className="role-chip role-chip--player">球员</em>
                </h2>
                <p>
                  {currentUser.player.number ? `#${currentUser.player.number} · ` : ''}
                  {currentUser.player.position || '球队成员'} · 这是你 {data.meta.season}{' '}
                  赛季的个人数据
                </p>
              </div>
            </div>
            <div className="my-season__stats">
              <div>
                <span>进球</span>
                <strong>{formatNumber(currentUser.player.goals)}</strong>
              </div>
              <div>
                <span>助攻</span>
                <strong>{formatNumber(currentUser.player.assists)}</strong>
              </div>
              <div>
                <span>参与进球</span>
                <strong>
                  {formatNumber(currentUser.player.goals + currentUser.player.assists)}
                </strong>
              </div>
              <div>
                <span>出勤</span>
                <strong>{formatNumber(currentUser.player.attendance)}</strong>
              </div>
            </div>
            <button
              type="button"
              className="btn btn--ghost btn--sm my-season__action"
              onClick={() => onOpenPlayer(currentUser.player!.id)}
            >
              查看我的档案
              <ArrowUpRight size={16} />
            </button>
          </section>
        ) : currentUser.role === 'player' ? (
          <section className="my-season card" aria-label="球员身份">
            <div className="my-season__person">
              <Avatar
                name={currentUser.displayName}
                seed={currentUser.username}
                size="md"
              />
              <div className="my-season__copy">
                <span className="section-kicker">PLAYER PROFILE</span>
                <h2>
                  {currentUser.displayName}
                  <em className="role-chip role-chip--player">球员</em>
                </h2>
                <p>
                  你不在 {data.meta.season}{' '}
                  赛季的当前名单中；可以导入该赛季数据，或到赛季管理切换历史赛季。
                </p>
              </div>
            </div>
            <button
              type="button"
              className="btn btn--ghost btn--sm my-season__action"
              onClick={logout}
            >
              切换用户名
            </button>
          </section>
        ) : (
          <section className="my-season my-season--guest card" aria-label="游客模式">
            <div className="my-season__person">
              <span className="my-season__guest-icon" aria-hidden="true">
                <UserRound size={22} />
              </span>
              <div className="my-season__copy">
                <span className="section-kicker">GUEST MODE</span>
                <h2>
                  {currentUser.displayName}
                  <em className="role-chip role-chip--guest">游客</em>
                </h2>
                <p>
                  用户名「{currentUser.username}」没有匹配到 {data.meta.season}{' '}
                  赛季名单，当前以只读方式浏览。
                </p>
              </div>
            </div>
            <button
              type="button"
              className="btn btn--ghost btn--sm my-season__action"
              onClick={logout}
            >
              切换用户名
            </button>
          </section>
        )
      ) : null}

      <section className="hero-card" aria-label="赛季概览">
        <div className="hero-card__pitch" aria-hidden="true">
          <span className="pitch-circle" />
          <span className="pitch-line" />
          <span className="pitch-box" />
        </div>
        <span className="hero-card__ghost-year" aria-hidden="true">
          {data.meta.season.slice(-2)}
        </span>
        <div className="hero-card__copy">
          <span className="hero-card__badge">
            <i aria-hidden="true" />
            {data.meta.season} SEASON · 已赛 {summary.total} 场
          </span>
          <h2>
            每一场，
            <br />
            都算数。
          </h2>
          <p className="hero-card__lead">
            {summary.total > 0 ? (
              <>
                从 {formatMonthDay(firstDate)} 到 {formatMonthDay(lastDate)}，流浪者一起走过了{' '}
                {summary.total} 场比赛。
                <br />
                进过的球、流过的汗，都写在这个赛季里。
              </>
            ) : (
              <>
                {data.meta.season} 赛季等待第一场比赛的记录。
                <br />
                {canEdit
                  ? '导入本赛季的 Excel 数据后，每一场都会写在这里。'
                  : '当前以游客身份只读浏览，等待球员导入本赛季数据。'}
              </>
            )}
          </p>
          {summary.total === 0 && canEdit ? (
            <button
              type="button"
              className="btn btn--light btn--sm hero-card__import-cta"
              onClick={onOpenImport}
            >
              <FileSpreadsheet size={16} />
              导入 {data.meta.season} 赛季数据
            </button>
          ) : null}
          <div className="hero-card__record">
            <div>
              <strong>{summary.wins}</strong>
              <span>胜</span>
            </div>
            <i aria-hidden="true" />
            <div>
              <strong>{summary.draws}</strong>
              <span>平</span>
            </div>
            <i aria-hidden="true" />
            <div>
              <strong>{summary.losses}</strong>
              <span>负</span>
            </div>
            {summary.unknown > 0 ? (
              <>
                <i aria-hidden="true" />
                <div className="hero-card__pending">
                  <strong>{summary.unknown}</strong>
                  <span>待确认</span>
                </div>
              </>
            ) : null}
          </div>
        </div>

        <div className="hero-card__visual">
          <WinRateRing rate={summary.winRate} size={170} />
          <div className="hero-card__visual-caption">
            <strong>
              {summary.wins} <span>场胜利</span>
            </strong>
            <p>
              场均 <b>{formatOne(summary.avgGoalsFor)}</b> 球 · 净胜{' '}
              <b>+{summary.goalDifference}</b>
            </p>
          </div>
        </div>
      </section>

      <section className="kpi-grid" aria-label="赛季关键数据">
        <article className="kpi-card kpi-card--lime">
          <div className="kpi-card__top">
            <span className="kpi-card__label">场均进球</span>
            <span className="kpi-card__icon">
              <Goal size={20} />
            </span>
          </div>
          <div className="kpi-card__value">
            <strong>{formatOne(summary.avgGoalsFor)}</strong>
            <span>球 / 场</span>
          </div>
          <p>按 {summary.completeMatches} 场完整比分计算</p>
        </article>
        <article className="kpi-card kpi-card--coral">
          <div className="kpi-card__top">
            <span className="kpi-card__label">场均失球</span>
            <span className="kpi-card__icon">
              <Shield size={20} />
            </span>
          </div>
          <div className="kpi-card__value">
            <strong>{formatOne(summary.avgGoalsAgainst)}</strong>
            <span>球 / 场</span>
          </div>
          <p>失球 {summary.goalsAgainst} · 净胜球 +{summary.goalDifference}</p>
        </article>
        <article className="kpi-card kpi-card--blue">
          <div className="kpi-card__top">
            <span className="kpi-card__label">赛季出勤</span>
            <span className="kpi-card__icon">
              <ClipboardCheck size={20} />
            </span>
          </div>
          <div className="kpi-card__value">
            <strong>{formatNumber(data.meta.totalAttendance)}</strong>
            <span>人次</span>
          </div>
          <p>
            {summary.total > 0
              ? `场均 ${formatOne(data.meta.totalAttendance / summary.total)} 人次 · ${summary.total} 场`
              : '等待导入本赛季出勤数据'}
          </p>
        </article>
        <article className="kpi-card kpi-card--gold">
          <div className="kpi-card__top">
            <span className="kpi-card__label">球队阵容</span>
            <span className="kpi-card__icon">
              <UsersRound size={20} />
            </span>
          </div>
          <div className="kpi-card__value">
            <strong>{players.length}</strong>
            <span>名队员</span>
          </div>
          <p>
            可出战 {statusCounts.available}
            {statusCounts.injured > 0 ? ` · 伤停 ${statusCounts.injured}` : ''}
            {statusCounts.leave > 0 ? ` · 请假 ${statusCounts.leave}` : ''}
          </p>
        </article>
      </section>

      <div className="dashboard-grid">
        <section className="card trend-card">
          <div className="card__head">
            <div>
              <h2>赛季走势</h2>
              <p>
                {trendMode === 'monthly' ? '各月场均进球与失球' : '最近十场进球与失球'}
              </p>
            </div>
            <Segmented
              ariaLabel="切换走势图范围"
              size="sm"
              value={trendMode}
              onChange={setTrendMode}
              options={[
                { value: 'monthly', label: '月度' },
                { value: 'recent', label: '近 10 场' },
              ]}
            />
          </div>
          <PerformanceChart matches={matches} mode={trendMode} />
          <div className="chart-foot">
            <div className="chart-legend">
              <span>
                <i className="legend-dot legend-dot--for" />
                {trendMode === 'monthly' ? '场均进球' : '进球'}
              </span>
              <span>
                <i className="legend-dot legend-dot--against" />
                {trendMode === 'monthly' ? '场均失球' : '失球'}
              </span>
            </div>
            <p>{trendInsight}</p>
          </div>
        </section>

        <section className="card leaders-card">
          <div className="card__head card__head--tight">
            <div>
              <h2>队内榜单</h2>
              <p>{miniMetric === 'goals' ? '射手榜' : '助攻榜'} · 前五名</p>
            </div>
            <button
              type="button"
              className="link-btn"
              onClick={() => onNavigate('stats')}
            >
              完整排行
              <ChevronRight size={16} />
            </button>
          </div>
          <Segmented
            ariaLabel="切换队内榜单"
            size="sm"
            className="leaders-card__tabs"
            value={miniMetric}
            onChange={setMiniMetric}
            options={[
              { value: 'goals', label: '进球' },
              { value: 'assists', label: '助攻' },
            ]}
          />
          {leaders.length > 0 ? (
            <div className="leader-list">
              {leaders.map((row) => (
                <LeaderRow
                  key={row.player.id}
                  row={row}
                  metric={miniMetric}
                  onOpen={() => onOpenPlayer(row.player.id)}
                  suffix={seasonRankSuffix(miniMetric)}
                />
              ))}
            </div>
          ) : (
            <EmptyState
              compact
              icon={<UsersRound size={22} />}
              title="暂无球员排行"
              description="新赛季沿用阵容或导入数据后，这里会出现榜单。"
            />
          )}
          {topScorer && topAssister && topScorer.value > 0 && topAssister.value > 0 ? (
            <div className="leaders-note">
              <span>
                <Target size={15} />
                射手王 <strong>{topScorer.player.name}</strong> ·{' '}
                {formatNumber(topScorer.player.goals)} 球
              </span>
              <span>
                {topAssister.player.name} 送出 {formatNumber(topAssister.player.assists)}{' '}
                次助攻
              </span>
            </div>
          ) : null}
        </section>

        <section className="card recent-card">
          <div className="card__head">
            <div>
              <h2>最近比赛</h2>
              <p>{matches.length > 0 ? '球队最近五场的表现' : '新赛季还没有比赛记录'}</p>
            </div>
            <button
              type="button"
              className="link-btn"
              onClick={() => onNavigate('matches')}
            >
              全部 {matches.length} 场
              <ChevronRight size={16} />
            </button>
          </div>
          {recentMatches.length > 0 ? (
            <div className="recent-list">
              {recentMatches.map((match) => (
                <button
                  type="button"
                  className="match-mini"
                  key={match.id}
                  onClick={() => onOpenMatch(match.id)}
                >
                  <span className="match-mini__date">
                    <strong>{match.date.slice(8)}</strong>
                    <small>{Number(match.date.slice(5, 7))} 月</small>
                  </span>
                  <span className="match-mini__opponent">
                    <strong>{match.opponent}</strong>
                    <small>
                      {match.venue} · {match.format}
                    </small>
                  </span>
                  <ResultBadge result={match.result} subtle />
                  <span className={`match-mini__score match-mini__score--${match.result}`}>
                    {match.goalsFor !== null && match.goalsAgainst !== null ? (
                      <>
                        {match.goalsFor}
                        <i>:</i>
                        {match.goalsAgainst}
                      </>
                    ) : (
                      <em>{match.resultRaw}</em>
                    )}
                  </span>
                  <ChevronRight size={17} className="match-mini__arrow" />
                </button>
              ))}
            </div>
          ) : (
            <EmptyState
              compact
              icon={<CalendarDays size={22} />}
              title="还没有比赛记录"
              description="导入本赛季 Excel 数据后，比赛会自动出现在这里。"
              action={canEdit ? (
                <button type="button" className="btn btn--ghost btn--sm" onClick={onOpenImport}>
                  <FileSpreadsheet size={15} />
                  导入数据表
                </button>
              ) : undefined}
            />
          )}
        </section>

        <section className={`card next-card ${nextFixture ? 'has-fixture' : 'is-empty'}`}>
          <div className="next-card__head">
            <div>
              <span className="section-kicker">NEXT MATCH</span>
              <h2>下一场比赛</h2>
            </div>
            <span className="next-card__icon">
              <CalendarDays size={20} />
            </span>
          </div>
          {nextFixture ? (
            <>
              <button
                type="button"
                className="next-fixture"
                disabled={!canEdit}
                onClick={() => onEditFixture(nextFixture)}
                aria-label={
                  canEdit
                    ? `编辑对阵 ${nextFixture.opponent} 的赛程`
                    : `对阵 ${nextFixture.opponent} 的待开赛赛程`
                }
              >
                <div className="next-fixture__date">
                  <span>{Number(nextFixture.date.slice(5, 7))} 月</span>
                  <strong>{nextFixture.date.slice(8)}</strong>
                  <small>{getWeekday(nextFixture.date)}</small>
                </div>
                <div className="next-fixture__info">
                  <span className="next-fixture__countdown">
                    {fixtureCountdownLabel(nextFixture.date)} · {nextFixture.time || '时间待定'}
                  </span>
                  <h3>流浪者 <i>VS</i> {nextFixture.opponent}</h3>
                  <p>
                    {nextFixture.venue || '场地待定'}
                    {nextFixture.format ? ` · ${nextFixture.format}` : ''}
                  </p>
                </div>
              </button>
              {nextFixture.note ? <p className="next-fixture__note">{nextFixture.note}</p> : null}
              {canEdit ? (
                <div className="next-card__actions">
                  <button type="button" className="btn btn--ghost btn--sm" onClick={() => onEditFixture(nextFixture)}>
                    编辑赛程
                  </button>
                  <button type="button" className="btn btn--primary btn--sm" onClick={onAddFixture}>
                    <Plus size={16} />
                    再添一场
                  </button>
                </div>
              ) : null}
            </>
          ) : (
            <div className="next-card__empty">
              <div className="next-card__empty-art" aria-hidden="true">
                <span>VS</span>
                <i />
                <i />
              </div>
              <h3>{canEdit ? '下一场，等你来约。' : '暂无待开赛赛程'}</h3>
              <p>
                {canEdit
                  ? '把约好的对手和开球时间记下来，赛程会出现在这里。'
                  : '当前以游客身份浏览；使用球员姓名登录后可添加和管理赛程。'}
              </p>
              {canEdit ? (
                <button type="button" className="btn btn--primary" onClick={onAddFixture}>
                  <Plus size={17} />
                  添加赛程
                </button>
              ) : null}
            </div>
          )}
          {attendanceLeader ? (
            <button
              type="button"
              className="attendance-spot"
              onClick={() => onOpenPlayer(attendanceLeader.player.id)}
            >
              <span className="attendance-spot__label">
                <ClipboardCheck size={16} />
                出勤榜首
              </span>
              <span className="attendance-spot__person">
                <Avatar name={attendanceLeader.player.name} seed={attendanceLeader.player.id} size="xs" />
                <strong>{attendanceLeader.player.name}</strong>
              </span>
              <span className="attendance-spot__value">
                {formatNumber(attendanceLeader.value)}
                <small>
                  {' '}
                  / {summary.total} 场 ·{' '}
                  {formatPercent(attendanceRate(attendanceLeader.value, summary.total), 1)}
                </small>
              </span>
            </button>
          ) : null}
        </section>
      </div>
    </div>
  )
}

function LeaderRow({
  row,
  metric,
  onOpen,
  suffix,
}: {
  row: RankedPlayer
  metric: MiniMetric
  onOpen: () => void
  suffix: string
}) {
  const { player, rank } = row
  return (
    <button
      type="button"
      className={`leader-row ${rank === 1 ? 'is-first' : ''}`}
      onClick={onOpen}
      aria-label={`查看${player.name}的球员资料`}
    >
      <span className={`leader-row__rank ${rank <= 3 ? 'is-podium' : ''}`}>
        {String(rank).padStart(2, '0')}
      </span>
      <Avatar name={player.name} seed={player.id} size="sm" />
      <span className="leader-row__main">
        <strong>{player.name}</strong>
        <small>
          {metric === 'goals'
            ? `助攻 ${formatNumber(player.assists)} · 出勤 ${formatNumber(player.attendance)}`
            : `进球 ${formatNumber(player.goals)} · 出勤 ${formatNumber(player.attendance)}`}
        </small>
      </span>
      <span className="leader-row__value">
        <strong>{formatNumber(metricValue(player, metric))}</strong>
        <small>{suffix}</small>
      </span>
    </button>
  )
}
