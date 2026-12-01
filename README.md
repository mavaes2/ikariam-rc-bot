# Ikariam RC

Bot Discord qui résume un rapport de combat Ikariam en un clin d'œil : pertes de chaque camp, points de généraux, combat aérien, mur, et unités restantes.

Le résumé est **déterministe** : pas d'IA, uniquement un parseur et des règles fixes. La réponse tient dans un seul message Discord (moins de 2 000 caractères).

## Comment l'utiliser

1. Colle le rapport de combat brut (texte français d'Ikariam) dans un salon.
2. Clic droit (ou menu `…`) sur le message → **Applications** → **Résumer le RC**.
3. Ou tape `/rc`, puis colle le texte dans l'option `rapport` (jusqu'à 6 000 caractères).

## Invitation

Tu peux ajouter le bot à ton serveur avec ce lien :

[Inviter Ikariam RC](https://discord.com/oauth2/authorize?client_id=1577260116149801062&scope=bot%20applications.commands&permissions=2048)

Le bot n'a besoin que de la permission d'envoyer des messages. Il ne lit pas l'historique du salon tout seul : il ne voit un rapport que lorsque quelqu'un lance `/rc` ou le menu contextuel.

## Comment ça marche

Le bot n'est pas connecté en permanence à Discord. Quand quelqu'un utilise une commande, Discord envoie un POST à un [Cloudflare Worker](https://ikariam-rc-bot.ikariamrcbot.workers.dev). Le Worker vérifie la signature Discord, parse le rapport, et renvoie le résumé. C'est gratuit sur l'offre Workers (le bot ne se réveille que lorsqu'on l'appelle).

## Déploiement

Le Worker `ikariam-rc-bot` tourne déjà sur Cloudflare. Chaque push sur la branche `main` le redéploie via GitHub Actions (`.github/workflows/deploy.yml`), sans écraser les secrets déjà configurés sur le Worker.

### Secrets Cloudflare (déjà en place sur le Worker)

Ces valeurs se définissent une seule fois, et ne doivent jamais être commitées :

```bash
npx wrangler secret put DISCORD_PUBLIC_KEY
npx wrangler secret put DISCORD_APPLICATION_ID
```

- `DISCORD_PUBLIC_KEY` : clé publique de l'application, onglet *General Information* du [portail développeur Discord](https://discord.com/developers/applications). Elle sert à vérifier que les requêtes viennent bien de Discord.
- `DISCORD_APPLICATION_ID` : identifiant public de l'application (celui du lien d'invitation).

### Secrets GitHub Actions (déploiement automatique)

Dans le dépôt : **Settings → Secrets and variables → Actions** :

| Secret | Rôle |
| --- | --- |
| `CLOUDFLARE_API_TOKEN` | Jeton d'API Cloudflare autorisé à déployer des Workers. |
| `CLOUDFLARE_ACCOUNT_ID` | Identifiant du compte Cloudflare. |

Ensuite, un push sur `main` (ou un lancement manuel de l'action **Déployer le Worker**) suffit. Le workflow lance d'abord les tests, puis `wrangler deploy`.

Déploiement manuel, en local, si besoin :

```bash
npx wrangler deploy
```

### Enregistrement des commandes Discord

À faire après la création de l'application, ou si tu modifies les commandes. Il faut le jeton du bot (onglet *Bot* du portail Discord), jamais commité :

```bash
cp .env.example .env
# Remplir DISCORD_APPLICATION_ID et DISCORD_TOKEN, puis :
# export $(grep -v '^#' .env | xargs)
node src/register-commands.js
```

L'URL du Worker, `https://ikariam-rc-bot.ikariamrcbot.workers.dev`, doit aussi être renseignée comme **Interactions Endpoint URL** dans le portail Discord. Discord envoie alors un `PING` : le Worker répond `PONG` automatiquement.

## Tests en local

Aucune dépendance npm n'est nécessaire :

```bash
node --test test/test.js
node src/cli.js test/fixtures/santa-rosa.txt
```

## Fichiers

- `src/worker.js` : point d'entrée Cloudflare (vérifie la signature, dispatch `/rc` et le menu contextuel).
- `src/parse.js` / `src/summarize.js` : analyse du rapport et fabrication du résumé.
- `src/verify.js` : vérification Ed25519 des requêtes Discord.
- `src/register-commands.js` : enregistrement des commandes auprès de l'API Discord.
- `src/cli.js` : résumé d'un fichier en ligne de commande, pour tester.
- `wrangler.toml` : configuration du Worker.
- `.env.example` : noms des variables locales, sans valeurs.

Ne jamais commiter `.env`, `.dev.vars`, ni un jeton (`DISCORD_TOKEN`, `CLOUDFLARE_API_TOKEN`, etc.).
