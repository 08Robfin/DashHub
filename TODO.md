# TODO — partie agents

Pour chaque point : ce qu'on a aujourd'hui, ce qu'il faudrait, et la source à utiliser.
Tout reste en observation passive : on ne lance jamais l'agent nous-mêmes.

Ordre conseillé : 0 → 1 → 2 → 3 → 6 → 4 → 5.
Le point 7 (marketplace sur le site) est indépendant et peut se faire à tout moment.

---

## 0. Nom des sessions (bug, rapide)

**Actuellement**
- On affiche le nom du dossier, alors que Claude Code nomme chaque session (« Clés de signature DashHub »…).
- Cause : `_claude_title` ([plugin.py](plugins/agents/plugin.py)) cherche `custom-title`, `agent-name` et `summary`. Il ne connaît pas `ai-title`, le type que Claude Code écrit aujourd'hui.
- Il s'arrête aussi à la première ligne trouvée en partant de la fin. Un titre généré récent passe donc devant un `/rename` plus ancien.
- Il ne lit que les 256 derniers Ko, donc un `/rename` fait tôt dans une longue session est perdu.

**À faire** — choisir le titre dans cet ordre :
1. Dernière ligne `{"type":"custom-title","customTitle":…}` (`/rename`). Elle gagne toujours, même si elle est plus ancienne.
2. Dernière ligne `{"type":"ai-title","aiTitle":…}`.
3. Ligne `{"type":"summary","summary":…}`.
4. Premier message utilisateur, tronqué : texte, sans les blocs `<system-reminder>`, `<command-…>`, etc.

**Utiliser**
- Pour le scan : filtrer les octets sur `-title"` avant de parser, ce qui couvre les deux types.
- Retenir par fichier l'offset déjà lu et le titre trouvé, et ne relire que ce qui a été ajouté. Le fichier peut faire des dizaines de Mo.
- Le fichier `custom-title.json` qu'on lit aujourd'hui n'existe plus : à supprimer.

**Pour les autres agents**
- Codex : `session_index.jsonl` reste bien. Si l'index n'a pas de nom, prendre le premier message utilisateur du rollout.
- Copilot : voir point 6.

---

## 1. Questions à choix multiples et validation de plan depuis DashHub

**Actuellement**
- [approvals.py](plugins/agents/approvals.py) `describe()` exclut exprès `AskUserQuestion` et `ExitPlanMode`. La question part donc toujours dans le terminal.
- Le hook abandonne au bout de 45 s (`APPROVAL_TIMEOUT`, timeout du hook 55 s).

**À faire**
- **`AskUserQuestion`** : une carte avec, pour chaque question, son `header`, ses options (`label` + `description`), des boutons radio ou des cases à cocher si `multiSelect`, et toujours un champ « Autre » en texte libre. Garder « Répondre dans l'agent ».
- **`ExitPlanMode`** : afficher `tool_input.plan` en markdown, avec trois choix.
  - Approuver, avec un mode à choisir : accepter les modifs ou normal.
  - Refuser.
  - Demander des changements, avec un champ texte.
- Délai plus long pour ces deux outils seulement, par exemple 10 min, avec le `timeout` du hook ajusté en conséquence. Si rien n'est répondu, la sortie vide actuelle rend la main au terminal.
- Plusieurs cartes ouvertes : seule la première réponse compte, comme aujourd'hui.

**Utiliser** — réponse au hook `PermissionRequest` :
- **Question**
  ```json
  {"hookSpecificOutput":{"hookEventName":"PermissionRequest","decision":{"behavior":"allow",
    "updatedInput":{...tool_input, "answers":{"<texte exact de la question>":"<label>"}}}}}
  ```
  - Choix multiple : labels joints par `", "`. Mettre entre guillemets JSON un label qui contient `", "` ou `"`.
  - « Autre » : le texte tapé tel quel.
  - Carte fermée : `{"behavior":"deny"}`.
- **Plan approuvé** : `{"behavior":"allow","updatedPermissions":[{"type":"setMode","mode":"acceptEdits"|"default","destination":"session"}]}`.
  - Reprendre en priorité le `setMode` déjà proposé dans `permission_suggestions`.
  - Ne pas renvoyer `updatedInput`, sinon Claude revérifie l'entrée.
