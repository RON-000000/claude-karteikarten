import type { ClientModule } from 'claude-code'

import { begin, halt, HIGH, hop, paint, runsOf, scoreOf, step } from './run'
import type { Run } from './run'

export type RunnerProps = { isPaused: boolean; best: number; shell: string; shade: string; seed: number; isTerminal: boolean }
type Game = { run: Run; props: RunnerProps; stop?: (() => void) | undefined; deaf?: (() => void) | undefined; isFocused: boolean; told: number }

const TICK_MS = 60
const games = new WeakMap<object, Game>()
const LINES: Record<Run['phase'], string> = {
  bereit: 'Klick oder Leertaste: los und springen', laeuft: '', halt: 'Angehalten. Klick oder Leertaste: weiter', vorbei: 'Gestolpert. Klick oder Leertaste: nochmals',
}

const Runner: ClientModule<RunnerProps, number> = (props, surface) => {
  const { Box, Text } = surface.elements
  // No size before the first layout.
  const wide = Math.max(24, Math.min(72, surface.columns || 40))
  const game: Game = games.get(surface) ?? { run: begin(wide, props.seed), props, isFocused: true, told: 0 }
  const isFirst = !games.has(surface)
  games.set(surface, game)
  game.props = props
  game.isFocused = surface.isWindowFocused
  if (game.run.wide !== wide) game.run = { ...game.run, wide }

  const redraw = () => surface.setState(((surface.state ?? 0) + 1) % 1_000_000)
  const rest = () => {
    game.stop?.()
    game.stop = undefined
  }
  const tick = () => {
    // With nobody looking the run stops where it is.
    if (!game.isFocused || game.props.isPaused) game.run = halt(game.run)
    else game.run = step(game.run)
    const isOver = game.run.phase !== 'laeuft'
    if (isOver) rest()
    // Told while it runs: the pane may stop or leave without another tick. Only the end is stored.
    const score = scoreOf(game.run)
    if (score > game.props.best && (isOver || score > game.told)) {
      game.told = Math.max(game.told, score)
      surface.post({ score, isOver })
    }
    redraw()
  }
  const press = () => {
    if (game.props.isPaused) return
    game.run = hop(game.run)
    if (game.run.phase === 'laeuft' && !game.stop) game.stop = surface.every(TICK_MS, tick)
    redraw()
  }
  if (isFirst) surface.onPointer(e => { if (e.type === 'down' && (e.button ?? 'left') === 'left') press() })

  if (props.isPaused) {
    rest()
    game.run = halt(game.run)
    // Without a listener the board is no stop for the keys, so they go back to the prompt.
    game.deaf?.()
    game.deaf = undefined
  } else if (!game.deaf) {
    game.deaf = surface.onKey(e => { if (e.key === ' ' || e.key === 'space' || e.key === 'up' || e.key === 'return') press() })
  }

  const grid = paint(game.run, props.shell, props.shade)
  const score = scoreOf(game.run)
  const line = props.isPaused ? 'Angehalten' : LINES[game.run.phase]
  return (
    <Box flexDirection="column" width={wide} height={HIGH / 2 + 1}>
      <Text wrap="truncate-end">{`${score} Punkte · Rekord ${Math.max(props.best, score)}${line ? ` · ${line}` : ''}`}</Text>
      {props.isTerminal ? (
        Array.from({ length: HIGH / 2 }, (_, y) => {
          const cells = (grid[y * 2] as string[]).map((up, x) => ({ up, down: (grid[y * 2 + 1] as string[])[x] as string }))
          return (
            <Box key={`z${y}`} flexDirection="row" height={1}>
              {runsOf(cells, (a, b) => a.up === b.up && a.down === b.down).map(({ at, wide: n, value: { up, down } }) => {
                if (!up && !down) return <Text key={`${at}`}>{' '.repeat(n)}</Text>
                if (!up) return <Text key={`${at}`} color={down as `#${string}`}>{'▄'.repeat(n)}</Text>
                return <Text key={`${at}`} color={up as `#${string}`} {...(down ? { backgroundColor: down as `#${string}` } : {})}>{'▀'.repeat(n)}</Text>
              })}
            </Box>
          )
        })
      ) : (
        <Box position="relative" width={wide} height={HIGH / 2}>
          {grid.flatMap((row, y) => runsOf(row).filter(p => p.value).map(p => (
            <Box key={`${y}:${p.at}`} position="absolute" left={p.at} top={y / 2} width={p.wide} height={0.5} backgroundColor={p.value as `#${string}`} />
          )))}
        </Box>
      )}
    </Box>
  )
}

export default Runner
