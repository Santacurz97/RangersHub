import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import { Check, Info, TriangleAlert, X } from 'lucide-react'
import rawData from './data/team.json'
import type {
  CreateSeasonInput,
  CreateSeasonResult,
  CurrentUser,
  CustomPlayerRecord,
  Fixture,
  FixtureInput,
  ImportBackup,
  PersistedState,
  Player,
  PlayerInput,
  PlayerProfile,
  RawPlayer,
  SeasonRecord,
  SeasonSource,
  TeamData,
  ToastTone,
} from './types'
import { downloadTextFile } from './lib/format'
import { sortFixtures } from './lib/analytics'

// Keep the existing key so v1 local data is migrated automatically on first load.
const STORAGE_KEY = 'wanderers-fc-state-v1'
const SESSION_KEY = 'wanderers-fc-session-v1'

const BASE_DATA = rawData as unknown as TeamData
const BASE_SEASON = String(BASE_DATA.meta.season || '2026')
const BASE_DATA_REVISION = BASE_DATA.meta.generatedAt

type UnknownRecord = Record<string, unknown>

interface LegacyDataset {
  fileName: string
  importedAt: string
  data: TeamData
}

interface LegacySnapshot {
  savedAt: string
  sourceLabel: string
  profiles: Record<string, PlayerProfile>
  customPlayers: CustomPlayerRecord[]
  fixtures: Fixture[]
  seasonDataset: LegacyDataset | null
}

