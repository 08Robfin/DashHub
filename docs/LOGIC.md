# Logique, gestes, états et automatisations

Ce document décrit comment `data/deck.json` enregistre ce que fait un bouton, et ce que le serveur en fait. L'éditeur, le Hub et le serveur suivent tous ce format.

## Une action

```json
{ "do": "discord.mute", "off": true, "note": "coupe aussi le micro du stream" }
```

- `do` : l'action, `<extension>.<action>`. Les autres clés sont ses réglages.
- `off` : action désactivée. Elle reste dans la liste mais n'est pas exécutée (l'interrupteur de la carte dans l'éditeur).
- `note` : un commentaire libre, jamais exécuté.

## Les gestes d'un bouton

```json
{ "type": "button", "actions": [], "holdActions": [], "doubleActions": [] }
```

- `actions` : appui court.
- `holdActions` : appui long. Sa durée se règle avec `holdTime` (en secondes, de 0,3 à 3, 0,6 par défaut). Pendant ce temps, un anneau se remplit autour de l'icône. Un toucher et un appui long réussi font aussi rebondir la touche (rien de tout cela en mode « mouvement réduit », sauf l'anneau).
- `doubleActions` : double appui. Quand cette liste est vide, l'appui court part tout de suite. Quand elle ne l'est pas, le Hub attend 250 ms un second appui avant de lancer l'appui court.

Le Hub envoie `POST /api/press/<widget>?gesture=tap|hold|double` (`?hold=1` reste compris).

## Les conditions

Une condition porte sur une variable de l'état en direct (`media.playing`, `discord.mute`, `vars.stream_live`…) :

```json
{ "path": "system.cpu", "op": ">", "value": "80" }
```

Opérateurs : `true`, `false`, `==`, `!=`, `>`, `<`, `>=`, `<=`, `contains`. Plusieurs conditions se combinent avec `"join": "and"` (toutes vraies) ou `"join": "or"` (au moins une).

## Si, Sinon si, Sinon

```json
{
  "do": "flow.if",
  "branches": [
    { "join": "and", "conds": [{ "path": "vars.stream_live", "op": "true" }], "then": [] },
    { "join": "or", "conds": [{ "path": "system.cpu", "op": ">", "value": "80" }], "then": [] }
  ],
  "else": []
}
```

La première branche dont les conditions sont vraies s'exécute (Si, puis chaque Sinon si). Sinon, `else`. L'ancienne forme à une seule condition (`path`, `op`, `value`, `then`, `else`) reste comprise.

## Répéter, attendre

```json
{ "do": "flow.repeat", "times": 3, "actions": [] }
{ "do": "flow.delay", "ms": 500 }
```

`times` va de 1 à 50. `ms` va jusqu'à 10 000.

## Variables

```json
{ "do": "flow.set", "name": "stream_live", "op": "toggle" }
{ "do": "flow.set", "name": "deaths", "op": "add", "value": "1" }
{ "do": "flow.set", "name": "scene", "op": "set", "value": "Jeu" }
```

Les variables sont publiées dans l'état sous `vars` (`vars.stream_live`) et gardées dans `vars.json` du dossier de données. `"true"` et `"false"` deviennent des booléens, un nombre devient un nombre. Un libellé peut les afficher : `{vars.deaths} morts`.

## Requêtes HTTP en cascade

`http.request` peut garder sa réponse. Il suffit de lui donner un nom :

```json
{ "do": "http.request", "method": "GET", "url": "https://api.exemple.fr/user", "name": "user", "path": "data.id" }
```

La réponse est alors publiée sous `http.user` :

- `status` : le code de la réponse (0 si la requête n'a pas pu partir), `ok` : vrai sous 400, `error` : le message quand elle n'a pas pu partir.
- `text` : le texte brut (tronqué à 10 000 caractères), `json` : la réponse lue comme du JSON (vide si ce n'en est pas), `value` : ce que désigne `path` dans le JSON.

Un nom rend la réponse « à traiter » : un code 404 ou 500 ne coupe plus l'enchaînement, c'est à un `flow.if` de décider (`http.user.ok` est faux, `http.user.status` `==` `404`…). Sans nom, une réponse en erreur remonte comme une erreur d'action, comme avant.

L'adresse, les en-têtes, le corps et `path` acceptent des variables entre accolades. Une requête suivante peut donc utiliser la première :

```json
[
  { "do": "http.request", "url": "https://api.exemple.fr/user", "name": "user" },
  { "do": "flow.if",
    "branches": [{ "conds": [{ "path": "http.user.ok", "op": "true" }],
                   "then": [{ "do": "http.request", "method": "POST", "url": "https://api.exemple.fr/users/{http.user.json.id}/ping", "name": "ping" }] }],
    "else": [{ "do": "flow.set", "name": "erreur", "op": "set", "value": "indisponible" }] }
]
```

## États d'un bouton

```json
{
  "type": "button", "label": "Micro", "icon": "mic",
  "rules": [{ "name": "Coupé", "path": "discord.mute", "op": "true", "label": "Coupé", "icon": "mic-off", "color": "#6b1a22", "active": true }],
  "cycle": false
}
```

- L'état par défaut est l'apparence du bouton lui-même. Chaque élément de `rules` est un état de plus, avec son nom, son apparence, et la condition qui l'active (associée à une variable). Le premier état dont la condition est vraie s'affiche.
- `cycle: true` : les conditions sont ignorées, et chaque appui court passe à l'état suivant (le défaut, puis chaque état, puis de nouveau le défaut). Le serveur garde l'état en cours dans `state.states[<widget>]` (0 pour le défaut).

## Affichage conditionnel

`showWhen` (une condition, comme ci-dessus) masque l'élément sur le Hub tant qu'elle est fausse. Sa place ne reste pas vide : un voisin visible qui partage tout un bord avec lui la reprend. On cherche d'abord à gauche puis à droite (même ligne, même hauteur), puis au-dessus puis en dessous (même colonne, même largeur). Sans voisin de ce genre, la place reste vide. Le deck enregistré ne change pas : c'est seulement l'affichage qui s'adapte.

Exemple des pages par défaut : la touche Quitter n'apparaît qu'en vocal (`discord.channel` vrai). Hors vocal, la touche Casque à sa gauche s'élargit.

## Automatisations

Des enchaînements qui se lancent sans bouton, dans `deck.json` :

```json
"automations": [
  {
    "id": "a1b2c3d4", "name": "Stream du soir", "enabled": true,
    "trigger": { "kind": "time", "at": "18:00", "days": [1, 2, 3, 4, 5] },
    "actions": []
  }
]
```

Déclencheurs (`trigger.kind`) :

- `time` : chaque jour à l'heure `at` (heure du PC, sur 24 h), seulement les jours de `days` (1 lundi, 7 dimanche, vide pour tous).
- `when` : quand ses conditions (`conds`, `join`) deviennent vraies. Il faut qu'elles aient été fausses avant : rester vrai ne relance rien.
- `start` : au démarrage de DashHub, une fois les extensions prêtes.

`POST /api/admin/automation/<id>/run` lance une automatisation tout de suite (bouton Lancer de l'éditeur).
