import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { parseFrNumber, parseReport, parseReports } from '../src/parse.js';
import { formatFr, summarize, summarizeReport } from '../src/summarize.js';
import { verifyDiscordRequest } from '../src/verify.js';
import { handleInteraction } from '../src/worker.js';

const dir = join(dirname(fileURLToPath(import.meta.url)), 'fixtures');
const load = (name) => readFileSync(join(dir, name), 'utf8');

function unit(side, name) {
  const key = name.toLowerCase();
  return side.units.find((u) => u.name.toLowerCase() === key);
}

test('parseFrNumber : espaces fines, insécables, virgule', () => {
  assert.equal(parseFrNumber('-959,40'), -959.4);
  assert.equal(parseFrNumber('-1 075,50'), -1075.5);
  assert.equal(parseFrNumber('-1\u202F075,50'), -1075.5);
  assert.equal(parseFrNumber('2\u00A0688,75'), 2688.75);
  assert.equal(parseFrNumber('47\u2009970,00'), 47970);
  assert.equal(parseFrNumber('47%'), 47);
  assert.equal(formatFr(1075.5), '1 075,50');
  assert.equal(formatFr(47970), '47 970');
  assert.equal(formatFr(959.4), '959,40');
});

test('Santa rosa : parse complet', () => {
  const r = parseReport(load('santa-rosa.txt'));
  assert.ok(r);
  assert.equal(r.city, 'Santa rosa');
  assert.equal(r.date, '30.11.2026 17:55:10');
  assert.equal(r.attackers[0].name, 'Uchiha');
  assert.equal(r.attackers[0].alliance, 'VPV');
  assert.equal(r.attackers[0].cities[0], 'Midnight');
  assert.equal(r.defenders[0].name, 'Fold_UQ T-Cdisp');
  assert.equal(r.defenders[0].alliance, 'USI');
  assert.equal(r.defenders[0].cities[0], 'Santa rosa');

  assert.equal(unit(r.attacker, 'Phalange').remain, 672);
  assert.equal(unit(r.attacker, 'Phalange').lost, 438);
  assert.equal(unit(r.attacker, 'Gyrocoptère').remain, 0);
  assert.equal(unit(r.attacker, 'Gyrocoptère').lost, 66);
  assert.equal(unit(r.attacker, 'Bombardier').lost, 6);
  assert.equal(unit(r.attacker, 'Mortier').remain, 8);
  assert.equal(unit(r.attacker, 'Mortier').lost, 4);
  assert.equal(unit(r.attacker, 'Catapulte').remain, 2);
  assert.equal(unit(r.attacker, 'Catapulte').lost, 2);
  assert.equal(unit(r.attacker, 'Épéiste').remain, 937);
  assert.equal(unit(r.attacker, 'Géant à vapeur').remain, 127);
  assert.ok(!r.attacker.wall);
  assert.equal(r.defender.wall.remain, 1);
  assert.equal(r.defender.wall.lost, 6);
  assert.ok(!unit(r.defender, 'Phalange'));
  assert.ok(!unit(r.defender, 'Catapulte'));
  assert.equal(unit(r.defender, 'Géant à vapeur').remain, 55);
  assert.equal(unit(r.defender, 'Géant à vapeur').lost, 138);
  assert.equal(unit(r.defender, 'Gyrocoptère').remain, 36);
  assert.equal(unit(r.defender, 'Gyrocoptère').lost, 23);
  assert.equal(unit(r.defender, 'Bombardier').remain, 0);
  assert.equal(unit(r.defender, 'Bombardier').lost, 28);

  assert.equal(r.attacker.generals, -959.4);
  assert.equal(r.defender.generals, -1075.5);
  assert.equal(r.attacker.attackPoints, 2688.75);
  assert.equal(r.defender.defensePoints, 2398.5);
  assert.equal(r.attacker.damage, 47970);
  assert.equal(r.defender.damage, 53775);
  assert.equal(r.attacker.damagePct, 47);
  assert.equal(r.defender.damagePct, 53);
});

