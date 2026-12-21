import { useMemo, useState } from 'react'
import {
  ClipboardCheck,
  Download,
  Info,
  Search,
  TrendingUp,
  Trophy,
  UsersRound,
} from 'lucide-react'
import { useTeam } from '../store'
import {
  attendanceRate,
  getAttendanceBuckets,
  getLeaderboard,
} from '../lib/analytics'
import {
  downloadTextFile,
  formatNumber,
  formatOne,
  formatPercent,
  STATUS_LABEL,
  toCsv,
} from '../lib/format'
import { Avatar, EmptyState, Eyebrow, StatusPill } from '../components/ui'
import { AttendanceChart } from '../components/charts'

interface AttendanceProps {
  onOpenPlayer: (playerId: string) => void
}

export function Attendance({ onOpenPlayer }: AttendanceProps) {
  const { data, players, matches, notify } = useTeam()
  const [query, setQuery] = useState('')

  const leaderboard = useMemo(
    () => getLeaderboard(players, 'attendance'),
    [players],
  )
  const top = leaderboard.find((row) => row.value > 0)
  const buckets = useMemo(
    () => getAttendanceBuckets(players, data.meta.totalMatches),
    [players, data.meta.totalMatches],
  )
  const highCount = buckets[0].count + buckets[1].count
  const maxBucketCount = Math.max(...buckets.map((bucket) => bucket.count), 1)

  const tableRows = useMemo(() => {
    const term = query.trim().toLowerCase()
    if (!term) return leaderboard
    return leaderboard.filter(({ player }) =>
      `${player.name} ${player.number} ${player.position}`.toLowerCase().includes(term),
    )
  }, [leaderboard, query])

  const average = data.meta.totalMatches
    ? data.meta.totalAttendance / data.meta.totalMatches
    : 0
  const topRate = top ? attendanceRate(top.value, data.meta.totalMatches) : 0
  const hasAttendanceData = players.some((player) => player.attendance > 0)

  const handleExport = () => {
    const rows: (string | number)[][] = [
      ['排名', '球员', '出勤值', '出勤率', '进球', '助攻', '出战状态'],
      ...leaderboard.map((row) => [
        row.rank,
        row.player.name,
        row.player.attendance,
        formatPercent(attendanceRate(row.player.attendance, data.meta.totalMatches), 1),
        row.player.goals,
        row.player.assists,
        STATUS_LABEL[row.player.status],
      ]),
    ]
    downloadTextFile(
      `流浪者FC-${data.meta.season}-出勤明细.csv`,
      toCsv(rows),
      'text/csv;charset=utf-8',
    )
    notify('已导出出勤明细 CSV', 'success')
  }

  return (
    <div className="page page--attendance">
      <div className="page-heading">
        <div className="page-heading__copy">
          <Eyebrow>ATTENDANCE · {data.meta.season}</Eyebrow>
          <h1>
            出勤管理<span className="heading-dot">.</span>
          </h1>
          <p>
            {data.meta.totalMatches > 0
              ? `谁总在场上一目了然。出勤值保留原始表的 0.5 / 0.25 折算，出勤率按 ${data.meta.totalMatches} 场计算。`
              : '新赛季尚未导入比赛数据，导入后会自动计算出勤率与排行。'}
          </p>
        </div>
        <div className="page-heading__actions">
          <button type="button" className="btn btn--ghost" onClick={handleExport}>
            <Download size={17} />
            导出台账
          </button>
        </div>
      </div>

      <section className="kpi-grid kpi-grid--attendance" aria-label="出勤关键数据">
        <article className="kpi-card kpi-card--lime">
          <div className="kpi-card__top">
            <span className="kpi-card__label">总出勤值</span>
            <span className="kpi-card__icon">
              <ClipboardCheck size={20} />
            </span>
          </div>
          <div className="kpi-card__value">
            <strong>{formatNumber(data.meta.totalAttendance)}</strong>
            <span>出勤值</span>
          </div>
          <p>{data.meta.totalMatches} 场累计 · 原始出勤汇总</p>
        </article>

        <article className="kpi-card kpi-card--blue">
          <div className="kpi-card__top">
            <span className="kpi-card__label">场均出勤</span>
            <span className="kpi-card__icon">
              <TrendingUp size={20} />
            </span>
          </div>
          <div className="kpi-card__value">
            <strong>{formatOne(average)}</strong>
            <span>人次 / 场</span>
          </div>
          <p>按 {data.meta.totalMatches} 场出勤值平均</p>
        </article>

        <article className="kpi-card kpi-card--gold">
          <div className="kpi-card__top">
            <span className="kpi-card__label">
              出勤榜首{top ? ` · ${top.player.name}` : ''}
            </span>
            <span className="kpi-card__icon">
              <Trophy size={20} />
            </span>
          </div>
          <div className="kpi-card__value">
            <strong>{top ? formatNumber(top.value) : '—'}</strong>
            <span>出勤值</span>
          </div>
          <p>
            {top ? `出勤率 ${formatPercent(topRate, 1)}` : '暂无出勤记录'} ·{' '}
            {data.meta.totalMatches} 场
          </p>
        </article>

        <article className="kpi-card kpi-card--coral">
          <div className="kpi-card__top">
            <span className="kpi-card__label">高出勤队员</span>
            <span className="kpi-card__icon">
              <UsersRound size={20} />
            </span>
          </div>
          <div className="kpi-card__value">
            <strong>{highCount}</strong>
            <span>人 · 出勤率 ≥ 70%</span>
          </div>
          <p>占注册阵容的 {formatPercent(players.length ? (highCount / players.length) * 100 : 0, 1)}</p>
        </article>
      </section>

      <div className="attendance-grid">
        <section className="card attendance-chart-card">
          <div className="card__head">
            <div>
              <h2>月度出勤趋势</h2>
              <p>各月场均出勤人次 · 按原始出勤值汇总</p>
            </div>
            <span className="card-chip">
              <ClipboardCheck size={14} />
              单位：人次
            </span>
          </div>
          <AttendanceChart matches={matches} />
        </section>

        <section className="card attendance-dist-card">
          <div className="card__head">
            <div>
              <h2>出勤分布</h2>
              <p>按 {data.meta.totalMatches} 场出勤率分组</p>
            </div>
          </div>
          <div className="dist-list">
            {buckets.map((bucket, index) => (
              <div className="dist-row" key={bucket.key}>
                <span className="dist-row__label">{bucket.label}</span>
                <div className="dist-row__track" aria-hidden="true">
                  <i
                    className={`dist-row__fill dist-row__fill--${index}`}
                    style={{
                      width: bucket.count
                        ? `${Math.max(7, (bucket.count / maxBucketCount) * 100)}%`
                        : '0%',
                    }}
                  />
                </div>
                <strong className="dist-row__value">
                  {bucket.count}
                  <small> 人</small>
                </strong>
              </div>
            ))}
          </div>
          <div className="dist-foot">
            <span className="dist-foot__icon">
              <TrendingUp size={17} />
            </span>
            <p>
              {data.meta.totalMatches > 0 ? (
                <>
                  出勤率达到 <strong>70%</strong> 的队员共 <strong>{highCount}</strong> 人，
                  是球队稳定的出场力量。
                </>
              ) : (
                '导入本赛季的出勤数据后，这里会显示高出勤队员的分布。'
              )}
            </p>
          </div>
        </section>
      </div>

      <section className="card attendance-table-card">
        <div className="card__head ranking-card__head">
          <div>
            <h2>出勤明细</h2>
            <p>
              全部 {players.length} 名队员 · 按出勤值从高到低排列
            </p>
          </div>
          <div className="search-field search-field--compact attendance-search">
            <Search size={17} aria-hidden="true" />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="搜索球员…"
              aria-label="在出勤明细中搜索球员"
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
            icon={<UsersRound size={24} />}
            title={`${data.meta.season} 赛季还没有队员`}
            description="导入包含球员名单的 Excel，或在赛季管理里新建赛季时选择沿用阵容，之后这里会显示出勤明细。"
          />
        ) : !hasAttendanceData ? (
          <EmptyState
            compact
            icon={<ClipboardCheck size={24} />}
            title={`${data.meta.season} 赛季还没有出勤记录`}
            description="导入该赛季的 Excel 数据后，这里会列出每名队员的出勤值、出勤率与出勤分布。"
          />
        ) : tableRows.length > 0 ? (
          <div className="attendance-table-scroll">
            <div className="attendance-table">
              <div className="attendance-row attendance-row--head" aria-hidden="true">
                <span>排名</span>
                <span>球员</span>
                <span>出勤值</span>
                <span>出勤率</span>
                <span>出勤分布</span>
                <span>状态</span>
              </div>
              <div className="attendance-table__body">
                {tableRows.map((row) => {
                  const rate = attendanceRate(row.player.attendance, data.meta.totalMatches)
                  return (
                    <button
                      type="button"
                      key={row.player.id}
                      className={`attendance-row ${row.rank <= 3 ? 'is-podium' : ''}`}
                      onClick={() => onOpenPlayer(row.player.id)}
                      aria-label={`出勤第 ${row.rank} 名，${row.player.name}，出勤值 ${formatNumber(
                        row.value,
                      )}，出勤率 ${formatPercent(rate, 1)}`}
                    >
                      <span className="attendance-row__rank">
                        {row.rank <= 3 ? <i aria-hidden="true" /> : null}
                        {String(row.rank).padStart(2, '0')}
                      </span>
                      <span className="attendance-row__player">
                        <Avatar name={row.player.name} seed={row.player.id} size="xs" />
                        <span>
                          <strong>{row.player.name}</strong>
                          <small>
                            {row.player.position || '球队成员'}
                            {row.player.custom ? ' · 新加入' : ''}
                          </small>
                        </span>
                      </span>
                      <strong className="attendance-row__value">
                        {formatNumber(row.player.attendance)}
                      </strong>
                      <span className="attendance-row__rate">
                        {formatPercent(rate, 1)}
                      </span>
                      <span className="attendance-row__track" aria-hidden="true">
                        <i style={{ width: `${Math.min(100, rate)}%` }} />
                      </span>
                      <span className="attendance-row__status">
                        <StatusPill status={row.player.status} />
                      </span>
                    </button>
                  )
                })}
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
        <p className="attendance-note">
          <Info size={15} />
          {data.meta.totalMatches > 0
            ? `统计说明：出勤值来自原始表「出勤」工作表，0.5 / 0.25 折算值与零出勤队员均已保留；出勤率 = 出勤值 ÷ ${data.meta.totalMatches} 场。`
            : '统计说明：本赛季尚未导入比赛数据，出勤率会在导入后按场次自动计算。'}
        </p>
      </section>
    </div>
  )
}
