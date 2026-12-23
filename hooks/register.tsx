import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { Bug, Card, Deck, Desk, Round, View } from '../types'
import { answered, deckFrom, dueCount, EMPTY, goneFrom, inTime, isResting, join, markOf, MAX_GONE, merge, nextOf, PAIRS, restOf, shellsOf, shuffle, without } from './cards'
import { castleArt, castleOf, castleRows, WHOLE } from './castle'
import { figure, shellOf } from './figure'
import type { Outfit, Pose } from './figure'
import { makeCards } from './make'
import { madeWay } from './order'
import { isWorktree, projectRoot } from './project'
import { HIGH } from './run'
import { favoriteOf, readFavorite } from './shared'

const PANE = 'karteikarten'
const CLEAN: Desk = { root: '', view: 'start', deck: EMPTY, round: null, pause: '', stones: 0, best: 0, isNewStone: false, isMaking: false, note: '', isExtra: false, gone: null }
const desk = atom({ plugin: 'karteikarten', key: 'desk' } as const, CLEAN, { shape: 'desk-1' })
const isOpen = atom({ plugin: 'karteikarten', key: 'isOpen' } as const, false)
const hint = atom({ plugin: 'karteikarten', key: 'hint' } as const, false)
const hushed = atom({ plugin: 'karteikarten', key: 'hushed' } as const, false)
const shared = atom({ plugin: 'karteikarten', key: 'favorite' } as const, '')

/** Who teaches where nobody has a favorite. */
const TEACHER: Outfit = { tone: 'ton', hat: 'strohhut', face: 'keins', sky: 'keiner' }
/** How long Claude works before the row offers itself: short turns stay undisturbed. */
const HINT_MS = 30_000
const STONES = 'steine'
const BEST = 'rekord'
const GOES: Desk['pause'] = ''
const START: View = 'start'
const TITLES: Record<View, string> = { start: 'Karteikarten', karten: 'Karten', quiz: 'Quizkrabbe', fehler: 'Fehlerfischer', paare: 'Muschelpaare', lauf: 'Krabbenlauf', burg: 'Sandburg' }

let waiting: (() => void) | undefined
let isMaking = false
let isTurnRunning = false
/** The best score the run has told of; it goes to the store when the run stops. */
let reached = 0

const DECKS = 'karten:'
const deckKey = (root: string) => `${DECKS}${root}`
const goneKey = (root: string) => `weg:${root}`
const numberOf = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.floor(v) : 0)

/** Changes one value of the store so that a second session's change is not lost. */
async function change<T>($: EngineInterface, key: string, from: (v: unknown) => T, edit: (v: T) => T): Promise<T> {
  for (let i = 0; i < 5; i++) {
    const held = await $.store.get(key, { isVersioned: true })
    const next = edit(from(held.value))
    if ((await $.store.set(key, next, { ifVersion: held.version })).isSet) return next
  }
  throw new Error('Der Speicher ist gerade belegt.')
}

/** Decks that older versions kept per worktree join the project's, those of deleted worktrees too. */
async function gather($: EngineInterface, root: string): Promise<void> {
  for (const key of await $.store.keys()) {
    const from = key.startsWith(DECKS) ? key.slice(DECKS.length) : ''
    if (!isWorktree(from) || projectRoot(from) !== root) continue
    const held = await $.store.get(key, { isVersioned: true })
    const gone = goneFrom(await $.store.get(goneKey(root)))
    // Written first, deleted after: an interruption in between loses nothing.
    await change($, deckKey(root), deckFrom, d => join(d, without(deckFrom(held.value), gone)))
    await $.store.delete(key, { ifVersion: held.version })
  }
}

async function load($: EngineInterface): Promise<void> {
  const root = projectRoot(await $.session.root())
  await gather($, root).catch(() => undefined)
  const [deck, stones, best] = await Promise.all([$.store.get(deckKey(root)), $.store.get(STONES), $.store.get(BEST)])
  await update($, desk, d => ({ ...d, root, deck: deckFrom(deck), stones: numberOf(stones), best: numberOf(best) }))
}

