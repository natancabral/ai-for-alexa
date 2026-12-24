<p align="center"><img src="docs/img/logo.svg" alt="" width="96"></p>
<h1 align="center">AI for Alexa</h1>
<p align="center"><em>Donnez à votre Alexa un vrai cerveau d'IA.</em></p>
<p align="center"><a href="README.md">🇬🇧 English</a> · <a href="README.pt-BR.md">🇧🇷 Português</a> · <a href="README.es.md">🇪🇸 Español</a> · <b>🇫🇷 Français</b></p>

[![CI](https://github.com/natancabral/ai-for-alexa/actions/workflows/ci.yml/badge.svg)](https://github.com/natancabral/ai-for-alexa/actions/workflows/ci.yml)
[![Release](https://img.shields.io/github/v/release/natancabral/ai-for-alexa)](https://github.com/natancabral/ai-for-alexa/releases)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue)](LICENSE)

Pilotez votre maison connectée avec Claude, ChatGPT, Gemini ou OpenRouter via Home Assistant : à la voix sur votre Echo, avec un micro local, depuis un tableau de bord web ou une application de bureau. Posez-lui aussi toutes vos questions.

## Captures d'écran

<table>
<tr>
<td width="50%" align="center"><img src="docs/img/screens/fr/chat.png" alt="Chat"><br><sub>Chat</sub></td>
<td width="50%" align="center"><img src="docs/img/screens/fr/history.png" alt="Historique"><br><sub>Historique</sub></td>
</tr>
<tr>
<td width="50%" align="center"><img src="docs/img/screens/fr/guide.png" alt="Guide Alexa"><br><sub>Guide Alexa</sub></td>
<td width="50%" align="center"><img src="docs/img/screens/fr/settings.png" alt="Paramètres"><br><sub>Paramètres</sub></td>
</tr>
</table>

## Ce qu'il fait (et ne fait pas)

- Comprend le contexte : « il fait lourd ici », « je vais dormir », « mode cinéma ».
- Répond aux questions générales, avec recherche internet en option (Anthropic).
- Demande confirmation avant de déverrouiller une porte, désarmer une alarme, ouvrir un portail ou créer une automatisation.
- Conserve l'historique des questions et réponses.
- Ne remplace **pas** Alexa : les commandes habituelles fonctionnent comme avant. L'IA répond à « Alexa, pergunte ao Jarvis… ».

## Configuration requise

| Ressource | Minimum |
|---|---|
| CPU | x86_64 à 4 threads, ou ARM64 (sans GPU) |
| RAM | 8 Go |
| Disque | 20 Go libres |
| Système | Ubuntu Server / Debian 12+ ou tout Linux avec Docker |

## Installation

```bash
curl -fsSL https://raw.githubusercontent.com/natancabral/ai-for-alexa/main/install.sh | bash
```

Ouvrez **aussitôt** `http://<ip-du-serveur>:9979` et suivez l'assistant : compte administrateur, jeton Home Assistant, fournisseur d'IA, appareils exposés, voix et Alexa. Aucun fichier à modifier (le tunnel Alexa facultatif demande un jeton dans `.env`).

Installation manuelle et macOS/Windows : [docs/instalacao.md](docs/instalacao.md). Tout appareil pris en charge par Home Assistant fonctionne : voir [docs/home-assistant.md](docs/home-assistant.md).

## Application de bureau

Une application Electron (TypeScript) installe le serveur avec Docker, affiche le tableau de bord et réinitialise le mot de passe. Elle nécessite Docker Desktop. Pour la lancer depuis les sources :

```bash
cd desktop && pnpm install && pnpm start
```

`pnpm dist` génère un installateur non signé. Détails : [desktop/README.md](desktop/README.md).

### Générer les installateurs

Depuis la racine du projet. Chaque commande installe les dépendances de l'application et place l'installateur dans `desktop/dist.noindex/`.

```bash
pnpm build:mac
```

```bash
pnpm build:linux:debian
```

```bash
pnpm build:linux:rpm
```

```bash
pnpm build:win64
```

| | Résultat |
|---|---|
| `build:mac` | `.dmg` pour l'architecture de votre Mac (signé si un certificat est dans le trousseau) |
| `build:linux:debian` | `.deb` x64 |
| `build:linux:rpm` | `.rpm` x64 (sur macOS, d'abord : `brew install rpm`) |
| `build:win64` | installateur `.exe` x64 |

La première génération pour chaque système télécharge Electron et les outils d'empaquetage.

## Langues

Le tableau de bord et l'application de bureau sont en anglais (par défaut), portugais, espagnol et français : cliquez sur un drapeau. La langue des réponses de l'IA et d'Alexa se règle à part, en portugais du Brésil ou en anglais. Le modèle d'interaction Alexa fourni est en portugais du Brésil.

## Fournisseurs d'IA et coût

Anthropic (recommandé), OpenAI, Azure OpenAI, Google Gemini, OpenRouter, Groq, DeepSeek, Mistral, xAI, Ollama, LM Studio/vLLM/llama.cpp et tout endpoint compatible OpenAI. Détails dans [docs/llm.md](docs/llm.md).

**Les abonnements ChatGPT Plus, Claude Pro et Gemini Advanced n'incluent pas l'accès à l'API.** L'API est facturée au jeton, selon le modèle et le nombre d'appareils exposés ; le tableau de bord enregistre les jetons. Options moins chères : offres gratuites, petits modèles via OpenRouter ou modèle 100 % local sur une machine puissante.

## Confidentialité

Envoyé au fournisseur d'IA : votre commande, la conversation récente et un résumé des appareils exposés et de leurs états. Avec la recherche activée, la question va aussi au moteur de recherche. Avec la voix locale, l'audio ne quitte pas la maison. Les demandes Alexa sont transcrites par Amazon, comme d'habitude.

## Questions fréquentes

- **Faut-il un GPU ?** Non.
- **Le micro du navigateur est désactivé.** Les navigateurs ne l'autorisent qu'en HTTPS ou sur `localhost`.
- **Plus d'aide** (en portugais): [dépannage](docs/troubleshooting.md) · [voix](docs/voz.md) · [Alexa](docs/alexa.md) · [portable 24 h/24](docs/laptop.md) · [développement](docs/desenvolvimento.md) · [contribuer](CONTRIBUTING.md)

## Licence

MIT pour le code de ce projet. La voix locale utilise [Piper](https://github.com/OHF-Voice/piper1-gpl) (GPL-3.0), inclus dans l'image Docker ; les modèles de mot d'activation d'openWakeWord sont sous licence CC BY-NC-SA 4.0 (non commerciale).

---

*AI for Alexa is an independent open-source project. It is not affiliated with, endorsed by, or sponsored by Amazon. Alexa and all related marks are trademarks of Amazon.com, Inc. or its affiliates.*
