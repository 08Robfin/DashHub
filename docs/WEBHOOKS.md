# Pushed values and webhooks

Any program that can send an HTTP request can put something on your screens, without writing an extension: a script, Home Assistant, a CI job, a game add-on, a Raspberry Pi in the cupboard. The **Pushed values** extension receives it.

| You want | Use |
| --- | --- |
| A value of your own on a screen (a temperature, a build state, a counter) | `POST /api/push/<key>` and the **Pushed value** widget |
| A banner on every screen | `POST /api/notify` |
| A screen to show a page | `POST /api/goto/<page>` |
| Your own widget in HTML, CSS and JavaScript | the **Custom HTML** widget |
| A full integration with settings, actions and its own widgets | an [extension](PLUGINS.md) |

Pushed values sit next to [extensions](PLUGINS.md), they don't replace them. An extension runs inside DashHub, in Python, and can read devices and run actions on the PC. A webhook is the quickest way in from anything else, in any language, from any machine.

## Push a value

```sh
curl -X POST http://127.0.0.1:<port>/api/push/temperature -d 21.5
curl -X POST http://127.0.0.1:<port>/api/push/build -H "Content-Type: application/json" \
     -d '{"value":"passed","sub":"main · 3m 12s"}'
curl -X POST "http://127.0.0.1:<port>/api/push/door?ttl=600" -d open    # gone after 10 minutes
```

`<port>` is DashHub's port, shown in **Editor → Settings → Network** and in the address of the Hub page. Plain text or a number is the value. A JSON object can say more:

| Field | Meaning |
| --- | --- |
| `value` | What the widget shows big. |
| `title`, `sub`, `unit`, `icon`, `color` | The caption, a line under it, a unit, an icon name from the editor's set, a CSS color. |
| `level` | `ok`, `warn`, `error` or `info` colors it. Values such as `passed`, `failed`, `running`, `up` or `down` get a level on their own. |
| `progress` | From 0 to 1, or 0 to 100: a bar under the value, or the ring of the gauge style. |
| `items` | A list of texts or of `{label, value, level}`, for the list style. |
| `ttl` | Seconds until the value goes away (or `?ttl=` in the address). |

`GET /api/push` lists the values, `GET /api/push/<key>` gives one and `DELETE /api/push/<key>` removes one. Values survive a restart. A key uses letters, digits, `-` and `_`, up to 64 characters; DashHub keeps up to 200 of them.

Every value is also in the live state, as `push.<key>.value`, `push.<key>.level`… so a button can show it in its label (`{push.temperature.value}°`), light up on it, and an automation can start when it changes. Buttons and automations can set or clear a value too, with **Set a pushed value** and **Remove a pushed value**.

## Show a banner

```sh
curl -X POST http://127.0.0.1:<port>/api/notify -H "Content-Type: application/json" \
     -d '{"title":"Deploy","text":"Production is live","level":"ok","page":"work"}'
```

`title` and `text` are the banner. `page` is the page a tap opens. `level` `warn` or `error` plays the sound you picked for those in **Settings → Sounds**. `"sound": false` keeps it silent, `"sticky": true` keeps it up longer. A plain-text body becomes the title.

## Show a page

```sh
curl -X POST http://127.0.0.1:<port>/api/goto/music     # a page by its id
curl -X POST http://127.0.0.1:<port>/api/goto/2         # by its number, from 1
curl -X POST http://127.0.0.1:<port>/api/goto/next      # or next / prev
```

Every screen showing the deck switches. Screens showing the editor don't move.

## From another machine

From the PC itself, no key is needed. To accept webhooks from other machines on your local network, or on Tailscale:

1. Open **Editor → Extensions → Pushed values** and turn on **Accept webhooks from other machines**.
2. Copy the **Webhook key** shown under it.
3. Send it with each request, as a header or in the address for senders that can't set headers:

```sh
curl -X POST http://192.168.1.10:<port>/api/push/temperature -H "Authorization: Bearer <key>" -d 21.5
curl -X POST "http://192.168.1.10:<port>/api/push/temperature?token=<key>" -d 21.5
```

The key opens the webhook endpoints only: never the editor, the screens' pages or the actions. Requests from public addresses are always refused. To change the key, clear it, save, and DashHub makes a new one.

### Home Assistant

```yaml
rest_command:
  dashhub_push:
    url: "http://192.168.1.10:<port>/api/push/{{ key }}"
    method: POST
    headers:
      Authorization: "Bearer <key>"
    content_type: "application/json"
    payload: '{"value": "{{ value }}", "unit": "{{ unit }}"}'
```

Then call `rest_command.dashhub_push` from an automation with `key`, `value` and `unit`.

## The Custom HTML widget

The **Custom HTML** widget shows your own HTML, CSS and JavaScript, or a web page by its address.

Your code runs in a sandboxed frame: it can't reach DashHub, the PC or the other widgets. It gets only what you give it in the widget's settings:

- **State shared with the page**: a list of state paths, such as `media.track.title` or `push.temperature`. The page reads them in `dashhub.state`, and `dashhub.on(fn)` calls `fn` now and on every change.
- **Actions run by dashhub.press()**: the actions a tap in your page may run on the PC. Nothing else.

```html
<div id="t" style="display:grid;place-items:center;height:100%;font:600 32px system-ui"></div>
<script>
  dashhub.on((s) => (document.getElementById("t").textContent = `${s["push.temperature"]?.value ?? "–"}°`));
  document.body.onclick = () => dashhub.press();
</script>
```

Only the PC can change the widget's code: it's edited in the editor, like the rest of the deck.