function newRound(deck: Deck, view: View, now: number, last = ''): Round | null {
  if (view === 'karten' || view === 'quiz') {
    const card = nextOf(deck.cards, now, last)
    if (!card) return null
    return view === 'karten' ? { kind: 'karten', id: card.id, isTurned: false } : { kind: 'quiz', id: card.id, answers: shuffle([card.right, ...card.wrong], now), picked: -1 }
  }
  if (view === 'fehler') {
    const bug = nextOf(deck.bugs, now, last)
    return bug ? { kind: 'fehler', id: bug.id, picked: [] } : null
  }
  if (view === 'paare' && deck.cards.length >= PAIRS) return { kind: 'paare', shells: shellsOf(deck.cards, now), open: [], found: [], tries: 0 }
  return null
}

const listIn = (deck: Deck, view: View): readonly (Card | Bug)[] => (view === 'fehler' ? deck.bugs : view === 'karten' || view === 'quiz' ? deck.cards : [])

/** Goes to a view. `last` is the card just answered: if all rest after it, the view says so, unless practice is to go on. */
async function show($: EngineInterface, view: View, last = '', isExtra?: boolean): Promise<void> {
  const now = await $.clock.now()
  await keepRecord($)
  await update($, desk, d => {
    const rests = restOf(listIn(d.deck, view), now) > 0
    const goesOn = rests && (isExtra ?? (view === d.view && d.isExtra === true))
    const round: Round | null = rests && last && !goesOn ? { kind: 'ruhe', last } : newRound(d.deck, view, now, last)
    return { ...d, view, round, pause: GOES, isNewStone: false, note: '', isExtra: goesOn, gone: null }
  })
}

async function keepRecord($: EngineInterface): Promise<void> {
  const score = reached
  if (score <= (await read($, desk)).best) return
  const best = await change($, BEST, numberOf, n => Math.max(n, score)).catch(() => score)
  await update($, desk, d => ({ ...d, best }))
}

async function openPane($: EngineInterface): Promise<boolean> {
  await load($)
  await update($, desk, d => ({ ...d, note: '', gone: null }))
  const placed = await $.ui.open({ id: PANE, title: 'Karteikarten' }).catch(() => undefined)
  if (!placed?.isPlaced) return false
  await update($, isOpen, () => true)
  await update($, hint, () => false)
  return true
}

/** Keeps an answer for good. The stone comes only with the press that made the card learned. */
async function grade($: EngineInterface, id: string, isRight: boolean): Promise<void> {
  const { root } = await read($, desk)
  const now = await $.clock.now()
  let isNew = false
  const mark = <T extends Card | Bug>(list: readonly T[]) => list.map(c => {
    if (c.id !== id) return c
    const next = answered(c, isRight, now)
    isNew = next.isLearned && !c.isLearned
    return next
  })
  const deck = await change($, deckKey(root), deckFrom, d => {
    isNew = false
    const cards = mark(d.cards)
    const isCard = isNew
    const bugs = mark(d.bugs)
    isNew = isNew || isCard
    return { cards, bugs }
  })
  const stones = isNew ? await change($, STONES, numberOf, n => n + 1) : undefined
  await update($, desk, d => ({ ...d, deck, isNewStone: isNew, ...(stones === undefined ? {} : { stones }) }))
}

const said = (error: unknown) => `Das liess sich nicht speichern. ${error instanceof Error ? error.message.slice(0, 120) : ''}`.trim()
async function keep($: EngineInterface, id: string, isRight: boolean): Promise<void> {
  await grade($, id, isRight).catch(error => update($, desk, d => ({ ...d, note: said(error) })))
}