- **Plan refusé** : `{"behavior":"deny"}`.
- **Changements demandés** : `{"behavior":"deny","message":"<retour de l'utilisateur>"}`.
- **Optionnel** : un hook `PreToolUse` avec matcher `AskUserQuestion`, en filet de sécurité si `PermissionRequest` ne se déclenche pas dans certains modes.
  - Il répond `{"hookSpecificOutput":{"hookEventName":"PreToolUse","permissionDecision":"allow","updatedInput":{…}}}`.
  - Dédoublonner par `tool_use_id`.

**À vérifier** : le format de `answers` n'est pas documenté, il peut changer avec une version de Claude Code. Tester sur la version installée.

---

## 2. Suivi de l'usage

**Actuellement**
- **Claude** : on n'a des chiffres que si DashHub remplace la statusline de Claude Code ([statusline.py](plugins/agents/statusline.py)). Si l'utilisateur a la sienne, ou si Claude ne tourne pas, on n'a rien. On n'a que le 5 h et le 7 jours, ni tokens ni contexte par session.
- **Codex** : OK (rollouts `token_count` et `codex app-server` → `account/rateLimits/read`).
- **Autres agents** : rien.

**À faire, dans l'ordre**
1. **Statusline enchaînée au lieu de remplacée.** Notre script lit le JSON, l'envoie à DashHub, puis lance la commande de statusline d'origine de l'utilisateur avec le même stdin, et affiche sa sortie.
   - Garder la commande d'origine dans notre config à l'installation, et la remettre à la désinstallation.
   - Le JSON de la statusline contient aussi `context_window.context_window_size` et le coût.
2. **Tokens et contexte par session depuis les transcripts** `~/.claude/projects/*/*.jsonl`.
   - Prendre le `message.usage` du dernier message assistant.
   - Contexte utilisé = `input_tokens + cache_creation_input_tokens + cache_read_input_tokens`.
   - % = utilisé / taille de fenêtre : celle de la statusline si connue, sinon 200k (1M pour les modèles `[1m]`).
   - Pour Codex, `token_count` donne déjà `info.total_token_usage` et `model_context_window`.
3. **Optionnel, si on accepte le risque** : lire l'usage du compte Claude même sans session ouverte.
   - Appel : `GET https://api.anthropic.com/api/oauth/usage`.
   - Jeton : `~/.claude/.credentials.json` → `claudeAiOauth.accessToken`, en relisant le fichier à chaque fois.
   - En-têtes : `Authorization: Bearer …`, `anthropic-beta: oauth-2025-04-20`, `User-Agent: claude-cli/<version>`.
   - Ce qu'on obtient : `five_hour`, `seven_day`, `seven_day_opus`, `seven_day_sonnet` (`utilization`, `resets_at`) et `extra_usage`.
   - Fréquence : 30 min au plus. Sur 429, attendre au moins 15 min ou le `Retry-After`.
   - **Ne jamais rafraîchir le jeton.** Le refresh token ne sert qu'une fois et ça déconnecterait Claude Code. Si le jeton est expiré ou qu'on reçoit un 401, afficher « usage non à jour » et attendre que Claude Code le renouvelle.
   - Risque : endpoint non documenté. Utiliser ce jeton hors de Claude Code est une zone grise vis-à-vis des conditions d'utilisation. À mettre derrière une option désactivée par défaut.
4. **Codex, optionnel** : `GET https://chatgpt.com/backend-api/wham/usage` avec le jeton de `~/.codex/auth.json` (`tokens.access_token`, en-tête `ChatGPT-Account-Id`). C'est moins lourd que de lancer `app-server`. Même règle : ne jamais rafraîchir le jeton, même zone grise.

---

## 3. Comprendre les appels d'outils

**Actuellement**
- `what()` ([plugin.py](plugins/agents/plugin.py)) et `_tool_text()` ([conversation.py](plugins/agents/conversation.py)) n'affichent que `Outil : argument brut`. On voit « Bash », « Edit », « Read » sans savoir ce que l'agent fait.
- Appel et résultat ne sont pas reliés, et on ne sépare pas la réflexion du texte.

