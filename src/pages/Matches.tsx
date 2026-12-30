import { useEffect, useMemo, useState } from 'react'
import {
  CalendarPlus,
  ChevronLeft,
  ChevronRight,
  Clock,
  FileSpreadsheet,
  MapPin,
  Pencil,
  Plus,
  Search,
} from 'lucide-react'
import type { Fixture, ResultKind } from '../types'
import { useTeam } from '../store'
import {
  fixtureCountdownLabel,
  getTeamSummary,
} from '../lib/analytics'
import {
  avatarTone,
  formatMonthDay,
  formatMonthDayPadded,
  getWeekday,
} from '../lib/format'
import { EmptyState, Eyebrow, ResultBadge, Segmented } from '../components/ui'

interface MatchesProps {
  onOpenMatch: (matchId: string) => void
  onAddFixture: () => void
  onEditFixture: (fixture: Fixture) => void
  onOpenImport: () => void
}

type ResultFilter = 'all' | ResultKind
const PAGE_SIZE = 12

const RESULT_OPTIONS: { value: ResultFilter; label: string }[] = [
  { value: 'all', label: '全部' },
  { value: 'win', label: '胜' },
  { value: 'draw', label: '平' },
  { value: 'loss', label: '负' },
  { value: 'unknown', label: '待定' },
]

