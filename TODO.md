# TODO : partie agents

Les points 0 à 6 sont faits (titres, questions et plans, usage, appels d'outils, sous-agents, vue par fichier, Copilot, Gemini, OpenCode).
Tout reste en observation passive : on ne lance jamais l'agent nous-mêmes.

## À vérifier sur une vraie installation

Ces parties suivent des formats non documentés, codés d'après la doc des agents et l'ancien TODO, sans exemple local pour les tester.

- **Claude, questions et plans** : que `PermissionRequest` se déclenche bien pour `AskUserQuestion` et `ExitPlanMode` dans tous les modes, et que le format de `answers` (`{"<question>": "label, label"}`) est accepté par la version installée. Si `PermissionRequest` manque dans un mode, ajouter le filet `PreToolUse` (matcher `AskUserQuestion`, dédoublonné par `tool_use_id`).
- **Codex, sous-agents depuis la session parente** : noms des champs de `collab_close_end` (on lit `receiver_thread_id`, `thread_id` ou `agent_id`, puis `status`) et contenu JSON de `<subagent_notification>`. Aucun rollout local n'en contient.
- **Usage des comptes** (option désactivée par défaut) : forme exacte des réponses de `api.anthropic.com/api/oauth/usage` et de `chatgpt.com/backend-api/wham/usage` (`rate_limit.primary_window`…).
- **OpenCode** : événements `permission.asked` et `question.asked`, routes de réponse (`/permission/:id/reply`, `/question/:id/reply`, et leurs variantes `/api/session/...`), champs de `GET /session/:id/diff`. Pas d'OpenCode récent testé.
- **Copilot** : quota du compte, toujours aucune source fiable.

---

## 7. Marketplace d'extensions sur le site (GitHub Pages)

**Actuellement**
- Le site ([site/](site/), construit par `pnpm site`, déployé par `.github/workflows/pages.yml`) n'a qu'une page d'accueil et des démos.
- Rien ne liste les extensions, ni celles fournies avec DashHub, ni celles des autres.
- Quelqu'un qui cherche « Home Assistant » ou « YouTube Music » ne sait pas si une extension existe.

**À faire** — une page statique simple, `site/marketplace.html`, alimentée par un seul JSON :
- **Le JSON** : `site/public/marketplace.json`.
  - On y ajoute une extension par pull request, ce qui garantit une relecture avant publication.
  - Pas de backend, pas de compte, pas de soumission depuis la page.
- **Champs par extension**
  - `title`, obligatoire.
  - `description`, en **markdown**, avec images ou vidéos intégrées possibles.
  - `image` : la vignette.
  - `url` : le lien vers l'extension, de préférence son dépôt GitHub.
  - `author`.
  - `tags` (par exemple `["home assistant", "domotique"]`), pour la recherche.
  - `builtin: true` pour celles fournies avec DashHub.
- **Ce qu'on y met au départ** : les extensions déjà fournies et à quoi elles servent, plus les actions intégrées.
  - Extensions : agents, batterie, Discord, HTTP, média, notifications, Sonar, météo.
  - Actions intégrées : clavier, souris, lancer une app, etc.
- **Affichage**
  - Une grille de cartes (vignette, titre, début de la description), plus un **champ de recherche** sur le titre, la description et les tags.
  - Un clic ouvre le détail, avec la description markdown complète et le bouton vers l'extension.
  - Filtre « Fournies avec DashHub » / « Communauté ».
- **Build** : ajouter `marketplace` aux entrées `rollupOptions.input` de `web/vite.site.config.ts`, et un lien depuis la page d'accueil. Le workflow Pages surveille déjà `site/**`.

**Sécurité** (le contenu vient de tiers, même relu en PR)
- **Markdown**
  - Pas de HTML brut : il est échappé, jamais interprété.
  - Rendu avec `marked`, puis nettoyé par `DOMPurify`. Aucun des deux n'est encore dans `web/` : à ajouter comme dépendances du site seulement.
- **Images et vidéos** : seulement en `https://` et depuis une liste d'hôtes connus. Sinon on ne les affiche pas, on met juste un lien texte.
  - Imgur : `i.imgur.com`.
  - GitHub : `raw.githubusercontent.com`, `user-images.githubusercontent.com`, `github.com/user-attachments/…`.
  - Discord : `cdn.discordapp.com`, `media.discordapp.net`.
  - Vidéos : `.mp4` / `.webm` depuis ces mêmes hôtes, en balise `<video controls>`, sans lecture automatique. Pas d'`<iframe>`.
  - Attributs : `loading="lazy"`, `referrerpolicy="no-referrer"`.
- **Filet de sécurité** : une **Content-Security-Policy** en `<meta>` sur la page, qui reprend la même liste.
  - `img-src 'self' https://i.imgur.com https://raw.githubusercontent.com …` et `media-src` idem.
  - `script-src 'self'`.
  - `frame-src 'none'`.
  - Même si le nettoyage rate quelque chose, le navigateur refuse la source.
- **Liens**
  - Seulement `http(s)://`, donc pas de `javascript:` ni de `data:`.
  - Ouverts avec `target="_blank" rel="noopener noreferrer nofollow"`.
- **Vérification en CI** : un petit script valide `marketplace.json` à chaque PR et fait échouer le build si quelque chose ne va pas.
  - Champs obligatoires présents.
  - `url` et `image` en https.
  - Images sur un hôte autorisé.
  - Description de taille raisonnable.

**Pas pour l'instant** : un bouton « Installer » qui pose l'extension directement dans DashHub, des notes ou avis, une soumission sans PR.

**Plus tard, si le projet le demande** : passer à un vrai site avec front et back, hébergé sur Coolify.
- Base de données des extensions, comptes et connexion des auteurs, soumission et mise à jour sans PR, notes ou avis, statistiques de téléchargement.
- Garder le format de `marketplace.json` comme modèle de données, pour pouvoir importer l'existant tel quel.
- La règle sur les images et vidéos (hôtes autorisés) et la CSP restent valables côté serveur.
- La validation faite aujourd'hui en CI devra alors se faire à la soumission.