**À faire**
- **Un seul tableau `nom d'outil → (titre, sous-titre, icône)`**, utilisé par la ligne d'état de la session et par la vue conversation :

  | Outil | Affichage |
  |---|---|
  | Bash | `tool_input.description` si présente (« Lancer les tests »), sinon la commande sans `bash -lc` |
  | Read / Write / Edit | « Lit / Écrit / Modifie `fichier` », chemin relatif au dossier du projet |
  | MultiEdit | `fichier (N modifs)` |
  | Grep / Glob | « Cherche `motif` » |
  | WebSearch | la requête |
  | WebFetch | le nom de domaine |
  | TodoWrite | « k/N faites » + la tâche `in_progress` |
  | Task / Agent | `subagent_type : description` |
  | Skill | `Skill : nom` |
  | MCP (`mcp__serveur__outil`) | « MCP : Serveur Outil » + `title`, `path` ou `file_path` |
  | Codex `exec_command`, `shell` | comme Bash (`cmd` peut être une liste) |
  | Codex `apply_patch` | « Modifie `fichier` » ou « Modifie N fichiers » |
  | Codex `write_stdin`, `update_plan`, `view_image` | masqués |

- **Ligne d'activité** : la session affiche le dernier appel non terminé (« Modifie widget.js », « Lance les tests »), au lieu du nom d'outil seul.
- **Relier appel et résultat** par `tool_use_id` (Claude) ou `call_id` (Codex). Trois états : en cours, fini, erreur.
  - Erreur = `is_error`, code de sortie ≠ 0, ou `stderr` non vide avec échec.
  - Garder un résultat arrivé avant son appel jusqu'à ce que l'appel arrive.
- **Vue conversation** : séparer la réflexion (`thinking` / `reasoning`) du texte, et filtrer aussi `# AGENTS.md instructions` et `<turn_aborted>`.

**Utiliser** : seulement ce qu'on reçoit déjà (`PreToolUse` / `PostToolUse` et les transcripts). Pas de nouvelle source.

---

## 4. Sous-agents

**Actuellement** : correct.
- **Claude** : `SubagentStart` / `SubagentStop`, nom repris du `PreToolUse` Agent/Task, transcript `subagents/agent-<id>.jsonl`.
- **Codex** : 1re ligne du rollout enfant (`thread_spawn`).

**À faire**
- **Codex, depuis la session parente** : lire `collab_agent_spawn_end` (`new_thread_id`, `prompt`, `new_agent_nickname`, `new_agent_role`), puis `collab_close_end` et `<subagent_notification>` pour l'état de fin. On gagne la consigne de départ et un statut exact, au lieu d'attendre que le fichier enfant existe.
- **Carte de sous-agent** : description, puis les 3 derniers appels d'outils avec leur état (en réutilisant le tableau du point 3), puis le résultat. Un sous-agent en arrière-plan renvoie d'abord un simple accusé de lancement : attendre le vrai résultat.
- **État « inconnu »** : un sous-agent toujours « en cours » alors que la session parente est terminée ou silencieuse passe à « inconnu » au lieu de rester bloqué.

---

## 5. Diffs (amélioration modérée, pas prioritaire)

**Verdict** : notre système marche bien pour voir en direct ce que l'agent modifie, et le diff Claude (`structuredPatch`) est exact. Pas besoin de le remplacer. Il a trois vrais défauts :
- **Totaux faux sur les longues sessions.** Le total « N fichiers +a −b » est calculé sur le journal, qui ne garde que 40 entrées par session (`_log`), tous types confondus.
- **Fichiers en double.** Un fichier modifié 10 fois apparaît 10 fois, et les +/− s'additionnent au lieu de donner le changement net.
- **Changements invisibles.** On ne voit pas ce qui passe par Bash (`sed -i`, formateur, `git checkout`), ni si c'est déjà commité ou annulé.

**À faire**
- Garder la liste chronologique des modifs.
- Ajouter une vue **par fichier** avec le total cumulé, tenu hors du journal limité à 40.
- Plus tard, en option : vérifier avec git, en lecture seule, dans le dossier de la session.
  - Commandes : `git status --porcelain=v2 -z` et `git diff --numstat`.
  - Marquer chaque fichier « encore modifié », « déjà commité ou annulé », ou « modifié hors de l'agent ».
  - Ne faire confiance à l'attribution que si une seule session travaille dans ce dépôt.
- **Pas la peine** : diff net par tour, niveaux de confiance, commit ou stage depuis DashHub (on reste en lecture seule).
- **Worktrees** : rien à faire, ils se créent avant de lancer l'agent. Au mieux afficher `git worktree list`.

---

## 6. Copilot, Gemini, OpenCode

### Copilot

**Actuellement** : hooks `~/.copilot/hooks/dashhub.json`, état et permissions (allow, deny, ask). Pas de titre, pas de journal, pas d'usage.

