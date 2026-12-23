import { expect, mock, test } from 'claude-code/testing'

import { answered, deckFrom, deckIn, dueCount, merge, nextOf, shellsOf, shuffle } from '../hooks/cards'
import { castleArt, castleOf, castleRows, WHOLE } from '../hooks/castle'
import { figure } from '../hooks/figure'
import { digestOf, hasSecret, isPrivate } from '../hooks/make'
import { begin, halt, HIGH, hop, paint, runsOf, scoreOf, step } from '../hooks/run'

const NOW = 1_000_000
const MIN = 60_000
const cardJson = (i: number, more = {}) => ({ term: `Begriff ${i}`, short: `Erklärung ${i}`, question: `Was ist ${i}?`, right: `Richtig ${i}`, wrong: [`Falsch ${i}a`, `Falsch ${i}b`], why: `Darum ${i}.`, ...more })
const bugJson = { task: 'Summe bilden', lines: ['let s = 0', 'for (const n of list) {', '  s = n', '}'], line: 3, fix: '  s += n', why: 'Es wird überschrieben.' }
const reply = (cards = 4) => JSON.stringify({ cards: Array.from({ length: cards }, (_, i) => cardJson(i)), bugs: [bugJson] })
const SESSION = [
  { role: 'user', text: 'Baue mir eine Seite mit einer Liste, die sich beim Tippen filtert. '.repeat(3), toolUses: [] },
  { role: 'assistant', text: 'Ich lege eine Komponente mit einem Zustand an, der den Suchtext hält. '.repeat(3), toolUses: [{ tool_use_id: 'a', tool: 'Edit', input: { file_path: '/p/src/liste.tsx', new_string: 'const [q, setQ] = useState("")' } }, { tool_use_id: 'b', tool: 'Write', input: { file_path: '/p/.env', content: 'WERT=nichtzeigen' } }] },
]

type Opts = { reply?: string | null; store?: Record<string, unknown>; messages?: object[]; canRedact?: boolean; placed?: boolean; busyStore?: number }
function host(on: any, o: Opts = {}) {
  const log = { asked: [] as any[], toasts: [] as string[], closed: 0, opened: 0 }
  const kept = new Map<string, { value: unknown; version: number }>(Object.entries(o.store ?? {}).map(([k, value]) => [k, { value, version: 1 }]))
  let busy = o.busyStore ?? 0
  const clock = mock.clock(on, { now: NOW })
  mock.env(on, { HOME: '/h' })
  on('store.get', (_: any, e: any) => { const h = kept.get(e.key); return { value: h?.value, ...(e.isVersioned ? { version: h?.version ?? 0 } : {}) } })
  on('store.set', (_: any, e: any) => {
    const version = kept.get(e.key)?.version ?? 0
    if (busy > 0) { busy -= 1; return { value: { isSet: false, version } } }
    if (e.ifVersion !== undefined && e.ifVersion !== version) return { value: { isSet: false, version } }
    kept.set(e.key, { value: JSON.parse(JSON.stringify(e.value)), version: version + 1 })
    return { value: { isSet: true, version: version + 1 } }
  })
  on('fs.exists', () => ({ value: false }))
  on('session.root', () => ({ value: '/p' }))
  on('session.messages', () => ({ value: o.messages ?? SESSION }))
  on('session.redact', (_: any, e: any) => { if (o.canRedact === false) throw new Error('nein'); return { value: String(e.text ?? e) } })
  on('session.start', (_: any, e: any) => ({ cwd: e.cwd }))
  on('session.state', (_: any, e: any) => ({ status: e.status }))
  on('turn.start', (_: any, e: any) => ({ turnId: e.turnId }))
  on('turn.complete', (_: any, e: any) => ({ text: e.answer ?? '' }))
  on('command.register', () => ({ value: { command: 'karteikarten' } }))
  on('model.complete', (_: any, e: any) => { log.asked.push(e); const usage = { input_tokens: 1, output_tokens: 1 }; return { value: o.reply === null ? { isAnswered: false, reason: 'api-error', status: 500, error: 'server_error', usage } : { isAnswered: true, text: o.reply ?? reply(), usage } } })
  on('ui.toast', (_: any, e: any) => { log.toasts.push(String(e.text)); return { value: undefined } })
  on('ui.open', () => { log.opened += 1; return { value: { isPlaced: o.placed !== false } } })
  on('ui.close', () => { log.closed += 1; return { value: undefined } })
  on('ui.render', ($: any, e: any) => { const { Text } = $.ui.resolve(e); return <Text>engine</Text> })
  return { log, clock, kept }
}
const PANE = (surface: string) => ({ plugin: 'karteikarten', component: 'Pane', requestId: 'karteikarten', surface, viewport: { columns: 60, rows: 40 }, props: { title: 'x', isFocused: false, bodyColumns: 60, placement: 'dock', scroll: { offset: 0, bodyRows: 40 }, view: {} } }) as any
const ROW = (surface: string) => ({ plugin: 'karteikarten', component: 'AbovePrompt', surface, props: { hasSurvey: false, isCollapsed: false, isWorking: true, maxRows: 20, bodyColumns: 90 } }) as any
const start = ($: any) => $.session.start({ cwd: '/p', surface: 'desktop', isInteractive: true })
const run = ($: any) => $.command.run({ command: 'karteikarten', args: '', origin: { kind: 'human' } })
const done = ($: any) => $.turn.complete({ turnId: 't', reason: 'answer', answer: 'ok', isAborted: false } as any)
const sees = async (ui: any, text: RegExp) => (await ui.find({ type: 'Text', text })) !== undefined
const has = async (ui: any, key: string) => (await ui.find({ key })) !== undefined
const deckOf = (n = 4) => ({ [`karten:/p`]: deckIn(reply(n), 5) })

