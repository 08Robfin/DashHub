# Compiler et publier l'appli de bureau

L'appli de bureau (`desktop/`, Tauri 2 en Rust) lance le serveur Python empaqueté par PyInstaller, affiche ses pages dans une fenêtre et reste dans la zone de notification. Le serveur continue de tourner quand on ferme la fenêtre, pour que le Hub reste utilisable.

## Prérequis

- Python 3.11, puis `python -m pip install -r server/requirements.txt pyinstaller`
- Node et pnpm 10 (pour `web/`)
- Rust stable
- La CLI Tauri : `cargo install tauri-cli --version "^2" --locked`, ou sans installation `pnpm dlx @tauri-apps/cli@2` à la place de `cargo tauri`
- Linux (Ubuntu 22.04) : `sudo apt install libwebkit2gtk-4.1-dev libayatana-appindicator3-dev librsvg2-dev patchelf build-essential libssl-dev libxdo-dev`
- Linux (Arch, Manjaro) : `sudo pacman -S --needed webkit2gtk-4.1 libayatana-appindicator librsvg rust nodejs`. Sans pnpm installé, `npx pnpm@10` fait l'affaire. Si la compilation manque de mémoire (LTO complet), `CARGO_PROFILE_RELEASE_LTO=thin CARGO_BUILD_JOBS=6` la soulage pour un build local.
- macOS : les outils en ligne de commande de Xcode (`xcode-select --install`)

## Compiler en local

Les étapes sont les mêmes sur Windows, macOS et Linux :

```sh
python packaging/build.py          # pnpm build dans web/, puis PyInstaller
cd desktop/src-tauri
cargo tauri build                  # appli et installeurs
```

