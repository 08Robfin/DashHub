# DashHub

DashHub transforme un Google Nest Hub en Stream Deck pour ton PC (Windows d'abord, macOS et Linux en partie). L'écran tactile affiche une grille de widgets que tu composes toi-même : boutons, curseurs de volume, lecteur de musique, salon vocal Discord, notifications, charge du PC.

Le PC sert l'interface sur le réseau local, et le Hub l'affiche par Cast. Rien ne passe par un service en ligne, sauf ce qu'une extension demande explicitement (la météo, par exemple).

## Ce que ça fait

- Des pages qu'on change en glissant, avec une grille libre. Les tailles vont par demi-bouton : 0,5 × 2, 1 × 1, 2 × 2, 4 × 2.
- Un éditeur sur le PC pour ajouter, déplacer, redimensionner et régler les widgets. Le Hub se met à jour pendant que tu modifies.
- Des boutons qui enchaînent plusieurs actions, avec des conditions (si, sinon) et une apparence qui suit une variable.
- Des extensions : chaque intégration vit dans son dossier et s'active depuis l'éditeur.

| Intégré au noyau | Extensions fournies |
|---|---|
| Applis Windows (ouvrir, fermer), commandes, verrouillage | SteelSeries Sonar (volumes et coupures par canal) |
| Clavier (raccourcis, texte) et souris | Lecture en cours (Spotify, navigateur) |
| Matériel : processeur, mémoire, carte graphique, disque, réseau | Discord (micro, sourdine, salon vocal) |
| Conditions, pauses, changement de page | Notifications Windows, HTTP, météo |
| | Batteries (Bluetooth, Logitech G HUB, manettes Xbox et PS5) |
| | Agents IA : Claude Code, Codex, Copilot CLI, Gemini CLI, Cursor, Muse, Antigravity, OpenCode, Amp, Hermes (sessions en cours, permissions en attente, usage) |

## Installation

Télécharge l'installeur de la dernière version (page Releases du dépôt) : `DashHub_x.y.z_x64-setup.exe` pour Windows. L'installation se fait pour ton compte, sans droits d'administrateur. Des versions macOS et Linux sont construites aussi, avec moins d'intégrations (voir plus bas).

Au premier lancement, un assistant te guide :

1. la langue (français ou anglais, celle du système par défaut)
2. l'adresse de ce PC et le port, choisis tout seuls (un port libre tiré au hasard)
3. la recherche de ton Nest Hub sur le réseau, et un bouton pour afficher la page dessus tout de suite
4. Discord, avec les étapes pour créer ton application
5. les agents IA (Claude Code, Codex et les autres)
6. la ville pour la météo et les extensions à activer.

Chaque étape peut être passée, et tout se règle ensuite dans l'éditeur (bouton Réglages : langue, adresse du Hub, adresse du PC, port, redémarrage).

DashHub reste dans la zone de notification. Fermer la fenêtre ne l'arrête pas, pour que le Hub continue de marcher. Le menu de l'icône permet de rouvrir l'éditeur, de remettre la page sur le Hub, de redémarrer le serveur ou de quitter.

Tes réglages et tes pages sont dans ton dossier d'applications (`%APPDATA%\com.dashhub.desktop` sous Windows).

### Systèmes

| | Windows | macOS et Linux |
|---|---|---|
| Hub, pages, éditeur, météo, HTTP, Discord, agents IA | oui | oui |
| Applis, clavier, souris, son du PC, SteelSeries Sonar, lecture en cours, notifications, batteries | oui | non, ces extensions s'appuient sur des API de Windows |

## Développer

Il faut Python 3.11, Node.js avec pnpm, et Rust pour l'appli de bureau.

```powershell
cd server
python -m pip install -r requirements.txt
```

```powershell
cd web
pnpm install
pnpm build
```

```powershell
cd server
python -m dashhub
```

Le serveur seul se lance ainsi, avec ses données dans `data/` à la racine du dépôt. Ouvre `http://127.0.0.1:<port>/app` : l'assistant au premier lancement, l'éditeur ensuite. Le port est dans `data/settings.json`. Pour compiler l'appli de bureau et les installeurs, voir [docs/BUILD.md](docs/BUILD.md).

## Sécurité

- Seuls le Hub (son adresse IP) et le PC lui-même peuvent se connecter. Toute autre machine du réseau reçoit un refus.
- L'éditeur et tout ce qui modifie la configuration ne répondent qu'en local, sur `127.0.0.1`.
- Le Hub ne peut lancer que les actions des widgets que tu as configurés. Il ne peut pas envoyer de commande arbitraire.
- Le serveur vérifie l'en-tête `Host` et l'origine des requêtes, pour qu'une page web ouverte sur le PC ne puisse pas le piloter.

## Organisation du projet

```
server/dashhub/   le noyau : serveur web, moteur d'actions, chargement des extensions, affichage sur le Hub, traductions
server/dashhub/builtin/   Windows, clavier, souris, matériel, enchaînements
plugins/          une extension par dossier (plugin.py, et widget.js si elle a un widget)
web/              l'interface : le Hub, l'éditeur et l'assistant (Preact, Vite, TypeScript)
desktop/          l'appli de bureau (Tauri) : fenêtre, icône de la zone de notification
packaging/        l'empaquetage du serveur (PyInstaller)
data/             tes données en développement, créées au premier lancement (jamais versionnées)
```

Le serveur est en Python avec aiohttp. À l'usage il occupe environ 50 Mo de mémoire et moins de 0,2 % du processeur. L'interface compilée pèse moins de 20 Ko compressée.

## Écrire une extension

Voir [docs/EXTENSIONS.md](docs/EXTENSIONS.md). Une extension simple tient en un fichier Python d'une trentaine de lignes. Ses textes se traduisent avec un fichier `locales/en.json` dans son dossier.

## Relier Discord

1. Ouvre https://discord.com/developers/applications et crée une application.
2. Dans OAuth2, ajoute la redirection `http://localhost`.
3. Colle l'identifiant (Client ID) et le secret (Client Secret) dans l'assistant, ou plus tard dans l'éditeur, bouton Extensions.
4. Discord affiche une fenêtre d'accord sur le PC. Accepte.

L'identifiant, le secret et le jeton restent sur ton PC, dans `data/plugins/`.

## Relier les agents IA

Installe les hooks dans l’étape **Agents IA** du premier lancement ou dans
**Éditeur → Extensions → Agents IA**. Chaque agent a sa fiche, qui affiche l’état de ses hooks
et permet de les installer, les mettre à jour ou les retirer. DashHub sauvegarde les fichiers
de réglages avant chaque modification.

| Agent | Fichier modifié | Permissions depuis DashHub |
|---|---|---|
| Claude Code | `~/.claude/settings.json` | oui |
| Codex | `~/.codex/hooks.json` | oui |
| GitHub Copilot CLI | `~/.copilot/hooks/dashhub.json` | oui |
| Muse Code | `~/.config/muse/settings.json` | oui |
| OpenCode | `~/.config/opencode/plugins/dashhub.js` | oui |
| Gemini CLI | `~/.gemini/settings.json` | non, suivi seulement |
| Cursor | `~/.cursor/hooks.json` | non, suivi seulement |
| Antigravity | `~/.gemini/config/hooks.json` (groupe `dashhub`) | non, suivi seulement |
| Amp | `~/.config/amp/plugins/dashhub.ts` | non, suivi seulement |
| Hermes Agent | `~/.hermes/plugins/dashhub/` | non, suivi seulement |

Ouvre ensuite une nouvelle session Claude Code, valide le hook Codex dans `/hooks` (CLI)
ou **Paramètres → Hooks** (application de bureau), active l’extension Hermes avec
`hermes plugins enable dashhub`, et redémarre les autres agents.

Le bandeau, le widget **Notifications** et celui des **Sessions des agents IA** permettent
d'autoriser ou de refuser une demande en attente. **Détails et options** affiche l'action complète
et, pour Claude, les éventuelles règles d'autorisation proposées avec leur portée.
**Répondre dans l'agent** rend la main au dialogue d'origine, comme à l’expiration de la demande.

DashHub lit les fichiers de session Codex pour l’état des tâches et les niveaux d’usage.
L’option **Afficher les quotas Claude** utilise la ligne d’état de Claude Code lorsque
l’abonnement expose ces quotas et qu’aucune ligne d’état personnalisée n’est configurée.

## Batteries

- **Bluetooth** : lu dans Windows. Seuls les appareils connectés qui annoncent leur batterie apparaissent.
- **Logitech** : lu dans G HUB, qui doit tourner.
- **Manettes Xbox** : quatre niveaux seulement, c'est tout ce que Windows fournit.
- **Manettes PS5** : lu directement sur la manette, en USB ou en Bluetooth.
