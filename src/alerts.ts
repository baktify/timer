import { soundFiles } from './sound-library'
import type { PlayableSound, Sound } from './sound-library'

let context: AudioContext | undefined
const buffers = new Map<PlayableSound, Promise<AudioBuffer>>()
let previewSource: AudioBufferSourceNode | undefined
let previewRequest = 0

function loadSound(name: PlayableSound, audio: AudioContext) {
  const stored = buffers.get(name)
  if (stored) return stored

  const pending = fetch(`${import.meta.env.BASE_URL}sounds/${soundFiles[name]}`)
    .then(response => {
      if (!response.ok) throw new Error('Unable to load alert sound')
      return response.arrayBuffer()
    })
    .then(bytes => audio.decodeAudioData(bytes))
    .catch(error => {
      buffers.delete(name)
      throw error
    })
  buffers.set(name, pending)
  return pending
}

export async function unlockAudio() {
  try {
    context ??= new AudioContext()
    if (context.state !== 'running') await context.resume()
    return context.state === 'running'
  } catch {
    return false
  }
}

function startSound(audio: AudioContext, clip: AudioBuffer) {
  const source = audio.createBufferSource()
  source.buffer = clip
  source.connect(audio.destination)
  source.start()
  return source
}

export async function playSound(sound: Sound) {
  if (sound === 'None') return true
  const audio = context
  if (audio?.state !== 'running') return false

  try {
    startSound(audio, await loadSound(sound, audio))
    return true
  } catch {
    return false
  }
}

export async function playSoundPreview(sound: Sound) {
  if (sound === 'None') return
  const request = ++previewRequest
  previewSource?.stop()
  previewSource = undefined

  const ready = await unlockAudio()
  if (request !== previewRequest) return
  const audio = context
  if (!ready || !audio) return { ready: false, played: false }

  try {
    const clip = await loadSound(sound, audio)
    if (request !== previewRequest) return

    const source = startSound(audio, clip)
    previewSource = source
    source.addEventListener('ended', () => {
      if (previewSource === source) previewSource = undefined
    }, { once: true })
    return { ready: true, played: true }
  } catch {
    if (request === previewRequest) return { ready: true, played: false }
  }
}
