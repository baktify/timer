import { memo, useEffect, useMemo, useRef, useState } from 'react'
import type { RefObject } from 'react'
import { playSound, playSoundPreview, unlockAudio } from './alerts'
import { notificationPermission, requestNotificationPermission, showCloseNotification, showDesktopNotification } from './notifications'
import { clockOptions, defaultTimeframeSettings, optionalFrameIds, readPreferences, storePreferences, themes } from './preferences'
import type { Preferences, TimeframeSettings } from './preferences'
import { clock, duration, frames, fullDate, minute, minuteStart, pad, scheduledCloses, shortClock, utc, utcOffset } from './schedule'
import type { FrameId } from './schedule'
import { defaultSounds, soundOptions } from './sound-library'
import type { Sound } from './sound-library'
import './dashboard.css'

const focusFrameIds = frames.filter(frame => frame.minutes <= 5).map(frame => frame.id)
const optionalFrames = frames.filter(frame => optionalFrameIds.includes(frame.id))
const notificationTestDelay = 10_000
const notificationPermissionMessage = 'Allow notifications for this site in your browser settings.'
const notificationUnavailableMessage = 'Desktop notifications require a supported browser and a secure connection.'
const panelCopy = {
  history: { title: 'Close history', description: 'Scheduled closes · past 24 hours' },
  sound: { title: 'Sound settings', description: 'Choose and preview alert sounds, then select Apply.' },
  timeframes: {
    title: 'Customize timeframes',
    description: 'Choose which tiles to show, then select Apply. Hiding a tile also stops tracking that timeframe.',
  },
}
type Panel = keyof typeof panelCopy

function usePopover(ref: RefObject<HTMLDivElement | null>) {
  const [open, setOpen] = useState(false)

  useEffect(() => {
    if (!open) return

    function dismiss(event: PointerEvent) {
      if (event.target instanceof Node && !ref.current?.contains(event.target)) setOpen(false)
    }

    function escape(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setOpen(false)
        ref.current?.querySelector('button')?.focus()
      }
    }

    document.addEventListener('pointerdown', dismiss)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('pointerdown', dismiss)
      document.removeEventListener('keydown', escape)
    }
  }, [open, ref])

  return [open, setOpen] as const
}

function ExpandButton({ expanded, target, label, onClick }: {
  expanded: boolean
  target: string
  label: string
  onClick: () => void
}) {
  return (
    <button type="button" className="tt-expand-button" aria-label={`${expanded ? 'Collapse' : 'Expand'} ${label}`}
      aria-expanded={expanded} aria-controls={target} onClick={onClick}>
      <i aria-hidden="true" className={`tt-chevron${expanded ? ' expanded' : ''}`} />
    </button>
  )
}

const CloseHistoryRows = memo(function CloseHistoryRows({ history }: {
  history: ReturnType<typeof scheduledCloses>['history']
}) {
  if (!history.length) return <div className="tt-empty">No scheduled closes.</div>

  return history.map(({ frame, time }) => (
    <div className="tt-history-row" key={`${frame.id}-${time}`}>
      <span className="tt-hdot" aria-hidden="true" />
      <span className="tt-history-frame">{frame.id} candle</span>
      <time className="tt-history-time" dateTime={new Date(time).toISOString()}>{shortClock.format(time)}</time>
    </div>
  ))
})