`packaging/build.py --skip-web` réutilise `web/dist` sans le recompiler. Le serveur empaqueté (un dossier `dashhub-server/`, pas un seul fichier : il démarre plus vite et les antivirus s'en méfient moins) arrive dans `desktop/src-tauri/resources/server/`, que Tauri joint à l'appli.

Ce que produit `cargo tauri build`, dans `desktop/src-tauri/target/release/bundle/` :

- Windows : `nsis/DashHub_0.1.0_x64-setup.exe` (installation pour l'utilisateur, sans droits d'administrateur). `cargo tauri build --bundles nsis` évite d'avoir à installer WiX pour le `.msi`.
- macOS : `macos/DashHub.app` et `dmg/DashHub_0.1.0_aarch64.dmg`, non signés
- Linux : `deb/`, `rpm/` et `appimage/`. Le `.deb` et le `.rpm` posent la règle udev `packaging/linux/70-dashhub.rules` (casque SteelSeries en hidraw, `/dev/uinput`). `sh packaging/install-linux.sh` installe plutôt le build local dans `~/.local`, sans droits root (voir [LINUX.md](LINUX.md)).

## Développer sans recompiler le serveur

En version de développement (`cargo run` ou `cargo tauri dev`), la variable `DASHHUB_SERVER_CMD` lance le serveur depuis les sources, dans `server/` :

```sh
cd desktop/src-tauri
DASHHUB_SERVER_CMD="python -m dashhub" DASHHUB_DATA=/tmp/dashhub-dev cargo run
```

Sous PowerShell : `$env:DASHHUB_SERVER_CMD = "python -m dashhub"` avant `cargo run`. Une version de développement ne s'inscrit jamais au démarrage du système.

## Comment l'appli et le serveur se parlent

L'appli lance `dashhub-server --managed --data <dossier>`, avec l'entrée et la sortie standard reliées à elle (et sans console sous Windows).

- Sur la sortie standard, le serveur n'écrit que des annonces, une par ligne : `DASHHUB {"event": "ready", "port": …, "url": "http://127.0.0.1:<port>/app", "hub_url": …, "lang": "fr", "autostart": true}`. `ready` arrive quand il écoute, et de nouveau après un redémarrage sur place (changement de port ou d'adresse). `settings` arrive quand les réglages changent. Tout le reste part dans `<dossier>/dashhub.log`.
- À `ready`, la fenêtre charge `url`. À `ready` et à `settings`, l'appli refait le menu de la zone de notification dans la langue reçue et active ou retire le lancement à l'ouverture de session (avec `--hidden` : l'appli démarre alors dans la zone de notification, sans fenêtre).
- Sur l'entrée standard, l'appli envoie `recast`, `uncast` ou `quit`. Si l'entrée se ferme, le serveur s'arrête : il ne survit jamais à l'appli.
- Si le serveur s'arrête sans qu'on le lui demande, l'appli le relance après 2 s. Après trois arrêts de suite à moins de 30 s du lancement, elle n'essaie plus et affiche une page d'erreur avec le chemin du journal et un bouton Réessayer.
- Quitter (menu de la zone de notification) envoie `quit`, attend jusqu'à 3 s, puis arrête le serveur de force.
- Les liens vers autre chose que `http://127.0.0.1` ou `http://localhost` s'ouvrent dans le navigateur du système.

## Où vivent les données

Réglages, pages, configuration des extensions, icônes et journal sont dans le dossier de données de l'appli :

- Windows : `%APPDATA%\com.dashhub.desktop\`
- macOS : `~/Library/Application Support/com.dashhub.desktop/`
- Linux : `~/.local/share/com.dashhub.desktop/`

La variable `DASHHUB_DATA` le remplace par un autre dossier (pratique pour les essais). Le journal est `dashhub.log` dans ce dossier, et le menu « Ouvrir le journal » l'ouvre directement.

## Publier une version

1. Mettre le même numéro dans `desktop/src-tauri/tauri.conf.json` et `desktop/src-tauri/Cargo.toml`.
2. Pousser une étiquette : `git tag v0.2.0 && git push origin v0.2.0`. On peut aussi lancer le workflow `release` à la main depuis l'onglet Actions.
3. `.github/workflows/release.yml` compile sur Windows, macOS et Linux, signe les mises à jour et joint les installeurs et `latest.json` à un brouillon de version `v<numéro>`. Il reste à relire le brouillon et à le publier : les applis installées ne voient la version qu'une fois publiée.

Les builds macOS ne sont pas signés tant qu'on n'ajoute pas les secrets Apple décrits en tête du workflow. Sans signature, macOS refuse d'ouvrir l'appli au premier lancement (clic droit, Ouvrir, pour passer outre). L'installeur Windows n'est pas signé non plus, et SmartScreen peut avertir au premier lancement.

## Mises à jour

L'appli se met à jour avec le [plugin updater de Tauri](https://v2.tauri.app/plugin/updater/). Au démarrage puis toutes les 6 heures, elle lit `latest.json` sur la dernière version publiée, télécharge le paquet qui correspond à son installation et vérifie sa signature. Elle l'installe quand on clique sur « Redémarrer et mettre à jour », dans Réglages ou dans l'icône de la barre des tâches. Réglages → Mises à jour permet aussi de couper la recherche automatique.

Ce qui se met à jour tout seul :

- Windows : l'installeur NSIS (`.exe`) et le `.msi`. L'installeur tourne en mode passif puis relance DashHub.
- Linux : l'AppImage, remplacée sur place. Les `.deb` et `.rpm` aussi, avec une demande de mot de passe administrateur (pkexec).
- macOS : l'appli `.app`.

Une installation faite avec `packaging/install-linux.sh` ou lancée depuis le dépôt ne se met pas à jour : Réglages l'indique, et c'est `git pull` qui la met à jour.

### Clés et secrets

Les mises à jour sont signées avec une clé minisign. La clé publique est dans `tauri.conf.json` (`plugins.updater.pubkey`). La clé privée ne doit jamais entrer dans le dépôt. Si elle est perdue, les applis déjà installées ne pourront plus accepter de mise à jour et il faudra les réinstaller à la main.

Dans les réglages du dépôt GitHub, Secrets and variables → Actions :

- secret `TAURI_SIGNING_PRIVATE_KEY` : le contenu du fichier de clé privée.
- secret `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` : son mot de passe, vide si la clé n'en a pas.

Pour créer une nouvelle paire : `npx @tauri-apps/cli@2 signer generate -w ~/.tauri/dashhub.key`, puis remplacer `pubkey` dans `tauri.conf.json`.

### Où l'appli cherche les versions

Par défaut, `https://github.com/<ce dépôt>/releases/latest/download/latest.json`. L'appli n'envoie aucun jeton : le dépôt qui porte les versions doit être public. Pour garder le code privé, créer un dépôt public qui ne contient que les versions, puis :

- variable `DASHHUB_RELEASES_REPO` : `propriétaire/nom` de ce dépôt public ;
- secret `DASHHUB_RELEASES_TOKEN` : un jeton à accès fin, limité à ce dépôt, avec Contents en lecture et écriture.

Le workflow publie alors le brouillon dans ce dépôt et grave son adresse dans les applis qu'il compile.

### Construire une AppImage en local

`linuxdeploy` doit trouver les bibliothèques fournies par les wheels Python, qui n'ont pas de chemin de recherche :

```sh
export LD_LIBRARY_PATH=$PWD/desktop/src-tauri/resources/server/_internal/hidapi.libs
cd desktop && npx @tauri-apps/cli@2 build --bundles appimage
```

## Installer sur son propre PC depuis le dépôt

`packaging/install-windows.ps1` arrête l'ancien lancement par le dépôt (la tâche planifiée « DashHub »), reprend la configuration de `data/` si l'appli n'en a pas encore, installe le dernier installeur compilé et lance l'appli. Lance-le dans une session Windows normale (clic droit, Exécuter avec PowerShell). Depuis une appli du Microsoft Store, Windows redirige le dossier AppData vers le stockage privé de cette appli : l'installation y serait invisible pour le reste du système.