**À faire** — lire `~/.copilot/session-state/<session-id>/` :
- **`workspace.yaml`** :
  - Titre : `name` (`user_named: true` si l'utilisateur l'a renommée).
  - Projet et contexte : `cwd`, `branch`, `repository`.
- **`events.jsonl`** :
  - Journal des outils : `tool.execution_start` (`toolName`, `arguments`, `toolCallId`) et `tool.execution_complete` (`success`, `result`).
  - Tours : `assistant.turn_start` et `assistant.turn_end`.
  - Usage par session : `session.usage_record` (`usage`) et `session.usage_checkpoint` (`totalPremiumRequests`).
- **Noms d'outils** : `bash`/`shell` → Bash, `read_file` → Read, `write_file` → Write, `apply_patch`/`apply_diff` → Edit, `grep`/`search_code` → Grep, `task` → sous-agent, `use_mcp_tool` → MCP.

**À vérifier**
- Que l'id du dossier correspond bien au `session_id` des hooks.
- Le quota du compte Copilot : aucune source fiable trouvée pour l'instant.

### Gemini CLI

**Actuellement** : hooks dans `~/.gemini/settings.json`, état seulement. Pas de permissions, de titre, de journal ni d'usage.

**À faire**
1. **Quota.**
   - Lire `~/.gemini/oauth_creds.json` (ou `$GEMINI_CLI_HOME`).
   - Appel 1 : `POST https://cloudcode-pa.googleapis.com/v1internal:loadCodeAssist` avec `{"metadata":{}}`, qui renvoie `cloudaicompanionProject`.
   - Appel 2 : `POST …/v1internal:retrieveUserQuota` avec `{"project": …}`, qui renvoie `buckets[]` (`modelId`, `remainingFraction`, `resetTime`).
   - Une jauge par modèle, avec % utilisé = (1 − remainingFraction) × 100. Toutes les 5 min au plus.
   - Ne jamais rafraîchir le jeton : s'il est expiré, on saute le relevé.
   - Ne marche qu'avec la connexion Google. Rien pour une clé API ou Vertex.
2. **Transcript et titre.**
   - Utiliser `transcript_path` si les hooks Gemini le fournissent.
   - Sinon : `~/.gemini/projects.json` → `projects[cwd]` donne le dossier, puis `~/.gemini/tmp/<dossier>/chats/session-*-<8 premiers caractères du session_id>.jsonl`.
   - Le format est passé de `.json` à `.jsonl` : gérer les deux.
3. **Noms d'outils** : `run_shell_command`/`shell` → Bash, `read_file` → Read, `write_file` → Write, `replace`/`edit` → Edit, `glob`, `write_todos` → TodoWrite.

### OpenCode

**Actuellement** : plugin [bridges/opencode.js](plugins/agents/bridges/opencode.js), avec les événements `session.*`, `tool.execute.before/after` et `permission.ask`.

**À faire**
1. **Vérifier les permissions en premier.** Les versions récentes émettent l'événement `permission.asked` avec les champs `permission`, `patterns`, `always`, `metadata` et `tool.callID`. Notre plugin lit `permission?.type`, et le hook `permission.ask` n'est peut-être plus appelé du tout. Tester avec la version actuelle d'OpenCode.
   - Si besoin, répondre par l'API du serveur OpenCode : `POST /permission/:id/reply {"reply":"once"|"always"|"reject"}`.
   - Sur les versions récentes : `POST /api/session/:sid/permission/:id/reply {"decision":…}`.
   - Gérer les deux formats.
2. **Questions.**
   - L'événement `question.asked` fournit `{id, sessionID, questions:[{question, header, options:[{label}], multiple}]}`. Les envoyer à DashHub, qui réutilise la carte du point 1.
   - Répondre : `POST /question/:id/reply {"answers":[["label", …], …]}`, un tableau par question, dans l'ordre. Refuser : `POST /question/:id/reject`.
   - Les versions récentes utilisent `/api/session/:sid/form/:id/reply`.
3. **Titre et tokens.**
   - Transmettre `session.updated` (`info.title`) et `message.updated` (`info.tokens{input, output, reasoning, cache{read, write}}`, `info.cost`).
   - `info.parentID` sur `session.created` = sous-agent.
4. **Diffs** : à `session.idle`, `GET /session/:id/diff` (champs `unifiedDiff`, `diff` ou `patch`).

**Attention** : un handler de plugin qui attend une réponse bloque OpenCode. Garder la limite de 55 s.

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
