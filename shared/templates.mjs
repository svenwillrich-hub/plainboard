// Mitgelieferte Vorlagen, zweisprachig. Jede liefert eine Liste im Format von shared/spec.mjs.
const INK = '#0E1B2B', NAVY = '#1D3550', CLOUD = '#EEF2F6', AMBER = '#E5A23E'
const title = (frame, text, sub, w = 1500) => [
  { type: 'text', frame, x: 50, y: 40, w, text, font_size: 48, bold: true, font: 'serif' },
  ...(sub ? [{ type: 'text', frame, x: 50, y: 108, w, text: sub, font_size: 24, text_color: '#5D6B7A' }] : [])]
const zone = (frame, x, y, w, h, head, hint, color, sticky) => [
  { type: 'shape', frame, x, y, w, h, color, border: 'none', locked: true },
  { type: 'text', frame, x: x + 28, y: y + 24, w: w - 170, text: head, font_size: 28, bold: true },
  { type: 'text', frame, x: x + 28, y: y + 64, w: w - 170, text: hint, font_size: 18, text_color: '#5D6B7A' },
  ...(sticky ? [{ type: 'stack', frame, x: x + w - 116, y: y + 22, w: 90, h: 100, color: sticky }] : [])]
const back = (frame, to, t) => ({ type: 'shape', shape: 'pill', frame, x: 1360, y: 44, w: 190, h: 52, locked: true, text: t('← Agenda', '← Agenda'), color: NAVY, border: 'none', font_size: 20, link_to: to })

