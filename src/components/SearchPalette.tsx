import { useEffect, useMemo, useState, type FormEvent, type KeyboardEvent } from 'react'
import { ArrowUpRight, CalendarDays, Search, UsersRound } from 'lucide-react'
import type { Fixture, PageId, Player, RawMatch } from '../types'
import { useTeam } from '../store'
import {
  formatDateWithWeekday,
  formatMonthDay,
  formatNumber,
  getWeekday,
} from '../lib/format'
import { Avatar, EmptyState, Modal, ResultBadge } from './ui'

interface PlayerResult {
  kind: 'player'
  key: string
  player: Player
}

interface MatchResult {
  kind: 'match'
  key: string
  match: RawMatch
}

interface FixtureResult {
  kind: 'fixture'
  key: string
  fixture: Fixture
}

type SearchResult = PlayerResult | MatchResult | FixtureResult

interface SearchSection {
  title: string
  items: SearchResult[]
}

interface SearchPaletteProps {
  open: boolean
  onClose: () => void
  onPickPlayer: (playerId: string) => void
  onPickMatch: (matchId: string) => void
  onPickFixture: (fixture: Fixture) => void
  onNavigate: (page: PageId) => void
}

const MAX_PER_GROUP = 4

export function SearchPalette({
  open,
  onClose,
  onPickPlayer,
  onPickMatch,
  onPickFixture,
  onNavigate,
}: SearchPaletteProps) {
  const { data, players, matches, fixtures, playersById } = useTeam()
  const [query, setQuery] = useState('')
  const [activeIndex, setActiveIndex] = useState(0)

  useEffect(() => {
    if (open) {
      setQuery('')
      setActiveIndex(0)
    }
  }, [open])

  const sections = useMemo<SearchSection[]>(() => {
    const term = query.trim().toLowerCase()
    if (!term) {
      const topPlayers = [...players]
        .sort((a, b) => b.goals - a.goals)
        .slice(0, 3)
        .map<SearchResult>((player) => ({
          kind: 'player',
          key: `player-${player.id}`,
          player,
        }))
      const recent = [...matches]
        .slice(-3)
        .reverse()
        .map<SearchResult>((match) => ({
          kind: 'match',
          key: `match-${match.id}`,
          match,
        }))
      return [
        { title: '队内核心', items: topPlayers },
        { title: '最近比赛', items: recent },
      ]
    }

    const playerHits = players
      .filter((player) => {
        const haystack = `${player.name} ${player.number} ${player.position}`.toLowerCase()
        return haystack.includes(term)
      })
      .sort((a, b) => b.goals + b.assists - (a.goals + a.assists))
      .slice(0, MAX_PER_GROUP + 2)
      .map<SearchResult>((player) => ({
        kind: 'player',
        key: `player-${player.id}`,
        player,
      }))

    const matchHits = [...matches]
      .reverse()
      .filter((match) => {
        const scorerNames = match.scorers
          .map((entry) => playersById.get(entry.playerId)?.name ?? entry.name)
          .join(' ')
        const haystack =
          `${match.opponent} ${match.venue} ${match.date} ${match.resultRaw} ${match.result} ${scorerNames}`.toLowerCase()
        return haystack.includes(term)
      })
      .slice(0, MAX_PER_GROUP + 2)
      .map<SearchResult>((match) => ({
        kind: 'match',
        key: `match-${match.id}`,
        match,
      }))

    const fixtureHits = fixtures
      .filter((fixture) =>
        `${fixture.opponent} ${fixture.venue} ${fixture.date} ${fixture.note}`
          .toLowerCase()
          .includes(term),
      )
      .slice(0, MAX_PER_GROUP)
      .map<SearchResult>((fixture) => ({
        kind: 'fixture',
        key: `fixture-${fixture.id}`,
        fixture,
      }))

    return [
      { title: '球员', items: playerHits },
      { title: '比赛', items: matchHits },
      { title: '待开赛日程', items: fixtureHits },
    ].filter((section) => section.items.length > 0)
  }, [fixtures, matches, players, playersById, query])

  const flatResults = useMemo(
    () => sections.flatMap((section) => section.items),
    [sections],
  )

  useEffect(() => {
    setActiveIndex(0)
  }, [query])

  useEffect(() => {
    if (activeIndex > Math.max(0, flatResults.length - 1)) {
      setActiveIndex(0)
    }
  }, [activeIndex, flatResults.length])

  const pick = (result: SearchResult | undefined) => {
    if (!result) return
    if (result.kind === 'player') onPickPlayer(result.player.id)
    else if (result.kind === 'match') onPickMatch(result.match.id)
    else onPickFixture(result.fixture)
  }

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault()
    pick(flatResults[activeIndex])
  }

  const handleInputKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      if (flatResults.length > 0) {
        setActiveIndex((index) => (index + 1) % flatResults.length)
      }
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      if (flatResults.length > 0) {
        setActiveIndex((index) => (index - 1 + flatResults.length) % flatResults.length)
      }
    } else if (event.key === 'Enter') {
      event.preventDefault()
      pick(flatResults[activeIndex])
    }
  }

  const isSearching = query.trim().length > 0
  const libraryEmpty = players.length === 0 && matches.length === 0 && fixtures.length === 0

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="全局搜索"
      description="输入球员、对手、场地或日期，快速抵达你需要的页面。"
      size="lg"
      className="search-modal"
    >
      <form className="search-palette" onSubmit={handleSubmit}>
        <div className="search-palette__field">
          <Search size={20} aria-hidden="true" />
          <input
            data-autofocus
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={handleInputKeyDown}
            placeholder="搜索球员、对手、场地或日期…"
            aria-label="搜索内容"
            autoComplete="off"
            spellCheck={false}
          />
          <kbd>ESC</kbd>
        </div>

        <div className="search-palette__results">
          {flatResults.length === 0 ? (
            <EmptyState
              compact
              icon={<Search size={24} />}
              title={libraryEmpty ? `${data.meta.season} 赛季还没有内容` : '没有找到相关内容'}
              description={
                libraryEmpty
                  ? '导入本赛季的 Excel 数据后，就能在这里搜索球员、对手和比赛。'
                  : '换个关键词试试，例如球员姓名、海尔兄弟或三镇。'
              }
            />
          ) : (
            sections.map((section) => {
              return (
                <div className="search-group" key={section.title}>
                  <div className="search-group__title">
                    <span>{section.title}</span>
                    <em>{section.items.length}</em>
                  </div>
                  {section.items.map((result) => {
                    const index = flatResults.indexOf(result)
                    const active = index === activeIndex
                    return (
                      <button
                        type="button"
                        key={result.key}
                        className={`search-result ${active ? 'is-active' : ''}`}
                        onMouseEnter={() => setActiveIndex(index)}
                        onClick={() => pick(result)}
                      >
                        {result.kind === 'player' ? (
                          <>
                            <Avatar name={result.player.name} seed={result.player.id} size="sm" />
                            <span className="search-result__main">
                              <strong>{result.player.name}</strong>
                              <small>
                                {result.player.number ? `${result.player.number} 号 · ` : ''}
                                {result.player.position || '球队成员'}
                              </small>
                            </span>
                            <span className="search-result__meta">
                              <strong>{formatNumber(result.player.goals)}</strong> 球
                              <i>·</i>
                              <strong>{formatNumber(result.player.assists)}</strong> 助
                            </span>
                            <ArrowUpRight size={17} className="search-result__arrow" />
                          </>
                        ) : null}
                        {result.kind === 'match' ? (
                          <>
                            <span className="search-result__date">
                              <strong>{result.match.date.slice(8)}</strong>
                              <small>{result.match.date.slice(5, 7)} 月</small>
                            </span>
                            <span className="search-result__main">
                              <strong>对阵 {result.match.opponent}</strong>
                              <small>
                                {formatDateWithWeekday(result.match.date)} · {result.match.venue} ·{' '}
                                {result.match.format}
                              </small>
                            </span>
                            <span className="search-result__score">
                              {result.match.goalsFor !== null
                                ? `${result.match.goalsFor} : ${result.match.goalsAgainst ?? '?'}`
                                : result.match.resultRaw}
                            </span>
                            <ResultBadge result={result.match.result} subtle />
                          </>
                        ) : null}
                        {result.kind === 'fixture' ? (
                          <>
                            <span className="search-result__date search-result__date--fixture">
                              <CalendarDays size={18} />
                            </span>
                            <span className="search-result__main">
                              <strong>对阵 {result.fixture.opponent}</strong>
                              <small>
                                {formatMonthDay(result.fixture.date)}（{getWeekday(result.fixture.date)}）
                                {result.fixture.time ? ` ${result.fixture.time}` : ''} ·{' '}
                                {result.fixture.venue || '场地待定'}
                              </small>
                            </span>
                            <span className="search-result__meta">待开赛</span>
                          </>
                        ) : null}
                      </button>
                    )
                  })}
                </div>
              )
            })
          )}
        </div>

        {!isSearching && flatResults.length > 0 ? (
          <div className="search-palette__shortcuts">
            <button
              type="button"
              onClick={() => {
                onNavigate('squad')
                onClose()
              }}
            >
              <UsersRound size={15} />
              查看全部球员
            </button>
            <button
              type="button"
              onClick={() => {
                onNavigate('matches')
                onClose()
              }}
            >
              <CalendarDays size={15} />
              查看全部比赛
            </button>
          </div>
        ) : null}

        <div className="search-palette__footer">
          <span>
            <kbd>↑</kbd>
            <kbd>↓</kbd> 选择
          </span>
          <span>
            <kbd>Enter</kbd> 打开
          </span>
          <span className="search-palette__footer-note">共 {flatResults.length} 条结果</span>
        </div>
      </form>
    </Modal>
  )
}
