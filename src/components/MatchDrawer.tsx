import { CalendarDays, Info, MapPin, Target, UsersRound } from 'lucide-react'
import type { Contribution, RawMatch } from '../types'
import { useTeam } from '../store'
import {
  formatAttendanceValue,
  formatDateWithWeekday,
  formatFullDate,
  formatNumber,
  RESULT_LABEL,
} from '../lib/format'
import { Avatar, Drawer, ResultBadge } from './ui'

interface MatchDrawerProps {
  matchId: string | null
  onClose: () => void
  onOpenPlayer: (playerId: string) => void
}

function ContributionList({
  entries,
  unit,
  playersById,
  onOpenPlayer,
}: {
  entries: Contribution[]
  unit: string
  playersById: Map<string, { id: string; name: string }>
  onOpenPlayer: (playerId: string) => void
}) {
  if (entries.length === 0) {
    return <p className="contribution-empty">本场未记录{unit === '球' ? '进球' : '助攻'}球员</p>
  }
  return (
    <div className="contribution-list">
      {entries.map((entry) => {
        const name = playersById.get(entry.playerId)?.name ?? entry.name
        return (
          <button
            type="button"
            key={entry.playerId}
            className="contribution-row"
            onClick={() => onOpenPlayer(entry.playerId)}
          >
            <Avatar name={name} seed={entry.playerId} size="xs" />
            <span>{name}</span>
            <strong>
              {formatNumber(entry.value)}
              <small>{unit}</small>
            </strong>
          </button>
        )
      })}
    </div>
  )
}

function ScoreDisplay({ match }: { match: RawMatch }) {
  if (match.goalsFor !== null && match.goalsAgainst !== null) {
    return (
      <div className="match-score">
        <strong>{match.goalsFor}</strong>
        <i>:</i>
        <strong>{match.goalsAgainst}</strong>
      </div>
    )
  }
  return <div className="match-score match-score--raw">{match.resultRaw}</div>
}

