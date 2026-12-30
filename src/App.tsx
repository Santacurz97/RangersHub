import { useEffect, useState } from 'react'
import { useTeam } from './store'
import { PAGE_IDS } from './labels'
import type { PageId } from './types'
import { Sidebar } from './components/Sidebar'
import { Topbar } from './components/Topbar'
import { SearchPalette } from './components/SearchPalette'
import { ImportModal } from './components/ImportModal'
import { SeasonModal } from './components/SeasonModal'
import { PlayerDrawer } from './components/PlayerDrawer'
import { MatchDrawer } from './components/MatchDrawer'
import {
  FixtureFormModal,
  PlayerFormModal,
  SettingsModal,
} from './components/forms'
import { Dashboard } from './pages/Dashboard'
import { Squad } from './pages/Squad'
import { Matches } from './pages/Matches'
import { Stats } from './pages/Stats'
import { Attendance } from './pages/Attendance'
import { LoginPage } from './pages/LoginPage'

function pageFromHash(): PageId {
  const value = window.location.hash.replace(/^#\/?/, '')
  return (PAGE_IDS as string[]).includes(value) ? (value as PageId) : 'dashboard'
}

type PlayerFormState =
  | { mode: 'add' }
  | { mode: 'edit'; playerId: string }
  | null

interface FixtureFormState {
  fixtureId?: string
}

export default function App() {
  const { data, playersById, matches, fixtures, state, currentUser } = useTeam()
  const [page, setPage] = useState<PageId>(pageFromHash)
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [searchOpen, setSearchOpen] = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [importOpen, setImportOpen] = useState(false)
  const [seasonsOpen, setSeasonsOpen] = useState(false)
  const [selectedPlayerId, setSelectedPlayerId] = useState<string | null>(null)
  const [selectedMatchId, setSelectedMatchId] = useState<string | null>(null)
  const [playerForm, setPlayerForm] = useState<PlayerFormState>(null)
  const [fixtureForm, setFixtureForm] = useState<FixtureFormState | null>(null)

  useEffect(() => {
    const handleHashChange = () => setPage(pageFromHash())
    window.addEventListener('hashchange', handleHashChange)
    return () => window.removeEventListener('hashchange', handleHashChange)
  }, [])

  useEffect(() => {
    window.scrollTo(0, 0)
  }, [page, state.activeSeasonId])

  useEffect(() => {
    if (selectedPlayerId && !playersById.has(selectedPlayerId)) {
      setSelectedPlayerId(null)
    }
  }, [playersById, selectedPlayerId])

  useEffect(() => {
    if (selectedMatchId && !matches.some((match) => match.id === selectedMatchId)) {
      setSelectedMatchId(null)
    }
  }, [matches, selectedMatchId])

  useEffect(() => {
    if (!currentUser) return
    const handleKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        setSidebarOpen(false)
        setSearchOpen(true)
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [currentUser])

  if (!currentUser) return <LoginPage />

  const navigate = (next: PageId) => {
    setSidebarOpen(false)
    setSearchOpen(false)
    setPage(next)
    if (window.location.hash !== `#/${next}`) {
      window.location.hash = `/${next}`
    } else {
      window.scrollTo(0, 0)
    }
  }

  const openPlayer = (playerId: string) => {
    setSelectedMatchId(null)
    setSelectedPlayerId(playerId)
  }

  const openMatch = (matchId: string) => {
    setSelectedPlayerId(null)
    setSelectedMatchId(matchId)
  }

  const openAddPlayer = () => {
    setSelectedPlayerId(null)
    setPlayerForm({ mode: 'add' })
  }

  const openEditPlayer = (playerId: string) => {
    setPlayerForm({ mode: 'edit', playerId })
  }

  const openAddFixture = () => {
    setFixtureForm({})
  }

  const openEditFixture = (fixtureId: string) => {
    setFixtureForm({ fixtureId })
  }

  const openImport = () => {
    setSidebarOpen(false)
    setSettingsOpen(false)
    setSeasonsOpen(false)
    setImportOpen(true)
  }

  const editingPlayer =
    playerForm?.mode === 'edit' ? playersById.get(playerForm.playerId) : undefined
  const playerFormMode = editingPlayer ? 'edit' : 'add'
  const editingFixture =
    fixtureForm?.fixtureId !== undefined
      ? fixtures.find((fixture) => fixture.id === fixtureForm.fixtureId)
      : undefined

  const renderPage = () => {
    switch (page) {
      case 'squad':
        return <Squad onOpenPlayer={openPlayer} onAddPlayer={openAddPlayer} />
      case 'matches':
        return (
          <Matches
            onOpenMatch={openMatch}
            onAddFixture={openAddFixture}
            onEditFixture={(fixture) => openEditFixture(fixture.id)}
            onOpenImport={openImport}
          />
        )
      case 'stats':
        return <Stats onOpenPlayer={openPlayer} onOpenMatch={openMatch} />
      case 'attendance':
        return <Attendance onOpenPlayer={openPlayer} />
      case 'dashboard':
      default:
        return (
          <Dashboard
            onNavigate={navigate}
            onOpenPlayer={openPlayer}
            onOpenMatch={openMatch}
            onAddFixture={openAddFixture}
            onEditFixture={(fixture) => openEditFixture(fixture.id)}
            onOpenImport={openImport}
          />
        )
    }
  }

  return (
    <>
      <a className="skip-link" href="#main-content">
        跳到主要内容
      </a>
      <div className="app-shell">
        <Sidebar
          page={page}
          open={sidebarOpen}
          onNavigate={navigate}
          onClose={() => setSidebarOpen(false)}
          onOpenSettings={() => {
            setSidebarOpen(false)
            setSettingsOpen(true)
          }}
          onOpenSeasons={() => {
            setSidebarOpen(false)
            setSeasonsOpen(true)
          }}
        />
        <button
          type="button"
          className={`sidebar-backdrop ${sidebarOpen ? 'is-open' : ''}`}
          onClick={() => setSidebarOpen(false)}
          aria-label="关闭导航"
          aria-hidden={!sidebarOpen}
          tabIndex={sidebarOpen ? 0 : -1}
        />

        <div className="app-main">
          <Topbar
            page={page}
            onOpenSidebar={() => setSidebarOpen(true)}
            onOpenSearch={() => {
              setSidebarOpen(false)
              setSearchOpen(true)
            }}
            onOpenSettings={() => setSettingsOpen(true)}
            onOpenPlayer={openPlayer}
          />
          <main id="main-content" className="content" tabIndex={-1}>
            <div className="page-motion" key={`${page}:${state.activeSeasonId}`}>
              {renderPage()}
            </div>
          </main>
          <footer className="site-footer">
            <span>WANDERERS FC · {data.meta.season} 赛季管理台</span>
            <span>数据来自赛季统计表，本地资料自动保存在此浏览器</span>
          </footer>
        </div>
      </div>

      <PlayerDrawer
        playerId={selectedPlayerId}
        onClose={() => setSelectedPlayerId(null)}
        onEdit={openEditPlayer}
        onOpenMatch={(matchId) => {
          setSelectedPlayerId(null)
          setSelectedMatchId(matchId)
        }}
      />
      <MatchDrawer
        matchId={selectedMatchId}
        onClose={() => setSelectedMatchId(null)}
        onOpenPlayer={(playerId) => {
          setSelectedMatchId(null)
          setSelectedPlayerId(playerId)
        }}
      />

      <PlayerFormModal
        open={Boolean(playerForm)}
        mode={playerFormMode}
        player={editingPlayer}
        onClose={() => setPlayerForm(null)}
        onSaved={(playerId) => {
          if (playerForm?.mode === 'add') setSelectedPlayerId(playerId)
        }}
      />
      <FixtureFormModal
        open={Boolean(fixtureForm)}
        fixture={editingFixture}
        onClose={() => setFixtureForm(null)}
      />
      <SettingsModal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        onOpenImport={openImport}
      />
      <ImportModal open={importOpen} onClose={() => setImportOpen(false)} />
      <SeasonModal
        open={seasonsOpen}
        onClose={() => setSeasonsOpen(false)}
        onOpenImport={openImport}
      />
      <SearchPalette
        open={searchOpen}
        onClose={() => setSearchOpen(false)}
        onNavigate={navigate}
        onPickPlayer={(playerId) => {
          setSearchOpen(false)
          navigate('squad')
          openPlayer(playerId)
        }}
        onPickMatch={(matchId) => {
          setSearchOpen(false)
          navigate('matches')
          openMatch(matchId)
        }}
        onPickFixture={(fixture) => {
          setSearchOpen(false)
          navigate('matches')
          openEditFixture(fixture.id)
        }}
      />
    </>
  )
}
