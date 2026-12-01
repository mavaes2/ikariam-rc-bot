/**
 * Parseur de rapports de combat Ikariam (texte brut FR).
 * Accepte un collage avec retours à la ligne, ou tout sur une seule ligne.
 * Gère espaces insécables / fines, virgules décimales, unités absentes (points),
 * et plusieurs rounds si le texte contient plusieurs « Bataille de ».
 */

const SPACE_RE = /[\s\u00A0\u202F\u2009\u2008\u2007\u200A\u200B\uFEFF]/g;

// Nombre FR : espaces (fins / insécables), virgule décimale, % optionnel.
const NUM = String.raw`[-+]?[\d\s\u00A0\u202F\u2009\u2008\u2007\u200A.,]+(?:\s*%)?`;
// Unité : Nom....reste(-pertes)  |  Stat : Nom....valeur  |  Case vide : ......
const NAMED = String.raw`([A-Za-zÀ-ÿ][A-Za-zÀ-ÿ'’.\- ]*?)\.{2,}(${NUM})(?:\((${NUM})\))?`;
const EMPTY = String.raw`(\.{5,})`;
const SLOT = String.raw`(?:${NAMED}|${EMPTY})`;
const PAIR_RE = new RegExp(SLOT + String.raw`\s*-\s*` + SLOT, 'g');

const HEADER_RE =
  /Bataille\s+de\s+(.+?)\s*\((\d{1,2}\.\d{1,2}\.\d{2,4}\s+\d{1,2}:\d{2}(?::\d{2})?)\)/i;

const MIRACLE_RE =
  /Le miracle\s+['«"](.+?)['»"]\s+de\s+(.+?)\s+est actif\.\s*(?:\((\d{1,2}\.\d{1,2}\.\d{2,4}\s+\d{1,2}:\d{2}(?::\d{2})?)\))?/gi;

const PLAYER_RE = /([^,[\]\n]+?\[[^\]]+\])\s+de\s+(.+?)(?=,\s*[^,[\]\n]+?\[[^\]]+\]|$)/g;

export function parseFrNumber(raw) {
  if (raw == null) return null;
  let s = String(raw).trim().replace(/%/g, '').trim();
  s = s.replace(SPACE_RE, '').replace(',', '.');
  if (!s || s === '+' || s === '-') return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

function cleanName(name) {
  return (name || '').replace(/\s+/g, ' ').trim();
}

function normalizeKey(name) {
  return cleanName(name)
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}/gu, '');
}

function classifyLabel(name) {
  const n = normalizeKey(name);
  if (!n) return 'empty';
  if (n.includes('generaux')) return 'generals';
  if (n.includes('pourcentage')) return 'damagePct';
  if (n.includes('dommage')) return 'damage';
  if (n.includes('attaque')) return 'attackPoints';
  if (n.includes('defense')) return 'defensePoints';
  if (n === 'mur') return 'wall';
  return 'unit';
}

function parseSlot(name, remainRaw, lostRaw, empty) {
  if (empty || !name) return null;
  const remain = parseFrNumber(remainRaw) ?? 0;
  const lostParsed = lostRaw == null || lostRaw === '' ? null : parseFrNumber(lostRaw);
  return {
    name: cleanName(name),
    remain,
    lost: lostParsed == null ? 0 : Math.abs(lostParsed),
    hasLosses: lostParsed != null,
  };
}

function parsePlayers(sideText) {
  const text = cleanName(sideText || '');
  if (!text) return [];
  const players = [];
  PLAYER_RE.lastIndex = 0;
  let m;
  while ((m = PLAYER_RE.exec(text))) {
    const rawName = cleanName(m[1]);
    const bracket = rawName.match(/^(.*?)\[([^\]]+)\]$/);
    players.push({
      name: bracket ? cleanName(bracket[1]) : rawName,
      alliance: bracket ? bracket[2].trim() : null,
      cities: cleanName(m[2])
        .split(',')
        .map((c) => c.trim())
        .filter(Boolean),
    });
  }
  if (players.length) return players;
  return text ? [{ name: text, alliance: null, cities: [] }] : [];
}

