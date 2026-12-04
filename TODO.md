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

## 7. Marketplace d'extensions

Fait: la boutique vit maintenant dans [market/](market/), un site avec serveur, comptes GitHub et Discord, validation de la première soumission et suivi des releases par tags. DashHub installe une extension depuis le lien `dashhub://install/<id>` ou depuis **Éditeur → Extensions → Ajouter depuis la boutique**.

**Reste à faire**
- Mettre le vrai domaine de la boutique dans `MARKET` ([server/dashhub/market.py](server/dashhub/market.py)) avant la prochaine release.
- Tenir à jour [docs/plugin-api-breaks.json](docs/plugin-api-breaks.json) à chaque version qui casse l'API des plugins.
