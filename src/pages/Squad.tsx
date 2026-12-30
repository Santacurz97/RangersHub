import { useMemo, useState } from 'react'
import {
  ArrowUpRight,
  Plus,
  Search,
  SlidersHorizontal,
  UsersRound,
} from 'lucide-react'
import { useTeam } from '../store'
import { getStatusCounts } from '../lib/analytics'
import { formatNumber } from '../lib/format'
import { Avatar, EmptyState, Eyebrow, Segmented, StatusPill } from '../components/ui'

interface SquadProps {
  onOpenPlayer: (playerId: string) => void
  onAddPlayer: () => void
}

type SquadFilter = 'all' | 'available' | 'unavailable' | 'unused'
type SquadSort = 'overall' | 'goals' | 'assists' | 'attendance' | 'name'

const SORT_LABEL: Record<SquadSort, string> = {
  overall: '综合贡献',
  goals: '进球数',
  assists: '助攻数',
  attendance: '出勤值',
  name: '姓名',
}

export function Squad({ onOpenPlayer, onAddPlayer }: SquadProps) {
  const { players, data, currentUser } = useTeam()
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<SquadFilter>('all')
  const [sort, setSort] = useState<SquadSort>('overall')

  const statusCounts = useMemo(() => getStatusCounts(players), [players])
  const unusedCount = useMemo(
    () =>
      players.filter(
        (player) => player.goals === 0 && player.assists === 0 && player.attendance === 0,
      ).length,
    [players],
  )

  const filteredPlayers = useMemo(() => {
    const term = query.trim().toLowerCase()
    const list = players.filter((player) => {
      if (term) {
        const haystack =
          `${player.name} ${player.number} ${player.position} ${player.note}`.toLowerCase()
        if (!haystack.includes(term)) return false
      }
      if (filter === 'available' && player.status !== 'available') return false
      if (filter === 'unavailable' && player.status === 'available') return false
      if (
        filter === 'unused' &&
        !(player.goals === 0 && player.assists === 0 && player.attendance === 0)
      ) {
        return false
      }
      return true
    })

    return [...list].sort((a, b) => {
      if (sort === 'name') return a.name.localeCompare(b.name, 'zh-Hans-CN')
      if (sort === 'goals') return b.goals - a.goals || b.assists - a.assists
      if (sort === 'assists') return b.assists - a.assists || b.goals - a.goals
      if (sort === 'attendance') return b.attendance - a.attendance || b.goals - a.goals
      const aOverall = a.goals + a.assists
      const bOverall = b.goals + b.assists
      return (
        bOverall - aOverall ||
        b.goals - a.goals ||
        b.attendance - a.attendance ||
        a.name.localeCompare(b.name, 'zh-Hans-CN')
      )
    })
  }, [filter, players, query, sort])

  const clearFilters = () => {
    setQuery('')
    setFilter('all')
  }

  return (
    <div className="page page--squad">
      <div className="page-heading">
        <div className="page-heading__copy">
          <Eyebrow>TEAM ROSTER · {data.meta.season}</Eyebrow>
          <h1>
            球队阵容<span className="heading-dot">.</span>
          </h1>
          <p>
            {data.meta.season} 赛季注册名单。可随时更新每位队员的号码、位置与出战状态。
          </p>
        </div>
        {currentUser?.role === 'player' ? (
          <div className="page-heading__actions">
            <button type="button" className="btn btn--primary" onClick={onAddPlayer}>
              <Plus size={18} strokeWidth={2.4} />
              添加队员
            </button>
          </div>
        ) : null}
      </div>

      <section className="roster-strip" aria-label="阵容概览">
        <div className="roster-strip__lead">
          <span className="roster-strip__icon">
            <UsersRound size={22} />
          </span>
          <div>
            <span>{data.meta.season} 赛季阵容</span>
            <strong>{players.length} 名队员</strong>
          </div>
        </div>
        <div className="roster-strip__divider" aria-hidden="true" />
        <div className="roster-strip__stat">
          <span className="roster-strip__dot roster-strip__dot--available" />
          <div>
            <span>可出战</span>
            <strong>{statusCounts.available}</strong>
          </div>
        </div>
        <div className="roster-strip__stat">
          <span className="roster-strip__dot roster-strip__dot--injured" />
          <div>
            <span>伤停</span>
            <strong>{statusCounts.injured}</strong>
          </div>
        </div>
        <div className="roster-strip__stat">
          <span className="roster-strip__dot roster-strip__dot--leave" />
          <div>
            <span>请假</span>
            <strong>{statusCounts.leave}</strong>
          </div>
        </div>
        <div className="roster-strip__stat">
          <span className="roster-strip__dot roster-strip__dot--unused" />
          <div>
            <span>暂无出场</span>
            <strong>{unusedCount}</strong>
          </div>
        </div>
        <span className="roster-strip__note">名单实时保存在当前浏览器</span>
      </section>

      <div className="squad-toolbar card">
        <div className="search-field">
          <Search size={18} aria-hidden="true" />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="搜索队员姓名、号码或位置…"
            aria-label="搜索队员"
          />
          {query ? (
            <button type="button" onClick={() => setQuery('')} aria-label="清空搜索">
              清空
            </button>
          ) : null}
        </div>
        <Segmented
          ariaLabel="筛选阵容"
          value={filter}
          onChange={setFilter}
          options={[
            { value: 'all', label: '全部', count: players.length },
            { value: 'available', label: '可出战', count: statusCounts.available },
            {
              value: 'unavailable',
              label: '伤停 / 请假',
              count: statusCounts.injured + statusCounts.leave,
            },
            { value: 'unused', label: '暂无出场', count: unusedCount },
          ]}
        />
        <label className="sort-select">
          <SlidersHorizontal size={16} aria-hidden="true" />
          <span className="sr-only">排序方式</span>
          <select
            value={sort}
            onChange={(event) => setSort(event.target.value as SquadSort)}
            aria-label="排序方式"
          >
            {(Object.keys(SORT_LABEL) as SquadSort[]).map((option) => (
              <option key={option} value={option}>
                按{SORT_LABEL[option]}排序
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className="results-bar">
        <p>
          {query || filter !== 'all' ? '筛选结果' : '全部队员'}
          <span>共 {filteredPlayers.length} 人</span>
        </p>
        <div className="results-bar__legend">
          <span>
            <i className="legend-dot legend-dot--for" />
            原始赛季统计
          </span>
          <span>点击卡片查看球员档案</span>
        </div>
      </div>

      {filteredPlayers.length > 0 ? (
        <div className="player-grid">
          {filteredPlayers.map((player) => (
            <button
              type="button"
              className={`player-card ${
                currentUser?.playerId === player.id ? 'is-me' : ''
              }`}
              key={player.id}
              onClick={() => onOpenPlayer(player.id)}
              aria-label={`查看${player.name}的球员资料`}
            >
              <span className="player-card__wash" aria-hidden="true" />
              <span className="player-card__top">
                <Avatar name={player.name} seed={player.id} size="lg" />
                <span className="player-card__top-right">
                  {player.number ? (
                    <span className="jersey-number">{player.number.padStart(2, '0')}</span>
                  ) : null}
                  <StatusPill status={player.status} />
                </span>
              </span>
              <span className="player-card__name">
                <strong>{player.name}</strong>
                {currentUser?.playerId === player.id ? (
                  <em className="player-card__me">我</em>
                ) : null}
                {player.custom ? <em>新加入</em> : null}
              </span>
              <span className="player-card__meta">
                {player.position || '球队成员'}
                {player.note ? <i>·</i> : null}
                {player.note ? <span>{player.note}</span> : null}
              </span>
              <span className="player-card__stats">
                <span>
                  <small>进球</small>
                  <strong>{formatNumber(player.goals)}</strong>
                </span>
                <span>
                  <small>助攻</small>
                  <strong>{formatNumber(player.assists)}</strong>
                </span>
                <span>
                  <small>出勤</small>
                  <strong>{formatNumber(player.attendance)}</strong>
                </span>
              </span>
              <span className="player-card__foot">
                <span>
                  参与进球 <strong>{formatNumber(player.goals + player.assists)}</strong>
                </span>
                <span className="player-card__arrow">
                  <ArrowUpRight size={17} />
                </span>
              </span>
            </button>
          ))}
        </div>
      ) : (
        <div className="card">
          {players.length === 0 ? (
            <EmptyState
              icon={<UsersRound size={26} />}
              title={`${data.meta.season} 赛季还没有队员`}
              description="可以点击「添加队员」开始建立名单；如果是从上一年新建的赛季，也可以在赛季管理里选择沿用上赛季阵容。"
              action={currentUser?.role === 'player' ? (
                <button type="button" className="btn btn--primary" onClick={onAddPlayer}>
                  <Plus size={17} />
                  添加队员
                </button>
              ) : undefined}
            />
          ) : (
            <EmptyState
              icon={<Search size={26} />}
              title="没有符合条件的队员"
              description="试试更换关键词，或清除筛选条件查看完整阵容。"
              action={
                <button type="button" className="btn btn--ghost" onClick={clearFilters}>
                  清除筛选
                </button>
              }
            />
          )}
        </div>
      )}
    </div>
  )
}
