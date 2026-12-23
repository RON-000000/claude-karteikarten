// The castle as it stands when done; every # is one stone, laid from the ground up and from the gate outwards.
const PLAN = [
  '#.#.#.......#.#.#',
  '#####.......#####',
  '#####..#.#..#####',
  '#.###.#####.###.#',
  '#################',
  '######.....######',
  '######.....######',
  '######.....######',
]
const WIDE = 17
const ORDER = PLAN.flatMap((row, y) => [...row].flatMap((c, x) => (c === '#' ? [{ x, y }] : []))).sort((a, b) => b.y - a.y || Math.abs(a.x - 8) - Math.abs(b.x - 8) || a.x - b.x)
export const WHOLE = ORDER.length

/** Which castle is being built and how many of its stones lie. A full one stands until the next stone comes. */
export function castleOf(stones: number): { number: number; laid: number } {
  if (stones <= 0) return { number: 1, laid: 0 }
  const number = Math.floor((stones - 1) / WHOLE) + 1
  return { number, laid: stones - (number - 1) * WHOLE }
}

const SAND = ['#e6c583', '#dcb870', '#d3ac62']

export function castleArt(stones: number): string {
  const { laid } = castleOf(stones)
  const isWhole = laid === WHOLE
  const blocks = ORDER.map(({ x, y }, i) => (i < laid
    ? `<rect x="${x * 10 + 10}" y="${y * 10 + 20}" width="10" height="10" fill="${SAND[(x * 2 + y) % 3]}"/><rect x="${x * 10 + 10}" y="${y * 10 + 28}" width="10" height="2" fill="#a97f3d"/>`
    : `<rect x="${x * 10 + 11.5}" y="${y * 10 + 21.5}" width="7" height="7" fill="none" stroke="#9a8a6a" stroke-opacity=".45"/>`)).join('')
  const flag = (x: number, ink: string) => `<rect x="${x}" y="4" width="2" height="16" fill="#7a5233"/><rect x="${x + 2}" y="4" width="12" height="8" fill="${ink}"/>`
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 190 112" shape-rendering="crispEdges">${isWhole ? flag(34, '#cf3f35') + flag(154, '#5a9fd0') : ''}${blocks}<rect x="0" y="100" width="190" height="6" fill="#dcb870"/><rect x="0" y="106" width="190" height="6" fill="#5a9fd0"/></svg>`
}

/** The same castle in characters, for the terminal. */
export function castleRows(stones: number): string[] {
  const { laid } = castleOf(stones)
  const stands = new Set(ORDER.slice(0, laid).map(({ x, y }) => y * WIDE + x))
  return PLAN.map((row, y) => [...row].map((c, x) => (c === '#' ? (stands.has(y * WIDE + x) ? '█' : '░') : ' ')).join(''))
}