test('only whole cards come out of a reply', () => {
  expect(deckIn(`Hier: ${reply()}`, 1)).toMatchObject({ cards: [{ box: 0 }, {}, {}, {}], bugs: [{ at: 2 }] })
  const odd = JSON.stringify({ cards: [cardJson(1, { wrong: ['nur eine'] }), cardJson(2, { wrong: ['Richtig 2', 'x'] }), cardJson(3, { why: '' }), cardJson(4, { term: 'Straße' }), 7, null], bugs: [{ ...bugJson, line: 9 }, { ...bugJson, fix: 's  =  n' }, { ...bugJson, lines: 'x' }] })
  const deck = deckIn(odd, 1)
  expect(deck.cards.map(c => c.term)).toEqual(['Strasse'])
  expect(deck.bugs).toEqual([])
  for (const bad of ['', 'nein', '{kaputt', '[]', '{"cards":5}']) expect(deckIn(bad, 1)).toEqual({ cards: [], bugs: [] })
  expect(deckFrom({ cards: [{ id: 'x' }], bugs: 3 })).toEqual({ cards: [], bugs: [] })
})

test('a card is learned after two right answers with a rest between', () => {
  const card = deckIn(reply(), 1).cards[0]!
  const once = answered(card, true, NOW)
  expect([once.box, once.isLearned]).toEqual([1, false])
  expect(answered(once, true, NOW + 1000)).toEqual(once)
  const twice = answered(once, true, NOW + 4 * MIN)
  expect([twice.box, twice.isLearned]).toEqual([2, true])
  const wrong = answered(twice, false, NOW + 5 * MIN)
  expect([wrong.box, wrong.isLearned, wrong.due > NOW + 5 * MIN]).toEqual([0, true, true])
  expect(dueCount([once, card], NOW)).toBe(1)
})

test('the next card is one that waits, and not the last again', () => {
  const [a, b, c] = deckIn(reply(), 1).cards as any[]
  expect(nextOf([{ ...a, due: NOW + 9 }, { ...b, due: 5 }, { ...c, due: NOW + 3 }], NOW)?.id).toBe(b.id)
  expect(nextOf([a, b], NOW, a.id)?.id).toBe(b.id)
  expect(nextOf([a], NOW, a.id)?.id).toBe(a.id)
  expect(nextOf([], NOW)).toBe(undefined)
  expect([...shuffle([1, 2, 3, 4], 7)].sort()).toEqual([1, 2, 3, 4])
  const shells = shellsOf([a, b, c], 9)
  expect(shells.length).toBe(6)
  for (const id of [a.id, b.id, c.id]) expect(shells.filter(s => s.id === id).length).toBe(2)
})