export const TEMPLATES = {
  workshop: {
    en: ['Workshop', 'Welcome, agenda with links, check-in, group work, parking lot, wrap-up'], de: ['Workshop', 'Willkommen, Agenda mit Links, Check-in, Gruppenarbeit, Parkplatz, Abschluss'],
    build: t => {
      const F = [['checkin', t('Check-in', 'Check-in')], ['work', t('Group work', 'Gruppenarbeit')], ['park', t('Parking lot', 'Parkplatz')], ['close', t('Wrap-up', 'Abschluss')]]
      const pos = { checkin: [1700, 0], work: [0, 1000], park: [1700, 1000], close: [0, 2000] }
      return [
        { type: 'frame', ref: 'agenda', x: 0, y: 0, w: 1600, h: 900, text: t('Agenda', 'Agenda') },
        ...F.map(([ref, text]) => ({ type: 'frame', ref, x: pos[ref][0], y: pos[ref][1], w: 1600, h: 900, text })),
        { type: 'shape', shape: 'rect', frame: 'agenda', x: 0, y: 0, w: 1600, h: 210, color: INK, border: 'none', locked: true },
        { type: 'text', frame: 'agenda', x: 50, y: 44, w: 1100, text: t('Workshop title', 'Titel des Workshops'), font_size: 60, bold: true, font: 'serif', text_color: '#FFFFFF' },
        { type: 'text', frame: 'agenda', x: 50, y: 134, w: 1100, text: t('Date · Time · Host', 'Datum · Uhrzeit · Moderation'), font_size: 26, text_color: '#A9BACC' },
        ...F.flatMap(([ref, text], i) => [
          { type: 'shape', frame: 'agenda', x: 50, y: 250 + i * 155, w: 1500, h: 130, color: CLOUD, border: 'none' },
          { type: 'shape', shape: 'circle', frame: 'agenda', x: 76, y: 280 + i * 155, w: 70, h: 70, text: String(i + 1), color: NAVY, border: 'none', font_size: 30, bold: true },
          { type: 'text', frame: 'agenda', x: 180, y: 278 + i * 155, w: 800, text, font_size: 34, bold: true },
          { type: 'text', frame: 'agenda', x: 180, y: 326 + i * 155, w: 800, text: t('Goal · minutes', 'Ziel · Minuten'), font_size: 20, text_color: '#5D6B7A' },
          { type: 'shape', shape: 'pill', frame: 'agenda', x: 1290, y: 286 + i * 155, w: 230, h: 58, locked: true, text: t('Go there →', 'Dorthin →'), color: AMBER, text_color: INK, border: 'none', font_size: 22, bold: true, link_to: ref }]),
        ...title('checkin', t('Check-in', 'Check-in'), t('Pull a note from the pad and introduce yourself', 'Notiz vom Stapel ziehen und kurz vorstellen')), back('checkin', 'agenda', t),
        ...zone('checkin', 50, 170, 980, 680, t('Who is here?', 'Wer ist da?'), t('Name, role, one expectation', 'Name, Rolle, eine Erwartung'), CLOUD, 'yellow'),
        { type: 'scale', frame: 'checkin', x: 1070, y: 170, w: 480, h: 200, text: t('How familiar are you with the topic?', 'Wie vertraut bist du mit dem Thema?'), low_label: t('new to me', 'neu für mich'), high_label: t('expert', 'Profi'), color: CLOUD },
        { type: 'scale', frame: 'checkin', x: 1070, y: 400, w: 480, h: 200, text: t('How is your energy?', 'Wie ist deine Energie?'), low_label: t('low', 'niedrig'), high_label: t('high', 'hoch'), color: CLOUD },
        ...title('work', t('Group work', 'Gruppenarbeit'), t('One area per group', 'Ein Bereich je Gruppe')), back('work', 'agenda', t),
        ...[0, 1, 2].flatMap(i => zone('work', 50 + i * 510, 170, 480, 680, `${t('Group', 'Gruppe')} ${i + 1}`, t('Collect, cluster, decide', 'Sammeln, ordnen, entscheiden'), CLOUD, ['yellow', 'light_blue', 'light_green'][i])),
        ...title('park', t('Parking lot', 'Parkplatz'), t('Open questions go here, we answer them at the end', 'Offene Fragen hier ablegen, wir klären sie am Ende')), back('park', 'agenda', t),
        ...zone('park', 50, 170, 1500, 680, t('Open questions', 'Offene Fragen'), t('One question per note', 'Eine Frage pro Notiz'), CLOUD, 'light_blue'),
        ...title('close', t('Wrap-up', 'Abschluss')), back('close', 'agenda', t),
        ...[[t('I take away …', 'Ich nehme mit …'), 'light_green'], [t('I will do next …', 'Als Nächstes mache ich …'), 'yellow'], [t('I wish for …', 'Ich wünsche mir …'), 'light_pink']].flatMap(([h, c], i) => zone('close', 50 + i * 510, 130, 480, 720, h, t('One word or sentence', 'Ein Wort oder Satz'), CLOUD, c))]
    }
  },
  retro: {
    en: ['Retrospective', 'Keep, stop, start and actions'], de: ['Retrospektive', 'Beibehalten, aufhören, anfangen und Maßnahmen'],
    build: t => [{ type: 'frame', ref: 'f', x: 0, y: 0, w: 2120, h: 1100, text: t('Retrospective', 'Retrospektive') }, ...title('f', t('Retrospective', 'Retrospektive'), t('Write 5 minutes, cluster, then vote', '5 Minuten schreiben, ordnen, dann abstimmen')),
      ...[[t('Keep', 'Beibehalten'), t('What works well?', 'Was läuft gut?'), '#EAF4E2', 'light_green'], [t('Stop', 'Aufhören'), t('What holds us back?', 'Was bremst uns?'), '#FBE9E7', 'red'], [t('Start', 'Anfangen'), t('What should we try?', 'Was probieren wir aus?'), '#E7F0FB', 'light_blue'], [t('Actions', 'Maßnahmen'), t('Who does what by when?', 'Wer macht was bis wann?'), '#FBF3DF', 'yellow']].flatMap(([h, s, c, n], i) => zone('f', 50 + i * 510, 180, 490, 870, h, s, c, n))]
  },
  usecase: {
    en: ['Use case canvas', 'Problem, users, data, value, risks and next step'], de: ['Use Case Canvas', 'Problem, Nutzende, Daten, Nutzen, Risiken und nächster Schritt'],
    build: t => [{ type: 'frame', ref: 'f', x: 0, y: 0, w: 1920, h: 1180, text: 'Use Case Canvas' }, ...title('f', 'Use Case Canvas', t('Name of the use case · owner', 'Name des Use Case · verantwortlich')),
      ...[[t('Problem', 'Problem'), t('What hurts today?', 'Was schmerzt heute?')], [t('Users', 'Nutzende'), t('Who benefits?', 'Wer profitiert?')], [t('Solution idea', 'Lösungsidee'), t('What should it do?', 'Was soll sie leisten?')], [t('Data', 'Daten'), t('What do we need, what do we have?', 'Was brauchen wir, was haben wir?')], [t('Value', 'Nutzen'), t('How do we measure it?', 'Woran messen wir ihn?')], [t('Risks', 'Risiken'), t('What could go wrong?', 'Was kann schiefgehen?')]].flatMap(([h, s], i) => zone('f', 50 + (i % 3) * 610, 180 + Math.floor(i / 3) * 400, 590, 380, h, s, CLOUD, ['yellow', 'light_blue', 'light_green', 'violet', 'orange', 'light_pink'][i])),
      { type: 'shape', frame: 'f', x: 50, y: 990, w: 1810, h: 140, color: NAVY, border: 'none', text: t('Next step: who, what, by when?', 'Nächster Schritt: wer, was, bis wann?'), font_size: 30 }]
  },
  brainstorm: {
    en: ['Brainstorming', 'Collect, cluster, prioritise'], de: ['Brainstorming', 'Sammeln, ordnen, priorisieren'],
    build: t => [{ type: 'frame', ref: 'a', x: 0, y: 0, w: 1600, h: 900, text: t('1 · Collect', '1 · Sammeln') }, { type: 'frame', ref: 'b', x: 1700, y: 0, w: 1600, h: 900, text: t('2 · Prioritise', '2 · Priorisieren') },
      ...title('a', t('How might we …?', 'Wie könnten wir …?'), t('One idea per note, do not judge yet', 'Eine Idee pro Notiz, noch nicht bewerten')), ...zone('a', 50, 170, 1500, 680, t('Ideas', 'Ideen'), t('Quantity first', 'Erst Menge'), CLOUD, 'yellow'),
      ...title('b', t('Impact and effort', 'Wirkung und Aufwand')),
      ...[[t('Quick wins', 'Schnell umsetzen'), '#EAF4E2'], [t('Plan', 'Einplanen'), '#E7F0FB'], [t('Maybe later', 'Vielleicht später'), CLOUD], [t('Drop', 'Lassen'), '#FBE9E7']].flatMap(([h, color], i) => [{ type: 'shape', frame: 'b', x: 110 + (i % 2) * 720, y: 130 + Math.floor(i / 2) * 340, w: 700, h: 320, color, border: 'none', locked: true }, { type: 'text', frame: 'b', x: 136 + (i % 2) * 720, y: 152 + Math.floor(i / 2) * 340, w: 600, text: h, font_size: 26, bold: true }]),
      { type: 'text', frame: 'b', x: 110, y: 812, w: 1420, text: t('Effort →', 'Aufwand →'), font_size: 24, align: 'center', text_color: '#5D6B7A' }, { type: 'text', frame: 'b', x: -60, y: 440, w: 240, rotation: -90, text: t('Impact →', 'Wirkung →'), font_size: 24, align: 'center', text_color: '#5D6B7A' }]
  },
  process: {
    en: ['Process map', 'Flow with steps, decision and hand-over'], de: ['Prozessbild', 'Ablauf mit Schritten, Entscheidung und Übergabe'],
    build: t => [{ type: 'frame', ref: 'f', x: 0, y: 0, w: 1900, h: 760, text: t('Process', 'Prozess') }, ...title('f', t('Process map', 'Prozessbild'), t('Double-click to rename, drag arrows from the blue dots', 'Doppelklick zum Umbenennen, Pfeile aus den blauen Punkten ziehen')),
      { type: 'shape', shape: 'pill', ref: 's', frame: 'f', x: 60, y: 330, w: 170, h: 80, text: 'Start', color: NAVY, border: 'none' }, ...[1, 2].map(i => ({ type: 'shape', ref: 'p' + i, frame: 'f', x: 60 + i * 300, y: 310, w: 220, h: 120, text: `${t('Step', 'Schritt')} ${i}`, color: CLOUD, border: NAVY })),
      { type: 'shape', shape: 'diamond', ref: 'd', frame: 'f', x: 970, y: 280, w: 220, h: 180, text: 'OK?', color: '#FBF3DF', border: AMBER }, { type: 'shape', ref: 'p3', frame: 'f', x: 1290, y: 310, w: 220, h: 120, text: `${t('Step', 'Schritt')} 3`, color: CLOUD, border: NAVY }, { type: 'shape', shape: 'pill', ref: 'e', frame: 'f', x: 1620, y: 330, w: 170, h: 80, text: t('End', 'Ende'), color: NAVY, border: 'none' }, { type: 'shape', ref: 'fix', frame: 'f', x: 660, y: 570, w: 220, h: 110, text: t('Rework', 'Nacharbeit'), color: '#FBE9E7', border: 'none' },
      ...[['s', 'p1'], ['p1', 'p2'], ['p2', 'd'], ['d', 'p3', t('yes', 'ja')], ['p3', 'e'], ['d', 'fix', t('no', 'nein'), 'bottom', 'right'], ['fix', 'p2', '', 'top', 'bottom']].map(([from, to, text, from_side, to_side]) => ({ type: 'line', from, to, text, from_side, to_side, path: 'elbow' }))]
  }
}
// Vorlagen sind für Gäste gesperrt, damit im Workshop nichts verrutscht. Die Moderation kann alles ändern.
export const build = (key, lang) => TEMPLATES[key].build((en, de) => (lang === 'de' ? de : en)).map(e => (e.locked || e.type === 'line' ? e : { ...e, guest_locked: true }))