export default function App() {
  const [preferences, setPreferences] = useState(readPreferences)
  const { alerts, clock: clockDetails, desktopNotifications, enabled, shownExtraFrames, offsets, sounds, theme, upcomingExpanded } = preferences
  const [now, setNow] = useState(Date.now)
  const [audioReady, setAudioReady] = useState(false)
  const [showAudioPrompt, setShowAudioPrompt] = useState(false)
  const [audioError, setAudioError] = useState(false)
  const [requestingNotifications, setRequestingNotifications] = useState(false)
  const [notificationError, setNotificationError] = useState(false)
  const [notificationTest, setNotificationTest] = useState<{ pending: boolean; message: string; sendAt?: number }>({
    pending: false, message: '',
  })
  const notificationTestTimer = useRef<number | undefined>(undefined)
  const notificationConfirmationTimer = useRef<number | undefined>(undefined)
  const [panel, setPanel] = useState<Panel | null>(null)
  const [soundDraft, setSoundDraft] = useState<Preferences['sounds']>({})
  const [timeframeDraft, setTimeframeDraft] = useState(defaultTimeframeSettings)
  const dialog = useRef<HTMLDialogElement>(null)
  const themeRef = useRef<HTMLDivElement>(null)
  const clockRef = useRef<HTMLDivElement>(null)
  const [themeOpen, setThemeOpen] = usePopover(themeRef)
  const [clockOpen, setClockOpen] = usePopover(clockRef)
  const focusActive = focusFrameIds.every(id => enabled.includes(id))
  const testSecondsLeft = notificationTest.sendAt === undefined ? null
    : Math.ceil(Math.min(notificationTestDelay, Math.max(1, notificationTest.sendAt - now)) / 1000)

  function update<Key extends keyof Preferences>(key: Key, value: Preferences[Key]) {
    setPreferences(previous => ({ ...previous, [key]: value }))
  }

  function selectFrames(next: FrameId[], settings?: TimeframeSettings) {
    setPreferences(previous => ({ ...previous, ...settings, enabled: next }))
  }

  function toggleFrameGroup(ids: readonly FrameId[], allEnabled: boolean) {
    const otherFrames = enabled.filter(id => !ids.includes(id))
    selectFrames(allEnabled ? otherFrames : [...otherFrames, ...ids])
  }

  function openTimeframeSettings() {
    setTimeframeDraft({ shownExtraFrames, offsets })
    setPanel('timeframes')
  }

  function openSoundSettings() {
    setSoundDraft(sounds)
    setPanel('sound')
  }

  function setDraftFrameVisibility(id: FrameId, visible: boolean) {
    setTimeframeDraft(previous => ({
      ...previous,
      shownExtraFrames: visible
        ? [...previous.shownExtraFrames, id]
        : previous.shownExtraFrames.filter(frame => frame !== id),
    }))
  }

  function applySettings() {
    if (panel === 'sound') {
      update('sounds', soundDraft)
    } else if (panel === 'timeframes') {
      const next = enabled.filter(id => !optionalFrameIds.includes(id) || timeframeDraft.shownExtraFrames.includes(id))
      selectFrames(next, timeframeDraft)
    }
    dialog.current?.close()
  }

  useEffect(() => storePreferences(preferences), [preferences])
  useEffect(() => () => {
    window.clearTimeout(notificationTestTimer.current)
    window.clearTimeout(notificationConfirmationTimer.current)
  }, [])

  useEffect(() => {
    const tick = () => setNow(Date.now())
    const timer = window.setInterval(tick, 200)
    document.addEventListener('visibilitychange', tick)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', tick)
    }
  }, [])

  useEffect(() => {
    if (!alerts || audioReady) return
    let disposed = false
    const promptTimer = window.setTimeout(() => setShowAudioPrompt(true), 1000)
    const activate = () => {
      void unlockAudio().then(ready => {
        if (disposed || !ready) return
        window.clearTimeout(promptTimer)
        setShowAudioPrompt(false)
        setAudioReady(true)
      })
    }
    window.addEventListener('click', activate)
    window.addEventListener('keydown', activate)
    activate()
    return () => {
      disposed = true
      window.clearTimeout(promptTimer)
      window.removeEventListener('click', activate)
      window.removeEventListener('keydown', activate)
    }
  }, [alerts, audioReady])

  useEffect(() => {
    if (panel && !dialog.current?.open) dialog.current?.showModal()
  }, [panel])

  const currentMinute = minuteStart(now)
  const active = useMemo(() => frames.filter(frame => enabled.includes(frame.id)), [enabled])
  const visibleFrames = frames.filter(frame => !optionalFrameIds.includes(frame.id) || shownExtraFrames.includes(frame.id))
  const soundFrames = frames.filter(frame => !optionalFrameIds.includes(frame.id) || enabled.includes(frame.id))
  const normalFrameIds = visibleFrames.filter(frame => frame.minutes >= 15 && frame.minutes <= 240).map(frame => frame.id)
  const normalActive = normalFrameIds.every(id => enabled.includes(id))
  const { upcoming, history } = useMemo(
    () => scheduledCloses(active, currentMinute, offsets),
    [active, currentMinute, offsets],
  )
  const previousTick = useRef(now)
  const permission = notificationPermission()
  const notificationsOn = desktopNotifications && permission === 'granted'

  useEffect(() => {
    const previous = previousTick.current
    previousTick.current = now
    if (previous >= currentMinute || now - previous >= 2 * minute) return

    const [primary, ...others] = history
      .filter(close => close.time === currentMinute)
      .map(({ frame }) => frame)
      .sort((a, b) => b.minutes - a.minutes)
    if (!primary) return

    if (alerts && audioReady) {
      void playSound(sounds[primary.id] ?? defaultSounds[primary.id]).then(success => setAudioError(!success))
    }
    if (notificationsOn) showCloseNotification(primary, others, delivered => setNotificationError(!delivered))
  }, [alerts, audioReady, currentMinute, history, notificationsOn, now, sounds])

  async function toggleNotifications() {
    if (notificationsOn) {
      update('desktopNotifications', false)
      setNotificationError(false)
      return
    }

    setRequestingNotifications(true)
    setNotificationError(false)
    try {
      const result = await requestNotificationPermission()
      if (result === 'granted') update('desktopNotifications', true)
    } catch {
      setNotificationError(true)
    } finally {
      setRequestingNotifications(false)
    }
  }

  async function testNotification() {
    if (notificationTest.pending) return
    window.clearTimeout(notificationConfirmationTimer.current)
    setNotificationTest({ pending: true, message: 'Checking notification permission…' })
    // Start audio activation while the button click is still a browser user gesture.
    void unlockAudio().then(ready => {
      if (ready) setAudioReady(true)
    })

    const finish = (message: string) => setNotificationTest({ pending: false, message })
    try {
      const result = await requestNotificationPermission()
      if (result !== 'granted') {
        finish(result === 'unavailable' ? notificationUnavailableMessage : notificationPermissionMessage)
        return
      }
      setNotificationTest({ pending: true, message: '', sendAt: Date.now() + notificationTestDelay })
      notificationTestTimer.current = window.setTimeout(() => {
        setNotificationTest({ pending: true, message: 'Sending test notification…' })
        showDesktopNotification('Trading Timer test notification', 'This is a test of your candle-close notifications.', delivered => {
          if (!delivered) {
            finish('The browser could not show the test notification.')
            return
          }
          setNotificationTest({ pending: true, message: 'Test notification sent.' })
          notificationConfirmationTimer.current = window.setTimeout(() => {
            setNotificationTest(previous => ({ ...previous, message: '' }))
          }, 5000)
          void playSound('Raven').then(played => {
            if (played) {
              setNotificationTest(previous => ({ ...previous, pending: false }))
            } else {
              window.clearTimeout(notificationConfirmationTimer.current)
              finish('Test notification sent. The browser could not play the sound.')
            }
          })
        })
      }, notificationTestDelay)
    } catch {
      finish('The browser could not enable test notifications.')
    }
  }

  async function toggleAlerts() {
    if (alerts) {
      update('alerts', false)
      setShowAudioPrompt(false)
      setAudioError(false)
      return
    }
    update('alerts', true)
    const ready = await unlockAudio()
    setAudioReady(ready)
    setAudioError(!ready)
  }

  async function preview(sound: Sound) {
    const result = await playSoundPreview(sound)
    if (!result) return
    setAudioReady(result.ready)
    setAudioError(!result.played)
  }

  const audioStatus = audioError
    ? 'Sound playback is unavailable. Try an alert preview.'
    : alerts && !audioReady && showAudioPrompt ? 'Interact with the page to enable sound.' : ''
  const notificationStatus = permission === 'denied'
    ? notificationPermissionMessage
    : permission === 'unavailable'
      ? notificationUnavailableMessage
      : notificationError ? 'The browser could not show desktop notifications.' : ''

  return (
    <div className="tt" data-theme={theme}>
      <header className="tt-top">
        <div className="tt-top-inner">
          <h1 className="tt-brand">
            <span className="tt-mark" aria-hidden="true"><i /><i /><i /></span>
            <span>Trading<span className="tt-green">Timer</span></span>
          </h1>
          <div className="tt-header-right">
            <div className="tt-theme-wrap" ref={themeRef}>
              <button className="tt-theme-button" type="button" aria-label="Choose theme" aria-expanded={themeOpen}
                aria-controls="tt-theme-picker" onClick={() => setThemeOpen(!themeOpen)}>
                <span className="tt-theme-icon" aria-hidden="true" />
                <span className="tt-theme-label">Theme</span>
                <span className="tt-theme-arrow" aria-hidden="true" />
              </button>
              {themeOpen && (
                <div className="tt-theme-menu" id="tt-theme-picker" role="group" aria-label="Choose theme">
                  <strong className="tt-theme-menu-title">Appearance</strong>
                  {themes.map(item => (
                    <label className={`tt-theme-option${theme === item.id ? ' active' : ''}`} key={item.id}>
                      <span className="tt-palette" aria-hidden="true">
                        {item.colors.map(color => <i key={color} style={{ background: color }} />)}
                      </span>
                      <span className="tt-theme-name"><b>{item.name}</b><small>{item.mode}</small></span>
                      <input type="radio" name="tt-theme" checked={theme === item.id}
                        onChange={() => update('theme', item.id)} />
                    </label>
                  ))}
                </div>
              )}
            </div>
            <button className={`tt-alert tt-notifications${notificationsOn ? ' on' : ''}`} type="button" role="switch"
              aria-checked={notificationsOn} aria-label="Desktop notifications"
              title={notificationStatus || 'Desktop notifications'}
              disabled={requestingNotifications || permission === 'unavailable' || permission === 'denied'}
              onClick={() => void toggleNotifications()}>
              <svg aria-hidden="true" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor"
                strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
                <path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9m-8 12a2 2 0 0 0 4 0" />
              </svg>
              <span className="tt-notifications-label">Notifications {notificationsOn ? 'on' : 'off'}</span>
            </button>
            <button className={`tt-alert${alerts ? ' on' : ''}`} type="button" role="switch"
              aria-checked={alerts} aria-label="Sound alerts" title={audioStatus || undefined} onClick={() => void toggleAlerts()}>
              <span className="tt-alert-icon" aria-hidden="true">◉</span>
              <span className="tt-alert-label">Alerts {alerts ? 'on' : 'off'}</span>
              <span className="tt-switch" aria-hidden="true"><i /></span>
            </button>
          </div>
        </div>
      </header>

      <main className="tt-shell">
        <div role="status" aria-atomic="true">
          {(!notificationsOn || !alerts) && (
            <div className="tt-alert-notice">
              <span className="tt-alert-notice-icon" aria-hidden="true">!</span>
              <div>
                <div className="tt-alert-notice-messages">
                  {!notificationsOn && <span>Desktop notifications are off.</span>}
                  {!alerts && <span>Sound alerts are off.</span>}
                </div>
                {!notificationsOn && notificationStatus && (
                  <div className="tt-alert-notice-detail">{notificationStatus}</div>
                )}
              </div>
            </div>
          )}
        </div>
        <div className="tt-overview">
          <section className="tt-hero tt-live-clock" aria-label="Device clock">
            <div className="tt-clock-toolbar">
              <div className="tt-clock-menu-wrap" ref={clockRef}>
                <button type="button" className="tt-clock-menu-button" aria-label="Clock display settings"
                  aria-expanded={clockOpen} aria-controls="tt-clock-display-settings" onClick={() => setClockOpen(!clockOpen)}>
                  <span aria-hidden="true">•••</span>
                </button>
                {clockOpen && (
                  <div id="tt-clock-display-settings" className="tt-clock-menu" role="group" aria-label="Clock display settings">
                    <strong>Clock display</strong>
                    {clockOptions.map(({ key, label }) => (
                      <label className="tt-clock-option" key={key}>
                        <span>{label}</span>
                        <input type="checkbox" checked={clockDetails[key]} onChange={event => update('clock', {
                          ...clockDetails, [key]: event.target.checked,
                        })} />
                      </label>
                    ))}
                  </div>
                )}
              </div>
            </div>
            <div className="tt-timer" aria-label="Local time">
              {clock.formatToParts(now).map(({ value }, index) =>
                value === ':' ? <span className="tt-timer-separator" key={index}>{value}</span> : value,
              )}
            </div>
            {(clockDetails.timezone || clockDetails.utcTime || clockDetails.currentDay) && (
              <div className="tt-clock-details">
                {clockDetails.timezone && <div><span>TIME ZONE</span><b>{utcOffset(now)}</b></div>}
                {clockDetails.utcTime && <div><span>UTC TIME</span><b>{utc.format(now)}</b></div>}
                {clockDetails.currentDay && (
                  <div className="tt-clock-details-date"><span>CURRENT DAY &amp; DATE</span><b>{fullDate.format(now)}</b></div>
                )}
              </div>
            )}
          </section>
          <section className="tt-card tt-watch">
            <div className="tt-card-heading">
              <h2>Timeframe watchlist</h2>
              <div className="tt-watch-actions">
                <button className="tt-outline" type="button" aria-pressed={focusActive}
                  title={`Turn ${focusActive ? 'off' : 'on'} tracking for M1, M2, M3, and M5`}
                  onClick={() => toggleFrameGroup(focusFrameIds, focusActive)}>Focus mode</button>
                <button className="tt-outline" type="button" aria-pressed={normalActive}
                  title={`Turn ${normalActive ? 'off' : 'on'} tracking for ${normalFrameIds.join(', ')}`}
                  onClick={() => toggleFrameGroup(normalFrameIds, normalActive)}>Normal mode</button>
                <button className="tt-outline tt-icon-button" type="button" aria-haspopup="dialog"
                  aria-label="Customize timeframes" title="Customize timeframes" onClick={openTimeframeSettings}>
                  <svg aria-hidden="true" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor"
                    strokeWidth="1.75" strokeLinecap="round">
                    <path d="M4 6h5m4 0h7M4 12h9m4 0h3M4 18h2m4 0h10" />
                    <circle cx="11" cy="6" r="2" />
                    <circle cx="15" cy="12" r="2" />
                    <circle cx="8" cy="18" r="2" />
                  </svg>
                </button>
              </div>
            </div>
            <div className="tt-frame-grid">
              {visibleFrames.map(frame => {
                const selected = enabled.includes(frame.id)
                return (
                  <button key={frame.id} className={`tt-frame${selected ? ' selected' : ''}`} aria-pressed={selected}
                    onClick={() => selectFrames(selected ? enabled.filter(id => id !== frame.id) : [...enabled, frame.id])}>
                    <b>{frame.id}</b><span>{frame.label}</span>{selected && <i aria-hidden="true">✓</i>}
                  </button>
                )
              })}
            </div>
          </section>
        </div>

        <div className="tt-lower">
          <section className={`tt-card tt-upcoming${upcomingExpanded ? '' : ' tt-upcoming-collapsed'}`}>
            <div className="tt-card-heading">
              <div><h2>Upcoming closes</h2><p>Live countdowns for your active timeframes.</p></div>
              <div className="tt-upcoming-actions">
                <button className="tt-outline" type="button" aria-haspopup="dialog" onClick={() => setPanel('history')}>History</button>
                <button className="tt-outline tt-icon-button" type="button" aria-haspopup="dialog"
                  aria-label="Sound settings" title="Sound settings" onClick={openSoundSettings}>
                  <svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor"
                    strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M10 4.5 6 8H3v7h3l4 3.5V4.5Z" />
                    <path d="M15.9 10.1h2.2l.4 1.5.9.5 1.5-.4 1.1 1.9-1.1 1.1v1.1l1.1 1.1-1.1 1.9-1.5-.4-.9.5-.4 1.5h-2.2l-.4-1.5-.9-.5-1.5.4-1.1-1.9 1.1-1.1v-1.1l-1.1-1.1 1.1-1.9 1.5.4.9-.5.4-1.5Z" />
                    <circle cx="17" cy="15.25" r="1.65" />
                  </svg>
                </button>
                <ExpandButton expanded={upcomingExpanded} target="tt-upcoming-content" label="upcoming closes"
                  onClick={() => update('upcomingExpanded', !upcomingExpanded)} />
              </div>
            </div>
            <div id="tt-upcoming-content" hidden={!upcomingExpanded}>
              <div className="tt-table">
                <div className="tt-table-head"><span>TIMEFRAME</span><span>TIME LEFT</span><span>CLOSE TIME</span></div>
                {upcoming.map(({ frame, time }, index) => {
                  const secondsLeft = (time - now) / 1000
                  const progress = Math.max(0, 100 - secondsLeft / (frame.minutes * 60) * 100)
                  return (
                    <div className="tt-table-row" key={frame.id}>
                      <div className="tt-frame-label">
                        <span className={`tt-token${index === 0 ? ' first' : ''}`}>{frame.id}</span>
                        <span className="tt-frame-full">{frame.label}</span>
                      </div>
                      <div>
                        <b className={index === 0 ? 'tt-soon' : undefined}>{duration(secondsLeft)}</b>
                        <div className="tt-mini" aria-hidden="true"><i style={{ width: `${progress}%` }} /></div>
                      </div>
                      <time className="tt-close" dateTime={new Date(time).toISOString()}>{shortClock.format(time)}</time>
                    </div>
                  )
                })}
                {!upcoming.length && <div className="tt-empty">Select a timeframe to start tracking closes.</div>}
              </div>
            </div>
          </section>

        </div>
        <p className="tt-audio-status" role="status">{audioStatus}</p>
        <p className="tt-audio-status" role="status">{notificationsOn && notificationStatus}</p>
      </main>

      {panel && (
        <dialog className={`tt-dialog${panel === 'history' ? ' tt-history-dialog' : ''}`} ref={dialog}
          aria-labelledby="dialog-heading" onClose={() => setPanel(null)}
          onClick={event => { if (event.target === event.currentTarget) dialog.current?.close() }}>
          <div className="tt-dialog-content">
            <div className="tt-card-heading">
              <div>
                <h2 id="dialog-heading">{panelCopy[panel].title}</h2>
                <p>{panelCopy[panel].description}</p>
              </div>
              <button className="tt-outline" onClick={() => dialog.current?.close()}>Close</button>
            </div>
            {panel === 'history' && (
              <div className="tt-history-list" role="region" aria-label="Scheduled closes from the past 24 hours"
                tabIndex={history.length ? 0 : undefined}>
                <CloseHistoryRows history={history} />
              </div>
            )}
            {panel === 'sound' && soundFrames.map(frame => {
              const sound = soundDraft[frame.id] ?? defaultSounds[frame.id]
              return (
                <div className="tt-setting" key={frame.id}>
                  <b>{frame.id} · {frame.label}</b>
                  <div className="tt-setting-actions">
                    <select aria-label={`Sound for ${frame.id}`} value={sound}
                      onChange={event => {
                        const selection = event.target.value as Sound
                        setSoundDraft(previous => ({ ...previous, [frame.id]: selection }))
                      }}>
                      {soundOptions.map(option => <option key={option}>{option}</option>)}
                    </select>
                    <button className="tt-outline tt-preview" aria-label={`Preview sound for ${frame.id}`}
                      disabled={sound === 'None'} onClick={() => void preview(sound)}>▶</button>
                  </div>
                </div>
              )
            })}
            {panel === 'timeframes' && optionalFrames.map(frame => (
              <label className="tt-setting tt-timeframe-option" key={frame.id}>
                <span>
                  <b>{frame.id} · {frame.label}</b>
                  {enabled.includes(frame.id) && timeframeDraft.shownExtraFrames.includes(frame.id) && <small>Watching</small>}
                </span>
                <input type="checkbox" aria-label={`Show ${frame.id}`} checked={timeframeDraft.shownExtraFrames.includes(frame.id)}
                  onChange={event => setDraftFrameVisibility(frame.id, event.target.checked)} />
              </label>
            ))}
            {panel === 'timeframes' && (
              <section className="tt-candle-alignment" aria-labelledby="candle-alignment-heading">
                <h3 id="candle-alignment-heading">Candle alignment</h3>
                <p>Shift H3 and H4 closes from local midnight.</p>
                {(['H3', 'H4'] as const).map(id => (
                  <label className="tt-setting" key={id}>
                    <b>{id} offset</b>
                    <select aria-label={`${id} offset`} value={timeframeDraft.offsets[id]} onChange={event => {
                      const offset = Number(event.target.value)
                      setTimeframeDraft(previous => ({ ...previous, offsets: { ...previous.offsets, [id]: offset } }))
                    }}>
                      {Array.from({ length: id === 'H3' ? 6 : 8 }, (_, step) => step * 30).map(value => (
                        <option key={value} value={value}>
                          {value === 0 ? '00:00 (default)' : `${pad(Math.floor(value / 60))}:${pad(value % 60)}`}
                        </option>
                      ))}
                    </select>
                  </label>
                ))}
              </section>
            )}
            {panel === 'sound' && audioError && <p className="tt-audio-error" role="status">{audioStatus}</p>}
            {panel === 'sound' && (
              <div className="tt-notification-test">
                <button className="tt-outline" type="button" disabled={notificationTest.pending}
                  onClick={() => void testNotification()}>Test notification</button>
                {testSecondsLeft !== null && (
                  <p role="timer">Sending a test notification in {testSecondsLeft} {testSecondsLeft === 1 ? 'second' : 'seconds'}.</p>
                )}
                <p role="status">{notificationTest.message}</p>
              </div>
            )}
            {panel !== 'history' && (
              <>
                <button className="tt-outline tt-settings-reset" type="button"
                  onClick={() => panel === 'sound' ? setSoundDraft({}) : setTimeframeDraft(defaultTimeframeSettings)}>
                  Reset
                </button>
                <button className="tt-done" type="button" onClick={applySettings}>Apply</button>
              </>
            )}
          </div>
        </dialog>
      )}
    </div>
  )
}