function parseHeaderAndSides(block) {
  const header = block.match(HEADER_RE);
  let city = null;
  let date = null;
  let afterHeader = block;
  if (header) {
    city = cleanName(header[1]);
    date = header[2].trim();
    afterHeader = block.slice(header.index + header[0].length);
  }

  const dash = afterHeader.search(/-{8,}/);
  const preamble = dash >= 0 ? afterHeader.slice(0, dash) : afterHeader;
  const vs = preamble.match(/(.+?)\s+vs\s+(.+?)(?:\s*$)/is);
  const attackers = vs ? parsePlayers(vs[1]) : [];
  const defenders = vs ? parsePlayers(vs[2]) : [];
  return { city, date, attackers, defenders };
}

function parseMiracles(block) {
  const miracles = [];
  MIRACLE_RE.lastIndex = 0;
  let m;
  while ((m = MIRACLE_RE.exec(block))) {
    const ownerRaw = cleanName(m[2]);
    const bracket = ownerRaw.match(/^(.*?)\[([^\]]+)\]$/);
    miracles.push({
      name: cleanName(m[1]),
      owner: bracket ? cleanName(bracket[1]) : ownerRaw,
      alliance: bracket ? bracket[2].trim() : null,
      date: m[3] ? m[3].trim() : null,
    });
  }
  return miracles;
}

function emptySide() {
  return {
    units: [],
    wall: null,
    generals: null,
    attackPoints: null,
    defensePoints: null,
    damage: null,
    damagePct: null,
  };
}

export function parseReport(text) {
  if (!text || typeof text !== 'string') return null;
  const { city, date, attackers, defenders } = parseHeaderAndSides(text);

  const left = emptySide();
  const right = emptySide();
  let pairs = 0;

  PAIR_RE.lastIndex = 0;
  let m;
  while ((m = PAIR_RE.exec(text))) {
    pairs += 1;
    const leftSlot = parseSlot(m[1], m[2], m[3], m[4]);
    const rightSlot = parseSlot(m[5], m[6], m[7], m[8]);
    applySlot(left, leftSlot);
    applySlot(right, rightSlot);
  }

  if (!pairs) return null;

  return {
    city,
    date,
    attackers,
    defenders,
    attacker: left,
    defender: right,
    miracles: parseMiracles(text),
  };
}

function applySlot(side, slot) {
  if (!slot) return;
  const kind = classifyLabel(slot.name);
  if (kind === 'unit') {
    side.units.push(slot);
    return;
  }
  if (kind === 'wall') {
    side.wall = slot;
    return;
  }
  if (kind === 'generals') side.generals = slot.remain;
  else if (kind === 'attackPoints') side.attackPoints = slot.remain;
  else if (kind === 'defensePoints') side.defensePoints = slot.remain;
  else if (kind === 'damage') side.damage = slot.remain;
  else if (kind === 'damagePct') side.damagePct = slot.remain;
}

/**
 * Découpe un texte éventuellement multi-rounds et parse chaque bataille.
 */
export function parseReports(text) {
  if (!text || typeof text !== 'string') return [];
  const matches = [...text.matchAll(/Bataille\s+de\s+/gi)];
  if (matches.length <= 1) {
    const one = parseReport(text);
    return one ? [one] : [];
  }
  const reports = [];
  for (let i = 0; i < matches.length; i++) {
    const start = matches[i].index;
    const end = i + 1 < matches.length ? matches[i + 1].index : text.length;
    const one = parseReport(text.slice(start, end));
    if (one) reports.push(one);
  }
  return reports;
}

export const internals = {
  classifyLabel,
  parsePlayers,
  normalizeKey,
  cleanName,
};
