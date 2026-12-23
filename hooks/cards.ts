import type { Bug, Card, Deck, Shell } from '../types'

const MIN = 60_000
const DAY = 24 * 60 * MIN
/** How long a card rests after its nth right answer in a row. */
export const RESTS = [MIN, 3 * MIN, DAY, 3 * DAY, 7 * DAY, 21 * DAY]
/** From this many right answers in a row a card counts as learned and gives its stone. */
export const LEARNED = 2
export const MAX_CARDS = 60
export const MAX_BUGS = 20
export const PAIRS = 4
/** So many removed cards are remembered. */
export const MAX_GONE = 60
export const EMPTY: Deck = { cards: [], bugs: [] }

/** Numbers that look random but follow from the seed, so a round can be drawn again. */
export function dice(seed: number): () => number {
  let s = Math.floor(Math.abs(seed)) % 2147483647 || 1
  return () => {
    s = (s * 48271) % 2147483647
    return s / 2147483647
  }
}

export function shuffle<T>(list: readonly T[], seed: number): T[] {
  const roll = dice(seed)
  const out = [...list]
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(roll() * (i + 1))
    ;[out[i], out[j]] = [out[j] as T, out[i] as T]
  }
  return out
}

type Rested = { id: string; box: number; due: number; isLearned: boolean }

/** A right answer counts nothing yet; a wrong one always does. */
export const isResting = (card: Rested, now: number): boolean => now < card.due && card.box > 0

/** The card after an answer. A right one before its time changes nothing: it proves too little. */
export function answered<T extends Rested>(card: T, isRight: boolean, now: number): T {
  if (!isRight) return { ...card, box: 0, due: now + (RESTS[0] as number) }
  if (isResting(card, now)) return card
  const box = Math.min(card.box + 1, RESTS.length - 1)
  return { ...card, box, due: now + (RESTS[box] as number), isLearned: card.isLearned || box >= LEARNED }
}

export const dueCount = (list: readonly Rested[], now: number): number => list.filter(c => c.due <= now).length

/** Until the first of them counts again; 0 where one does already. */
export const restOf = (list: readonly Rested[], now: number): number => (list.length ? Math.min(...list.map(c => (isResting(c, now) ? c.due - now : 0))) : 0)

/** A span as it follows "in": "3 Minuten", "einem Tag". */
export function inTime(ms: number): string {
  const minutes = Math.max(1, Math.ceil(ms / MIN))
  if (minutes < 60) return minutes === 1 ? 'einer Minute' : `${minutes} Minuten`
  const hours = Math.ceil(minutes / 60)
  if (hours < 24) return hours === 1 ? 'einer Stunde' : `${hours} Stunden`
  const days = Math.round(hours / 24)
  return days === 1 ? 'einem Tag' : `${days} Tagen`
}

/** The one that waits longest, never the same twice in a row where there is another. */
export function nextOf<T extends Rested>(list: readonly T[], now: number, last = ''): T | undefined {
  const rest = list.length > 1 ? list.filter(c => c.id !== last) : list
  return [...rest].sort((a, b) => Math.max(a.due, now) - Math.max(b.due, now) || a.box - b.box || a.due - b.due)[0]
}

/** Two shells for each of a few cards, mixed. */
export function shellsOf(cards: readonly Card[], seed: number): Shell[] {
  const chosen = shuffle(cards, seed).slice(0, PAIRS)
  return shuffle(chosen.flatMap(c => [{ id: c.id, text: c.term }, { id: c.id, text: c.short }]), seed + 7)
}

const HIDDEN = /[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u00ad\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufeff]/g
const clean = (v: unknown, max: number): string => {
  const t = typeof v === 'string' ? v.replace(/\s+/g, ' ').replace(HIDDEN, '').replaceAll('ß', 'ss').trim() : ''
  return t.length > max ? `${t.slice(0, max - 1).trimEnd()}…` : t
}
const codeLine = (v: unknown): string => (typeof v === 'string' ? v.replace(/\t/g, '  ').replace(HIDDEN, '').replace(/[\r\n]+/g, ' ').trimEnd().slice(0, 160) : '')
const bare = (s: string) => s.toLowerCase().replace(/\s+/g, ' ').trim()
const record = (v: unknown): Record<string, unknown> => (typeof v === 'object' && v !== null ? (v as Record<string, unknown>) : {})
const listOf = (v: unknown): unknown[] => (Array.isArray(v) ? v : [])

function cardOf(v: unknown, id: string): Card | undefined {
  const c = record(v)
  const card = { id, term: clean(c.term, 40), short: clean(c.short, 60), question: clean(c.question, 200), right: clean(c.right, 140), wrong: listOf(c.wrong).map(w => clean(w, 140)).filter(Boolean).slice(0, 2), why: clean(c.why, 320), box: 0, due: 0, isLearned: false }
  const isWhole = card.term && card.short && card.question && card.right && card.why && card.wrong.length === 2
  // Three answers that differ, or the quiz has no right one.
  return isWhole && new Set([card.right, ...card.wrong].map(bare)).size === 3 && bare(card.term) !== bare(card.short) ? card : undefined
}