/** Takes a card out for good. The next one comes, with a way back. */
async function remove($: EngineInterface, item: Card | Bug): Promise<void> {
  const { root, view } = await read($, desk)
  let at = 0
  try {
    const deck = await change($, deckKey(root), deckFrom, d => {
      at = Math.max(0, listIn(d, view).findIndex(c => c.id === item.id))
      return { cards: d.cards.filter(c => c.id !== item.id), bugs: d.bugs.filter(b => b.id !== item.id) }
    })
    await change($, goneKey(root), goneFrom, list => [...list.filter(m => m !== markOf(item)), markOf(item)].slice(-MAX_GONE))
    await update($, desk, d => ({ ...d, deck }))
    await show($, listIn(deck, view).length ? view : START, item.id)
    await update($, desk, d => ({ ...d, gone: { item, at } }))
  } catch (error) {
    await update($, desk, d => ({ ...d, note: said(error) }))
  }
}

async function bringBack($: EngineInterface): Promise<void> {
  const { root, gone } = await read($, desk)
  if (!gone) return
  const { item, at } = gone
  const put = <T extends { id: string }>(list: readonly T[], one: T) => [...list.slice(0, at), one, ...list.slice(at)]
  try {
    const deck = await change($, deckKey(root), deckFrom, d => {
      if ([...d.cards, ...d.bugs].some(c => c.id === item.id)) return d
      return 'term' in item ? { ...d, cards: put(d.cards, item) } : { ...d, bugs: put(d.bugs, item) }
    })
    await change($, goneKey(root), goneFrom, list => list.filter(m => m !== markOf(item)))
    await update($, desk, d => ({ ...d, deck, gone: null, note: 'Wieder dabei.' }))
  } catch (error) {
    await update($, desk, d => ({ ...d, note: said(error) }))
  }
}

/** Puts a question behind the draft. Sending it stays with the person. */
async function ask($: EngineInterface, question: string): Promise<void> {
  const draft = await $.prompt.read().catch(() => undefined)
  const done = await $.prompt.fill({ text: `${draft?.text.trim() ? '\n\n' : ''}${question}`, mode: 'append' }).catch(() => undefined)
  $.ui.toast(done?.isFilled ? 'Die Frage steht im Eingabefeld.' : done?.refusal === 'dialog' ? 'Claude wartet gerade auf eine Antwort. Versuch es danach nochmals.' : 'Das Eingabefeld liess sich nicht füllen.')
}
const questionOn = (item: Card | Bug) => ('term' in item
  ? `Erklär mir «${item.term}» an unserem Code hier. Stimmt diese Antwort: «${item.right}»?`
  : `Erklär mir diesen Fehler, wenn möglich an unserem Code hier. Aufgabe: ${item.task} Falsch sei «${item.lines[item.at]?.trim()}», richtig «${item.fix.trim()}». Stimmt das?`)

async function pick($: EngineInterface, at: number): Promise<void> {
  const { round, deck } = await read($, desk)
  if (round?.kind === 'quiz' && round.picked < 0) {
    await update($, desk, d => ({ ...d, round: { ...round, picked: at } }))
    await keep($, round.id, round.answers[at] === deck.cards.find(c => c.id === round.id)?.right)
  }
  if (round?.kind === 'fehler' && !round.picked.includes(at)) {
    const bug = deck.bugs.find(b => b.id === round.id)
    if (!bug || round.picked.includes(bug.at) || round.picked.length >= 2) return
    const picked = [...round.picked, at]
    await update($, desk, d => ({ ...d, round: { ...round, picked } }))
    // The first cast counts; a second one is for finding out.
    if (picked.length === 1) await keep($, bug.id, at === bug.at)
  }
}

async function lift($: EngineInterface, at: number): Promise<void> {
  await update($, desk, d => {
    const r = d.round
    if (r?.kind !== 'paare') return d
    const shell = r.shells[at]
    if (!shell || r.found.includes(shell.id)) return d
    // Two that did not match stay open until the next press.
    const open = r.open.length === 2 ? [] : r.open
    if (open.includes(at)) return d
    const both = [...open, at]
    if (both.length < 2) return { ...d, round: { ...r, open: both } }
    const isPair = r.shells[both[0] as number]?.id === shell.id
    return { ...d, round: { ...r, tries: r.tries + 1, open: isPair ? [] : both, found: isPair ? [...r.found, shell.id] : r.found } }
  })
}