export function Matches({
  onOpenMatch,
  onAddFixture,
  onEditFixture,
  onOpenImport,
}: MatchesProps) {
  const { data, matches, fixtures, currentUser } = useTeam()
  const [query, setQuery] = useState('')
  const [resultFilter, setResultFilter] = useState<ResultFilter>('all')
  const [page, setPage] = useState(0)
  const canEdit = currentUser?.role === 'player'

  const summary = useMemo(() => getTeamSummary(matches), [matches])
  const counts = useMemo(
    () => ({
      all: matches.length,
      win: summary.wins,
      draw: summary.draws,
      loss: summary.losses,
      unknown: summary.unknown,
    }),
    [matches.length, summary],
  )

  useEffect(() => {
    setPage(0)
  }, [query, resultFilter])

  const filtered = useMemo(() => {
    const term = query.trim().toLowerCase()
    return [...matches].reverse().filter((match) => {
      if (resultFilter !== 'all' && match.result !== resultFilter) return false
      if (!term) return true
      return `${match.opponent} ${match.venue} ${match.date} ${match.format} ${match.resultRaw}`
        .toLowerCase()
        .includes(term)
    })
  }, [matches, query, resultFilter])

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE))
  const currentPage = Math.min(page, totalPages - 1)
  const pageItems = filtered.slice(
    currentPage * PAGE_SIZE,
    currentPage * PAGE_SIZE + PAGE_SIZE,
  )

  const clearFilters = () => {
    setQuery('')
    setResultFilter('all')
  }

  return (
    <div className="page page--matches">
      <div className="page-heading">
        <div className="page-heading__copy">
          <Eyebrow>MATCH CENTRE · {data.meta.season}</Eyebrow>
          <h1>
            比赛记录<span className="heading-dot">.</span>
          </h1>
          <p>
            {matches.length > 0
              ? `从 ${formatMonthDay(matches[0].date)} 到 ${formatMonthDay(
                  matches[matches.length - 1].date,
                )}，每一场都有迹可循。`
              : `${data.meta.season} 赛季还没有比赛记录，导入数据表后即可看到每一场比分。`}
          </p>
        </div>
        {canEdit ? (
          <div className="page-heading__actions">
            <button type="button" className="btn btn--primary" onClick={onAddFixture}>
              <Plus size={18} strokeWidth={2.4} />
              添加赛程
            </button>
          </div>
        ) : null}
      </div>

      <section className="card upcoming-panel">
        <div className="upcoming-panel__head">
          <div>
            <span className="section-kicker">UPCOMING</span>
            <h2>待开赛赛程</h2>
          </div>
          <span className="upcoming-panel__count">{fixtures.length} 场待进行</span>
        </div>
        {fixtures.length > 0 ? (
          <div className="fixture-grid">
            {fixtures.map((fixture) => (
              <button
                type="button"
                className="fixture-card"
                key={fixture.id}
                disabled={!canEdit}
                onClick={() => onEditFixture(fixture)}
                aria-label={
                  canEdit
                    ? `编辑对阵 ${fixture.opponent} 的赛程`
                    : `对阵 ${fixture.opponent} 的待开赛赛程`
                }
              >
                <span className="fixture-card__date">
                  <small>{Number(fixture.date.slice(5, 7))} 月</small>
                  <strong>{fixture.date.slice(8)}</strong>
                  <em>{getWeekday(fixture.date)}</em>
                </span>
                <span className="fixture-card__main">
                  <span className="fixture-card__countdown">
                    {fixtureCountdownLabel(fixture.date)}
                  </span>
                  <strong>流浪者 VS {fixture.opponent}</strong>
                  <small>
                    <Clock size={14} />
                    {fixture.time || '时间待定'}
                    <i>·</i>
                    <MapPin size={14} />
                    {fixture.venue || '场地待定'}
                    {fixture.format ? ` · ${fixture.format}` : ''}
                  </small>
                </span>
                {canEdit ? (
                  <span className="fixture-card__edit">
                    <Pencil size={16} />
                  </span>
                ) : null}
              </button>
            ))}
          </div>
        ) : (
          <div className="upcoming-empty">
            <span className="upcoming-empty__icon">
              <CalendarPlus size={22} />
            </span>
            <div>
              <strong>{canEdit ? '下一场，等你来约。' : '暂无待开赛赛程'}</strong>
              <p>
                {canEdit
                  ? '把约好的对手和开球时间记下来，赛程会出现在这里以及赛季总览。'
                  : '当前以游客身份只读浏览；使用球员姓名登录后可添加和管理赛程。'}
              </p>
            </div>
            {canEdit ? (
              <button type="button" className="btn btn--ghost btn--sm" onClick={onAddFixture}>
                <Plus size={16} />
                添加赛程
              </button>
            ) : null}
          </div>
        )}
      </section>

      <section className="card match-table-card">
        <div className="card__head match-table-card__head">
          <div>
            <h2>全部比赛</h2>
            <p>
              {matches.length > 0
                ? `共 ${matches.length} 场 · 按时间倒序 · 已记录 ${summary.wins} 胜 ${summary.draws} 平 ${summary.losses} 负`
                : `${data.meta.season} 赛季尚未导入比赛数据`}
            </p>
          </div>
        </div>

        <div className="match-toolbar">
          <div className="search-field search-field--compact">
            <Search size={17} aria-hidden="true" />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="搜索对手、场地或日期…"
              aria-label="搜索比赛"
            />
            {query ? (
              <button type="button" onClick={() => setQuery('')} aria-label="清空搜索">
                清空
              </button>
            ) : null}
          </div>
          <Segmented
            ariaLabel="按比赛结果筛选"
            value={resultFilter}
            onChange={setResultFilter}
            options={RESULT_OPTIONS.map((option) => ({
              ...option,
              count: counts[option.value],
            }))}
            size="sm"
          />
        </div>

        {filtered.length > 0 ? (
          <>
            <div className="match-table">
              <div className="match-row match-row--head" aria-hidden="true">
                <span>日期</span>
                <span>对手</span>
                <span>比分</span>
                <span>结果</span>
                <span className="match-col-venue">场地 / 赛制</span>
                <span className="match-col-attendance">出勤</span>
                <span className="match-col-guests">外援</span>
                <span />
              </div>
              <div className="match-table__body">
                {pageItems.map((match) => (
                  <button
                    type="button"
                    className={`match-row match-row--${match.result}`}
                    key={match.id}
                    onClick={() => onOpenMatch(match.id)}
                    aria-label={`查看第 ${match.seq} 场对阵 ${match.opponent} 的比赛详情`}
                  >
                    <span className="match-row__date">
                      <strong>{formatMonthDayPadded(match.date)}</strong>
                      <small>{getWeekday(match.date)}</small>
                    </span>
                    <span className="match-row__opponent">
                      <span
                        className={`opponent-mark opponent-mark--tone-${avatarTone(match.opponent)}`}
                        aria-hidden="true"
                      >
                        {match.opponent.slice(0, 1)}
                      </span>
                      <span className="match-row__opponent-copy">
                        <strong>{match.opponent}</strong>
                        <small className="match-row__mobile-meta">
                          {match.venue} · {match.format}制 · 出勤 {match.attendanceRaw}
                        </small>
                      </span>
                    </span>
                    <span className={`match-row__score match-row__score--${match.result}`}>
                      {match.goalsFor !== null ? (
                        <>
                          <strong>{match.goalsFor}</strong>
                          <i>:</i>
                          <strong>{match.goalsAgainst ?? '?'}</strong>
                        </>
                      ) : (
                        <em>{match.resultRaw}</em>
                      )}
                    </span>
                    <span className="match-row__result">
                      <ResultBadge result={match.result} subtle />
                    </span>
                    <span className="match-row__venue match-col-venue">
                      <strong>{match.venue}</strong>
                      <small>{match.format}制</small>
                    </span>
                    <span className="match-row__attendance match-col-attendance">
                      {match.attendanceRaw || '—'}
                    </span>
                    <span className="match-row__guests match-col-guests">
                      {match.guests.length > 0 ? `${match.guests.length} 人` : '—'}
                    </span>
                    <ChevronRight size={17} className="match-row__arrow" aria-hidden="true" />
                  </button>
                ))}
              </div>
            </div>
            <div className="pagination">
              <span>
                第 {currentPage + 1} / {totalPages} 页 · 共 {filtered.length} 场
              </span>
              <div className="pagination__controls">
                <button
                  type="button"
                  className="page-btn page-btn--arrow"
                  onClick={() => setPage(Math.max(0, currentPage - 1))}
                  disabled={currentPage === 0}
                  aria-label="上一页"
                >
                  <ChevronLeft size={17} />
                </button>
                {Array.from({ length: totalPages }, (_, index) => (
                  <button
                    type="button"
                    key={index}
                    className={`page-btn ${index === currentPage ? 'is-active' : ''}`}
                    aria-current={index === currentPage ? 'page' : undefined}
                    onClick={() => setPage(index)}
                  >
                    {index + 1}
                  </button>
                ))}
                <button
                  type="button"
                  className="page-btn page-btn--arrow"
                  onClick={() => setPage(Math.min(totalPages - 1, currentPage + 1))}
                  disabled={currentPage === totalPages - 1}
                  aria-label="下一页"
                >
                  <ChevronRight size={17} />
                </button>
              </div>
            </div>
          </>
        ) : matches.length === 0 ? (
          <EmptyState
            icon={<FileSpreadsheet size={26} />}
            title={`${data.meta.season} 赛季还没有比赛记录`}
            description="导入本赛季的 Excel 数据表后，比赛、比分、进球与出勤会自动整理到这里。"
            action={canEdit ? (
              <button type="button" className="btn btn--primary" onClick={onOpenImport}>
                <FileSpreadsheet size={16} />
                导入数据表
              </button>
            ) : undefined}
          />
        ) : (
          <EmptyState
            icon={<Search size={26} />}
            title="没有找到相关比赛"
            description="试试更换关键词，或重置赛果筛选查看全部比赛。"
            action={
              <button type="button" className="btn btn--ghost" onClick={clearFilters}>
                重置筛选
              </button>
            }
          />
        )}
      </section>
    </div>
  )
}
