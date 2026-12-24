export const frames = [
  { id: 'M1', label: '1 minute', minutes: 1 },
  { id: 'M2', label: '2 minutes', minutes: 2 },
  { id: 'M3', label: '3 minutes', minutes: 3 },
  { id: 'M5', label: '5 minutes', minutes: 5 },
  { id: 'M15', label: '15 minutes', minutes: 15 },
  { id: 'M30', label: '30 minutes', minutes: 30 },
  { id: 'H1', label: '1 hour', minutes: 60 },
  { id: 'H3', label: '3 hours', minutes: 180 },
  { id: 'H4', label: '4 hours', minutes: 240 },
  { id: 'H6', label: '6 hours', minutes: 360 },
  { id: 'H8', label: '8 hours', minutes: 480 },
  { id: 'H12', label: '12 hours', minutes: 720 },
] as const

export type Frame = (typeof frames)[number]
export type FrameId = Frame['id']
export type Offsets = Partial<Record<FrameId, number>>
export const minute = 60_000
const historyWindow = 24 * 60 * minute

export function minuteStart(time: number) {
  return Math.floor(time / minute) * minute
}

function localMinute(time: number) {
  const date = new Date(time)
  return date.getHours() * 60 + date.getMinutes()
}

function closesAt(frame: Frame, local: number, offsets: Offsets) {
  return (local - (offsets[frame.id] ?? 0)) % frame.minutes === 0
}

export function scheduledCloses(active: readonly Frame[], currentMinute: number, offsets: Offsets) {
  const upcoming = []
  const pending = new Set(active)

  // Walk actual minutes and match local wall time, including when DST skips or repeats an hour.
  for (let time = currentMinute + minute; pending.size && time <= currentMinute + historyWindow; time += minute) {
    const local = localMinute(time)
    for (const frame of pending) {
      if (closesAt(frame, local, offsets)) {
        upcoming.push({ frame, time })
        pending.delete(frame)
      }
    }
  }

  const history = []
  if (active.length) {
    for (let time = currentMinute; time > currentMinute - historyWindow; time -= minute) {
      const local = localMinute(time)
      for (const frame of active) {
        if (closesAt(frame, local, offsets)) history.push({ frame, time })
      }
    }
  }

  return { upcoming, history }
}

export const pad = (value: number) => String(value).padStart(2, '0')

export function duration(seconds: number) {
  const remaining = Math.max(0, Math.ceil(seconds))
  return [Math.floor(remaining / 3600), Math.floor(remaining / 60) % 60, remaining % 60].map(pad).join(':')
}

const clock = new Intl.DateTimeFormat('en-GB', { timeStyle: 'medium' })
const utc = new Intl.DateTimeFormat('en-GB', { timeStyle: 'medium', timeZone: 'UTC' })
const shortClock = new Intl.DateTimeFormat('en-GB', { timeStyle: 'short' })
const fullDate = new Intl.DateTimeFormat('en-GB', { dateStyle: 'full' })

export { clock, utc, shortClock, fullDate }

export function utcOffset(time: number) {
  const offset = -new Date(time).getTimezoneOffset()
  const absolute = Math.abs(offset)
  return `UTC${offset < 0 ? '−' : '+'}${pad(Math.floor(absolute / 60))}:${pad(absolute % 60)}`
}
