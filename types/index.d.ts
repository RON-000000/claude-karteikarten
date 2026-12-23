/** One thing to learn. `box` counts right answers in a row, `due` is when the card wants to be seen again. */
export type Card = { id: string; term: string; short: string; question: string; right: string; wrong: string[]; why: string; box: number; due: number; isLearned: boolean }
/** A few lines of code; the one at `at` is wrong and `fix` is what belongs there. */
export type Bug = { id: string; task: string; lines: string[]; at: number; fix: string; why: string; box: number; due: number; isLearned: boolean }
export type Deck = { cards: Card[]; bugs: Bug[] }
export type View = 'start' | 'karten' | 'quiz' | 'fehler' | 'paare' | 'lauf' | 'burg'
export type Shell = { id: string; text: string }
export type Round =
  | { kind: 'karten'; id: string; isTurned: boolean }
  | { kind: 'quiz'; id: string; answers: string[]; picked: number }
  | { kind: 'fehler'; id: string; picked: number[] }
  | { kind: 'paare'; shells: Shell[]; open: number[]; found: string[]; tries: number }
export type Desk = {
  root: string
  view: View
  deck: Deck
  round: Round | null
  /** Set the moment Claude is done or needs the person; only a press lifts it. */
  pause: '' | 'fertig' | 'wartet'
  stones: number
  best: number
  /** The stone just earned, to say so once. */
  isNewStone: boolean
  isMaking: boolean
  note: string
}

declare module 'claude-code' {
  interface PluginState {
    karteikarten: { desk: Shaped<Desk>; isOpen: boolean; hint: boolean; hushed: boolean; favorite: string }
  }
}
