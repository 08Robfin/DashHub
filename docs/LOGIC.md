# Logic, gestures, states and automations

This document describes how `data/deck.json` records what a button does, and what the server does with it. The editor, the Hub and the server all follow this format.

## An action

```json
{ "do": "discord.mute", "off": true, "note": "also mutes the stream mic" }
```

- `do`: the action, `<plugin>.<action>`. The other keys are its settings.
- `off`: the action is turned off. It stays in the list but doesn't run (the switch on its card in the editor).
- `note`: a free comment, never run.

## A button's gestures

```json
{ "type": "button", "actions": [], "holdActions": [], "doubleActions": [] }
```

- `actions`: short press.
- `holdActions`: long press. Its duration is set by `holdTime` (in seconds, from 0.3 to 3, 0.6 by default). While the finger is down, a ring fills around the icon. A tap and a successful long press also make the key bounce (none of that with reduced motion, except the ring).
- `doubleActions`: double tap. When this list is empty, a short press fires right away. When it isn't, the Hub waits 250 ms for a second tap before running the short press.

The Hub sends `POST /api/press/<widget>?gesture=tap|hold|double` (`?hold=1` is still understood).

## Conditions

A condition checks a variable of the live state (`media.playing`, `discord.mute`, `vars.stream_live`…):

```json
{ "path": "system.cpu", "op": ">", "value": "80" }
```

Operators: `true`, `false`, `==`, `!=`, `>`, `<`, `>=`, `<=`, `contains`. Several conditions combine with `"join": "and"` (all true) or `"join": "or"` (at least one).

## If, Else if, Else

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

The first branch whose conditions are true runs (If, then each Else if). Otherwise, `else` runs. The older single-condition form (`path`, `op`, `value`, `then`, `else`) is still understood.

## Repeat, wait

```json
{ "do": "flow.repeat", "times": 3, "actions": [] }
{ "do": "flow.delay", "ms": 500 }
```

`times` goes from 1 to 50. `ms` goes up to 10,000.

## Variables

```json
{ "do": "flow.set", "name": "stream_live", "op": "toggle" }
{ "do": "flow.set", "name": "deaths", "op": "add", "value": "1" }
{ "do": "flow.set", "name": "scene", "op": "set", "value": "Game" }
```

Variables are published in the state under `vars` (`vars.stream_live`) and kept in `vars.json` in the data folder. `"true"` and `"false"` become booleans, and a number becomes a number. A label can show them: `{vars.deaths} deaths`.

## Chained HTTP requests

`http.request` can keep its response. Give it a name:

```json
{ "do": "http.request", "method": "GET", "url": "https://api.example.com/user", "name": "user", "path": "data.id" }
```

The response is then published under `http.user`:

- `status`: the response code (0 if the request couldn't be sent), `ok`: true below 400, `error`: the message when it couldn't be sent.
- `text`: the raw text (cut at 10,000 characters), `json`: the response read as JSON (empty if it isn't JSON), `value`: what `path` points to in the JSON.

A name makes the response "yours to handle": a 404 or 500 no longer stops the chain, and a `flow.if` decides what to do (`http.user.ok` is false, `http.user.status` `==` `404`…). Without a name, a failed response comes back as an action error, as before.

The URL, the headers, the body and `path` accept variables in braces. A later request can therefore use the first one:

```json
[
  { "do": "http.request", "url": "https://api.example.com/user", "name": "user" },
  { "do": "flow.if",
    "branches": [{ "conds": [{ "path": "http.user.ok", "op": "true" }],
                   "then": [{ "do": "http.request", "method": "POST", "url": "https://api.example.com/users/{http.user.json.id}/ping", "name": "ping" }] }],
    "else": [{ "do": "flow.set", "name": "error", "op": "set", "value": "unavailable" }] }
]
```

## A button's states

```json
{
  "type": "button", "label": "Mic", "icon": "mic",
  "rules": [{ "name": "Muted", "path": "discord.mute", "op": "true", "label": "Muted", "icon": "mic-off", "color": "#6b1a22", "active": true }],
  "cycle": false
}
```

- The default state is the button's own look. Each item in `rules` is one more state, with its name, its look, and the condition that turns it on (tied to a variable). The first state whose condition is true is shown.
- `cycle: true`: the conditions are ignored, and each short press moves to the next state (the default, then each state, then the default again). The server keeps the current state in `state.states[<widget>]` (0 for the default).

## Conditional display

`showWhen` (a condition, as above) hides the item on the Hub while it's false. Its space doesn't stay empty: a visible neighbour that shares a whole edge with it takes it over. DashHub looks left then right first (same row, same height), then above then below (same column, same width). With no such neighbour, the space stays empty. The saved deck doesn't change: only the display adapts.

An example from the default pages: the Leave key only shows during a voice call (`discord.channel` is true). Outside a call, the Headset key on its left widens.

## Automations

Chains that run without a button, in `deck.json`:

```json
"automations": [
  {
    "id": "a1b2c3d4", "name": "Evening stream", "enabled": true,
    "trigger": { "kind": "time", "at": "18:00", "days": [1, 2, 3, 4, 5] },
    "actions": []
  }
]
```

Triggers (`trigger.kind`):

- `time`: every day at `at` (the PC's time, 24-hour clock), only on the days in `days` (1 is Monday, 7 is Sunday, empty for every day).
- `when`: when its conditions (`conds`, `join`) become true. They have to have been false before: staying true doesn't run it again.
- `start`: when DashHub starts, once the plugins are ready.

`POST /api/admin/automation/<id>/run` runs an automation right away (the editor's Run button).