async function make($: EngineInterface): Promise<void> {
  if (isMaking) return
  isMaking = true
  await update($, desk, d => ({ ...d, isMaking: true, note: '' }))
  let note = ''
  try {
    const { root, deck: before } = await read($, desk)
    const goneNow = async () => goneFrom(await $.store.get(goneKey(root)))
    const made = await makeCards($, before.cards.map(c => c.term), await goneNow())
    if (made.deck) {
      const fresh = without(made.deck, await goneNow())
      const deck = await change($, deckKey(root), deckFrom, d => merge(d, fresh))
      const old = new Set([...before.cards, ...before.bugs].map(c => c.id))
      const cards = deck.cards.filter(c => !old.has(c.id)).length
      const bugs = deck.bugs.filter(b => !old.has(b.id)).length
      const parts = [cards ? `${cards} ${cards === 1 ? 'Karte' : 'Karten'}` : '', bugs ? `${bugs} Fehler zum Fischen` : ''].filter(Boolean)
      note = parts.length ? `Neu dabei: ${parts.join(' und ')}.` : 'Diesmal war nichts Neues dabei.'
      await update($, desk, d => ({ ...d, deck }))
    } else note = made.note
  } catch (error) {
    note = said(error)
  } finally {
    isMaking = false
    await update($, desk, d => ({ ...d, isMaking: false, note }))
  }
}

/** Everything stops at once. What was open stays as it is until the person goes on. */
async function halt($: EngineInterface, why: 'fertig' | 'wartet'): Promise<void> {
  waiting?.()
  waiting = undefined
  await update($, hint, () => false)
  await update($, desk, d => (d.view === 'start' || d.view === 'burg' ? d : { ...d, pause: why }))
  await keepRecord($)
}

/** After half a minute of work the row offers itself. A question in between starts the wait anew. */
function arm($: EngineInterface): void {
  if (waiting || !isTurnRunning) return
  waiting = $.clock.after(HINT_MS, () => void (async () => {
    waiting = undefined
    if (!(await read($, isOpen)) && !(await read($, hushed)) && isTurnRunning) await update($, hint, () => true)
  })().catch(() => undefined)).cancel
}

/** Claude works again. After an answer only a new turn counts: background agents keep a session busy too. */
async function goOn($: EngineInterface, isNewTurn: boolean): Promise<void> {
  await update($, desk, d => (d.pause === 'wartet' || (isNewTurn && d.pause !== '') ? { ...d, pause: 'arbeitet' as const } : d))
}

