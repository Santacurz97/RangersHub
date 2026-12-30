import { useMemo } from 'react'
import { ClipboardCheck, Info, Pencil, Sparkles, Target } from 'lucide-react'
import { useTeam } from '../store'
import {
  attendanceRate,
  getPlayerMatchLogs,
} from '../lib/analytics'
import {
  formatAttendanceValue,
  formatMonthDay,
  formatNumber,
  formatPercent,
  getWeekday,
} from '../lib/format'
import { Avatar, Drawer, EmptyState, ResultBadge, StatusPill } from './ui'

interface PlayerDrawerProps {
  playerId: string | null
  onClose: () => void
  onEdit: (playerId: string) => void
  onOpenMatch: (matchId: string) => void
}

export function PlayerDrawer({
  playerId,
  onClose,
  onEdit,
  onOpenMatch,
}: PlayerDrawerProps) {
  const { data, playersById, matches, currentUser } = useTeam()
  const player = playerId ? playersById.get(playerId) : undefined
  const logs = useMemo(
    () => (playerId ? getPlayerMatchLogs(playerId, matches) : []),
    [matches, playerId],
  )

  if (!player) {
    return <Drawer open={false} onClose={onClose} ariaLabel="球员资料">{null}</Drawer>
  }

  const involvements = player.goals + player.assists
  const teamInvolvements =
    data.meta.totalPlayerGoals + data.meta.totalPlayerAssists
  const goalShare = data.meta.totalPlayerGoals
    ? (player.goals / data.meta.totalPlayerGoals) * 100
    : 0
  const assistShare = data.meta.totalPlayerAssists
    ? (player.assists / data.meta.totalPlayerAssists) * 100
    : 0
  const involvementShare = teamInvolvements ? (involvements / teamInvolvements) * 100 : 0
  const rate = attendanceRate(player.attendance, data.meta.totalMatches)
  const recentInvolvements = logs
    .filter((log) => log.goals > 0 || log.assists > 0)
    .slice(0, 5)
  const recentAttendance = logs
    .filter((log) => log.attendance > 0)
    .slice(0, 10)
  const hasStats = player.goals > 0 || player.assists > 0 || player.attendance > 0
  const isSelf = currentUser?.playerId === player.id
  const canEdit = currentUser?.role === 'player'

  return (
    <Drawer open onClose={onClose} ariaLabel={`${player.name}的球员资料`}>
      <div className="player-drawer">
        <header className="player-drawer__hero">
          <div className="player-drawer__hero-art" aria-hidden="true">
            <span>W</span>
            <i />
          </div>
          <div className="player-drawer__topline">
            <span className="drawer-kicker">PLAYER PROFILE · {data.meta.season}</span>
            <span className="drawer-chip">{isSelf ? '我的档案' : '球员档案'}</span>
          </div>
          <div className="player-drawer__identity">
            <Avatar name={player.name} seed={player.id} size="xl" />
            <div className="player-drawer__name">
              <div className="player-drawer__tags">
                {player.number ? <span>#{player.number}</span> : null}
                <span>{player.position || '球队成员'}</span>
                <StatusPill status={player.status} />
              </div>
              <h2>{player.name}</h2>
              <p>流浪者足球俱乐部 · {data.meta.season} 赛季</p>
            </div>
          </div>
          {canEdit ? (
            <button
              type="button"
              className="btn btn--light btn--sm player-drawer__edit"
              onClick={() => onEdit(player.id)}
            >
              <Pencil size={15} />
              编辑资料
            </button>
          ) : null}
        </header>

        <div className="player-drawer__body">
          {player.note ? (
            <div className="player-note">
              <Info size={16} />
              <p>{player.note}</p>
            </div>
          ) : null}

          <div className="player-stat-grid">
            <div>
              <span>进球</span>
              <strong>{formatNumber(player.goals)}</strong>
              <small>粒</small>
            </div>
            <div>
              <span>助攻</span>
              <strong>{formatNumber(player.assists)}</strong>
              <small>次</small>
            </div>
            <div className="is-highlight">
              <span>参与进球</span>
              <strong>{formatNumber(involvements)}</strong>
              <small>球</small>
            </div>
            <div>
              <span>赛季出勤</span>
              <strong>{formatNumber(player.attendance)}</strong>
              <small>出勤值</small>
            </div>
          </div>

          {hasStats ? (
            <section className="player-share">
              <div className="player-share__head">
                <h3>队内贡献占比</h3>
                <span>占全队球员合计</span>
              </div>
              <div className="share-row">
                <div>
                  <span>进球</span>
                  <strong>{formatPercent(goalShare, 1)}</strong>
                </div>
                <div className="share-bar">
                  <i style={{ width: `${Math.min(100, goalShare)}%` }} />
                </div>
              </div>
              <div className="share-row">
                <div>
                  <span>助攻</span>
                  <strong>{formatPercent(assistShare, 1)}</strong>
                </div>
                <div className="share-bar share-bar--assist">
                  <i style={{ width: `${Math.min(100, assistShare)}%` }} />
                </div>
              </div>
              <div className="player-share__foot">
                <span>
                  <Sparkles size={15} />
                  进球 + 助攻
                </span>
                <strong>{formatPercent(involvementShare, 1)}</strong>
              </div>
            </section>
          ) : (
            <div className="drawer-callout">
              <Info size={17} />
              <p>这位队员目前还没有赛季个人统计。你可以先完善资料，后续再记录比赛数据。</p>
            </div>
          )}

          <section className="drawer-section">
            <div className="drawer-section__head">
              <div>
                <span className="drawer-section__icon">
                  <Target size={17} />
                </span>
                <h3>参与进球</h3>
              </div>
              <span>最近 5 场</span>
            </div>
            {recentInvolvements.length > 0 ? (
              <div className="log-list">
                {recentInvolvements.map((log) => (
                  <button
                    type="button"
                    className="log-row"
                    key={log.match.id}
                    onClick={() => onOpenMatch(log.match.id)}
                  >
                    <span className="log-row__date">
                      <strong>{log.match.date.slice(5).replace('-', '.')}</strong>
                      <small>{getWeekday(log.match.date)}</small>
                    </span>
                    <span className="log-row__main">
                      <strong>对阵 {log.match.opponent}</strong>
                      <small>
                        {log.match.goalsFor !== null && log.match.goalsAgainst !== null
                          ? `${log.match.goalsFor} : ${log.match.goalsAgainst}`
                          : log.match.resultRaw}{' '}
                        · {log.match.venue}
                      </small>
                    </span>
                    <span className="log-row__tags">
                      {log.goals > 0 ? <em className="tag tag--goal">{formatNumber(log.goals)} 球</em> : null}
                      {log.assists > 0 ? (
                        <em className="tag tag--assist">{formatNumber(log.assists)} 助</em>
                      ) : null}
                    </span>
                    <ResultBadge result={log.match.result} subtle />
                  </button>
                ))}
              </div>
            ) : (
              <EmptyState
                compact
                icon={<Target size={22} />}
                title="暂未参与进球"
                description="原始统计表中还没有这位队员的进球或助攻记录。"
              />
            )}
          </section>

          <section className="drawer-section">
            <div className="drawer-section__head">
              <div>
                <span className="drawer-section__icon drawer-section__icon--blue">
                  <ClipboardCheck size={17} />
                </span>
                <h3>近期出勤</h3>
              </div>
              <span>
                {formatNumber(player.attendance)} / {data.meta.totalMatches} 场 ·{' '}
                {formatPercent(rate, 1)}
              </span>
            </div>
            {recentAttendance.length > 0 ? (
              <>
                <div className="attendance-timeline">
                  {recentAttendance.map((log) => (
                    <div
                      key={log.match.id}
                      className={`attendance-timeline__item ${
                        log.attendance < 1 ? 'is-partial' : ''
                      }`}
                      title={`${formatMonthDay(log.match.date)} 对阵 ${log.match.opponent}`}
                    >
                      <span>{log.match.date.slice(5).replace('-', '.')}</span>
                      <i />
                      <small>
                        {log.attendance === 1
                          ? '出勤'
                          : `×${formatAttendanceValue(log.attendance)}`}
                      </small>
                    </div>
                  ))}
                </div>
                <p className="drawer-footnote">
                  展示最近 {recentAttendance.length} 次出勤记录；出勤值保留原始表中的 0.5 / 0.25
                  折算。
                </p>
              </>
            ) : (
              <EmptyState
                compact
                icon={<ClipboardCheck size={22} />}
                title="暂无出勤记录"
                description="原始出勤表中还没有这位队员的记录。"
              />
            )}
          </section>
        </div>
      </div>
    </Drawer>
  )
}