function bugOf(v: unknown, id: string): Bug | undefined {
  const b = record(v)
  const lines = listOf(b.lines).map(codeLine)
  const at = typeof b.line === 'number' ? b.line - 1 : -1
  const bug = { id, task: clean(b.task, 160), lines, at, fix: codeLine(b.fix), why: clean(b.why, 320), box: 0, due: 0, isLearned: false }
  const wrong = lines[at]
  return bug.task && bug.why && bug.fix && lines.length >= 3 && lines.length <= 10 && wrong?.trim() && bare(wrong) !== bare(bug.fix) ? bug : undefined
}

/** The usable cards of a reply; whatever is not whole is left out. */
export function deckIn(reply: string, stamp: number): Deck {
  const json = /\{[\s\S]*\}/.exec(reply)?.[0]
  if (!json) return EMPTY
  try {
    const said = record(JSON.parse(json))
    return {
      cards: listOf(said.cards).slice(0, 12).flatMap((c, i) => cardOf(c, `k${stamp.toString(36)}${i}`) ?? []),
      bugs: listOf(said.bugs).slice(0, 6).flatMap((b, i) => bugOf(b, `f${stamp.toString(36)}${i}`) ?? []),
    }
  } catch {
    return EMPTY
  }
}

/** Room for the new ones: what is learned best goes first. */
function trim<T extends Rested>(list: readonly T[], max: number): T[] {
  if (list.length <= max) return [...list]
  const gone = new Set([...list].sort((a, b) => b.box - a.box || a.due - b.due).slice(0, list.length - max).map(c => c.id))
  return list.filter(c => !gone.has(c.id))
}

/** Both decks in one; a term or a snippet that is there already stays as it is. */
function both(deck: Deck, fresh: Deck): Deck {
  const terms = new Set(deck.cards.map(c => bare(c.term)))
  const codes = new Set(deck.bugs.map(b => bare(b.lines.join('\n'))))
  const cards = fresh.cards.filter(c => !terms.has(bare(c.term)) && terms.add(bare(c.term)))
  const bugs = fresh.bugs.filter(b => !codes.has(bare(b.lines.join('\n'))))
  return { cards: [...deck.cards, ...cards], bugs: [...deck.bugs, ...bugs] }
}

/** The deck with new cards. */
export function merge(deck: Deck, fresh: Deck): Deck {
  const all = both(deck, fresh)
  return { cards: trim(all.cards, MAX_CARDS), bugs: trim(all.bugs, MAX_BUGS) }
}

/** The ones that got furthest, in their order: a move of old decks must not cost what was learned. */
function furthest<T extends Rested>(list: readonly T[], max: number): T[] {
  const kept = new Set([...list].sort((a, b) => b.box - a.box).slice(0, max).map(c => c.id))
  return list.filter(c => kept.has(c.id))
}

/** Two decks of one project as one: of a card in both, the progress that got further stays. */
export function join(deck: Deck, other: Deck): Deck {
  const further = <T extends Rested>(list: readonly T[], others: readonly T[], nameOf: (c: T) => string) => list.map(c => {
    const twin = others.find(o => nameOf(o) === nameOf(c))
    return twin && twin.box > c.box ? { ...c, box: twin.box, due: twin.due, isLearned: c.isLearned || twin.isLearned } : c
  })
  const all = both({ cards: further(deck.cards, other.cards, markOf), bugs: further(deck.bugs, other.bugs, markOf) }, other)
  return { cards: furthest(all.cards, MAX_CARDS), bugs: furthest(all.bugs, MAX_BUGS) }
}

/** How a removed card is remembered: its term, or the start of its code. */
export const markOf = (item: Card | Bug): string => ('term' in item ? bare(item.term) : bare(item.lines.join(' ')).slice(0, 120))
export const goneFrom = (v: unknown): string[] => listOf(v).filter((m): m is string => typeof m === 'string')
export const without = (deck: Deck, gone: readonly string[]): Deck => ({ cards: deck.cards.filter(c => !gone.includes(markOf(c))), bugs: deck.bugs.filter(b => !gone.includes(markOf(b))) })

/** What the store holds, checked: an older or broken entry counts as empty. */
export function deckFrom(v: unknown): Deck {
  const d = record(v)
  const isRested = (c: Record<string, unknown>) => typeof c.id === 'string' && typeof c.box === 'number' && typeof c.due === 'number'
  return {
    cards: listOf(d.cards).filter(v => { const c = record(v); return isRested(c) && typeof c.term === 'string' && typeof c.short === 'string' && typeof c.question === 'string' && typeof c.right === 'string' && typeof c.why === 'string' && listOf(c.wrong).length === 2 }) as Card[],
    bugs: listOf(d.bugs).filter(v => { const b = record(v); return isRested(b) && Array.isArray(b.lines) && typeof b.at === 'number' && typeof b.fix === 'string' && typeof b.task === 'string' && typeof b.why === 'string' }) as Bug[],
  }
}