export const register: Register = (on, options) => {
  const hints = options.hinweis !== 'aus'
  const moves = options.bewegung !== 'aus'
  const outfitOf = (code: string) => favoriteOf(options.lieblingskrabbe, code)?.outfit ?? TEACHER

  on('session.start', async ($, e, next) => {
    await $.command.register({ name: 'karteikarten', description: 'Öffnet die Karteikarten in der Seitenleiste: lernen und spielen, während Claude arbeitet' })
    await update($, hint, () => false)
    await update($, desk, d => ({ ...d, isMaking: false }))
    void readFavorite($).then(code => update($, shared, () => code)).catch(() => undefined)
    return next(e)
  })

  on('command.run', { command: 'karteikarten' }, async $ => {
    if (await openPane($)) return { text: 'Die Karteikarten sind offen.' }
    const { deck, stones } = await read($, desk)
    return { text: `Hier gibt es keine Seitenleiste. ${deck.cards.length} Karten, ${stones} Steine in der Sandburg.` }
  })

  on('turn.start', async ($, e, next) => {
    if (!e.agentId) {
      void readFavorite($).then(code => update($, shared, () => code)).catch(() => undefined)
      waiting?.()
      waiting = undefined
      isTurnRunning = true
      if (hints) arm($)
      await goOn($, true).catch(() => undefined)
    }
    return next(e)
  })
  on('turn.complete', async ($, e, next) => {
    if (!e.agentId) {
      isTurnRunning = false
      await halt($, 'fertig').catch(() => undefined)
    }
    return next(e)
  })
  on('session.state', async ($, e, next) => {
    if (e.status === 'waiting') await halt($, 'wartet').catch(() => undefined)
    if (e.status === 'busy') {
      if (hints) arm($)
      await goOn($, false).catch(() => undefined)
    }
    return next(e)
  })
  on('ui.close', async ($, e, next) => {
    if (e.id === PANE) {
      await update($, isOpen, () => false).catch(() => undefined)
      await keepRecord($).catch(() => undefined)
    }
    return next(e)
    // The pane has to close whatever happens here.
  }).catch(($, e, next) => next(e))

  on('ui.message', async ($, e, next) => {
    if (e.requestId !== PANE) return next(e)
    const data = typeof e.data === 'object' && e.data !== null ? e.data : {}
    reached = Math.max(reached, 'score' in data ? numberOf(data.score) : 0)
    if ('isOver' in data && data.isOver === true) await keepRecord($)
    return {}
  })

  on('ui.render', { component: 'AbovePromptList' }, ($, e, next) => next({ ...e, props: { ...e.props, rows: madeWay(e.props.rows, 'karteikarten') } }))

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    if (e.props.hasSurvey || !(await read($, hint))) return next(e)
    const elements = $.ui.resolve(e)
    const { Box, Text, Button } = elements
    const outfit = outfitOf(await read($, shared))
    return (
      <Box flexDirection="column">
        <Box flexDirection="row" flexWrap="wrap" alignItems="center" gap={1}>
          {e.surface !== 'terminal' && 'Svg' in elements ? <elements.Svg source={figure('karte', outfit, moves)} alt="Eine Krabbe hält eine Karte hoch" width={45} height={36} isInteractive /> : <Text color={shellOf(outfit.tone).base}>▟█▙</Text>}
          <Box flexShrink={1}><Text dimColor>Claude ist noch dran. Lust auf eine Karte?</Text></Box>
          <Button key="oeffnen" onPress={async () => { if (!(await openPane($))) $.ui.toast('Hier gibt es keine Seitenleiste.') }}>Karteikarten</Button>
          <Button key="still" onPress={async () => { await update($, hushed, () => true); await update($, hint, () => false) }}>Nicht jetzt</Button>
        </Box>
        {await next(e)}
      </Box>
    )
  })

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const elements = $.ui.resolve(e)
    const { Box, Text, Button } = elements
    const [d, code, now] = await Promise.all([read($, desk), read($, shared), $.clock.now()])
    const outfit = outfitOf(code)
    const { deck, round } = d
    const hasArt = e.surface !== 'terminal' && 'Svg' in elements
    const isGame = d.view !== 'start' && d.view !== 'burg'
    const isPaused = isGame && d.pause !== ''

    const head = (pose: Pose, title: string, line: string) => (
      <Box flexDirection="row" alignItems="center" gap={1}>
        {hasArt && 'Svg' in elements ? <elements.Svg source={figure(pose, outfit, moves)} alt="Die Krabbe" width={80} height={64} isInteractive /> : <Text color={shellOf(outfit.tone).base}>▟█▙</Text>}
        <Box flexDirection="column" flexShrink={1}>
          <Text bold>{title}</Text>
          {line !== '' && <Text dimColor>{line}</Text>}
        </Box>
      </Box>
    )
    const back = <Button key="zurueck" onPress={() => show($, 'start')}>Zur Auswahl</Button>
    const stone = d.isNewStone && <Text color="success">Gelernt. Ein Stein mehr für die Sandburg.</Text>
    const note = (d.gone || d.note !== '') && (
      <Box flexDirection="column">
        {d.note !== '' && <Text color="warning">{d.note}</Text>}
        {d.gone && (
          <Box flexDirection="row" flexWrap="wrap" alignItems="center" gap={1}>
            <Box flexShrink={1}><Text dimColor>{'term' in d.gone.item ? `Entfernt: «${d.gone.item.term}»` : 'Entfernt: ein Fehler zum Fischen'}</Text></Box>
            <Button key="rueckgaengig" onPress={() => bringBack($)}>Rückgängig</Button>
          </Box>
        )}
      </Box>
    )
    const resting = (item: Card | Bug) => isResting(item, now) && <Text dimColor>{`Ruht noch: Richtig zählt erst wieder in ${inTime(item.due - now)}.`}</Text>
    // Only after the solution, so nothing is given away.
    const askButton = (item: Card | Bug) => <Button key="fragen" onPress={() => ask($, questionOn(item))}>Claude dazu fragen</Button>
    const removeButton = (item: Card | Bug) => <Button key="entfernen" onPress={() => remove($, item)}>Karte entfernen</Button>
    const makeButton = (isMain: boolean) => (
      <Button key="machen" {...(isMain ? { variant: 'primary' as const } : {})} onPress={() => { void make($).catch(() => undefined) }}>
        {d.isMaking ? 'Karten entstehen…' : deck.cards.length ? 'Neue Karten machen' : 'Karten machen'}
      </Button>
    )
    const next = (id: string, item?: Card | Bug) => (
      <Box flexDirection="row" flexWrap="wrap" gap={1}>
        <Button key="weiter" variant="primary" onPress={() => show($, d.view, id)}>Weiter</Button>
        {item && askButton(item)}
        {item && removeButton(item)}
        {back}
      </Box>
    )

    // While the run stands still its board stays mounted, or the score would be gone.
    const banner = isPaused && (
      <Box flexDirection="column" gap={1}>
        {d.pause === 'arbeitet' ? head('bauen', 'Claude arbeitet wieder', 'Dein Spiel wartet. Weiterspielen?') : head(d.pause === 'fertig' ? 'ziel' : 'stoppen', d.pause === 'fertig' ? 'Claude ist fertig' : 'Claude braucht dich', 'Dein Spiel ist angehalten und wartet hier.')}
        <Box flexDirection="row" flexWrap="wrap" gap={1}>
          <Button key="weiterspielen" onPress={() => update($, desk, x => ({ ...x, pause: GOES }))}>Weiterspielen</Button>
          <Button key="schliessen" onPress={async () => { await show($, START); await $.ui.close({ id: PANE }) }}>Schliessen</Button>
        </Box>
      </Box>
    )
    if (isPaused && d.view !== 'lauf') return <Box flexDirection="column" gap={1}>{banner}</Box>

    if (d.view === 'lauf') {
      const { base, shade } = shellOf(outfit.tone)
      return (
        <Box flexDirection="column" gap={1}>
          {banner || head('laufen', TITLES.lauf, 'Spring über Steine und Wellen. Es wird mit der Zeit schneller.')}
          {'Client' in elements ? (
            <Box key="strand" mono width="100%" height={HIGH / 2 + 1}>
              <elements.Client key="lauf" module="./runner.tsx" width="100%" height={HIGH / 2 + 1} props={{ isPaused, best: d.best, shell: base, shade, seed: now, isTerminal: e.surface === 'terminal' }} />
            </Box>
          ) : (
            <Text dimColor>Der Krabbenlauf geht nur in der Desktop-App und im Terminal.</Text>
          )}
          {!isPaused && back}
        </Box>
      )
    }

    if (d.view === 'burg') {
      const { number, laid } = castleOf(d.stones)
      const line = d.stones === 0 ? 'Der erste Stein kommt mit der ersten gelernten Karte.' : laid === WHOLE ? 'Fertig gebaut. Der nächste Stein beginnt eine neue Burg.' : `${laid} von ${WHOLE} Steinen${number > 1 ? ` · Burg ${number}` : ''}`
      return (
        <Box flexDirection="column" gap={1}>
          {head(laid === WHOLE ? 'pokal' : 'bauen', TITLES.burg, line)}
          {hasArt && 'Svg' in elements ? <elements.Svg source={castleArt(d.stones)} alt={`Sandburg: ${line}`} width={285} height={168} /> : <Box flexDirection="column">{castleRows(d.stones).map((row, i) => <Text key={`r${i}`} color="#dcb870">{row}</Text>)}</Box>}
          <Text dimColor>Eine Karte gilt als gelernt, wenn du sie zweimal nacheinander richtig hattest, mit etwas Abstand. Die Burg wächst über alle Projekte.</Text>
          {back}
        </Box>
      )
    }

    if (round?.kind === 'ruhe') {
      const wait = restOf(listIn(deck, d.view), now)
      return (
        <Box flexDirection="column" gap={1}>
          {wait > 0 ? head('schlafen', 'Alles geübt', `${d.view === 'fehler' ? 'Der nächste Fehler' : 'Die nächste Karte'} wartet in ${inTime(wait)}.`) : head('karte', TITLES[d.view], 'Es wartet wieder etwas auf dich.')}
          {note}
          <Box flexDirection="row" flexWrap="wrap" gap={1}>
            {wait > 0 ? <Button key="trotzdem" onPress={() => show($, d.view, round.last, true)}>Trotzdem üben</Button> : <Button key="weiter" variant="primary" onPress={() => show($, d.view)}>Weiter</Button>}
            <Button key="zu:lauf" onPress={() => show($, 'lauf')}>{TITLES.lauf}</Button>
            {back}
          </Box>
        </Box>
      )
    }

    if (round?.kind === 'karten' || round?.kind === 'quiz') {
      const card = deck.cards.find(c => c.id === round.id)
      if (card && round.kind === 'karten') {
        return (
          <Box flexDirection="column" gap={1}>
            {head(round.isTurned ? 'lesen' : 'karte', round.isTurned ? card.term : card.question, round.isTurned ? card.short : 'Überleg kurz, dann dreh die Karte um.')}
            {round.isTurned && <Text>{`${card.right}${/[.!?…]$/.test(card.right) ? '' : '.'} ${card.why}`}</Text>}
            {resting(card)}
            {note}
            <Box flexDirection="row" flexWrap="wrap" gap={1}>
              {!round.isTurned && <Button key="umdrehen" variant="primary" onPress={() => update($, desk, x => ({ ...x, round: { ...round, isTurned: true } }))}>Umdrehen</Button>}
              {round.isTurned && <Button key="gewusst" variant="primary" onPress={async () => { await keep($, card.id, true); const isNew = (await read($, desk)).isNewStone; await show($, 'karten', card.id); if (isNew) $.ui.toast('Gelernt. Ein Stein mehr für die Sandburg.') }}>Gewusst</Button>}
              {round.isTurned && <Button key="nochmal" onPress={async () => { await keep($, card.id, false); await show($, 'karten', card.id) }}>Nochmals üben</Button>}
              {round.isTurned && askButton(card)}
              {round.isTurned && removeButton(card)}
              {back}
            </Box>
          </Box>
        )
      }
      if (card && round.kind === 'quiz') {
        const isDone = round.picked >= 0
        const isRight = isDone && round.answers[round.picked] === card.right
        return (
          <Box flexDirection="column" gap={1}>
            {head(!isDone ? 'karte' : isRight ? 'konfetti' : 'fehler', card.question, !isDone ? card.term : isRight ? 'Richtig' : 'Knapp daneben. Die Karte kommt später wieder.')}
            {!isDone && <Box flexDirection="column" gap={1}>{round.answers.map((a, i) => <Button key={`antwort:${i}`} onPress={() => pick($, i)}>{a}</Button>)}</Box>}
            {isDone && <Text bold>{card.right}</Text>}
            {isDone && <Text>{card.why}</Text>}
            {!isDone && resting(card)}
            {stone}
            {note}
            {isDone ? next(card.id, card) : back}
          </Box>
        )
      }
    }

    if (round?.kind === 'fehler') {
      const bug = deck.bugs.find(b => b.id === round.id)
      if (bug) {
        const isFound = round.picked.includes(bug.at)
        const isDone = isFound || round.picked.length >= 2
        return (
          <Box flexDirection="column" gap={1}>
            {head(isFound ? 'konfetti' : round.picked.length ? 'fehler' : 'suchen', isFound ? 'Gefangen' : isDone ? 'Entwischt' : TITLES.fehler, isDone ? '' : round.picked.length ? 'Da ist nichts. Einmal darfst du noch.' : 'Eine Zeile ist falsch. Welche?')}
            <Text>{bug.task}</Text>
            <Box flexDirection="column">
              {bug.lines.map((line, i) => (
                <Box key={`zeile:${i}`} flexDirection="row" gap={1} alignItems="flex-start">
                  {isDone || round.picked.includes(i) ? <Box width={5} flexShrink={0}><Text dimColor>{isDone && i === bug.at ? '→' : String(i + 1)}</Text></Box> : <Box width={5} flexShrink={0}><Button key={`fang:${i}`} onPress={() => pick($, i)}>{String(i + 1)}</Button></Box>}
                  <Box mono flexShrink={1}><Text {...(isDone && i === bug.at ? { color: 'error' as const } : {})}>{line || ' '}</Text></Box>
                </Box>
              ))}
            </Box>
            {isDone && <Box flexDirection="column"><Text dimColor>So stimmt es:</Text><Box mono><Text color="success">{bug.fix}</Text></Box></Box>}
            {isDone && <Text>{bug.why}</Text>}
            {round.picked.length === 0 && resting(bug)}
            {stone}
            {note}
            {isDone ? next(bug.id, bug) : back}
          </Box>
        )
      }
    }

    if (round?.kind === 'paare') {
      const isDone = round.found.length * 2 === round.shells.length
      return (
        <Box flexDirection="column" gap={1}>
          {head(isDone ? 'konfetti' : 'suchen', TITLES.paare, isDone ? `Alle gefunden, in ${round.tries} Versuchen.` : `Begriff und Erklärung gehören zusammen. ${round.found.length} von ${round.shells.length / 2} gefunden.`)}
          <Box flexDirection="row" flexWrap="wrap" gap={1}>
            {round.shells.map((s, i) => (round.found.includes(s.id) ? <Text key={`offen:${i}`} color="success">{s.text}</Text> : <Button key={`muschel:${i}`} onPress={() => lift($, i)}>{round.open.includes(i) ? s.text : `Muschel ${i + 1}`}</Button>))}
          </Box>
          {isDone ? next('') : back}
        </Box>
      )
    }

    const due = dueCount(deck.cards, now)
    const games: [View, string, boolean][] = [
      ['karten', 'Umdrehen und merken', deck.cards.length > 0],
      ['quiz', 'Eine Frage, drei Antworten', deck.cards.length > 0],
      ['fehler', 'Finde die falsche Zeile', deck.bugs.length > 0],
      ['paare', 'Begriff und Erklärung finden', deck.cards.length >= PAIRS],
      ['lauf', 'Springen, ohne zu lernen', true],
      ['burg', `${d.stones} ${d.stones === 1 ? 'Stein' : 'Steine'} bisher`, true],
    ]
    return (
      <Box flexDirection="column" gap={1}>
        {head(d.isMaking ? 'schreiben' : 'karte', TITLES.start, deck.cards.length ? `${deck.cards.length} ${deck.cards.length === 1 ? 'Karte' : 'Karten'} zu diesem Projekt, ${due} ${due === 1 ? 'wartet' : 'warten'} auf dich.` : 'Noch keine Karten zu diesem Projekt.')}
        {note}
        <Box flexDirection="column">
          <Box flexDirection="row">{makeButton(deck.cards.length === 0)}</Box>
          <Text dimColor>Eine Anfrage an Haiku zu dem, was in dieser Sitzung gebaut wird. Zählt zu deinem Verbrauch.</Text>
        </Box>
        <Box flexDirection="column" gap={1}>
          {games.filter(g => g[2]).map(([view, line]) => (
            <Box key={`spiel:${view}`} flexDirection="row" flexWrap="wrap" alignItems="center" gap={1}>
              <Button key={`zu:${view}`} onPress={() => show($, view)}>{TITLES[view]}</Button>
              <Text dimColor>{line}</Text>
            </Box>
          ))}
        </Box>
      </Box>
    )
  })
}
