/**
 * Générateur déterministe de résumés de rapports de combat Ikariam (FR).
 * Pas d'IA : règles fixes, style calqué sur le résumé « Bataille de Santa rosa ».
 */

import { internals } from './parse.js';

const { normalizeKey, cleanName } = internals;

const AIR = new Set(['gyrocoptere', 'bombardier']);
const SIEGE = new Set(['mortier', 'catapulte', 'belier']);
const SUPPORT = new Set(['medecin', 'cuisinier']);
const FEMININE_FIRST = new Set(['phalange', 'catapulte', 'mur']);

const MAX_LEN = 2000;

export function formatFr(n, decimals) {
  if (n == null || !Number.isFinite(n)) return '?';
  const isInt = Math.abs(n - Math.round(n)) < 1e-8;
  const d = decimals != null ? decimals : isInt ? 0 : 2;
  const sign = n < 0 ? '-' : '';
  const [int, frac] = Math.abs(n).toFixed(d).split('.');
  const grouped = int.replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  if (d === 0) return sign + grouped;
  return sign + grouped + ',' + frac;
}

function unitKey(name) {
  return normalizeKey(name);
}

function firstWord(name) {
  return (name || '').trim().split(/\s+/)[0] || '';
}

function pluralize(name, count) {
  if (!name) return name;
  if (Math.abs(count) < 2) return name;
  const words = name.split(/\s+/);
  const first = words[0];
  if (/[sxz]$/i.test(first)) return name;
  words[0] = first + 's';
  return words.join(' ');
}

function isFeminine(name) {
  return FEMININE_FIRST.has(normalizeKey(firstWord(name)));
}

function lostPhrase(remain, feminine, plural) {
  if (remain === 0) return feminine ? (plural ? 'toutes perdues' : 'toute perdue') : (plural ? 'tous perdus' : 'tous perdu');
  return `reste ${formatFr(remain)}`;
}

function formatParticipant(player) {
  const bits = [player.name];
  if (player.alliance) bits[0] += ` [${player.alliance}]`;
  if (player.cities && player.cities.length) bits.push(`(${player.cities.join(', ')})`);
  return bits.join(' ');
}

function formatSidePlayers(players) {
  if (!players || !players.length) return 'camp inconnu';
  return players.map(formatParticipant).join(', ');
}

function firstNames(players) {
  if (!players || !players.length) return 'camp inconnu';
  if (players.length === 1) return players[0].name;
  if (players.length === 2) return `${players[0].name} et ${players[1].name}`;
  return players.map((p) => p.name).join(', ');
}

function dropSeconds(date) {
  if (!date) return null;
  return date.replace(/:(\d{2})$/, (m, s, offset, whole) => {
    // keep HH:MM, drop :SS only if there are already hours and minutes
    const parts = whole.split(/[\s:]/);
    // date like 30.11.2026 17:55:10 → 4 time-ish tokens after split by space then :
    return whole.match(/\d{1,2}:\d{2}:\d{2}$/) ? '' : m;
  });
}

function airUnits(side) {
  const list = (side.units || []).filter((u) => AIR.has(unitKey(u.name)));
  return {
    remain: list.reduce((s, u) => s + (u.remain || 0), 0),
    lost: list.reduce((s, u) => s + (u.lost || 0), 0),
    list,
  };
}

function siegeUnits(side) {
  const list = (side.units || []).filter((u) => SIEGE.has(unitKey(u.name)));
  return {
    remain: list.reduce((s, u) => s + (u.remain || 0), 0),
    lost: list.reduce((s, u) => s + (u.lost || 0), 0),
    list,
  };
}

function groundCombat(side) {
  return (side.units || []).filter((u) => {
    const k = unitKey(u.name);
    return !AIR.has(k) && !SIEGE.has(k) && !SUPPORT.has(k);
  });
}

