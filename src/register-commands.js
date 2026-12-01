/**
 * Enregistre les commandes globales auprès de Discord.
 * Usage : DISCORD_APPLICATION_ID=... DISCORD_TOKEN=... node src/register-commands.js
 */

const APP_ID = process.env.DISCORD_APPLICATION_ID;
const TOKEN = process.env.DISCORD_TOKEN;
const API = 'https://discord.com/api/v10';

if (!APP_ID || !TOKEN) {
  console.error('Il faut DISCORD_APPLICATION_ID et DISCORD_TOKEN dans l’environnement.');
  process.exit(1);
}

const commands = [
  {
    name: 'rc',
    type: 1,
    description: 'Résume un rapport de combat Ikariam',
    options: [
      {
        name: 'rapport',
        description: 'Le texte brut du rapport de combat',
        type: 3,
        required: true,
        max_length: 6000,
      },
    ],
  },
  {
    name: 'Résumer le RC',
    type: 3,
  },
];

const res = await fetch(`${API}/applications/${APP_ID}/commands`, {
  method: 'PUT',
  headers: {
    Authorization: `Bot ${TOKEN}`,
    'Content-Type': 'application/json',
  },
  body: JSON.stringify(commands),
});

const body = await res.text();
if (!res.ok) {
  console.error('Échec de l’enregistrement :', res.status, body);
  process.exit(1);
}
console.log('Commandes enregistrées :');
console.log(body);