export function MatchDrawer({ matchId, onClose, onOpenPlayer }: MatchDrawerProps) {
  const { matches, playersById } = useTeam()
  const match = matchId ? matches.find((item) => item.id === matchId) : undefined

  if (!match) {
    return <Drawer open={false} onClose={onClose} ariaLabel="比赛详情">{null}</Drawer>
  }

  const attendanceTotal = match.attendees.reduce((sum, entry) => sum + entry.value, 0)
  const completeScore = match.goalsFor !== null && match.goalsAgainst !== null

  return (
    <Drawer open onClose={onClose} ariaLabel={`${match.opponent}比赛详情`}>
      <div className={`match-drawer match-drawer--${match.result}`}>
        <header className="match-drawer__hero">
          <div className="match-drawer__pattern" aria-hidden="true">
            <span />
            <span />
            <span />
          </div>
          <div className="match-drawer__topline">
            <span className="drawer-kicker">MATCH CENTRE · 第 {match.seq} 场</span>
            <ResultBadge result={match.result} />
          </div>

          <div className="match-drawer__scoreboard">
            <div className="match-drawer__team match-drawer__team--home">
              <span className="team-crest team-crest--rangers" aria-hidden="true">
                <img src="/rangers-crest.png" alt="" />
              </span>
              <strong>流浪者</strong>
              <small>RANGERS</small>
            </div>
            <ScoreDisplay match={match} />
            <div className="match-drawer__team match-drawer__team--away">
              <span className="team-crest team-crest--away" aria-hidden="true">
                {match.opponent.slice(0, 1)}
              </span>
              <strong>{match.opponent}</strong>
              <small>OPPONENT</small>
            </div>
          </div>

          <div className="match-drawer__meta">
            <span>
              <CalendarDays size={15} />
              {formatDateWithWeekday(match.date)}
            </span>
            <span>
              <MapPin size={15} />
              {match.venue}
            </span>
            <span>
              <UsersRound size={15} />
              {match.format}制
            </span>
          </div>
        </header>

        <div className="match-drawer__body">
          {!completeScore ? (
            <div className="drawer-callout drawer-callout--amber">
              <Info size={17} />
              <p>
                本场原始记录为「{match.resultRaw}」，比分或赛果信息不完整。
                {match.hasPlayerStats
                  ? '球员明细仍按原始进球与助攻表展示。'
                  : '本场不计入进球与助攻排行。'}
              </p>
            </div>
          ) : null}

          <div className="match-fact-grid">
            <div>
              <span>比赛日期</span>
              <strong>{formatFullDate(match.date)}</strong>
            </div>
            <div>
              <span>比赛结果</span>
              <strong>{RESULT_LABEL[match.result]}</strong>
            </div>
            <div>
              <span>原始出勤</span>
              <strong>{match.attendanceRaw || '未记录'}</strong>
            </div>
            <div>
              <span>外援人数</span>
              <strong>{match.guests.length}</strong>
            </div>
          </div>

          {match.guests.length > 0 ? (
            <section className="drawer-section">
              <div className="drawer-section__head">
                <div>
                  <span className="drawer-section__icon drawer-section__icon--orange">
                    <UsersRound size={17} />
                  </span>
                  <h3>本场外援</h3>
                </div>
                <span>{match.guests.length} 人</span>
              </div>
              <div className="guest-list">
                {match.guests.map((guest) => (
                  <span className="guest-chip" key={guest}>
                    {guest}
                  </span>
                ))}
              </div>
            </section>
          ) : null}

          {match.hasPlayerStats ? (
            <section className="drawer-section">
              <div className="drawer-section__head">
                <div>
                  <span className="drawer-section__icon">
                    <Target size={17} />
                  </span>
                  <h3>球员明细</h3>
                </div>
                <span>来自原始统计表</span>
              </div>
              <div className="contribution-grid">
                <div className="contribution-card">
                  <div className="contribution-card__head">
                    <strong>进球球员</strong>
                    <span>{match.scorers.length} 人</span>
                  </div>
                  <ContributionList
                    entries={match.scorers}
                    unit="球"
                    playersById={playersById}
                    onOpenPlayer={onOpenPlayer}
                  />
                </div>
                <div className="contribution-card contribution-card--blue">
                  <div className="contribution-card__head">
                    <strong>助攻球员</strong>
                    <span>{match.assisters.length} 人</span>
                  </div>
                  <ContributionList
                    entries={match.assisters}
                    unit="次"
                    playersById={playersById}
                    onOpenPlayer={onOpenPlayer}
                  />
                </div>
              </div>
            </section>
          ) : (
            <div className="drawer-callout">
              <Info size={17} />
              <p>本场未记录进球与助攻明细，不计入个人数据排行；出勤记录仍照常展示。</p>
            </div>
          )}

          <section className="drawer-section">
            <div className="drawer-section__head">
              <div>
                <span className="drawer-section__icon drawer-section__icon--blue">
                  <UsersRound size={17} />
                </span>
                <h3>本场出勤</h3>
              </div>
              <span>
                {match.attendees.length} 人 · 出勤值 {formatNumber(attendanceTotal)}
              </span>
            </div>
            {match.attendees.length > 0 ? (
              <div className="attendee-list">
                {match.attendees.map((entry) => {
                  const name = playersById.get(entry.playerId)?.name ?? entry.name
                  return (
                    <button
                      type="button"
                      key={entry.playerId}
                      className="attendee-chip"
                      onClick={() => onOpenPlayer(entry.playerId)}
                    >
                      <span>{name}</span>
                      {entry.value !== 1 ? (
                        <em>×{formatAttendanceValue(entry.value)}</em>
                      ) : null}
                    </button>
                  )
                })}
              </div>
            ) : (
              <p className="contribution-empty">本场没有出勤记录</p>
            )}
            <p className="drawer-footnote">
              球员明细与团队比分分别来自原始表的「进球 / 助攻」与「战绩」工作表，部分未分配进球不会影响球队比分。
            </p>
          </section>
        </div>
      </div>
    </Drawer>
  )
}