function lossesLines(side) {
  const lostUnits = (side.units || []).filter((u) => (u.lost || 0) > 0);
  const artillery = lostUnits.filter((u) => SIEGE.has(unitKey(u.name)));
  const others = lostUnits
    .filter((u) => !SIEGE.has(unitKey(u.name)))
    .sort((a, b) => b.lost - a.lost);

  const lines = [];
  for (const u of others) {
    const plural = u.lost >= 2;
    const label = pluralize(u.name, u.lost);
    lines.push(`• ${formatFr(u.lost)} ${label} (${lostPhrase(u.remain, isFeminine(u.name), u.remain === 0 ? plural : u.remain >= 2)})`);
  }

  if (artillery.length === 1) {
    const u = artillery[0];
    const plural = u.lost >= 2;
    lines.push(`• ${formatFr(u.lost)} ${pluralize(u.name, u.lost)} (${lostPhrase(u.remain, isFeminine(u.name), u.remain === 0 ? plural : u.remain >= 2)})`);
  } else if (artillery.length > 1) {
    const allGone = artillery.every((u) => u.remain === 0);
    const allFem = artillery.every((u) => isFeminine(u.name));
    if (allGone) {
      const parts = artillery.map((u) => `${formatFr(u.lost)} ${pluralize(u.name, u.lost)}`);
      lines.push(`• ${parts.join(', ')} (${lostPhrase(0, allFem, true)})`);
    } else {
      const parts = artillery.map((u) => {
        const plural = u.lost >= 2;
        return `${formatFr(u.lost)} ${pluralize(u.name, u.lost)} (${lostPhrase(u.remain, isFeminine(u.name), u.remain === 0 ? plural : u.remain >= 2)})`;
      });
      lines.push(`• ${parts.join(', ')}`);
    }
  }

  if (side.wall && (side.wall.lost || 0) > 0) {
    lines.push(`• Mur : -${formatFr(side.wall.lost)} (reste ${formatFr(side.wall.remain)})`);
  } else if (side.wall && side.wall.remain === 0 && (side.wall.lost || 0) === 0) {
    lines.push(`• Mur : 0`);
  }
  return lines;
}

function unitPriority(name) {
  const k = unitKey(name);
  if (k.includes('epeiste')) return 0;
  if (k.includes('phalange')) return 1;
  if (k.includes('geant')) return 2;
  if (k.includes('lancier')) return 3;
  return 10;
}

function remainingLine(side, who) {
  const units = groundCombat(side)
    .filter((u) => (u.remain || 0) > 0)
    .sort((a, b) => unitPriority(a.name) - unitPriority(b.name) || b.remain - a.remain)
    .slice(0, 3);
  if (!units.length) return null;
  const allIntact = units.every((u) => (u.lost || 0) === 0);
  const parts = units.map((u, i, arr) => {
    const label = pluralize(u.name, u.remain).toLowerCase();
    const text = `${formatFr(u.remain)} ${label}`;
    if (arr.length === 1) return text;
    if (i === arr.length - 1) return `et ${text}`;
    return text;
  });
  const joined =
    parts.length === 2
      ? `${parts[0]} et ${parts[1].replace(/^et /, '')}`
      : parts.join(', ').replace(', et ', ' et ');
  const adj = allIntact ? 'intacts' : 'restants';
  return `${who} garde ${joined} ${adj}`;
}

function airLine(atk, def) {
  const a = airUnits(atk);
  const d = airUnits(def);
  if (a.remain === 0 && d.remain === 0 && a.lost === 0 && d.lost === 0) return null;
  if (a.remain === 0 && d.remain > 0) {
    return "Air gagné par la défense : l'attaquant n'a plus aucune unité aérienne";
  }
  if (d.remain === 0 && a.remain > 0) {
    return "Air gagné par l'attaque : le défenseur n'a plus aucune unité aérienne";
  }
  if (a.remain === 0 && d.remain === 0) {
    return 'Ciel vidé : plus aucune unité aérienne des deux côtés';
  }
  if (a.remain > d.remain * 1.5) {
    return `Air à l'avantage de l'attaque (${formatFr(a.remain)} restants contre ${formatFr(d.remain)})`;
  }
  if (d.remain > a.remain * 1.5) {
    return `Air à l'avantage de la défense (${formatFr(d.remain)} restants contre ${formatFr(a.remain)})`;
  }
  return `Air encore disputé (${formatFr(a.remain)} restants côté attaque, ${formatFr(d.remain)} côté défense)`;
}

function wallLine(def, atk) {
  const wall = def.wall;
  if (!wall) return null;
  const giants = (def.units || []).find((u) => unitKey(u.name).includes('geant'));
  const giantsHurt =
    giants &&
    giants.lost > 0 &&
    giants.lost >= Math.max(50, 0.3 * (giants.remain + giants.lost));
  const suffix = giantsHurt ? ' et les géants défensifs ont pris cher' : '';
  if (wall.remain === 0) return `Au sol, le mur est tombé${suffix}`;
  if (wall.remain <= 2 && wall.lost > 0) {
    return `Au sol, le mur est presque tombé${suffix}`;
  }
  if (wall.lost > 0) return `Le mur a perdu ${formatFr(wall.lost)} niveaux (reste ${formatFr(wall.remain)})${suffix}`;
  return `Le mur tient encore à ${formatFr(wall.remain)}`;
}

