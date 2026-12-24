import type { FrameId } from './schedule'
import type { Sound } from './sound-library'

const themeOptions = [
  { id: 'forest', name: 'Forest', mode: 'Light', colors: ['#f4f6f2', '#173d2e', '#48a875'] },
  { id: 'ocean', name: 'Ocean', mode: 'Light', colors: ['#f2f5fa', '#173d68', '#377bd1'] },
  { id: 'sand', name: 'Sand', mode: 'Light', colors: ['#fbf4e8', '#603d20', '#8d501d'] },
  { id: 'rose', name: 'Rose', mode: 'Light', colors: ['#fff2f5', '#6e2848', '#a12f5b'] },
  { id: 'lilac', name: 'Lilac', mode: 'Light', colors: ['#f6f2ff', '#4e3777', '#6946a2'] },
  { id: 'graphite', name: 'Graphite', mode: 'Dark', colors: ['#121718', '#253c35', '#6bdaa9'] },
  { id: 'midnight', name: 'Midnight', mode: 'Dark', colors: ['#101526', '#243760', '#8faeff'] },
  { id: 'ember', name: 'Ember', mode: 'Dark', colors: ['#191310', '#542a1e', '#ffad7d'] },
  { id: 'plum', name: 'Plum', mode: 'Dark', colors: ['#1c1422', '#4b2857', '#e6a7ef'] },
  { id: 'tide', name: 'Tide', mode: 'Dark', colors: ['#101c21', '#1a444e', '#7cdede'] },
] as const

export const themes = [
  ...themeOptions.filter(theme => theme.mode === 'Light'),
  ...themeOptions.filter(theme => theme.mode === 'Dark'),
]

export type ThemeId = (typeof themes)[number]['id']
export type HigherFrame = 'H3' | 'H4'
export const optionalFrameIds: readonly FrameId[] = ['H3', 'H6', 'H8', 'H12']

export const clockOptions = [
  { key: 'timezone', label: 'Time zone' },
  { key: 'utcTime', label: 'UTC time' },
  { key: 'currentDay', label: 'Current day & date' },
] as const

export type ClockDetails = Record<(typeof clockOptions)[number]['key'], boolean>

export interface Preferences {
  theme: ThemeId
  enabled: FrameId[]
  shownExtraFrames: FrameId[]
  sounds: Partial<Record<FrameId, Sound>>
  offsets: Record<HigherFrame, number>
  alerts: boolean
  desktopNotifications: boolean
  clock: ClockDetails
  upcomingExpanded: boolean
}

export type TimeframeSettings = Pick<Preferences, 'shownExtraFrames' | 'offsets'>

export const defaultTimeframeSettings: TimeframeSettings = {
  shownExtraFrames: [],
  offsets: { H3: 0, H4: 0 },
}

const defaults: Preferences = {
  theme: 'forest',
  enabled: ['M15', 'M30', 'H1', 'H4'],
  ...defaultTimeframeSettings,
  sounds: {},
  alerts: true,
  desktopNotifications: false,
  clock: { timezone: true, utcTime: true, currentDay: true },
  upcomingExpanded: true,
}

const storageKey = 'trading-timer-preferences'
const soundDefaultsVersion = 1
const previousSoundDefaults = {
  M5: 'Soft ping',
  M15: 'Bell',
  M30: 'Chime',
  H1: 'Bell',
  H4: 'Chime',
} as const

type SavedPreferences = Partial<Omit<Preferences, 'clock'>> & {
  clock?: Partial<ClockDetails>
  soundDefaultsVersion?: number
}

export function readPreferences(): Preferences {
  try {
    const { soundDefaultsVersion: savedVersion, sounds, clock, ...saved }: SavedPreferences =
      JSON.parse(localStorage.getItem(storageKey) ?? '{}')
    const soundOverrides = { ...sounds }
    if (!savedVersion) {
      // Previous versions wrote these defaults into storage along with custom selections.
      for (const id of Object.keys(previousSoundDefaults) as (keyof typeof previousSoundDefaults)[]) {
        if (soundOverrides[id] === previousSoundDefaults[id]) delete soundOverrides[id]
      }
    }
    const shownExtraFrames = saved.shownExtraFrames
      ?? saved.enabled?.filter(id => optionalFrameIds.includes(id))
      ?? defaults.shownExtraFrames
    const enabled = (saved.enabled ?? defaults.enabled)
      .filter(id => !optionalFrameIds.includes(id) || shownExtraFrames.includes(id))
    return { ...defaults, ...saved, enabled, shownExtraFrames, sounds: soundOverrides, clock: { ...defaults.clock, ...clock } }
  } catch {
    return defaults
  }
}

export function storePreferences(preferences: Preferences) {
  try {
    localStorage.setItem(storageKey, JSON.stringify({ ...preferences, soundDefaultsVersion }))
  } catch {
    // Preferences still work in memory when storage is unavailable.
  }
}