test('new cards join, known terms stay as they are, the best learned make room', () => {
  const deck = deckIn(reply(), 1)
  const same = merge(deck, deckIn(reply(5), 2))
  expect([same.cards.length, same.bugs.length, same.cards[0]!.id]).toEqual([5, 1, deck.cards[0]!.id])
  const full = { cards: Array.from({ length: 60 }, (_, i) => ({ ...deck.cards[0]!, id: `x${i}`, term: `T${i}`, box: i === 30 ? 5 : 1 })), bugs: [] }
  const more = merge(full, { cards: [deck.cards[1]!], bugs: [] })
  expect([more.cards.length, more.cards.some(c => c.id === 'x30'), more.cards.at(-1)!.id]).toEqual([60, false, deck.cards[1]!.id])
})

test('what goes to the model holds no key and no private file', () => {
  const text = digestOf([...SESSION, { role: 'user', text: 'Mein password = Sommer2024xyz', toolUses: [] }, { role: 'user', text: '<system-reminder>intern</system-reminder>', toolUses: [] }] as any)
  expect(text).toContain('liste.tsx')
  for (const no of ['nichtzeigen', 'Sommer', 'intern', '/p/src']) expect(text).not.toContain(no)
  expect(digestOf(Array.from({ length: 100 }, () => ({ role: 'assistant', text: 'x'.repeat(5000), toolUses: [{ tool: 'Write', input: { file_path: '/a/b.ts', content: 'y'.repeat(5000) } }] }))).length <= 9100).toBe(true)
  for (const p of ['/p/.env', '/p/.env.local', '/p/a.pem', '/h/.ssh/id_rsa', '/p/secrets.yaml']) expect(isPrivate(p)).toBe(true)
  for (const p of ['/p/.env.example', '/p/environment.ts', '/p/keys.ts']) expect(isPrivate(p)).toBe(false)
  expect(hasSecret('const API_KEY = "abcdefgh1234"')).toBe(true)
  expect(hasSecret('const [token, setToken] = useState()')).toBe(false)
})

test('the castle grows stone by stone and starts anew', () => {
  expect(castleOf(0)).toEqual({ number: 1, laid: 0 })
  expect(castleOf(WHOLE)).toEqual({ number: 1, laid: WHOLE })
  expect(castleOf(WHOLE + 1)).toEqual({ number: 2, laid: 1 })
  const count = (n: number) => castleRows(n).join('').split('█').length - 1
  expect([count(0), count(7), count(WHOLE)]).toEqual([0, 7, WHOLE])
  expect(castleArt(WHOLE)).not.toContain('stroke=')
  expect(figure('karte', { tone: 'ton', hat: 'doktor', face: 'keins', sky: 'keiner' })).not.toContain('#f0f"')
})

test('the crab runs, jumps, stumbles and rests', () => {
  let run = begin(40, 5)
  expect(step(run)).toBe(run)
  run = hop(run)
  let ticks = 0
  while (run.phase === 'laeuft' && ticks < 2000) { run = step(run); ticks += 1 }
  expect([run.phase, run.y]).toEqual(['vorbei', 0])
  expect(hop(run)).toMatchObject({ phase: 'laeuft', far: 0, blocks: [] })
  const up = step(hop({ ...begin(40, 5), phase: 'laeuft' }))
  expect(up.y > 0).toBe(true)
  expect(hop(up)).toBe(up)
  expect(halt(up)).toMatchObject({ phase: 'halt', y: up.y })
  expect(paint(up, '#c07f5c', '#9a6247').length).toBe(HIGH)
  expect(runsOf(['a', 'a', '', 'b'])).toEqual([{ at: 0, wide: 2, value: 'a' }, { at: 2, wide: 1, value: '' }, { at: 3, wide: 1, value: 'b' }])
})

test('someone who jumps in time gets far, on any beach', () => {
  for (const wide of [24, 40, 72]) for (const seed of [1, 77, 4242, 99999]) {
    let run = hop(begin(wide, seed))
    for (let i = 0; i < 4000 && run.phase === 'laeuft'; i++) {
      const near = run.blocks.find(b => b.x + b.wide > 6)
      if (near && near.x - 12 < 5 * (1.1 + run.far / 2500)) run = hop(run)
      run = step(run)
    }
    expect(scoreOf(run) > 300).toBe(true)
  }
})