function generalsAbs(side) {
  if (side.generals == null) return null;
  return Math.abs(side.generals);
}

function conclusion(report) {
  const atkG = generalsAbs(report.attacker);
  const defG = generalsAbs(report.defender);
  const aAir = airUnits(report.attacker);
  const aSiege = siegeUnits(report.attacker);
  const bits = [];

  if (atkG != null && defG != null) {
    const max = Math.max(atkG, defG, 1);
    const close = Math.abs(atkG - defG) / max <= 0.2;
    if (close) {
      if (defG > atkG) bits.push('Round serré : la défense a perdu un peu plus en points de généraux');
      else if (atkG > defG) bits.push("Round serré : l'attaque a perdu un peu plus en points de généraux");
      else bits.push('Round serré : les pertes en points de généraux sont équivalentes');
    } else if (atkG > defG * 1.5) {
      bits.push("Avantage à la défense : l'attaque a perdu nettement plus en points de généraux");
    } else if (defG > atkG * 1.5) {
      bits.push("Avantage à l'attaque : la défense a perdu nettement plus en points de généraux");
    } else if (atkG > defG) {
      bits.push("L'attaque a perdu plus en points de généraux");
    } else {
      bits.push('La défense a perdu plus en points de généraux');
    }
  }

  const extras = [];
  if (aAir.remain === 0 && (aAir.lost > 0 || airUnits(report.defender).remain > 0)) {
    extras.push("n'a plus de soutien aérien");
  }
  if (aSiege.remain === 0 && aSiege.lost > 0) {
    extras.push("n'a plus d'engins de siège");
  }
  if (extras.length && bits.length) {
    const unique = extras.map((e, i) => (i === 0 ? `l'attaque ${e}` : e.replace(/^n'/, "ni d'").replace("n'a plus d'", "d'")));
    // nicer join: "mais l'attaque n'a plus de soutien aérien ni d'engins de siège"
    let extra = "mais l'attaque ";
    if (extras.length === 1) extra += extras[0];
    else extra += "n'a plus de soutien aérien ni d'engins de siège";
    bits[0] += ', ' + extra;
  } else if (report.defender.wall && report.defender.wall.remain > 0 && atkG != null && defG != null && atkG > defG) {
    bits[0] += ', et le mur défensif tient encore';
  }
  return bits[0] || 'Bilan à prendre avec les unités restantes.';
}

function uniqueMiracles(report) {
  const seen = new Map();
  for (const m of report.miracles || []) {
    const key = `${m.name}|${m.owner}`;
    if (!seen.has(key)) seen.set(key, m);
  }
  return [...seen.values()];
}

function miracleLine(report) {
  const list = uniqueMiracles(report);
  if (!list.length) return null;
  const names = [...new Set(list.map((m) => m.name))];
  const owners = [...new Set(list.map((m) => m.owner))];
  const defNames = new Set((report.defenders || []).map((p) => p.name));
  const atkNames = new Set((report.attackers || []).map((p) => p.name));
  const onDef = owners.filter((o) => defNames.has(o));
  const onAtk = owners.filter((o) => atkNames.has(o));
  let side = '';
  if (onDef.length && !onAtk.length) side = ' (défense)';
  else if (onAtk.length && !onDef.length) side = ' (attaque)';
  else if (onAtk.length && onDef.length) side = ' (des deux côtés)';
  return `Miracle actif : ${names.join(', ')}${side}`;
}

function pointsLine(report) {
  const atk = report.attacker.attackPoints ?? report.attacker.defensePoints;
  const def = report.defender.defensePoints ?? report.defender.attackPoints;
  if (atk == null && def == null) return null;
  return `Attaque ${formatFr(atk)} / Défense ${formatFr(def)}`;
}

function damageLine(report) {
  const a = report.attacker.damage;
  const d = report.defender.damage;
  if (a == null && d == null) return null;
  const ap = report.attacker.damagePct;
  const dp = report.defender.damagePct;
  const pct = (v) => (v == null ? '' : ` (${formatFr(v)} %)`);
  return `Dommages : ${formatFr(a)}${pct(ap)} vs ${formatFr(d)}${pct(dp)}`;
}

export function summarizeReport(report) {
  const date = dropSeconds(report.date);
  const title = `⚔️ Bataille de ${report.city || 'ville inconnue'}${date ? ` – ${date}` : ''}`;
  const vs = `${formatSidePlayers(report.attackers)} vs ${formatSidePlayers(report.defenders)}`;

  const atkName = firstNames(report.attackers);
  const defName = firstNames(report.defenders);
  const atkG = generalsAbs(report.attacker);
  const defG = generalsAbs(report.defender);

  const atkLoss = lossesLines(report.attacker);
  const defLoss = lossesLines(report.defender);

  const lines = [
    title,
    vs,
    '',
    `🔴 Pertes attaquant (${atkName})${atkG != null ? ` – ${formatFr(atkG)} pts généraux` : ''}`,
    ...(atkLoss.length ? atkLoss : ['• Aucune perte d’unité relevée']),
    '',
    `🔵 Pertes défenseur (${defName})${defG != null ? ` – ${formatFr(defG)} pts généraux` : ''}`,
    ...(defLoss.length ? defLoss : ['• Aucune perte d’unité relevée']),
    '',
    '📊 Bilan du round',
  ];

  const bullets = [];
  const pts = pointsLine(report);
  const dmg = damageLine(report);
  const air = airLine(report.attacker, report.defender);
  const wall = wallLine(report.defender, report.attacker);
  const remain = remainingLine(report.attacker, "L'attaque");
  const miracle = miracleLine(report);
  if (pts) bullets.push(`• ${pts}`);
  if (dmg) bullets.push(`• ${dmg}`);
  if (air) bullets.push(`• ${air}`);
  if (wall) bullets.push(`• ${wall}`);
  if (remain) bullets.push(`• ${remain}`);
  if (miracle) bullets.push(`• ${miracle}`);

  lines.push(...bullets);
  lines.push('');
  lines.push(`👉 ${conclusion(report)}`);
  return lines.join('\n');
}

function truncate(text) {
  if (text.length <= MAX_LEN) return text;
  const cut = text.slice(0, MAX_LEN - 1);
  const at = Math.max(cut.lastIndexOf('\n'), cut.lastIndexOf(' '));
  return (at > MAX_LEN / 2 ? cut.slice(0, at) : cut).trimEnd() + '…';
}

export function summarize(reports) {
  if (!reports || !reports.length) {
    return "Je n'ai pas reconnu de rapport de combat Ikariam dans ce texte. Colle le rapport brut (unités, Généraux, Points d'attaque / défense, Dommages).";
  }
  if (reports.length === 1) return truncate(summarizeReport(reports[0]));

  const city = reports[0].city || 'ville inconnue';
  const sameCity = reports.every((r) => r.city === reports[0].city);
  const header = `⚔️ ${reports.length} rounds${sameCity ? ` — Bataille de ${city}` : ''}`;
  const blocks = reports.map((r, i) => {
    const body = summarizeReport(r);
    // In multi-round, prefix with round number if the title is long; keep each block.
    return `—— Round ${i + 1} ——\n${body}`;
  });

  const atkG = reports.reduce((s, r) => s + (generalsAbs(r.attacker) || 0), 0);
  const defG = reports.reduce((s, r) => s + (generalsAbs(r.defender) || 0), 0);
  const footer = `\n👉 Cumul des points de généraux : attaque ${formatFr(atkG)} / défense ${formatFr(defG)}.`;

  let text = [header, ...blocks, footer].join('\n\n');
  if (text.length <= MAX_LEN) return text;

  // Version compacte si le détail dépasse 2000 caractères.
  const compact = [header];
  for (let i = 0; i < reports.length; i++) {
    const r = reports[i];
    const date = dropSeconds(r.date) || '';
    const a = generalsAbs(r.attacker);
    const d = generalsAbs(r.defender);
    compact.push(
      `Round ${i + 1}${date ? ` (${date})` : ''} : généraux ${formatFr(a)} vs ${formatFr(d)} ; ` +
        `attaque ${formatFr(r.attacker.attackPoints)} / défense ${formatFr(r.defender.defensePoints)}.`
    );
  }
  compact.push(footer.trim());
  return truncate(compact.join('\n'));
}

