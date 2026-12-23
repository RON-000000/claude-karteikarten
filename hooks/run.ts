import { dice } from './cards'

/** The beach in pixels: one column wide, half a row high. */
export const HIGH = 20
const GROUND = 18
const CRAB_X = 3
const JUMP = -2.2
const FALL = 0.28
/** How long a jump lasts, in ticks. */
const AIR = Math.ceil((-2 * JUMP) / FALL)

export type Block = { x: number; wide: number; high: number; kind: 'stein' | 'welle' }
export type Run = { phase: 'bereit' | 'laeuft' | 'halt' | 'vorbei'; wide: number; y: number; vy: number; tick: number; far: number; gap: number; seed: number; blocks: Block[] }

export const begin = (wide: number, seed: number): Run => ({ phase: 'bereit', wide, y: 0, vy: 0, tick: 0, far: 0, gap: 26, seed: Math.floor(Math.abs(seed)) % 2147483646 + 1, blocks: [] })
export const scoreOf = (run: Run): number => Math.floor(run.far / 10)
export const speedOf = (run: Run): number => Math.min(2.4, 1.1 + run.far / 2500)

/** What a click or the space bar does: start, go on, or jump from the ground. */
export function hop(run: Run): Run {
  if (run.phase === 'vorbei') return { ...begin(run.wide, run.seed), phase: 'laeuft' }
  if (run.phase !== 'laeuft') return { ...run, phase: 'laeuft' }
  return run.y === 0 && run.vy === 0 ? { ...run, vy: JUMP } : run
}

export const halt = (run: Run): Run => (run.phase === 'laeuft' ? { ...run, phase: 'halt' } : run)

/** One moment further. Hits are judged a little kindly: arms and corners do not count. */
export function step(run: Run): Run {
  if (run.phase !== 'laeuft') return run
  const speed = speedOf(run)
  let vy = run.vy
  let y = run.y
  if (vy !== 0 || y > 0) {
    y -= vy
    vy += FALL
    if (y <= 0) { y = 0; vy = 0 }
  }
  let blocks = run.blocks.map(b => ({ ...b, x: b.x - speed })).filter(b => b.x + b.wide > 0)
  let gap = run.gap - speed
  let seed = run.seed
  if (gap <= 0) {
    const roll = dice(seed)
    const isWave = roll() < 0.4
    const wide = isWave ? 5 : 2 + Math.floor(roll() * 3)
    blocks = [...blocks, { x: run.wide, wide, high: isWave ? 2 : 2 + Math.floor(roll() * 3), kind: isWave ? 'welle' : 'stein' }]
    gap = wide + AIR * speed + 8 + roll() * 26
    seed = Math.floor(roll() * 2147483646) + 1
  }
  const isHit = blocks.some(b => b.x < CRAB_X + 9 && b.x + b.wide > CRAB_X + 3 && y < b.high - 0.5)
  return { ...run, phase: isHit ? 'vorbei' : 'laeuft', y, vy, tick: run.tick + 1, far: run.far + speed, gap, seed, blocks }
}

const BODY = ['..BBBBBBBB..', '..BEBBBBEB..', 'BBBEBBBBEBBB', 'BBBBBBBBBBBB', '..BBBBBBBB..', '..SSSSSSSS..']
const LEGS = [['..B.B..B.B..', '..B.B..B.B..'], ['..B.B..B.B..', '.B...B..B...']]

/** The picture as rows of colors, '' where nothing is. */
export function paint(run: Run, shell: string, shade: string): string[][] {
  const grid = Array.from({ length: HIGH }, () => Array.from({ length: run.wide }, () => ''))
  const dot = (x: number, y: number, ink: string) => {
    const row = grid[y]
    if (row && x >= 0 && x < run.wide) row[x] = ink
  }
  for (let x = 0; x < run.wide; x++) {
    dot(x, GROUND, '#dcb870')
    dot(x, GROUND + 1, (x + Math.floor(run.far)) % 9 < 2 ? '#b98f4a' : '#d3ac62')
  }
  for (const b of run.blocks) {
    const left = Math.round(b.x)
    for (let dy = 0; dy < b.high; dy++) {
      for (let dx = 0; dx < b.wide; dx++) {
        const isTop = dy === b.high - 1
        if (b.kind === 'stein') { if (!(isTop && b.wide > 2 && dx === 0)) dot(left + dx, GROUND - 1 - dy, isTop ? '#9aa0aa' : '#767b85') }
        else if (!isTop || (dx + (run.tick >> 2)) % 3 !== 0) dot(left + dx, GROUND - 1 - dy, isTop ? '#9fd0ea' : '#5a9fd0')
      }
    }
  }
  const legs = LEGS[run.phase === 'laeuft' && run.y === 0 && run.tick % 6 > 2 ? 1 : 0] as string[]
  const top = GROUND - 8 - Math.round(run.y)
  ;[...BODY, ...legs].forEach((row, dy) => [...row].forEach((c, dx) => { if (c !== '.') dot(CRAB_X + dx, top + dy, c === 'E' ? '#17120f' : c === 'S' ? shade : shell) }))
  return grid
}

/** Neighbors of one color as one piece, so a picture stays small. */
export function runsOf<T>(row: readonly T[], isSame: (a: T, b: T) => boolean = (a, b) => a === b): { at: number; wide: number; value: T }[] {
  const out: { at: number; wide: number; value: T }[] = []
  row.forEach((value, at) => {
    const last = out[out.length - 1]
    if (last && isSame(last.value, value)) last.wide += 1
    else out.push({ at, wide: 1, value })
  })
  return out
}
