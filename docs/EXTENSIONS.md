# Écrire une extension

Une extension est un dossier dans `plugins/`. DashHub le charge au démarrage, sans rien déclarer ailleurs.

```
plugins/mon_extension/
  plugin.py     obligatoire : la logique, en Python
  widget.js     facultatif : un widget à toi
  widget.css    facultatif : son style
```

Une extension peut faire trois choses : publier des variables, proposer des actions pour les boutons, et fournir des widgets. Beaucoup d'extensions n'ont besoin que de `plugin.py`, parce que les widgets du noyau (bouton, valeur, jauge, curseur) savent déjà afficher n'importe quelle variable.

## Un exemple complet

```python
from dashhub.api import Plugin, action, field


class Compteur(Plugin):
    id = "compteur"
    name = "Compteur"
    icon = "plus"
    description = "Un compteur qu'un bouton fait monter."

    async def start(self):
        self.total = 0
        self.publish({"total": self.total})

    @action("ajouter", "Ajouter au compteur", fields=[
        field("pas", "De combien", kind="number", default=1),
    ])
    def ajouter(self, pas=1):
        self.total += int(pas)
        self.publish({"total": self.total})
```

Après un redémarrage du serveur :

- l'action « Ajouter au compteur » apparaît dans l'éditeur, dans la liste des actions d'un bouton,
- la variable `compteur.total` est disponible. Un widget Valeur avec le texte `{compteur.total}` l'affiche.

## La classe Plugin

| Attribut | Rôle |
|---|---|
| `id` | Identifiant court. C'est le préfixe des actions (`compteur.ajouter`) et des variables (`compteur.total`). |
| `name`, `icon`, `description` | Ce que l'éditeur affiche. `icon` est un nom du jeu d'icônes (`web/src/core/icons.tsx`). |
| `interval` | Secondes entre deux appels à `poll()`. `None` si l'extension ne sonde rien. |
| `always` | `True` pour sonder même quand aucun écran n'est connecté. |
| `settings` | Liste de champs de réglage, affichés dans l'onglet Extensions. Les valeurs arrivent dans `self.config`. |
| `widgets` | Widgets fournis par `widget.js`. |

| Méthode | Quand |
|---|---|
| `start()` | Au démarrage, ou quand l'extension est activée. |
| `stop()` | À l'arrêt, ou quand elle est désactivée. |
| `poll()` | Toutes les `interval` secondes. Ce qu'elle renvoie devient l'état de l'extension. `None` ne change rien. |
| `configure()` | Quand l'utilisateur enregistre les réglages. |
| `status()` | Renvoie une phrase courte pour l'éditeur (connexion, erreur), ou `None`. |
| `routes()` | Routes HTTP propres à l'extension, servies sous `/p/<id>/`. |

`self.publish(gros_etat, part="nom")` range un gros morceau à part, sous la variable `<id>_<nom>`, pour ne pas le renvoyer aux écrans à chaque petit changement. `self.notify(titre, texte, sticky=True)` garde le bandeau affiché plus longtemps.

Services disponibles : `self.publish(etat)`, `self.notify(titre, texte)`, `self.refresh()`, `self.http` (une session aiohttp), `self.data_dir` (un dossier pour tes fichiers) et `self.host.state` (toutes les variables).

## Les champs

`field(clé, libellé, kind=..., default=..., choices=..., help=...)` décrit un champ de formulaire. L'éditeur le dessine tout seul.

| `kind` | Rendu |
|---|---|
| `text`, `textarea`, `number`, `bool` | Les contrôles habituels. |
| `select` | Liste déroulante. `choices` est une liste de `[valeur, libellé]`. |
| `secret` | Mot de passe. La valeur n'est jamais renvoyée au navigateur. |
| `keys` | Raccourci clavier, avec un bouton pour le capturer. |
| `app` | Choix d'une appli installée. |
| `path` | Chemin d'une variable, avec suggestions. |
| `page` | Choix d'une page. |
| `actions` | Liste d'actions imbriquées. |
| `multi`, `list` | Cases à choix multiples, liste de textes. |
| `process` | Choix d'un processus en cours, ou saisie libre. |
| `bgcolor` | Pastilles de couleur de fond, avec une couleur libre. |
| `range` | Réglette avec sa valeur écrite en clair. `min`, `max` et `step` bornent la valeur. `plus`, `minus` et `zero` donnent le texte affiché selon le signe, par exemple `plus="s d'avance"`. |
| `remote` | Liste fournie par l'extension. `url` pointe vers une de ses routes, qui renvoie `[{"value": ..., "label": ...}]`. Un `{champ}` dans l'adresse reprend la valeur d'un autre champ. |

## Les actions

`@action(id, libellé, fields=[...], active=..., icon=...)` transforme une méthode en action de bouton. Les champs deviennent les arguments de la méthode. Elle peut être `async`.

`active` rend le bouton lumineux quand une variable est vraie. C'est un chemin dont les accolades reprennent les champs de l'action :

```python
@action("mute", "Couper un canal", fields=[CANAL], active="sonar.{mix}.{channel}.muted")
```

Si une action lève une exception, son message s'affiche sur l'écran. Écris-le pour quelqu'un qui n'a pas le code sous les yeux.

## Les boutons préfaits

L'éditeur range chaque extension dans sa catégorie de la bibliothèque. Pour qu'un bouton y apparaisse déjà réglé, deux moyens :

