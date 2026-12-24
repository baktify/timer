import type { FrameId } from './schedule'

export const soundFiles = {
  Bell: 'bell.wav',
  'Soft ping': 'soft.wav',
  Chime: 'chime.wav',
  'Double ping': 'double.wav',
  'Spuds M1': 'spuds-grandpa/M1.mp3',
  'Spuds M2': 'spuds-grandpa/M2.mp3',
  'Spuds M3': 'spuds-grandpa/M3.mp3',
  'Spuds M3 - M2': 'spuds-grandpa/M3 - M2.mp3',
  'Spuds M5': 'spuds-grandpa/M5.mp3',
  'Spuds M15': 'spuds-grandpa/M15.mp3',
  'Spuds M30': 'spuds-grandpa/M30.mp3',
  'Spuds H1': 'spuds-grandpa/H1.mp3',
  'Spuds H4': 'spuds-grandpa/H4.mp3',
  Hawk: 'hawk.mp3',
  Raven: 'raven.mp3',
} as const

export type PlayableSound = keyof typeof soundFiles
export type Sound = PlayableSound | 'None'

export const soundOptions: Sound[] = [...(Object.keys(soundFiles) as PlayableSound[]), 'None']

export const defaultSounds: Record<FrameId, Sound> = {
  M1: 'Spuds M1',
  M2: 'Spuds M2',
  M3: 'Spuds M3',
  M5: 'Spuds M5',
  M15: 'Hawk',
  M30: 'Raven',
  H1: 'Spuds H1',
  H3: 'Bell',
  H4: 'Spuds H4',
  H6: 'Bell',
  H8: 'Bell',
  H12: 'Bell',
}
