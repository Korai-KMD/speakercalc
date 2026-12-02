import { Headphones, Play, Square, Wand2 } from 'lucide-react'
import { useEffect, useId, useRef, useState } from 'react'
import { dbToAmplitude } from '../acoustics/acoustics'
import {
  DEMO_MAX_DELAY_MS,
  DEMO_MAX_LEVEL_DB,
  DEMO_MIN_LEVEL_DB,
  type DemoSettings,
  type RoomSuggestion,
} from '../model/listeningTest'

interface Props {
  suggestion: RoomSuggestion | null
}

/** Overall volume, kept low: this is for headphones. */
const MASTER_GAIN = 0.35
/** Time for slider changes to glide in, in seconds, so they don't click. */
const GLIDE_S = 0.02

interface AudioGraph {
  ctx: AudioContext
  source: AudioBufferSourceNode
  delay: DelayNode
  delayGain: GainNode
}

/**
 * One short clap, then silence, repeated. A sharp sound like this makes the
 * precedence effect and the echo easy to hear.
 */
function makeClapBuffer(ctx: AudioContext): AudioBuffer {
  const seconds = 0.6
  const buffer = ctx.createBuffer(1, Math.round(ctx.sampleRate * seconds), ctx.sampleRate)
  const data = buffer.getChannelData(0)
  const clapSamples = Math.round(ctx.sampleRate * 0.03)
  for (let i = 0; i < clapSamples; i++) {
    const decay = Math.exp(-i / (ctx.sampleRate * 0.006))
    data[i] = (Math.random() * 2 - 1) * decay
  }
  return buffer
}

/**
 * Same sound twice: the main speaker in the left ear, the delay speaker in
 * the right ear, held back by the delay and set louder or quieter.
 */
function startAudio(settings: DemoSettings): AudioGraph {
  const ctx = new AudioContext()
  const source = ctx.createBufferSource()
  source.buffer = makeClapBuffer(ctx)
  source.loop = true

  const master = ctx.createGain()
  master.gain.value = MASTER_GAIN
  master.connect(ctx.destination)

  const left = ctx.createStereoPanner()
  left.pan.value = -1
  left.connect(master)
  source.connect(left)

  const delay = ctx.createDelay(DEMO_MAX_DELAY_MS / 1000 + 0.05)
  delay.delayTime.value = settings.delayMs / 1000
  const delayGain = ctx.createGain()
  delayGain.gain.value = dbToAmplitude(settings.levelDiffDb)
  const right = ctx.createStereoPanner()
  right.pan.value = 1
  source.connect(delay)
  delay.connect(delayGain)
  delayGain.connect(right)
  right.connect(master)

  source.start()
  return { ctx, source, delay, delayGain }
}

/** "Hear it": sweep the delay and level and listen for the precedence effect. */
export function ListeningTest({ suggestion }: Props) {
  const [settings, setSettings] = useState<DemoSettings>({ delayMs: 0, levelDiffDb: 0 })
  const [playing, setPlaying] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const graph = useRef<AudioGraph | null>(null)
  const delayId = useId()
  const levelId = useId()

  function stop() {
    graph.current?.source.stop()
    void graph.current?.ctx.close()
    graph.current = null
    setPlaying(false)
  }

  function play() {
    try {
      graph.current = startAudio(settings)
      setPlaying(true)
      setError(null)
    } catch {
      setError('This browser could not play audio. Try a current Chrome, Edge, Firefox or Safari.')
    }
  }

  // Follow the sliders while playing.
  useEffect(() => {
    const g = graph.current
    if (!g) return
    const now = g.ctx.currentTime
    g.delay.delayTime.setTargetAtTime(settings.delayMs / 1000, now, GLIDE_S)
    g.delayGain.gain.setTargetAtTime(dbToAmplitude(settings.levelDiffDb), now, GLIDE_S)
  }, [settings])

  // Stop the sound if the panel goes away.
  useEffect(() => stop, [])

  return (
    <section className="panel listening-test">
      <h2>
        <Headphones size={18} aria-hidden="true" /> Listening test
      </h2>
      <p className="hint">
        Put on headphones. The same clap plays twice: the <strong>main speaker in your left ear</strong>{' '}
        and the <strong>delay speaker in your right ear</strong>. Start at 0 ms, then slowly drag
        the delay up. Where does the sound seem to come from? When does it turn into two sounds?
      </p>

      <div className="demo-controls">
        {playing ? (
          <button type="button" className="button" onClick={stop}>
            <Square size={16} aria-hidden="true" /> Stop
          </button>
        ) : (
          <button type="button" className="button primary" onClick={play}>
            <Play size={16} aria-hidden="true" /> Play
          </button>
        )}
        <button
          type="button"
          className="button"
          disabled={!suggestion}
          onClick={() => suggestion && setSettings(suggestion)}
          title={suggestion ? undefined : 'Needs a listener, a main speaker and a delay speaker'}
        >
          <Wand2 size={16} aria-hidden="true" /> Use my room
        </button>
      </div>
      {suggestion && <p className="hint">“Use my room” plays {suggestion.description}.</p>}
      {error && (
        <p className="result-problem" role="alert">
          {error}
        </p>
      )}

      <div className="slider">
        <label htmlFor={delayId}>
          Delay on the right ear: <strong>{settings.delayMs.toFixed(1)} ms</strong>
        </label>
        <input
          id={delayId}
          type="range"
          min={0}
          max={DEMO_MAX_DELAY_MS}
          step={0.5}
          value={settings.delayMs}
          onChange={(e) => setSettings({ ...settings, delayMs: Number(e.target.value) })}
        />
      </div>
      <div className="slider">
        <label htmlFor={levelId}>
          Right ear compared with left:{' '}
          <strong>
            {settings.levelDiffDb > 0 ? '+' : ''}
            {settings.levelDiffDb.toFixed(1)} dB
          </strong>
        </label>
        <input
          id={levelId}
          type="range"
          min={DEMO_MIN_LEVEL_DB}
          max={DEMO_MAX_LEVEL_DB}
          step={0.5}
          value={settings.levelDiffDb}
          onChange={(e) => setSettings({ ...settings, levelDiffDb: Number(e.target.value) })}
        />
      </div>

      <details>
        <summary>What should I hear? (try it first)</summary>
        <ul>
          <li>
            <strong>0 ms, 0 dB:</strong> one clap in the middle of your head.
          </li>
          <li>
            <strong>About 1 to 30 ms:</strong> still one clap, but it jumps to your{' '}
            <strong>left</strong>, the speaker that arrives first. This is the precedence (Haas)
            effect. It holds even if you make the right ear up to about 10 dB louder.
          </li>
          <li>
            <strong>Above about 30 to 40 ms:</strong> it falls apart into two claps, an echo.
          </li>
        </ul>
        <p>
          That is why a delay speaker is set slightly <em>after</em> the stage sound (the 10 to 20
          ms offset): the audience hears it as coming from the stage, while most of the level comes
          from the speaker beside them. People differ, so your numbers may be a little different.
        </p>
      </details>
    </section>
  )
}