```python
from dashhub.api import Plugin, action, button, slider

class MonExtension(Plugin):
    presets = [
        button("Couper le jeu", "gamepad", "sonar.mute", icon_on="volume-off", channel="game"),
        slider("Micro", "mic", "sonar.volume", channel="chatCapture"),
    ]

    @action("mute", "Couper ou rétablir le micro", icon="mic", icon_on="mic-off", short="Muet", active="discord.mute")
    async def mute(self): ...
```

- `preset("Processeur", "cpu", "gauge", w=4, h=2, path="system.cpu")` propose n'importe quel widget déjà réglé.
- `category = "windows"` range les éléments de l'extension dans la catégorie d'une autre.
- `quick=True` sur un champ de `settings` l'affiche aussi dans les réglages des widgets de l'extension, sans passer par la fenêtre Extensions.
- `multi=True` sur un champ `remote` permet d'en choisir plusieurs. La valeur est une liste de `{"value": ..., "label": ...}`.
- Ne nomme pas une méthode `settings`, `presets` ou `widgets` : ces noms sont ceux des attributs de l'extension.
- `short` sur une action crée un bouton préfait qui porte ce libellé.
- `presets` liste des boutons et des curseurs avec leurs paramètres déjà choisis.
- `hidden=True` cache une action dans l'éditeur. Elle reste utilisable par les widgets de l'extension.

## Les curseurs

`@control(id, libellé, fields=[...], value=..., muted=..., tap=...)` déclare un réglage continu. La méthode reçoit `value` entre 0 et 1. `value` et `muted` sont des chemins de variables, et `tap` est l'action lancée quand on touche l'icône du curseur.

## Un widget à soi

`widget.js` est un module JavaScript chargé tel quel, sans compilation. Il utilise l'API `window.DashHub`.

```js
const { html, state, registerWidget, run } = window.DashHub;

function Compteur({ w }) {
  const total = state.value.compteur?.total ?? 0;
  return html`<button class="mon-compteur" onClick=${() => run(w, "compteur.ajouter", { pas: 1 })}>${total}</button>`;
}

registerWidget("compteur.gros", Compteur);
```

Et dans `plugin.py` :

```python
widgets = [dict(type="compteur.gros", label="Gros compteur", icon="plus", w=2, h=2, fields=[])]
```

- `html` est htm relié à Preact. `hooks` donne `useState`, `useEffect` et les autres.
- `state.value` contient toutes les variables. Le lire dans un composant suffit pour qu'il se redessine quand elles changent.
- `run(w, action, paramètres)` lance une action. Un widget ne peut lancer que les actions de sa propre extension.
- `openSheet(Composant, props)` ouvre une vue en grand par-dessus les pages (le lecteur, les prévisions météo). Le composant reçoit ses props et une fonction `close`. Les classes `sheet-body` et `sheet-title` donnent le gabarit commun.
- `Key` est la touche du noyau (effet au toucher, appui long avec `onHold`), et `Bar` la barre de mesure.
- `effect` lance du code à chaque changement d'état, hors de tout composant.
- `w` et `h` sont en demi-boutons : `w=2, h=2` fait un bouton.
- Le type du widget commence par l'identifiant de l'extension.

Pour le style, reprends les variables du thème : `--tile`, `--raise`, `--line`, `--text`, `--text-2`, `--accent`, `--accent-hi`, `--on-accent`, `--ease`. La tuile est un conteneur CSS, donc `@container (max-width: 200px)` adapte le widget à sa taille.

## Traduire son extension

DashHub existe en français et en anglais, et la langue suit celle du système (ou celle choisie dans les réglages). Le code n'écrit pas de texte, seulement des clés. Chaque langue a un fichier `locales/<langue>.json` dans le dossier de l'extension, qui associe chaque clé à son texte. Les clés commencent par l'id de l'extension, puis un nom court en anglais :

```json
// locales/fr.json
{
  "compteur.volume_up": "Monter le volume",
  "compteur.volume_set_to_n": "Volume réglé à {n} %"
}
// locales/en.json
{
  "compteur.volume_up": "Volume up",
  "compteur.volume_set_to_n": "Volume set to {n}%"
}
```

- Le nom, la description, les libellés des champs, des actions, des curseurs, des widgets et des boutons préfaits sont traduits tout seuls : il suffit d'y mettre la clé, `name = "compteur.name"`.
- Un texte construit pendant l'exécution passe par `self.t()` dans le plugin : `self.notify(self.t("compteur.volume_set_to_n", n=40))`. Les `{noms}` sont remplacés par les valeurs données.
- Dans `widget.js`, `const { t, locale } = window.DashHub;` puis `t("compteur.no_device")` à l'intérieur du composant (pas au chargement du fichier : la langue arrive après). `locale()` donne le code à passer à `toLocaleDateString`.
- `fr.json` est la référence : une clé absente d'une autre langue prend le texte français. Une clé absente partout s'affiche telle quelle, ce qui se repère vite. Un texte écrit en clair, comme dans les exemples plus haut, s'affiche aussi tel quel, sans traduction.
- `python server/test_i18n.py` vérifie que chaque langue a les mêmes clés que le français, que chaque `t("…")` vise une clé existante et qu'aucune clé n'est orpheline.

Pour ajouter une langue à DashHub entier : la déclarer dans `LANGUAGES` (`server/dashhub/i18n.py`), puis ajouter `server/dashhub/locales/<langue>.json`, un dossier `web/src/i18n/<langue>/` (un fichier par zone, comme dans `fr/`) et un `locales/<langue>.json` par extension.

## Bonnes pratiques

- Un `poll()` rapide. Pour un travail bloquant, passe par `asyncio.to_thread`.
- Les secrets dans un champ `secret`, jamais dans le code.
- Un message de `status()` qui dit quoi faire, pas seulement ce qui ne va pas.