function isRecord(value: unknown): value is UnknownRecord {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

function isTeamData(value: unknown): value is TeamData {
  if (!isRecord(value)) return false
  const meta = value.meta
  return (
    isRecord(meta) &&
    typeof meta.season === 'string' &&
    Array.isArray(value.players) &&
    Array.isArray(value.matches)
  )
}

function isSeasonSource(value: unknown): value is SeasonSource {
  return value === 'builtin' || value === 'imported' || value === 'created'
}

function isSeasonRecord(value: unknown): value is SeasonRecord {
  if (!isRecord(value)) return false
  return (
    typeof value.id === 'string' &&
    typeof value.season === 'string' &&
    isSeasonSource(value.source) &&
    typeof value.fileName === 'string' &&
    typeof value.createdAt === 'string' &&
    typeof value.importedAt === 'string' &&
    isTeamData(value.data) &&
    isRecord(value.profiles) &&
    Array.isArray(value.customPlayers) &&
    Array.isArray(value.fixtures)
  )
}

function isImportBackup(value: unknown): value is ImportBackup {
  if (!isRecord(value) || !isRecord(value.state)) return false
  const state = value.state
  const seasons = state.seasons
  return (
    typeof value.savedAt === 'string' &&
    typeof value.sourceLabel === 'string' &&
    typeof state.activeSeasonId === 'string' &&
    Array.isArray(seasons) &&
    seasons.length > 0 &&
    seasons.every(isSeasonRecord) &&
    seasons.some((season) => season.id === state.activeSeasonId)
  )
}

function isPersistedStateV2(value: unknown): value is PersistedState {
  if (!isRecord(value) || value.version !== 2) return false
  const seasons = value.seasons
  return (
    typeof value.activeSeasonId === 'string' &&
    Array.isArray(seasons) &&
    seasons.length > 0 &&
    seasons.every(isSeasonRecord) &&
    seasons.some((season) => season.id === value.activeSeasonId) &&
    (value.importBackup === null || isImportBackup(value.importBackup))
  )
}

function readLegacyDataset(value: unknown): LegacyDataset | null {
  if (!isRecord(value) || !isTeamData(value.data)) return null
  if (typeof value.fileName !== 'string') return null
  return {
    fileName: value.fileName,
    importedAt:
      typeof value.importedAt === 'string' ? value.importedAt : value.data.meta.generatedAt,
    data: value.data,
  }
}

function readLegacySnapshot(value: unknown): LegacySnapshot | null {
  if (!isRecord(value)) return null
  if (typeof value.savedAt !== 'string' || typeof value.sourceLabel !== 'string') return null
  if (!isRecord(value.profiles)) return null
  if (!Array.isArray(value.customPlayers) || !Array.isArray(value.fixtures)) return null
  return {
    savedAt: value.savedAt,
    sourceLabel: value.sourceLabel,
    profiles: value.profiles as Record<string, PlayerProfile>,
    customPlayers: value.customPlayers as CustomPlayerRecord[],
    fixtures: value.fixtures as Fixture[],
    seasonDataset:
      value.seasonDataset === null || value.seasonDataset === undefined
        ? null
        : readLegacyDataset(value.seasonDataset),
  }
}

function createBuiltinRecord(): SeasonRecord {
  return {
    id: BASE_SEASON,
    season: BASE_SEASON,
    source: 'builtin',
    fileName: BASE_DATA.meta.sourceFile,
    createdAt: new Date().toISOString(),
    importedAt: BASE_DATA.meta.generatedAt,
    data: BASE_DATA,
    profiles: {},
    customPlayers: [],
    fixtures: [],
  }
}

function createInitialState(): PersistedState {
  const record = createBuiltinRecord()
  return {
    version: 2,
    activeSeasonId: record.id,
    seasons: [record],
    importBackup: null,
  }
}

function seasonRecordFromLegacy(
  dataset: LegacyDataset | null,
  profiles: Record<string, PlayerProfile>,
  customPlayers: CustomPlayerRecord[],
  fixtures: Fixture[],
): SeasonRecord {
  const data = dataset?.data ?? BASE_DATA
  const season = String(data.meta.season || BASE_SEASON)
  const now = new Date().toISOString()
  return {
    id: season,
    season,
    source: dataset ? 'imported' : 'builtin',
    fileName: dataset?.fileName ?? data.meta.sourceFile,
    createdAt: dataset?.importedAt ?? now,
    importedAt: dataset?.importedAt ?? data.meta.generatedAt,
    data,
    profiles,
    customPlayers,
    fixtures,
  }
}

function migrateV1(parsed: UnknownRecord): PersistedState {
  const profiles = isRecord(parsed.profiles)
    ? (parsed.profiles as Record<string, PlayerProfile>)
    : {}
  const customPlayers = Array.isArray(parsed.customPlayers)
    ? (parsed.customPlayers as CustomPlayerRecord[])
    : []
  const fixtures = Array.isArray(parsed.fixtures) ? (parsed.fixtures as Fixture[]) : []
  const active = seasonRecordFromLegacy(
    readLegacyDataset(parsed.seasonDataset),
    profiles,
    customPlayers,
    fixtures,
  )
  let importBackup: ImportBackup | null = null
  const snapshot = readLegacySnapshot(parsed.importBackup)
  if (snapshot) {
    const previous = seasonRecordFromLegacy(
      snapshot.seasonDataset,
      snapshot.profiles,
      snapshot.customPlayers,
      snapshot.fixtures,
    )
    importBackup = {
      savedAt: snapshot.savedAt,
      sourceLabel: snapshot.sourceLabel,
      state: { activeSeasonId: previous.id, seasons: [previous] },
    }
  }
  return {
    version: 2,
    activeSeasonId: active.id,
    seasons: [active],
    importBackup,
  }
}

function loadState(): PersistedState {
  try {
    const text = window.localStorage.getItem(STORAGE_KEY)
    if (!text) return createInitialState()
    const parsed: unknown = JSON.parse(text)
    if (isPersistedStateV2(parsed)) return refreshBuiltinState(parsed)
    if (isRecord(parsed) && parsed.version === 1) return refreshBuiltinState(migrateV1(parsed))
    return createInitialState()
  } catch {
    return createInitialState()
  }
}

function normalizeUsername(value: string): string {
  return value.normalize('NFKC').replace(/\s+/g, ' ').trim()
}

function loadSession(): string | null {
  try {
    const raw = window.localStorage.getItem(SESSION_KEY)
    if (!raw) return null
    const parsed: unknown = JSON.parse(raw)
    if (!isRecord(parsed) || typeof parsed.username !== 'string') return null
    return normalizeUsername(parsed.username) || null
  } catch {
    return null
  }
}

function createId(prefix: string): string {
  const random =
    typeof crypto !== 'undefined' && 'randomUUID' in crypto
      ? crypto.randomUUID().slice(0, 8)
      : Math.random().toString(36).slice(2, 10)
  return `${prefix}-${Date.now().toString(36)}-${random}`
}

function normalizePlayerName(name: string): string {
  return name.normalize('NFKC').trim().toLowerCase()
}

function buildPlayers(
  dataset: TeamData,
  profiles: Record<string, PlayerProfile>,
  customPlayers: CustomPlayerRecord[],
): Player[] {
  const custom = customPlayers.map((record: CustomPlayerRecord) => {
    const profile = profiles[record.id] ?? {}
    return {
      id: record.id,
      name: profile.name?.trim() || '未命名队员',
      goals: 0,
      assists: 0,
      attendance: 0,
      number: profile.number ?? '',
      position: profile.position ?? '',
      status: profile.status ?? 'available',
      note: profile.note ?? '',
      custom: true,
      createdAt: record.createdAt,
    } satisfies Player
  })
  const imported = dataset.players.map((base) => {
    const profile = profiles[base.id] ?? {}
    return {
      ...base,
      name: profile.name?.trim() || base.name,
      number: profile.number ?? '',
      position: profile.position ?? '',
      status: profile.status ?? 'available',
      note: profile.note ?? '',
      custom: false,
    } satisfies Player
  })
  return [...imported, ...custom]
}

function getActiveSeason(state: PersistedState): SeasonRecord {
  return state.seasons.find((season) => season.id === state.activeSeasonId) ?? state.seasons[0]
}

function updateActiveSeason(
  state: PersistedState,
  updater: (season: SeasonRecord) => SeasonRecord,
): PersistedState {
  return {
    ...state,
    seasons: state.seasons.map((season) =>
      season.id === state.activeSeasonId ? updater(season) : season,
    ),
  }
}

function remapProfilesForExistingSeason(
  existing: SeasonRecord,
  importedPlayers: RawPlayer[],
): Record<string, PlayerProfile> {
  const previousPlayers = buildPlayers(
    existing.data,
    existing.profiles,
    existing.customPlayers,
  )
  const newIdByName = new Map(
    importedPlayers.map((player) => [normalizePlayerName(player.name), player.id]),
  )
  const nextProfiles: Record<string, PlayerProfile> = {}
  for (const record of existing.customPlayers) {
    const profile = existing.profiles[record.id]
    if (profile) nextProfiles[record.id] = profile
  }
  for (const previous of previousPlayers) {
    if (previous.custom) continue
    const nextId = newIdByName.get(normalizePlayerName(previous.name))
    const profile = existing.profiles[previous.id]
    if (nextId && profile) nextProfiles[nextId] = { ...profile }
  }
  return nextProfiles
}

function remapProfilesForBuiltinRefresh(
  existing: SeasonRecord,
  incomingPlayers: RawPlayer[],
): Record<string, PlayerProfile> {
  const previousPlayers = buildPlayers(
    existing.data,
    existing.profiles,
    existing.customPlayers,
  )
  const previousBaseNameById = new Map(
    existing.data.players.map((player) => [player.id, player.name]),
  )
  const nextIdByName = new Map(
    incomingPlayers.map((player) => [normalizePlayerName(player.name), player.id]),
  )
  const nextProfiles: Record<string, PlayerProfile> = {}
  for (const record of existing.customPlayers) {
    const profile = existing.profiles[record.id]
    if (profile) nextProfiles[record.id] = profile
  }
  for (const previous of previousPlayers) {
    if (previous.custom) continue
    // Match by the original roster name so renamed profiles do not lose their edits
    // when player row order (and therefore positional imported IDs) changes.
    const baseName = previousBaseNameById.get(previous.id) ?? previous.name
    const nextId = nextIdByName.get(normalizePlayerName(baseName))
    const profile = existing.profiles[previous.id]
    if (nextId && profile) nextProfiles[nextId] = { ...profile }
  }
  return nextProfiles
}

function refreshBuiltinRecord(record: SeasonRecord): SeasonRecord {
  if (
    record.source !== 'builtin' ||
    record.id !== BASE_SEASON ||
    record.data.meta.generatedAt === BASE_DATA_REVISION
  ) {
    return record
  }
  return {
    ...record,
    fileName: BASE_DATA.meta.sourceFile,
    importedAt: BASE_DATA_REVISION,
    data: BASE_DATA,
    profiles: remapProfilesForBuiltinRefresh(record, BASE_DATA.players),
  }
}

function refreshBuiltinState(state: PersistedState): PersistedState {
  let changed = false
  const seasons = state.seasons.map((season) => {
    const next = refreshBuiltinRecord(season)
    if (next !== season) changed = true
    return next
  })
  let importBackup = state.importBackup
  if (importBackup) {
    let backupChanged = false
    const backupSeasons = importBackup.state.seasons.map((season) => {
      const next = refreshBuiltinRecord(season)
      if (next !== season) backupChanged = true
      return next
    })
    if (backupChanged) {
      changed = true
      importBackup = {
        ...importBackup,
        state: { ...importBackup.state, seasons: backupSeasons },
      }
    }
  }
  return changed ? { ...state, seasons, importBackup } : state
}

function carryRosterIntoNewSeason(
  active: SeasonRecord,
  importedPlayers: RawPlayer[],
): { profiles: Record<string, PlayerProfile>; customPlayers: CustomPlayerRecord[] } {
  const previousPlayers = buildPlayers(active.data, active.profiles, active.customPlayers)
  const previousById = new Map(previousPlayers.map((player) => [player.id, player]))
  const newIdByName = new Map(
    importedPlayers.map((player) => [normalizePlayerName(player.name), player.id]),
  )
  const profiles: Record<string, PlayerProfile> = {}
  for (const previous of previousPlayers) {
    if (previous.custom) continue
    const nextId = newIdByName.get(normalizePlayerName(previous.name))
    if (!nextId) continue
    const hasCustomInfo =
      Boolean(active.profiles[previous.id]) ||
      previous.number !== '' ||
      previous.position !== '' ||
      previous.note !== ''
    if (!hasCustomInfo) continue
    profiles[nextId] = {
      name: previous.name,
      number: previous.number,
      position: previous.position,
      status: 'available',
      note: previous.note,
    }
  }
  const customPlayers: CustomPlayerRecord[] = []
  for (const record of active.customPlayers) {
    const previous = previousById.get(record.id)
    if (!previous) continue
    customPlayers.push({ ...record })
    profiles[record.id] = {
      name: previous.name,
      number: previous.number,
      position: previous.position,
      status: 'available',
      note: previous.note,
    }
  }
  return { profiles, customPlayers }
}

function applyImportToState(
  current: PersistedState,
  payload: { data: TeamData; fileName: string },
): PersistedState {
  const active = getActiveSeason(current)
  const importedSeason = String(payload.data.meta.season || active.season)
  const existing = current.seasons.find((season) => season.id === importedSeason)
  const now = new Date().toISOString()
  const snapshot: ImportBackup = {
    savedAt: now,
    sourceLabel: `${active.season} 赛季 · ${active.fileName}`,
    state: {
      activeSeasonId: current.activeSeasonId,
      seasons: current.seasons,
    },
  }

  let nextRecord: SeasonRecord
  if (existing) {
    nextRecord = {
      ...existing,
      source: 'imported',
      fileName: payload.fileName,
      importedAt: now,
      data: payload.data,
      profiles: remapProfilesForExistingSeason(existing, payload.data.players),
    }
  } else {
    const carried = carryRosterIntoNewSeason(active, payload.data.players)
    nextRecord = {
      id: importedSeason,
      season: importedSeason,
      source: 'imported',
      fileName: payload.fileName,
      createdAt: now,
      importedAt: now,
      data: payload.data,
      profiles: carried.profiles,
      customPlayers: carried.customPlayers,
      fixtures: [],
    }
  }

  const seasons = existing
    ? current.seasons.map((season) => (season.id === importedSeason ? nextRecord : season))
    : [...current.seasons, nextRecord]
  return {
    version: 2,
    activeSeasonId: nextRecord.id,
    seasons,
    importBackup: snapshot,
  }
}

interface Toast {
  id: number
  message: string
  tone: ToastTone
}

interface TeamContextValue {
  data: TeamData
  players: Player[]
  playersById: Map<string, Player>
  matches: TeamData['matches']
  fixtures: Fixture[]
  state: PersistedState
  activeSeason: SeasonRecord
  activeSeasonId: string
  currentUser: CurrentUser | null
  sessionUsername: string | null
  login: (username: string) => void
  logout: () => void
  importDataset: (payload: { data: TeamData; fileName: string }) => void
  undoImport: () => void
  setActiveSeason: (seasonId: string) => void
  createSeason: (input: CreateSeasonInput) => CreateSeasonResult
  updateProfile: (playerId: string, patch: Partial<PlayerProfile>) => void
  addPlayer: (input: PlayerInput) => string
  removeCustomPlayer: (playerId: string) => void
  addFixture: (input: FixtureInput) => string
  updateFixture: (fixtureId: string, input: FixtureInput) => void
  deleteFixture: (fixtureId: string) => void
  resetAll: () => void
  exportBackup: () => void
  notify: (message: string, tone?: ToastTone) => void
}

const TeamContext = createContext<TeamContextValue | null>(null)

export function TeamProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<PersistedState>(loadState)
  const [sessionUsername, setSessionUsername] = useState<string | null>(loadSession)
  const [toast, setToast] = useState<Toast | null>(null)

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state))
    } catch {
      // Storage can be unavailable in private browsing; the app still works in memory.
    }
  }, [state])

  useEffect(() => {
    try {
      if (sessionUsername) {
        window.localStorage.setItem(
          SESSION_KEY,
          JSON.stringify({ username: sessionUsername }),
        )
      } else {
        window.localStorage.removeItem(SESSION_KEY)
      }
    } catch {
      // The session still works in memory when storage is unavailable.
    }
  }, [sessionUsername])

  useEffect(() => {
    if (!toast) return
    const timer = window.setTimeout(() => {
      setToast((current) => (current?.id === toast.id ? null : current))
    }, 3400)
    return () => window.clearTimeout(timer)
  }, [toast])

  const notify = useCallback((message: string, tone: ToastTone = 'success') => {
    setToast({ id: Date.now(), message, tone })
  }, [])

  const login = useCallback((username: string) => {
    const normalized = normalizeUsername(username)
    if (normalized) setSessionUsername(normalized)
  }, [])

  const logout = useCallback(() => {
    setSessionUsername(null)
    setToast(null)
  }, [])

  const activeSeason = useMemo(() => getActiveSeason(state), [state])
  const data = activeSeason.data

  const players = useMemo<Player[]>(
    () => buildPlayers(activeSeason.data, activeSeason.profiles, activeSeason.customPlayers),
    [activeSeason],
  )

  const playersById = useMemo(
    () => new Map(players.map((player) => [player.id, player])),
    [players],
  )

  const currentUser = useMemo<CurrentUser | null>(() => {
    if (!sessionUsername) return null
    const key = normalizePlayerName(sessionUsername)
    const matched = players.find((player) => normalizePlayerName(player.name) === key)
    if (matched) {
      return {
        username: sessionUsername,
        displayName: matched.name,
        role: 'player',
        playerId: matched.id,
        player: matched,
      }
    }
    // Membership follows the team across seasons: a player who is not in the
    // current roster (e.g. after creating an empty season) can still manage it.
    for (const season of state.seasons) {
      if (season.id === state.activeSeasonId) continue
      const known = buildPlayers(season.data, season.profiles, season.customPlayers).find(
        (player) => normalizePlayerName(player.name) === key,
      )
      if (known) {
        return {
          username: sessionUsername,
          displayName: known.name,
          role: 'player',
          playerId: null,
          player: null,
        }
      }
    }
    return {
      username: sessionUsername,
      displayName: sessionUsername,
      role: 'guest',
      playerId: null,
      player: null,
    }
  }, [players, sessionUsername, state.seasons, state.activeSeasonId])

  const fixtures = useMemo(
    () => sortFixtures(activeSeason.fixtures),
    [activeSeason.fixtures],
  )

  const setActiveSeason = useCallback(
    (seasonId: string) => {
      const target = state.seasons.find((season) => season.id === seasonId)
      if (!target) return
      setState((current) =>
        current.seasons.some((season) => season.id === seasonId)
          ? { ...current, activeSeasonId: seasonId }
          : current,
      )
      if (seasonId !== state.activeSeasonId) {
        notify(`已切换到 ${target.season} 赛季`, 'info')
      }
    },
    [notify, state.activeSeasonId, state.seasons],
  )

  const createSeason = useCallback(
    (input: CreateSeasonInput): CreateSeasonResult => {
      const season = input.season.trim()
      if (!/^\d{4}$/.test(season)) {
        return { ok: false, error: '请输入四位年份，例如 2027。' }
      }
      const numericYear = Number(season)
      if (numericYear < 2000 || numericYear > 2100) {
        return { ok: false, error: '赛季年份需要在 2000–2100 之间。' }
      }
      if (state.seasons.some((record) => record.id === season)) {
        return { ok: false, error: `${season} 赛季已存在，可直接在上方切换查看。` }
      }

      const active = getActiveSeason(state)
      const now = new Date().toISOString()
      let roster: RawPlayer[] = []
      let profiles: Record<string, PlayerProfile> = {}
      if (input.carryRoster) {
        const currentPlayers = buildPlayers(active.data, active.profiles, active.customPlayers)
        roster = currentPlayers.map((player) => ({
          id: player.id,
          name: player.name,
          goals: 0,
          assists: 0,
          attendance: 0,
        }))
        for (const player of currentPlayers) {
          profiles[player.id] = {
            name: player.name,
            number: player.number,
            position: player.position,
            status: 'available',
            note: player.note,
          }
        }
      }
      const emptyData: TeamData = {
        meta: {
          teamName: active.data.meta.teamName || '流浪者',
          teamNameEn: active.data.meta.teamNameEn || 'RANGERS FC',
          season,
          sourceFile: '新赛季 · 待导入',
          generatedAt: now,
          totalMatches: 0,
          statsMatches: 0,
          untrackedDates: [],
          completeScoreMatches: 0,
          totalPlayerGoals: 0,
          totalPlayerAssists: 0,
          totalAttendance: 0,
        },
        players: roster,
        matches: [],
      }
      const record: SeasonRecord = {
        id: season,
        season,
        source: 'created',
        fileName: '新赛季 · 待导入',
        createdAt: now,
        importedAt: now,
        data: emptyData,
        profiles,
        customPlayers: [],
        fixtures: [],
      }
      setState((current) =>
        current.seasons.some((item) => item.id === season)
          ? current
          : {
              ...current,
              seasons: [...current.seasons, record],
              activeSeasonId: season,
            },
      )
      notify(
        `${season} 赛季已创建${input.carryRoster ? '，已沿用当前阵容' : ''}`,
        'success',
      )
      return { ok: true }
    },
    [notify, state],
  )

  const importDataset = useCallback(
    (payload: { data: TeamData; fileName: string }) => {
      const incomingSeason = String(payload.data.meta.season || getActiveSeason(state).season)
      const existed = state.seasons.some((season) => season.id === incomingSeason)
      setState((current) => applyImportToState(current, payload))
      if (existed) {
        notify(`${incomingSeason} 赛季数据已更新为「${payload.fileName}」`, 'success')
      } else {
        notify(
          `已导入 ${incomingSeason} 赛季，${getActiveSeason(state).season} 赛季已归档保留`,
          'success',
        )
      }
    },
    [notify, state],
  )

  const undoImport = useCallback(() => {
    if (!state.importBackup) return
    const backup = state.importBackup
    setState({
      version: 2,
      activeSeasonId: backup.state.activeSeasonId,
      seasons: backup.state.seasons,
      importBackup: null,
    })
    notify('已撤销上次导入，恢复到导入前的完整状态', 'info')
  }, [notify, state.importBackup])

  const updateProfile = useCallback((playerId: string, patch: Partial<PlayerProfile>) => {
    setState((current) =>
      updateActiveSeason(current, (season) => ({
        ...season,
        profiles: {
          ...season.profiles,
          [playerId]: { ...(season.profiles[playerId] ?? {}), ...patch },
        },
      })),
    )
  }, [])

  const addPlayer = useCallback((input: PlayerInput): string => {
    const id = createId('c')
    const record: CustomPlayerRecord = { id, createdAt: new Date().toISOString() }
    setState((current) =>
      updateActiveSeason(current, (season) => ({
        ...season,
        customPlayers: [...season.customPlayers, record],
        profiles: {
          ...season.profiles,
          [id]: {
            name: input.name.trim(),
            number: input.number.trim(),
            position: input.position,
            status: input.status,
            note: input.note.trim(),
          },
        },
      })),
    )
    return id
  }, [])

  const removeCustomPlayer = useCallback((playerId: string) => {
    setState((current) =>
      updateActiveSeason(current, (season) => {
        const profiles = { ...season.profiles }
        delete profiles[playerId]
        return {
          ...season,
          profiles,
          customPlayers: season.customPlayers.filter((record) => record.id !== playerId),
        }
      }),
    )
  }, [])

  const addFixture = useCallback((input: FixtureInput): string => {
    const id = createId('f')
    const fixture: Fixture = {
      id,
      ...input,
      opponent: input.opponent.trim(),
      venue: input.venue.trim(),
      note: input.note.trim(),
      createdAt: new Date().toISOString(),
    }
    setState((current) =>
      updateActiveSeason(current, (season) => ({
        ...season,
        fixtures: [...season.fixtures, fixture],
      })),
    )
    return id
  }, [])

  const updateFixture = useCallback((fixtureId: string, input: FixtureInput) => {
    setState((current) =>
      updateActiveSeason(current, (season) => ({
        ...season,
        fixtures: season.fixtures.map((fixture) =>
          fixture.id === fixtureId
            ? {
                ...fixture,
                ...input,
                opponent: input.opponent.trim(),
                venue: input.venue.trim(),
                note: input.note.trim(),
              }
            : fixture,
        ),
      })),
    )
  }, [])

  const deleteFixture = useCallback((fixtureId: string) => {
    setState((current) =>
      updateActiveSeason(current, (season) => ({
        ...season,
        fixtures: season.fixtures.filter((fixture) => fixture.id !== fixtureId),
      })),
    )
  }, [])

  const resetAll = useCallback(() => {
    setState(createInitialState())
    try {
      window.localStorage.removeItem(STORAGE_KEY)
    } catch {
      // Ignore storage failures; state has still been reset in memory.
    }
    notify('已恢复为原始内置赛季数据', 'info')
  }, [notify])

  const exportBackup = useCallback(() => {
    const payload = {
      app: 'wanderers-fc',
      exportedAt: new Date().toISOString(),
      state,
    }
    downloadTextFile(
      `流浪者FC-本地数据备份-${new Date().toISOString().slice(0, 10)}.json`,
      JSON.stringify(payload, null, 2),
      'application/json;charset=utf-8',
    )
    notify('本地数据备份已导出', 'success')
  }, [notify, state])

  const value = useMemo<TeamContextValue>(
    () => ({
      data,
      players,
      playersById,
      matches: data.matches,
      fixtures,
      state,
      activeSeason,
      activeSeasonId: state.activeSeasonId,
      currentUser,
      sessionUsername,
      login,
      logout,
      importDataset,
      undoImport,
      setActiveSeason,
      createSeason,
      updateProfile,
      addPlayer,
      removeCustomPlayer,
      addFixture,
      updateFixture,
      deleteFixture,
      resetAll,
      exportBackup,
      notify,
    }),
    [
      data,
      players,
      playersById,
      fixtures,
      state,
      activeSeason,
      currentUser,
      sessionUsername,
      login,
      logout,
      importDataset,
      undoImport,
      setActiveSeason,
      createSeason,
      updateProfile,
      addPlayer,
      removeCustomPlayer,
      addFixture,
      updateFixture,
      deleteFixture,
      resetAll,
      exportBackup,
      notify,
    ],
  )

  return (
    <TeamContext.Provider value={value}>
      {children}
      {toast ? (
        <div className={`toast toast--${toast.tone}`} role="status" aria-live="polite">
          <span className="toast__icon" aria-hidden="true">
            {toast.tone === 'success' ? (
              <Check size={16} strokeWidth={2.8} />
            ) : toast.tone === 'warning' ? (
              <TriangleAlert size={16} />
            ) : (
              <Info size={16} />
            )}
          </span>
          <span>{toast.message}</span>
          <button
            type="button"
            className="toast__close"
            aria-label="关闭提示"
            onClick={() => setToast(null)}
          >
            <X size={14} />
          </button>
        </div>
      ) : null}
    </TeamContext.Provider>
  )
}

export function useTeam(): TeamContextValue {
  const context = useContext(TeamContext)
  if (!context) throw new Error('useTeam must be used inside TeamProvider')
  return context
}