for (const surface of ['desktop', 'terminal'] as const) {
  test(`cards come only from the press, on ${surface}`, async ($, on) => {
    const h = host(on)
    await start($)
    expect(await run($)).toMatchObject({ text: 'Die Karteikarten sind offen.' })
    const ui = await $.ui.mount(PANE(surface))
    expect([await has(ui, 'zu:quiz'), await has(ui, 'zu:lauf'), h.log.asked.length]).toEqual([false, true, 0])
    await ui.press({ key: 'machen' })
    await h.clock.advance(10)
    expect(h.log.asked.length).toBe(1)
    expect(h.log.asked[0].model).toBe('haiku')
    expect(await sees(ui, /Neu dabei: 4 Karten und 1 Fehler zum Fischen/)).toBe(true)
    for (const v of ['karten', 'quiz', 'fehler', 'paare']) expect(await has(ui, `zu:${v}`)).toBe(true)
    expect((h.kept.get('karten:/p')!.value as any).cards.length).toBe(4)
  })

  test(`quiz: right and wrong, on ${surface}`, async ($, on) => {
    const h = host(on, { store: deckOf(1) })
    await start($)
    await run($)
    const ui = await $.ui.mount(PANE(surface))
    const answer = async (text: string) => { for (const i of [0, 1, 2]) if (await ui.find({ key: `antwort:${i}`, text: new RegExp(text) })) return ui.press({ key: `antwort:${i}` }) }
    await ui.press({ key: 'zu:quiz' })
    await answer('Falsch 0a')
    expect(await sees(ui, /kommt später wieder/)).toBe(true)
    await ui.press({ key: 'weiter' })
    for (const isNew of [false, true]) {
      await answer('Richtig 0')
      expect(await sees(ui, /^Richtig$/)).toBe(true)
      expect(await sees(ui, /Ein Stein mehr/)).toBe(isNew)
      await h.clock.advance(4 * MIN)
      await ui.press({ key: 'weiter' })
    }
    expect(h.kept.get('steine')!.value).toBe(1)
    await ui.press({ key: 'zurueck' })
    await ui.press({ key: 'zu:burg' })
    expect(await sees(ui, /^1 von \d+ Steinen/)).toBe(true)
  })

  test(`Fehlerfischer, Karten and Muschelpaare, on ${surface}`, async ($, on) => {
    host(on, { store: deckOf() })
    await start($)
    await run($)
    const ui = await $.ui.mount(PANE(surface))
    await ui.press({ key: 'zu:fehler' })
    await ui.press({ key: 'fang:0' })
    expect(await sees(ui, /Einmal darfst du noch/)).toBe(true)
    await ui.press({ key: 'fang:2' })
    expect([await sees(ui, /Gefangen/), await sees(ui, /s \+= n/)]).toEqual([true, true])
    await ui.press({ key: 'zurueck' })
    await ui.press({ key: 'zu:karten' })
    expect(await has(ui, 'gewusst')).toBe(false)
    await ui.press({ key: 'umdrehen' })
    await ui.press({ key: 'gewusst' })
    expect(await has(ui, 'umdrehen')).toBe(true)
    await ui.press({ key: 'zurueck' })
    await ui.press({ key: 'zu:paare' })
    // Lifts every pair of shells once, which finds them all.
    for (let a = 0; a < 8; a++) for (let b = a + 1; b < 8; b++) {
      if (!(await has(ui, `muschel:${a}`)) || !(await has(ui, `muschel:${b}`))) continue
      await ui.press({ key: `muschel:${a}` })
      await ui.press({ key: `muschel:${b}` })
    }
    expect(await sees(ui, /Alle gefunden/)).toBe(true)
  })

  test(`everything stops when Claude is done or asks, on ${surface}`, async ($, on) => {
    const h = host(on, { store: deckOf() })
    await start($)
    await run($)
    const ui = await $.ui.mount(PANE(surface))
    await ui.press({ key: 'zu:quiz' })
    await done($)
    expect([await sees(ui, /Claude ist fertig/), await has(ui, 'antwort:0')]).toEqual([true, false])
    await ui.press({ key: 'weiterspielen' })
    expect(await has(ui, 'antwort:0')).toBe(true)
    await $.session.state({ status: 'waiting', waitingFor: 'permission prompt' } as any)
    expect(await sees(ui, /Claude braucht dich/)).toBe(true)
    await $.turn.start({ text: 'weiter', turnId: 'u' } as any)
    expect(await has(ui, 'antwort:0')).toBe(false)
    await ui.press({ key: 'schliessen' })
    expect(h.log.closed).toBe(1)
  })

  test(`the run plays, stops with Claude and keeps the record, on ${surface}`, async ($, on) => {
    const h = host(on)
    await start($)
    await run($)
    const ui = await ($.ui.mount as any)(PANE(surface))
    const shows = async (text: RegExp) => (await ui.find({ type: 'Text', text, in: 'lauf' })) !== undefined
    await ui.press({ key: 'zu:lauf' })
    await ui.resize({ columns: 40, rows: 11 })
    expect(await shows(/0 Punkte · Rekord 0 · Klick oder Leertaste/)).toBe(true)
    await ui.key({ key: ' ' })
    await ui.advance(600)
    expect(await shows(/^\d+ Punkte · Rekord \d+$/)).toBe(true)
    await done($)
    expect(await shows(/Angehalten/)).toBe(true)
    const line = async () => (await ui.find({ type: 'Text', text: /Punkte/, in: 'lauf' }))
    const before = JSON.stringify(await line())
    await ui.advance(3000)
    expect(JSON.stringify(await line())).toBe(before)
    await ui.press({ key: 'weiterspielen' })
    await ui.pointer({ type: 'down', x: 5, y: 5, button: 'left' } as any)
    await ui.advance(20_000)
    expect(await shows(/Gestolpert/)).toBe(true)
    expect((h.kept.get('rekord')?.value as number) > 0).toBe(true)
  })

  test(`the row comes after half a minute and goes with the answer, on ${surface}`, async ($, on) => {
    const h = host(on)
    await start($)
    const ui = await $.ui.mount(ROW(surface))
    await $.turn.start({ text: 'x', turnId: 't' } as any)
    await h.clock.advance(20_000)
    expect(await has(ui, 'oeffnen')).toBe(false)
    await h.clock.advance(11_000)
    expect([await has(ui, 'oeffnen'), await ui.keepsBeneath()]).toEqual([true, true])
    await done($)
    expect(await has(ui, 'oeffnen')).toBe(false)
    await $.turn.start({ text: 'x', turnId: 't2' } as any)
    await h.clock.advance(31_000)
    await ui.press({ key: 'still' })
    await done($)
    await $.turn.start({ text: 'x', turnId: 't3' } as any)
    await h.clock.advance(31_000)
    expect(await has(ui, 'oeffnen')).toBe(false)
  })
}

