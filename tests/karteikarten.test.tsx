import { expect, mock, test } from 'claude-code/testing'

import { answered, deckFrom, deckIn, dueCount, inTime, join, merge, nextOf, shellsOf, shuffle } from '../hooks/cards'
import { castleArt, castleOf, castleRows, WHOLE } from '../hooks/castle'
import { figure } from '../hooks/figure'
import { digestOf, hasSecret, isPrivate } from '../hooks/make'
import { LOUD } from '../hooks/order'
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

type Opts = { reply?: string | null; store?: Record<string, unknown>; messages?: object[]; canRedact?: boolean; placed?: boolean; busyStore?: number; root?: string; box?: string; isFull?: boolean }
function host(on: any, o: Opts = {}) {
  const log = { asked: [] as any[], toasts: [] as string[], closed: 0, opened: 0, box: o.box ?? '', filled: [] as any[], rows: [] as any[], isLoud: false }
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
  on('store.delete', (_: any, e: any) => {
    const version = kept.get(e.key)?.version ?? 0
    if (e.ifVersion !== undefined && e.ifVersion !== version) return { value: { isDeleted: false, version } }
    return { value: { isDeleted: kept.delete(e.key), version } }
  })
  on('store.keys', () => ({ value: [...kept.keys()] }))
  on('prompt.read', () => ({ value: { text: log.box, cursor: 0 } }))
  on('prompt.fill', (_: any, e: any) => {
    if (o.isFull) return { isFilled: false }
    log.filled.push(e)
    log.box = e.mode === 'append' ? log.box + e.text : e.text
    return { isFilled: true }
  })
  on('fs.exists', () => ({ value: false }))
  on('session.root', () => ({ value: o.root ?? '/p' }))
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
  on('ui.render', { component: 'AbovePromptList' }, (_: any, e: any, next: any) => { log.rows = e.props.rows; return next(e) })
  on('ui.render', ($: any, e: any) => { const { Box, Text } = $.ui.resolve(e); return log.isLoud ? <Box key={LOUD}><Text>laut</Text></Box> : <Text>engine</Text> })
  return { log, clock, kept, block: (times: number) => { busy = times } }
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

const pane = async ($: any, on: any, o: Opts = {}, surface = 'desktop') => {
  const h = host(on, o)
  await start($)
  await run($)
  return { h, ui: await ($.ui.mount as any)(PANE(surface)) }
}
const right = async (ui: any) => { for (const i of [0, 1, 2]) if (await ui.find({ key: `antwort:${i}`, text: /Richtig/ })) return ui.press({ key: `antwort:${i}` }) }
const cardsIn = (h: any, key = 'karten:/p') => (h.kept.get(key)?.value as any)?.cards as any[]

test('German names of passwords count as secrets, ordinary code does not', async ($, on) => {
  const word = 'Sommer2024xyz'
  for (const text of [`FTP_PASSWORT=${word}`, `DATABASE_KENNWORT: ${word}`, `DB_PASSWORD=${word}`, `dbPasswort = "${word}"`, `Datenbankpasswort: ${word}`, `Das Passwort ist ${word}`, `Passwort ${word}`, `Das Kennwort lautet: «${word}»`, `accessToken: '${word}'`]) expect([text, hasSecret(text)]).toEqual([text, true])
  for (const text of ['type A = { accessToken: string; dbPassword?: string }', 'const accessToken = getAccessToken()', 'if (password.length>=8) return', 'Das Passwort ist vergessen worden', 'Ein Passwort braucht mindestens 8 Zeichen', 'const maxTokens = 60000000']) expect([text, hasSecret(text)]).toEqual([text, false])
  const { h, ui } = await pane($, on, { messages: [...SESSION, { role: 'assistant', text: 'ok', toolUses: [{ tool_use_id: 'c', tool: 'Write', input: { file_path: '/p/docker-compose.yml', content: `environment:\n  FTP_PASSWORT=${word}` } }] }] })
  await ui.press({ key: 'machen' })
  await h.clock.advance(10)
  expect(h.log.asked[0].prompt).toContain('liste.tsx')
  expect(h.log.asked[0].prompt).not.toContain(word)
})

for (const how of ['schliessen', 'zurueck']) test(`a record survives the end by ${how}`, async ($, on) => {
  const { h, ui } = await pane($, on)
  await ui.press({ key: 'zu:lauf' })
  await ui.resize({ columns: 40, rows: 11 })
  await ui.key({ key: ' ' })
  await ui.advance(900)
  const line = async () => (await ui.find({ type: 'Text', text: /Punkte/, in: 'lauf' })).text as string
  const score = Number(/^\d+/.exec(await line())![0])
  expect(score > 0).toBe(true)
  if (how === 'schliessen') {
    await done($)
    // Stored with the stop already, before any press.
    expect(h.kept.get('rekord')?.value).toBe(score)
  }
  await ui.press({ key: how })
  expect(h.kept.get('rekord')?.value).toBe(score)
  await run($)
  await ui.press({ key: 'zu:lauf' })
  expect(await line()).toContain(`0 Punkte · Rekord ${score}`)
})

test('the run writes to the store when it stops, not with every point', async ($, on) => {
  const { h, ui } = await pane($, on)
  await ui.press({ key: 'zu:lauf' })
  await ui.resize({ columns: 40, rows: 11 })
  await ui.key({ key: ' ' })
  await ui.advance(900)
  expect(h.kept.has('rekord')).toBe(false)
  await ui.setWindowFocused(false)
  await ui.advance(120)
  expect(h.kept.get('rekord')).toMatchObject({ version: 1 })
})

test('a worktree learns with the cards of its project', async ($, on) => {
  const { h, ui } = await pane($, on, { store: deckOf(), root: '/p/.claude/worktrees/a' })
  expect(await sees(ui, /^4 Karten zu diesem Projekt/)).toBe(true)
  await ui.press({ key: 'zu:quiz' })
  await right(ui)
  expect([...h.kept.keys()]).toEqual(['karten:/p'])
  expect(cardsIn(h).filter(c => c.box === 1).length).toBe(1)
})

test('decks left under worktrees move to the project once, with what was learned', async ($, on) => {
  const old = deckIn(reply(5), 9)
  old.cards[0] = { ...old.cards[0]!, box: 3, due: NOW + 9, isLearned: true }
  const other = { cards: [], bugs: [] }
  const { h, ui } = await pane($, on, { store: { ...deckOf(), 'karten:/p/.claude/worktrees/weg': old, 'karten:/q/.claude/worktrees/b': other } })
  expect(await sees(ui, /^5 Karten zu diesem Projekt/)).toBe(true)
  expect([...h.kept.keys()]).toEqual(['karten:/p', 'karten:/q/.claude/worktrees/b'])
  expect(cardsIn(h)[0]).toMatchObject({ box: 3, isLearned: true })
  const deck = deckIn(reply(), 1)
  expect(join({ cards: [old.cards[0]!], bugs: [] }, deck).cards[0]!.box).toBe(3)
})

test('a move that cannot be written keeps the old deck', async ($, on) => {
  const { h } = await pane($, on, { store: { 'karten:/p/.claude/worktrees/a': deckIn(reply(), 1) }, busyStore: 5 })
  expect(h.kept.has('karten:/p/.claude/worktrees/a')).toBe(true)
  await run($)
  expect([h.kept.has('karten:/p/.claude/worktrees/a'), cardsIn(h).length]).toEqual([false, 4])
})

test('the row comes back after a question in the same turn, and only in a turn', async ($, on) => {
  const h = host(on)
  await start($)
  const ui = await $.ui.mount(ROW('desktop'))
  await $.turn.start({ text: 'x', turnId: 't' } as any)
  await h.clock.advance(10_000)
  await $.session.state({ status: 'waiting', waitingFor: 'permission prompt' } as any)
  await h.clock.advance(60_000)
  expect(await has(ui, 'oeffnen')).toBe(false)
  await $.session.state({ status: 'busy' } as any)
  await h.clock.advance(31_000)
  expect(await has(ui, 'oeffnen')).toBe(true)
  await done($)
  await $.session.state({ status: 'busy' } as any)
  await h.clock.advance(60_000)
  expect(await has(ui, 'oeffnen')).toBe(false)
})

test('the pane says so when Claude works again, and the game waits on', async ($, on) => {
  const { ui } = await pane($, on, { store: deckOf() })
  await ui.press({ key: 'zu:quiz' })
  await $.turn.start({ text: 'x', turnId: 't' } as any)
  await $.session.state({ status: 'waiting', waitingFor: 'permission prompt' } as any)
  await $.session.state({ status: 'busy' } as any)
  expect([await sees(ui, /Claude arbeitet wieder/), await sees(ui, /Claude braucht dich/), await has(ui, 'antwort:0')]).toEqual([true, false, false])
  await done($)
  // A background agent keeps the session busy: Claude is done all the same.
  await $.session.state({ status: 'busy' } as any)
  expect(await sees(ui, /Claude ist fertig/)).toBe(true)
  await $.turn.start({ text: 'y', turnId: 't2' } as any)
  expect(await sees(ui, /Claude arbeitet wieder/)).toBe(true)
  await ui.press({ key: 'weiterspielen' })
  expect(await has(ui, 'antwort:0')).toBe(true)
})

for (const surface of ['desktop', 'terminal'] as const) test(`when every card rests the quiz says so, on ${surface}`, async ($, on) => {
  const { h, ui } = await pane($, on, { store: deckOf(3) }, surface)
  await ui.press({ key: 'zu:quiz' })
  for (let i = 0; i < 3; i++) { expect(await sees(ui, /Ruht noch/)).toBe(false); await right(ui); await ui.press({ key: 'weiter' }) }
  expect([await sees(ui, /Alles geübt/), await sees(ui, /Die nächste Karte wartet in 3 Minuten/), await has(ui, 'antwort:0'), await has(ui, 'zu:lauf')]).toEqual([true, true, false, true])
  const before = JSON.stringify(cardsIn(h))
  await ui.press({ key: 'trotzdem' })
  // Practice goes on without the page coming back after each card.
  for (let i = 0; i < 2; i++) { expect(await sees(ui, /Ruht noch.*in 3 Minuten/)).toBe(true); await right(ui); await ui.press({ key: 'weiter' }) }
  expect([JSON.stringify(cardsIn(h)) === before, await has(ui, 'antwort:0')]).toEqual([true, true])
  await h.clock.advance(4 * MIN)
  for (let i = 0; i < 4 && !(await sees(ui, /Alles geübt/)); i++) { await right(ui); await ui.press({ key: 'weiter' }) }
  expect(await sees(ui, /Die nächste Karte wartet in einem Tag/)).toBe(true)
})

test('one bug that is solved does not come straight back', async ($, on) => {
  const { h, ui } = await pane($, on, { store: deckOf() })
  await ui.press({ key: 'zu:fehler' })
  await ui.press({ key: 'fang:2' })
  await ui.press({ key: 'weiter' })
  expect([await sees(ui, /Der nächste Fehler wartet in 3 Minuten/), await has(ui, 'fang:0')]).toEqual([true, false])
  await h.clock.advance(4 * MIN)
  await run($)
  expect(await sees(ui, /Es wartet wieder etwas/)).toBe(true)
  await ui.press({ key: 'weiter' })
  expect(await has(ui, 'fang:0')).toBe(true)
  expect([1000, 59 * MIN, 61 * MIN, 24 * 60 * MIN, 21 * 24 * 60 * MIN].map(inTime)).toEqual(['einer Minute', '59 Minuten', '2 Stunden', 'einem Tag', '21 Tagen'])
})

test('a bad card goes, can come back, and is not made again', async ($, on) => {
  const { h, ui } = await pane($, on, { store: deckOf(), reply: reply(6) })
  await ui.press({ key: 'zu:quiz' })
  expect(await has(ui, 'entfernen')).toBe(false)
  await right(ui)
  const first = cardsIn(h).find(c => c.box === 1)
  await ui.press({ key: 'entfernen' })
  expect([cardsIn(h).some(c => c.id === first.id), await sees(ui, /^Entfernt: «Begriff \d»$/), await has(ui, 'antwort:0')]).toEqual([false, true, true])
  await ui.press({ key: 'rueckgaengig' })
  expect([cardsIn(h).find(c => c.id === first.id), h.kept.get('weg:/p')!.value, await has(ui, 'rueckgaengig')]).toEqual([first, [], false])
  await ui.press({ key: 'zurueck' })
  await ui.press({ key: 'zu:karten' })
  await ui.press({ key: 'umdrehen' })
  const all = cardsIn(h).map(c => c.term)
  await ui.press({ key: 'entfernen' })
  const lost = all.find(t => !cardsIn(h).some(c => c.term === t))!
  await ui.press({ key: 'zurueck' })
  expect(await has(ui, 'rueckgaengig')).toBe(false)
  await ui.press({ key: 'machen' })
  await h.clock.advance(10)
  expect(h.log.asked[0].prompt).toContain(`Removed by the person, do not make again: ${lost.toLowerCase()}`)
  expect([cardsIn(h).length, cardsIn(h).some(c => c.term === lost)]).toEqual([5, false])
})

test('the last bug removed leads back to the start, where it can be brought back', async ($, on) => {
  const { h, ui } = await pane($, on, { store: deckOf() })
  await ui.press({ key: 'zu:fehler' })
  await ui.press({ key: 'fang:2' })
  await ui.press({ key: 'entfernen' })
  expect([await has(ui, 'zu:quiz'), await has(ui, 'zu:fehler')]).toEqual([true, false])
  await done($)
  expect(await sees(ui, /Claude ist fertig/)).toBe(false)
  await ui.press({ key: 'rueckgaengig' })
  expect([await has(ui, 'zu:fehler'), (h.kept.get('karten:/p')!.value as any).bugs.length]).toEqual([true, 1])
})

test('a question about a card goes behind the draft and is not sent', async ($, on) => {
  const { h, ui } = await pane($, on, { store: deckOf(1), box: 'Mein Entwurf' })
  await ui.press({ key: 'zu:quiz' })
  expect(await has(ui, 'fragen')).toBe(false)
  await right(ui)
  await ui.press({ key: 'fragen' })
  expect(h.log.box).toBe('Mein Entwurf\n\nErklär mir «Begriff 0» an unserem Code hier. Stimmt diese Antwort: «Richtig 0»?')
  h.log.box = ''
  await ui.press({ key: 'zurueck' })
  await ui.press({ key: 'zu:fehler' })
  await ui.press({ key: 'fang:2' })
  await ui.press({ key: 'fragen' })
  expect(h.log.box.startsWith('Erklär mir')).toBe(true)
  expect(h.log.box).toContain('s += n')
})

test('a prompt box that takes nothing is told', async ($, on) => {
  const { h, ui } = await pane($, on, { store: deckOf(1), isFull: true })
  await ui.press({ key: 'zu:karten' })
  await ui.press({ key: 'umdrehen' })
  await ui.press({ key: 'fragen' })
  expect([h.log.filled.length, h.log.toasts]).toEqual([0, ['Das Eingabefeld liess sich nicht füllen.']])
})

test('the row makes way for a loud one and for a higher one', async ($, on) => {
  const h = host(on)
  await start($)
  // The kit stacks the band as the app does, so these are rows as other mods are handed them.
  const drawn = async () => {
    await (await $.ui.mount(ROW('desktop'))).unmount()
    return h.log.rows
  }
  await $.turn.start({ text: 'x', turnId: 't' } as any)
  await h.clock.advance(31_000)
  // The kit's own row stands in for another mod: with a loud box, as really drawn, it takes the place alone.
  h.log.isLoud = true
  const [loud, ...others] = await drawn()
  expect([loud.plugin, others]).toEqual(['test', []])
  h.log.isLoud = false
  const own = (await drawn()).find(r => r.plugin === 'karteikarten')
  expect(JSON.stringify(own.tree)).toContain('Lust auf eine Karte')
  const quiet = (plugin: string) => ({ plugin, tree: { type: 'Text', props: {}, children: [plugin] } })
  const seen = async (...rows: any[]) => {
    await (await ($.ui.mount as any)({ ...ROW('desktop'), component: 'AbovePromptList', props: { ...ROW('desktop').props, rows } })).unmount()
    return h.log.rows.map(r => r.plugin)
  }
  expect(await seen(own, quiet('logbuch'), quiet('fremd'))).toEqual(['karteikarten', 'logbuch', 'fremd'])
  expect(await seen(own, quiet('leuchtturm'))).toEqual(['leuchtturm'])
  expect(await seen(own, quiet('krabbenkasse'))).toEqual(['karteikarten', 'krabbenkasse'])
  expect(await seen(own, loud)).toEqual(['test'])
  expect(await seen(own, quiet('krabbentresor'))).toEqual(['krabbentresor'])
})

test('with a card to bring back, what else there is to say is still said', async ($, on) => {
  const { h, ui } = await pane($, on, { store: deckOf(), reply: null })
  await ui.press({ key: 'zu:fehler' })
  await ui.press({ key: 'fang:2' })
  await ui.press({ key: 'entfernen' })
  await ui.press({ key: 'machen' })
  await h.clock.advance(10)
  expect([await sees(ui, /Haiku hat nicht geantwortet/), await has(ui, 'rueckgaengig')]).toEqual([true, true])
  h.block(5)
  await ui.press({ key: 'rueckgaengig' })
  expect([await sees(ui, /Das liess sich nicht speichern/), await has(ui, 'rueckgaengig')]).toEqual([true, true])
  await ui.press({ key: 'rueckgaengig' })
  expect([await sees(ui, /Wieder dabei/), await has(ui, 'zu:fehler')]).toEqual([true, true])
})

test('a German password name with an ending counts as a secret too', () => {
  for (const text of ['FTP_PASSWORT_PROD=Sommer2024xyz', 'DB_KENNWORT_2: Sommer2024xyz', 'passwort-neu = "Sommer-Regen"']) expect([text, hasSecret(text)]).toEqual([text, true])
  for (const text of ['password_field = PasswordInput()', 'passwort_laenge = 12', 'const token_count = 60000000']) expect([text, hasSecret(text)]).toEqual([text, false])
})

test('a move into a full deck costs no learned card', async ($, on) => {
  const base = deckIn(reply(1), 1).cards[0]!
  const many = (n: number, name: string, box: (i: number) => number) => ({ cards: Array.from({ length: n }, (_, i) => ({ ...base, id: `${name}${i}`, term: `${name} ${i}`, box: box(i), isLearned: box(i) >= 2 })), bugs: [] })
  const { h } = await pane($, on, { store: { 'karten:/p': many(60, 'hier', i => (i < 30 ? 4 : 0)), 'karten:/p/.claude/worktrees/a': many(30, 'dort', i => (i < 5 ? 3 : 0)) } })
  const cards = cardsIn(h)
  expect([cards.length, cards.filter(c => c.isLearned).length, cards.filter(c => c.term.startsWith('dort')).length]).toEqual([60, 35, 5])
})