test('Santa rosa : texte aplati (sans retours à la ligne) et espaces typographiques', () => {
  const a = parseReport(load('santa-rosa.txt'));
  const b = parseReport(load('santa-rosa-flat.txt'));
  const c = parseReport(load('santa-rosa-espaces.txt'));
  assert.equal(b.city, 'Santa rosa');
  assert.equal(b.attacker.generals, a.attacker.generals);
  assert.equal(b.defender.generals, a.defender.generals);
  assert.equal(c.attacker.attackPoints, 2688.75);
  assert.equal(c.defender.generals, -1075.5);
  assert.equal(c.attacker.damage, 47970);
  assert.equal(c.defender.damage, 53775);
});

test('Santa rosa : résumé déterministe, style attendu, < 2000 caractères', () => {
  const r = parseReport(load('santa-rosa.txt'));
  const text = summarize([r]);
  assert.ok(text.length < 2000, `trop long : ${text.length}`);
  assert.match(text, /⚔️ Bataille de Santa rosa – 30\.11\.2026 17:55$/m);
  assert.match(text, /Uchiha \[VPV\] \(Midnight\) vs Fold_UQ T-Cdisp \[USI\] \(Santa rosa\)/);
  assert.match(text, /🔴 Pertes attaquant \(Uchiha\) – 959,40 pts généraux/);
  assert.match(text, /• 438 Phalanges \(reste 672\)/);
  assert.match(text, /• 66 Gyrocoptères \(tous perdus\)/);
  assert.match(text, /• 6 Bombardiers \(tous perdus\)/);
  assert.match(text, /• 4 Mortiers \(reste 8\), 2 Catapultes \(reste 2\)/);
  assert.match(text, /🔵 Pertes défenseur \(Fold_UQ T-Cdisp\) – 1 075,50 pts généraux/);
  assert.match(text, /• 138 Géants à vapeur \(reste 55\)/);
  assert.match(text, /• 28 Bombardiers \(tous perdus\)/);
  assert.match(text, /• 23 Gyrocoptères \(reste 36\)/);
  assert.match(text, /• Mur : -6 \(reste 1\)/);
  assert.match(text, /Attaque 2 688,75 \/ Défense 2 398,50/);
  assert.match(text, /Dommages : 47 970 \(47 %\) vs 53 775 \(53 %\)/);
  assert.match(text, /Air gagné par la défense : l'attaquant n'a plus aucune unité aérienne/);
  assert.match(text, /Au sol, le mur est presque tombé et les géants défensifs ont pris cher/);
  assert.match(text, /L'attaque garde 937 épéistes, 672 phalanges et 127 géants à vapeur (intacts|restants)/);
  assert.match(text, /Round serré : la défense a perdu un peu plus en points de généraux/);
  assert.match(text, /l'attaque n'a plus de soutien aérien/);
});

test('Birmingham : unités absentes d’un côté, multi-joueurs, miracle', () => {
  const r = parseReport(load('birmingham.txt'));
  assert.equal(r.city, 'birmingham');
  assert.equal(r.attackers.length, 3);
  assert.equal(r.attackers[0].name, 'Shockerz');
  assert.equal(r.attackers[2].name, 'Alex');
  assert.equal(r.defenders.length, 2);
  assert.equal(r.defenders[0].name, 'Jjo');
  assert.deepEqual(r.defenders[0].cities, ['Damas', 'Paris', 'Saint germain']);
  assert.equal(r.defenders[1].name, 'kikitoss713');
  assert.ok(!unit(r.attacker, 'Lancier'));
  assert.equal(unit(r.defender, 'Lancier').remain, 95);
  assert.equal(unit(r.attacker, 'Bombardier').remain, 0);
  assert.equal(unit(r.attacker, 'Bombardier').lost, 30);
  assert.equal(r.attacker.generals, -2213);
  assert.equal(r.defender.generals, -572.8);
  assert.equal(r.defender.wall.remain, 4);
  assert.equal(r.defender.wall.lost, 3);
  assert.ok(r.miracles.length >= 2);
  assert.equal(r.miracles[0].name, 'Forge de Héphaïstos');

  const text = summarize([r]);
  assert.ok(text.length < 2000, `trop long : ${text.length}`);
  assert.match(text, /Shockerz \[LPV\] \(Oenopia\)/);
  assert.match(text, /Avantage à la défense|perdu nettement plus/);
  assert.match(text, /Air à l'avantage de la défense|Air gagné par la défense/);
  assert.match(text, /Miracle actif : Forge de Héphaïstos \(défense\)/);
});

test('Multi-rounds : deux batailles de birmingham', () => {
  const text = load('birmingham.txt') + '\n' + load('birmingham-r2.txt');
  const reports = parseReports(text);
  assert.equal(reports.length, 2);
  assert.equal(reports[0].date, '22.11.2026 21:49:21');
  assert.equal(reports[1].date, '22.11.2026 22:49:21');
  assert.equal(reports[1].defenders.some((p) => p.name === 'Julicko'), true);
  assert.equal(unit(reports[1].attacker, 'Gyrocoptère').remain, 0);
  assert.equal(unit(reports[1].attacker, 'Phalange').lost, 1150);
  const summary = summarize(reports);
  assert.ok(summary.length <= 2000);
  assert.match(summary, /2 rounds/);
  assert.match(summary, /Cumul des points de généraux/);
});

test('Texte sans rapport → message d’erreur clair', () => {
  assert.deepEqual(parseReports('bonjour tout le monde'), []);
  const msg = summarize([]);
  assert.match(msg, /Je n'ai pas reconnu/);
});

test('Vérification de signature Discord (Ed25519)', async () => {
  const { publicKey, privateKey } = await crypto.subtle.generateKey('Ed25519', true, ['sign', 'verify']);
  const rawPub = new Uint8Array(await crypto.subtle.exportKey('raw', publicKey));
  const hex = [...rawPub].map((b) => b.toString(16).padStart(2, '0')).join('');
  const timestamp = '1700000000';
  const body = '{"type":1}';
  const sig = new Uint8Array(
    await crypto.subtle.sign('Ed25519', privateKey, new TextEncoder().encode(timestamp + body))
  );
  const sigHex = [...sig].map((b) => b.toString(16).padStart(2, '0')).join('');
  assert.equal(await verifyDiscordRequest(body, sigHex, timestamp, hex), true);
  assert.equal(await verifyDiscordRequest(body, sigHex, '999', hex), false);
  assert.equal(await verifyDiscordRequest(body + 'x', sigHex, timestamp, hex), false);
});

test('Worker : /rc et menu contextuel, refus si ce n’est pas un RC', async () => {
  const ping = await handleInteraction({ type: 1 });
  assert.deepEqual(ping, { type: 1 });

  const rc = load('santa-rosa.txt');
  const slash = await handleInteraction({
    type: 2,
    data: { type: 1, name: 'rc', options: [{ name: 'rapport', value: rc }] },
  });
  assert.equal(slash.type, 4);
  assert.match(slash.data.content, /Bataille de Santa rosa/);
  assert.ok(!slash.data.flags);

  const menu = await handleInteraction({
    type: 2,
    data: {
      type: 3,
      name: 'Résumer le RC',
      target_id: '42',
      resolved: { messages: { 42: { content: rc } } },
    },
  });
  assert.match(menu.data.content, /959,40 pts généraux/);

  const bad = await handleInteraction({
    type: 2,
    data: { type: 1, name: 'rc', options: [{ name: 'rapport', value: 'hello' }] },
  });
  assert.equal(bad.data.flags, 64);
  assert.match(bad.data.content, /Je n'ai pas reconnu/);
});