test('a sub-agent that ends stops nothing', async ($, on) => {
  host(on, { store: deckOf() })
  await start($)
  await run($)
  const ui = await $.ui.mount(PANE('desktop'))
  await ui.press({ key: 'zu:quiz' })
  await $.turn.complete({ turnId: 't', agentId: 'a1', reason: 'answer', answer: 'ok', isAborted: false } as any)
  expect(await has(ui, 'antwort:0')).toBe(true)
})

test('nothing is sent where the session cannot be checked or is empty', async ($, on) => {
  const h = host(on, { canRedact: false })
  await start($)
  await run($)
  const ui = await $.ui.mount(PANE('desktop'))
  await ui.press({ key: 'machen' })
  await h.clock.advance(10)
  expect([h.log.asked.length, await sees(ui, /nichts gesendet/)]).toEqual([0, true])
})

test('no answer and a busy store say so', async ($, on) => {
  const h = host(on, { reply: null })
  await start($)
  await run($)
  const ui = await $.ui.mount(PANE('desktop'))
  await ui.press({ key: 'machen' })
  await h.clock.advance(10)
  expect([await sees(ui, /Haiku hat nicht geantwortet/), h.kept.size]).toEqual([true, 0])
})

test('a change of another session is not lost', async ($, on) => {
  const h = host(on, { busyStore: 2 })
  await start($)
  await run($)
  const ui = await $.ui.mount(PANE('desktop'))
  await ui.press({ key: 'machen' })
  await h.clock.advance(10)
  expect((h.kept.get('karten:/p')!.value as any).cards.length).toBe(4)
})

test('without a side pane the command says how it stands', async ($, on) => {
  host(on, { placed: false, store: deckOf() })
  await start($)
  expect(await run($)).toMatchObject({ text: 'Hier gibt es keine Seitenleiste. 4 Karten, 0 Steine in der Sandburg.' })
})
