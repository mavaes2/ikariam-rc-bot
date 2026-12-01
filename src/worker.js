/**
 * Bot Discord HTTP (interactions) pour Cloudflare Workers.
 * Pas de connexion permanente au Gateway : Discord POST ici à chaque commande.
 */

import { parseReports } from './parse.js';
import { summarize } from './summarize.js';
import { verifyDiscordRequest } from './verify.js';

const PING = 1;
const APPLICATION_COMMAND = 2;
const PONG = 1;
const CHANNEL_MESSAGE_WITH_SOURCE = 4;
const EPHEMERAL = 64;
const CHAT_INPUT = 1;
const MESSAGE_COMMAND = 3;

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function optionValue(interaction, name) {
  const options = interaction?.data?.options || [];
  const opt = options.find((o) => o.name === name);
  return opt ? opt.value : null;
}

function messageFromCommand(interaction) {
  if (interaction?.data?.type === MESSAGE_COMMAND) {
    const id = interaction.data.target_id;
    const messages = interaction.data.resolved?.messages || {};
    return messages[id]?.content || '';
  }
  if (interaction?.data?.type === CHAT_INPUT || interaction?.data?.name === 'rc') {
    return optionValue(interaction, 'rapport') || '';
  }
  return '';
}

export async function handleInteraction(interaction) {
  if (interaction.type === PING) return { type: PONG };

  if (interaction.type === APPLICATION_COMMAND) {
    const raw = messageFromCommand(interaction);
    const reports = parseReports(raw);
    if (!reports.length) {
      return {
        type: CHANNEL_MESSAGE_WITH_SOURCE,
        data: {
          content:
            "Je n'ai pas reconnu de rapport de combat Ikariam dans ce message. Colle le rapport brut (unités, Généraux, Points d'attaque / défense, Dommages) dans `/rc`, ou utilise « Résumer le RC » sur un message qui contient le rapport.",
          flags: EPHEMERAL,
        },
      };
    }
    return {
      type: CHANNEL_MESSAGE_WITH_SOURCE,
      data: { content: summarize(reports) },
    };
  }

  return {
    type: CHANNEL_MESSAGE_WITH_SOURCE,
    data: { content: 'Interaction non gérée.', flags: EPHEMERAL },
  };
}

export default {
  async fetch(request, env) {
    if (request.method === 'GET') {
      return new Response('Bot Ikariam RC : OK', {
        headers: { 'Content-Type': 'text/plain; charset=utf-8' },
      });
    }
    if (request.method !== 'POST') {
      return new Response('Method Not Allowed', { status: 405 });
    }

    const signature = request.headers.get('X-Signature-Ed25519');
    const timestamp = request.headers.get('X-Signature-Timestamp');
    const body = await request.text();
    const publicKey = env.DISCORD_PUBLIC_KEY;
    const valid = await verifyDiscordRequest(body, signature, timestamp, publicKey);
    if (!valid) return new Response('Bad request signature', { status: 401 });

    let interaction;
    try {
      interaction = JSON.parse(body);
    } catch {
      return new Response('Invalid JSON', { status: 400 });
    }
    return json(await handleInteraction(interaction));
  },
};
