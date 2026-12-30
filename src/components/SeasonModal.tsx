import { useEffect, useState, type FormEvent } from 'react'
import {
  CalendarDays,
  Check,
  ChevronRight,
  FileSpreadsheet,
  Plus,
  Upload,
  UsersRound,
} from 'lucide-react'
import { useTeam } from '../store'
import type { SeasonRecord, SeasonSource } from '../types'
import { Modal } from './ui'

interface SeasonModalProps {
  open: boolean
  onClose: () => void
  onOpenImport: () => void
}

const SOURCE_LABEL: Record<SeasonSource, string> = {
  builtin: '内置原始数据',
  imported: '网页导入',
  created: '手动新建',
}

function sortSeasons(seasons: SeasonRecord[]): SeasonRecord[] {
  return [...seasons].sort((a, b) => Number(b.season) - Number(a.season))
}

function nextSeasonYear(seasons: SeasonRecord[]): string {
  const highest = Math.max(
    ...seasons.map((season) => Number(season.season)).filter((year) => Number.isFinite(year)),
    2026,
  )
  return String(highest + 1)
}

function formatSeasonDate(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return '—'
  return date.toLocaleDateString('zh-CN', {
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
  })
}

function seasonPlayerCount(season: SeasonRecord): number {
  return season.data.players.length + season.customPlayers.length
}

export function SeasonModal({ open, onClose, onOpenImport }: SeasonModalProps) {
  const { state, data, players, activeSeason, setActiveSeason, createSeason, currentUser } =
    useTeam()
  const canEdit = currentUser?.role === 'player'
  const [newSeasonYear, setNewSeasonYear] = useState('')
  const [carryRoster, setCarryRoster] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!open) return
    setNewSeasonYear(nextSeasonYear(state.seasons))
    setCarryRoster(true)
    setError('')
  }, [open, state.seasons])

  const seasons = sortSeasons(state.seasons)

  const handleSwitch = (seasonId: string) => {
    if (seasonId !== activeSeason.id) setActiveSeason(seasonId)
    onClose()
  }

  const handleCreate = (event: FormEvent) => {
    event.preventDefault()
    const result = createSeason({ season: newSeasonYear, carryRoster })
    if (!result.ok) {
      setError(result.error || '创建赛季失败，请稍后再试。')
      return
    }
    setError('')
    onClose()
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="赛季管理"
      description="每年一个独立赛季：历史数据保留，可随时切换。导入新赛季 Excel 时也会自动归档上一年。"
      size="lg"
      className="season-modal"
    >
      <div className="season-manager">
        <section className="season-current" aria-label="当前查看的赛季">
          <div className="season-current__year">
            <span>当前赛季</span>
            <strong>{activeSeason.season}</strong>
            <small>SEASON</small>
          </div>
          <div className="season-current__info">
            <span className={`season-source season-source--${activeSeason.source}`}>
              {SOURCE_LABEL[activeSeason.source]}
            </span>
            <h3>{activeSeason.fileName}</h3>
            <p>
              {data.matches.length} 场比赛 · {players.length} 名队员
              {activeSeason.customPlayers.length > 0
                ? ` · ${activeSeason.customPlayers.length} 名手动添加`
                : ''}
            </p>
            {data.matches.length === 0 ? (
              <p className="season-current__hint">
                这是新建立的空白赛季，导入该赛季的 Excel 数据后即可开始记录。
              </p>
            ) : null}
          </div>
          {canEdit ? (
            <button type="button" className="btn btn--primary btn--sm" onClick={onOpenImport}>
              <Upload size={16} />
              导入 Excel
            </button>
          ) : null}
        </section>

        <section className="season-section">
          <div className="season-section__head">
            <div>
              <h3>我的赛季</h3>
              <p>
                共 {seasons.length} 个赛季 · 数据全部保存在当前浏览器
              </p>
            </div>
            <span className="season-section__icon">
              <CalendarDays size={17} />
            </span>
          </div>
          <div className="season-list">
            {seasons.map((season) => {
              const active = season.id === activeSeason.id
              return (
                <div
                  className={`season-row ${active ? 'is-active' : ''}`}
                  key={season.id}
                >
                  <span className="season-row__year">{season.season}</span>
                  <div className="season-row__main">
                    <strong>
                      {season.fileName}
                      {active ? <em>当前查看</em> : null}
                    </strong>
                    <span>
                      {season.data.matches.length} 场 · {seasonPlayerCount(season)} 名队员 ·{' '}
                      {SOURCE_LABEL[season.source]} · 更新于{' '}
                      {formatSeasonDate(season.importedAt)}
                    </span>
                  </div>
                  {active ? (
                    <span className="season-row__active">
                      <Check size={14} />
                      当前
                    </span>
                  ) : (
                    <button
                      type="button"
                      className="btn btn--ghost btn--sm season-row__switch"
                      onClick={() => handleSwitch(season.id)}
                    >
                      切换
                      <ChevronRight size={15} />
                    </button>
                  )}
                </div>
              )
            })}
          </div>
        </section>

        {canEdit ? (
          <>
          <form className="season-create" onSubmit={handleCreate}>
          <div className="season-create__head">
            <span className="season-create__icon">
              <Plus size={18} />
            </span>
            <div>
              <h3>新建下一年赛季</h3>
              <p>建立一个独立的新赛季；上赛季的比赛、排行、出勤与赛程都会完整保留。</p>
            </div>
          </div>
          <div className="season-create__row">
            <label className="field season-year-field">
              <span className="field__label">新赛季年份</span>
              <input
                type="number"
                className="input"
                min={2000}
                max={2100}
                step={1}
                value={newSeasonYear}
                onChange={(event) => {
                  setNewSeasonYear(event.target.value)
                  setError('')
                }}
                placeholder="例如 2027"
              />
            </label>
            <button type="submit" className="btn btn--primary season-create__submit">
              <Plus size={17} />
              创建并切换到 {newSeasonYear || '新'} 赛季
            </button>
          </div>

          <label className="season-carry">
            <input
              type="checkbox"
              className="sr-only"
              checked={carryRoster}
              onChange={(event) => setCarryRoster(event.target.checked)}
            />
            <span className="season-carry__box" aria-hidden="true">
              {carryRoster ? <Check size={13} strokeWidth={2.8} /> : null}
            </span>
            <span className="season-carry__copy">
              <strong>沿用当前阵容</strong>
              <small>
                带入球员姓名、号码、位置与备注；出战状态重置为「可出战」。不勾选则从空名单开始。
              </small>
            </span>
            <UsersRound size={17} aria-hidden="true" />
          </label>

          <p className="season-create__note">
            新赛季从 0 场比赛开始，不带入上赛季的比赛、排行、出勤与待开赛赛程。创建后可继续在「导入数据表」中选择该赛季的 Excel。
          </p>
          {error ? (
            <p className="season-create__error" role="alert">
              {error}
            </p>
          ) : null}
          </form>

          <div className="season-footer">
            <FileSpreadsheet size={15} />
            <span>
              已经准备好下一年度的 Excel？直接导入即可：网页会按比赛日期自动识别年份并新建赛季，当前赛季不会被覆盖。
            </span>
          </div>
          </>
        ) : (
          <div className="season-guest-note">
            <UsersRound size={18} />
            <p>
              当前为游客只读模式，可以查看和切换历史赛季；导入下一年度数据、新建赛季与沿用阵容需要使用球队名单中的姓名登录。
            </p>
          </div>
        )}
      </div>
    </Modal>
  )
}
