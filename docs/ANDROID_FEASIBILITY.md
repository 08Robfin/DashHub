# Une application Android pour DashHub : étude de faisabilité

Décembre 2026. Ce document répond à une question : qu'est-ce qui est simple, qu'est-ce qui est possible, et qu'est-ce qui demande de reconstruire une bonne partie de DashHub ? Il n'y a pas de code ici, seulement l'analyse et un plan.

J'ai étudié pour cela une application open source existante (licence MIT) qui transforme un téléphone Android en panneau de bureau relié à un PC. Elle fait déjà presque tout ce qui est listé plus bas : WebView en plein écran, épinglage d'écran, mode écran d'accueil, appairage Wi-Fi avec certificat épinglé, tunnel USB, touches de volume pour changer de page, capteurs, écran de nuit, mises à jour sans Play Store. Les durées et les pièges cités viennent en partie de son code et de sa documentation. Son architecture diffère de celle de DashHub sur un point important, expliqué dans l'option 1.

Les estimations sont données pour un seul développeur qui connaît déjà DashHub, en jours ou semaines de travail effectif, tests et documentation compris.

## Résumé

| Quoi | Difficulté | Effort |
| --- | --- | --- |
| Application qui affiche le deck du PC dans une WebView plein écran, écran toujours allumé, reconnexion | Simple | 1 à 2 semaines |
| Mode kiosque (épinglage, application d'accueil, démarrage au boot), touches de volume, luminosité de nuit, mises à jour depuis GitHub | Simple à moyen | 1 à 2 semaines de plus |
| Appairage par QR code avec un jeton par appareil, HTTPS avec certificat épinglé | Moyen (touche au serveur) | 1 à 2 semaines |
| PC éteint : horloge, météo, dernier état affiché, minuteurs locaux | Moyen | 2 à 3 semaines |
| PC éteint : Home Assistant, Hue, Elgato, agenda ICS, rappels pilotés depuis le téléphone | Grosse reconstruction | 1 à 2 mois, puis une double maintenance |
| PC éteint : faire tourner les extensions Python sur le téléphone | Très grosse reconstruction | 2 à 3 mois pour démarrer, déconseillé |

Ma recommandation : faire l'option 1 complète (enveloppe WebView, kiosque, appairage), puis le cache hors ligne de l'option 2a. Ne pas lancer 2b ou 2c tant que le besoin « PC éteint » n'est pas plus précis que l'horloge et la météo, que DashHub sait déjà afficher.

## Où en est DashHub aujourd'hui

Le PC sert l'interface en HTTP simple sur le réseau local (`http://<adresse du PC>:<port>/`). Un écran est autorisé par son adresse IP, en lecture seule (`view`) ou avec contrôle (`control`) ; l'éditeur et tout ce qui change la configuration ne répondent que sur la boucle locale. Le garde (`server/dashhub/routes/base.py`) vérifie aussi l'en-tête `Host` (seuls `127.0.0.1`, `localhost` et l'adresse du PC passent) et l'en-tête `Origin`.

Côté écran, plusieurs morceaux existent déjà et serviront à une application :

- Quand le PC ne répond plus, la page affiche « PC indétectable » puis une horloge sombre. Pendant que le PC est éteint, l'écran demande lui-même la météo à Open-Meteo (`web/src/deck/Link.tsx`).
- Les réglages proposent un QR code de l'adresse de la page (`/api/admin/qr`). Il ne contient que l'adresse et n'autorise rien.
- Depuis cette étude, la page a un manifeste web (`/manifest.webmanifest`), des icônes et les balises Apple. Sur une origine sécurisée (localhost ou HTTPS), elle garde l'écran allumé et un service worker affiche une page « PC indétectable » si on l'ouvre PC éteint. Sur `http://<IP>`, les navigateurs refusent ces deux fonctions : c'est la raison principale d'une application Android.

## Option 1 : une enveloppe autour du deck existant

### Le principe

Une petite application Kotlin contient une WebView qui charge `http://<IP du PC>:<port>/`. Toute l'interface reste servie par le PC, donc une mise à jour de DashHub met aussi à jour ce que montre le téléphone, sans décalage de version entre l'application et le serveur.

L'application étudiée fait autrement : son interface est embarquée dans l'APK (servie par `WebViewAssetLoader`) et les appels au PC passent par un proxy natif en HTTPS épinglé. C'est plus sûr et ça démarre sans PC, mais chaque changement d'interface oblige à publier une nouvelle APK, et elle doit gérer les écarts de version entre l'application et le PC. Pour DashHub, où l'interface évolue avec le serveur, charger la page du PC est le bon point de départ. Le cache hors ligne (option 2a) rattrape l'essentiel de l'avantage « démarre sans PC ».

Une Trusted Web Activity (Chrome en plein écran, sans WebView) ne convient pas : elle exige HTTPS et un fichier `assetlinks.json` vérifié sur un domaine, ce qu'une IP locale n'a pas.

### Ce que fait l'application, point par point

Trouver le PC. Le plus simple est de scanner un QR code. Celui des réglages contient déjà l'adresse ; un QR dédié pourrait porter un lien `dashhub://connect?url=…&token=…` que l'application reçoit directement (un lien `https` vers une IP locale ne peut pas être vérifié comme App Link). La découverte mDNS demanderait au serveur d'annoncer un service `_dashhub._tcp` : la bibliothèque `zeroconf` est déjà là (PyChromecast en dépend, et l'assistant de démarrage s'en sert pour chercher les appareils Cast), donc c'est une petite modification. Attention, l'application doit ensuite parler au PC par son IP : un nom `.local` dans l'en-tête `Host` serait refusé par le garde. Simple, 2 à 3 jours avec le scan.

Plein écran immersif et écran allumé. `WindowInsetsController` pour cacher les barres (ou `SYSTEM_UI_FLAG_IMMERSIVE_STICKY` avant Android 11) et `FLAG_KEEP_SCREEN_ON` sur la fenêtre. L'application étudiée relâche ce drapeau quand le PC ne répond plus depuis un moment (réglable), pour que le téléphone se mette en veille avec le PC. C'est une bonne idée à reprendre : sans ça, un téléphone qui ne sert que de panneau reste allumé toute la nuit. Simple, 1 jour.

Reconnexion. La page gère déjà la perte du PC tant qu'elle est chargée. L'application doit couvrir le cas où la page elle-même ne charge pas : intercepter l'erreur de chargement, afficher un écran natif « PC indétectable » avec l'heure, réessayer toutes les 10 secondes et à chaque retour du Wi-Fi (`ConnectivityManager.NetworkCallback`). Il faut aussi recréer la WebView si son moteur de rendu meurt (`onRenderProcessGone`), sinon Android ferme l'application. Simple, 2 jours.

Kiosque. Trois niveaux, du plus léger au plus verrouillé :

- l'épinglage d'écran (`startLockTask()` sans droits particuliers). Android demande une confirmation et on en sort par un geste ; ça suffit pour un panneau de bureau ;
- l'application comme écran d'accueil : un `activity-alias` avec la catégorie `HOME`, désactivé par défaut et activé depuis les réglages de l'application. Le panneau revient alors après un redémarrage et au bouton Accueil, sans root. L'application étudiée procède ainsi ;
- le mode Device Owner (lock task sans sortie possible, démarrage forcé). Il faut un téléphone réinitialisé, sans compte Google, et une commande `adb shell dpm set-device-owner`. Réservé à un appareil dédié, à documenter plutôt qu'à automatiser.

Le démarrage au boot passe par l'écran d'accueil ci-dessus ; un `BOOT_COMPLETED` qui ouvre une activité est bloqué depuis Android 10. Simple à moyen, 3 à 4 jours.

Touches de volume pour changer de page. Intercepter `KEYCODE_VOLUME_UP` et `KEYCODE_VOLUME_DOWN` dans l'activité, en tenant compte de la rotation (sur un téléphone en paysage, la touche « + » passe à gauche ; l'application étudiée inverse le sens selon la rotation). Le deck ne réagit aujourd'hui qu'à Échap au clavier : il faudrait une petite fonction exposée par la page, du genre `window.dashhub.page(+1)`, ou une gestion des flèches. Simple, 1 à 2 jours, dont une petite modification du front.

Luminosité et nuit. `WindowManager.LayoutParams.screenBrightness` règle la luminosité de la fenêtre sans permission système. On peut suivre l'horaire jour/nuit du deck, ou le capteur de lumière (`Sensor.TYPE_LIGHT`) ; le capteur de proximité permet de réveiller l'écran d'un geste de la main. DashHub a déjà un écran de veille sombre côté page ; l'application n'ajoute que la vraie baisse de luminosité. Simple, 2 jours.

Batterie. Une application ne peut pas couper la charge. Elle peut lire le niveau et la température (`ACTION_BATTERY_CHANGED`), prévenir au-dessus d'un seuil, ou mettre l'écran en veille quand le téléphone n'est plus branché. Les réglages « protéger la batterie » (charge limitée à 80 %) de Samsung, Pixel et d'autres sont à conseiller dans la doc. Simple, 1 jour.

Mises à jour depuis GitHub. L'application lit la dernière version publiée, télécharge l'APK, vérifie sa somme SHA-256 et que la signature est la même, puis ouvre l'installateur (`PackageInstaller`, permission `REQUEST_INSTALL_PACKAGES`). Android demande à l'utilisateur d'autoriser « Installer des applis inconnues » une fois, puis de confirmer chaque mise à jour, sauf en Device Owner. Écran épinglé, l'installateur ne s'affiche pas : il faut d'abord désépingler (piège relevé dans l'application étudiée). Moyen, 3 à 4 jours.

Allumer le PC. Un bouton « Allumer le PC » sur l'écran hors ligne qui envoie un paquet Wake-on-LAN sur le Wi-Fi est simple côté téléphone. Le serveur doit seulement transmettre l'adresse MAC de sa carte réseau à l'appairage. 1 jour, utile.

Réveil de l'écran au retour du PC. L'application étudiée y arrive grâce au câble USB et à adb. Sans câble, un service au premier plan qui sonde le PC peut rallumer l'écran, mais Android limite de plus en plus les ouvertures d'activité en arrière-plan (les intents plein écran sont réservés aux appels et réveils depuis Android 14). Possible mais fragile selon les marques, à garder pour plus tard.

### Ce qui change dans le serveur

Pour une première version : rien. Le téléphone est autorisé par son IP dans **Accès**, comme un navigateur, et la WebView passe le garde (même `Host`, même origine). Il faut seulement autoriser le HTTP en clair dans l'application (`network_security_config` avec `cleartextTrafficPermitted`), puisque l'adresse du PC n'est pas connue à la compilation.

Les modifications utiles ensuite, toutes petites : annonce mDNS, une fonction de changement de page exposée par le front, l'adresse MAC dans l'appairage. La sécurité (jeton, TLS) est traitée plus bas.

Une limite de la WebView à connaître : `shouldInterceptRequest` ne donne pas le corps des requêtes POST. On ne peut donc pas faire passer toute l'API par un proxy natif sans réécrire `fetch` côté page et passer par un pont JavaScript. C'est ce qui rend la variante « tout en natif, comme l'application étudiée » plus coûteuse pour DashHub.

## Option 2 : quand le PC est éteint

### Ce qui dépend du PC, et ce qui n'en dépend pas

La plupart des widgets ne font qu'afficher un état calculé par le PC, et tous les boutons exécutent leurs actions sur le PC (`/api/press`, `host.run`). Classement :

- Purement dans la page : horloge, horloge mondiale, texte, page web intégrée (`web`), et l'affichage des widgets valeur, jauge, graphique et anneaux à partir de la dernière valeur reçue. L'écran de veille et sa météo Open-Meteo marchent déjà sans PC.
- Côté PC mais faciles à refaire sur le téléphone : la météo (Open-Meteo, 156 lignes de Python), les minuteurs et pomodoros (aujourd'hui partagés entre écrans par `builtin/timers.py`), les habitudes, l'état de sites web, l'agenda ICS (687 lignes, dont la gestion des fuseaux et des répétitions, la partie la moins triviale), les rappels.
- Côté PC, mais qui parlent à des appareils du réseau que le téléphone peut joindre lui aussi : Home Assistant (API REST et WebSocket, jeton longue durée), Hue (API locale du pont, en HTTPS avec un certificat que les navigateurs ne reconnaissent pas, sur les ponts récents), Elgato (HTTP sur le port 9123), les imprimantes en MQTT. Une page web ne peut pas les appeler directement (CORS, certificats) ; du code natif, si.
- Impossible sans le PC : tout ce qui pilote le PC lui-même. Sonar, Discord, Spotify et les médias de Windows, raccourcis clavier, applications, sessions des agents IA, notifications de Windows, OBS sur le PC.

En pratique, avec le PC éteint, la majorité d'un deck orienté jeu et streaming n'a plus rien à piloter. Ce qui reste utile : l'heure, la météo, l'agenda, les rappels, les minuteurs et la maison connectée.

### 2a. Garder le dernier état et faire tourner un sous-ensemble dans la page

L'application garde une copie de la page, de ses fichiers (`/`, `/assets/*`, `/ext/*`), du deck et du dernier état reçu. Elle peut le faire elle-même en interceptant les requêtes GET (là, `shouldInterceptRequest` suffit) : en ligne, elle passe la requête et met à jour sa copie ; hors ligne, elle sert la copie. C'est l'équivalent d'un service worker, mais qui fonctionne en HTTP. Le deck démarre alors PC éteint, affiche les dernières valeurs grisées, l'horloge, la météo, et fait tourner localement les minuteurs.

Il faut toucher au front : un mode « hors ligne » qui désactive les boutons dont l'action vit sur le PC au lieu de les laisser échouer, et qui le montre sans texte (principe « un tap, rien à lire »). Moyen, 2 à 3 semaines. C'est la partie de l'option 2 qui a le meilleur rapport utilité/effort.

### 2b. Un petit serveur local en Kotlin

L'application réimplémente quelques extensions en Kotlin et répond elle-même aux routes correspondantes quand le PC est absent : Home Assistant, Hue, Elgato, HTTP vers l'extérieur, agenda ICS, rappels avec des alarmes Android (`AlarmManager`), valeurs poussées par webhook (le téléphone devient alors un serveur sur le réseau, avec ce que ça implique côté sécurité).

C'est faisable, et la partie réseau est plus simple en natif qu'en Python. Le coût est ailleurs : chaque extension existe alors deux fois, en Python et en Kotlin, avec deux jeux de tests et des comportements qui divergent. Il faut aussi stocker les secrets (jeton Home Assistant, clé Hue) sur le téléphone, chiffrés avec le Keystore, alors qu'ils ne quittent jamais le PC aujourd'hui. Grosse reconstruction : environ une semaine par extension simple, deux pour l'agenda, plus l'infrastructure (1 à 2 semaines). Compter 1 à 2 mois pour cinq extensions.

### 2c. Embarquer Python sur Android

Chaquopy (open source depuis 2022) ou BeeWare/Briefcase permettent d'exécuter du Python dans une application Android. L'idée serait de faire tourner le même code d'extensions.

En pratique, DashHub ne s'y prête pas bien. Le serveur charge des bibliothèques natives par plateforme (pywin32, pycaw, dbus-fast, pyobjc), et les extensions utiles hors PC dépendent d'aiohttp, python-dateutil, Pillow ou psutil. Il faudrait des roues compilées pour Android et chaque ABI ; leur disponibilité pour les versions récentes de Python est à vérifier paquet par paquet. Il faudrait aussi un « profil téléphone » du serveur qui ne charge que les extensions portables, un service au premier plan pour qu'Android ne tue pas le processus, et accepter une APK de 30 à 60 Mo par ABI (estimation, runtime et dépendances compris). Le gain, partager le code, est réel mais chaque mise à jour de Python, d'aiohttp ou de Chaquopy devient un chantier.

Très grosse reconstruction, déconseillée. Une variante bricolée existe pour qui veut essayer : installer DashHub dans Termux sur une vieille tablette. Ce n'est pas un produit, mais c'est une expérience d'une soirée.

### Synchronisation et conflits

Le deck se modifie seulement sur le PC, dans l'éditeur. Le téléphone n'en garde qu'une copie en lecture : il n'y a pas de conflit de mise en page, la version du PC remplace la copie à chaque connexion.

Les conflits viennent de l'état modifié hors ligne : un rappel marqué fait, une habitude cochée, un minuteur lancé. La règle la plus simple :

1. le PC reste la référence ;
2. le téléphone note chaque action faite hors ligne dans une file, avec l'heure et un identifiant unique ;
3. au retour du PC, il rejoue la file. Pour les rappels et les habitudes, la modification la plus récente gagne, élément par élément ; une action devenue sans objet (rappel supprimé sur le PC entre-temps) est abandonnée sans erreur.

Les actions qui pilotent des appareils (lumière allumée depuis le téléphone) ne sont pas rejouées : elles ont déjà eu lieu, et le PC relit l'état réel de l'appareil.

## Sécurité, distribution, compatibilité

### Appairage et accès

L'accès par IP tient pour un navigateur, mais il est fragile pour une application : l'IP du téléphone change avec le DHCP, et passer par un VPN change aussi l'adresse vue par le PC. Proposition :

1. Dans **Accès**, un bouton « Appairer un téléphone » affiche un QR code avec l'adresse du PC, un code à usage unique (5 minutes) et, plus tard, l'empreinte du certificat.
2. L'application échange ce code contre un jeton propre à l'appareil. Le PC l'enregistre dans la liste des écrans avec son rôle (`view` ou `control`), comme une IP aujourd'hui.
3. Pour une WebView qui charge la page du PC, le plus simple est que le serveur pose ce jeton en cookie (`HttpOnly`, `SameSite=Strict`) : il accompagne alors toutes les requêtes, `EventSource` compris, sans toucher au front. Un en-tête ajouté par `loadUrl` ne couvrirait que la première page.
4. Le garde accepte « IP autorisée OU jeton valide ». Retirer l'appareil dans **Accès** révoque le jeton.

L'application étudiée fait pareil, avec en plus une confirmation d'un code affiché des deux côtés. Côté DashHub : un nouveau type d'écran dans les réglages, le cookie dans le garde, l'écran d'appairage dans l'éditeur. Moyen, une semaine.

À ne pas faire : utiliser `adb reverse` comme transport sans précaution. Le tunnel fait arriver les requêtes du téléphone sur `127.0.0.1`, que DashHub traite comme le PC lui-même, avec l'éditeur et les routes d'administration. C'est pratique pour le propriétaire (Chrome sur le téléphone verrait `http://localhost:<port>`, une origine sécurisée, donc une vraie PWA), mais le téléphone aurait les droits d'administration. L'application étudiée contourne ça avec un port distinct et une clé propre à l'application ; DashHub devrait faire de même avant de le proposer.

### TLS

Avec un jeton, il faut chiffrer, sinon n'importe qui sur le Wi-Fi peut le lire. Options :

- Un certificat auto-signé généré par DashHub, dont l'empreinte passe dans le QR d'appairage. L'application l'accepte dans `onReceivedSslError` si l'empreinte correspond, et seulement dans ce cas (le Play Store refuse les applications qui acceptent toutes les erreurs TLS ; une vérification stricte de l'empreinte devrait passer, à confirmer à la soumission). Le Chromecast et le Nest Hub restent sur le port HTTP actuel. C'est la solution de l'application étudiée, et la bonne pour une application. Moyen, environ une semaine avec un second port HTTPS sur le serveur.
- Pour les navigateurs, un certificat auto-signé ne sert à rien : ils l'affichent comme dangereux et refusent le service worker. Voir l'annexe sur le mode HTTPS.

### Play Store ou APK sur GitHub

GitHub Releases est le plus simple au départ : pas de compte développeur à 25 $, pas de revue, des mises à jour quand on veut. Deux réserves.

- Google impose la vérification d'identité des développeurs, y compris hors Play Store, sur les appareils Android certifiés. D'après l'annonce de Google de mars 2026, un parcours « avancé » permet toujours d'installer une application non vérifiée (redémarrage, attente d'une journée, puis confirmation), et des comptes gratuits à distribution limitée (une vingtaine d'appareils) existent pour les projets personnels. Le calendrier exact par pays est à vérifier au moment de publier. En pratique, un compte développeur vérifié évitera ces écrans à tous les utilisateurs.
- Le Play Store interdit à une application de se mettre à jour elle-même hors du Store. Une version Play n'aurait pas le module de mise à jour GitHub ; il faut deux variantes de compilation (`flavors`), ce qui est courant.

Le Play Store demande aussi de viser une version récente d'Android chaque année (`targetSdk`) et justifie certaines permissions (installation de paquets, service au premier plan). Rien de bloquant pour l'option 1.

### Versions d'Android et de WebView

Le front est compilé pour Chrome 120 (`build.target: "chrome120"` dans `web/vite.config.ts`) et sa feuille de style utilise `color-mix()`, la syntaxe de couleur relative (`oklch(from …)`), `@property` et les unités de conteneur. Il faut donc une WebView 120 ou plus récente. La WebView suit Chrome et se met à jour par le Play Store, mais :

- depuis la version 120, la WebView ne s'installe plus sur Android 7 (constat de l'application étudiée) ;
- Chrome 138 est la dernière version pour Android 8 et 9 ; Chrome 139 demande Android 10. Une tablette Android 8 ou 9 reste bloquée en 138, ce qui suffit à DashHub aujourd'hui mais pas forcément demain.

Proposition : `minSdk` 26 (Android 8.0), un message clair si la WebView installée est trop ancienne (`WebView.getCurrentWebViewPackage()`), et Android 10 ou plus recommandé dans la doc. L'application étudiée descend jusqu'à Android 5, au prix de beaucoup de cas particuliers ; pour DashHub, ce n'est pas la peine.

### Tablettes Fire et Echo Show

Les tablettes Fire acceptent les APK installées à la main (Fire OS 7 est basé sur Android 9, Fire OS 8 sur Android 11). Il n'y a pas de Play Store : la mise à jour depuis GitHub devient alors indispensable. La WebView est celle d'Amazon, basée sur Chromium ; sa version exacte dépend du modèle et des mises à jour Fire OS, à vérifier avant de promettre quoi que ce soit (l'exigence Chrome 120 peut coincer sur les plus anciennes). Une tablette Fire en mode « Show » sur sa station de charge fait un très bon écran DashHub.

Les Echo Show n'acceptent pas d'APK sans bidouille. La voie reste le navigateur Silk, comme décrit dans `docs/SCREENS.md`.

### iPhone et iPad

Une application iOS équivalente (WKWebView) est techniquement simple, mais sa distribution ne l'est pas : App Store avec revue, ou compte développeur payant ; l'installation directe n'existe que dans l'Union européenne, par des boutiques alternatives. iOS demande aussi l'autorisation « réseau local » au premier lancement.

Le web suffit sur iOS. L'ajout à l'écran d'accueil ouvre DashHub sans les barres de Safari, même en HTTP ; depuis iOS 26, tout site ajouté à l'écran d'accueil s'ouvre en application web par défaut. Il manque l'écran toujours allumé (Wake Lock demande HTTPS) : le réglage **Verrouillage auto : Jamais** de l'iPad le remplace. Je ne recommande pas d'application iOS.

## Plan par étapes

| Étape | Contenu | Effort | Serveur touché ? |
| --- | --- | --- | --- |
| 0 (fait) | Manifeste, icônes, balises Apple, Wake Lock et page hors ligne sur origine sécurisée, doc « Installer comme une application » | 1 jour | Oui, petites routes |
| 1 | Application minimale : saisie de l'adresse ou scan du QR, WebView plein écran, écran allumé, écran natif hors ligne, recréation de la WebView, APK signée sur GitHub | 1 à 2 semaines | Non |
| 2 | Kiosque : épinglage, mode écran d'accueil, luminosité de nuit, touches de volume, alerte batterie, mise à jour depuis GitHub, Wake-on-LAN | 1 à 2 semaines | Un peu (changement de page, adresse MAC) |
| 3 | Appairage par QR, jeton par appareil en cookie, port HTTPS avec certificat épinglé, annonce mDNS | 1 à 2 semaines | Oui |
| 4 | Hors ligne, option 2a : copie de la page et du deck, dernier état, minuteurs locaux, file d'actions rejouée | 2 à 3 semaines | Un peu (mode hors ligne du front) |
| 5 (si besoin) | Option 2b pour quelques extensions choisies : Home Assistant d'abord, puis agenda, rappels, Hue, Elgato | 1 à 2 mois | Oui, et en continu |

Les étapes 1 et 2 donnent déjà ce que le propriétaire attend d'un écran posé sur le bureau. L'étape 3 rend l'application solide quand l'IP du téléphone change et chiffre le trafic. L'étape 4 couvre le cas « PC éteint » pour ce qui compte la nuit : l'heure, la météo, le dernier état. Je m'arrêterais là et je déciderais de l'étape 5 avec un besoin précis en tête, probablement Home Assistant seul.

## Annexe : un mode HTTPS pour une vraie PWA (non implémenté)

Une PWA complète (installation, service worker, Wake Lock) demande que la page soit servie sur une origine sécurisée que le navigateur fait confiance. Avec une IP locale, il y a quatre façons d'y arriver :

- Certificats Tailscale (`tailscale cert`). Si le PC et l'écran sont sur Tailscale, DashHub peut servir un vrai certificat Let's Encrypt pour `<machine>.<tailnet>.ts.net`, sans rien installer sur l'écran. Il faut renouveler le certificat (90 jours), ajouter ce nom aux hôtes acceptés par le garde et garder le port HTTP pour les appareils Cast, qui ne peuvent pas faire tourner Tailscale. Moyen, et seule option sans manipulation sur l'écran.
- Une autorité locale façon mkcert. DashHub crée une autorité et un certificat pour son IP ; on installe l'autorité sur la tablette (Android : Paramètres, Sécurité, installer un certificat ; iOS : profil puis « confiance totale » dans Réglages). Chrome sur Android accepte les autorités ajoutées par l'utilisateur. Risque : la clé de cette autorité permet d'intercepter n'importe quel site sur l'appareil qui lui fait confiance, il faudrait la restreindre à l'IP du PC (contraintes de nom, prises en charge par Chrome ; à vérifier sur iOS). Il faut aussi réémettre le certificat quand l'IP change. Moyen, mais délicat à expliquer.
- Un domaine public qui pointe vers l'IP locale, avec un certificat obtenu par validation DNS, à la manière de certains serveurs multimédias. Il faut un service central géré par le projet. Grosse reconstruction, hors sujet ici.
- Le drapeau Chrome « Insecure origins treated as secure » (`chrome://flags`), en y ajoutant `http://<IP du PC>:<port>`. Pratique pour tester ; c'est un réglage de développeur que Chrome peut retirer, et je n'ai pas vérifié qu'il suffise à l'installation sur Android.

Ma recommandation : ne pas construire de mode HTTPS juste pour la PWA. Sur Android, l'application de l'option 1 donne plus (kiosque, touches, luminosité, hors ligne) pour un effort comparable ; sur iOS, l'écran d'accueil en HTTP suffit. Si un jour beaucoup d'utilisateurs ont Tailscale, l'option `tailscale cert` sera la plus propre à ajouter.

## Ce qui reste incertain

- Le comportement exact de « Ajouter à l'écran d'accueil » dans Chrome Android pour une page HTTP sur IP locale : selon les versions et les témoignages, le raccourci s'ouvre en plein écran ou dans un onglet. Seul un test sur appareil tranche.
- La version de WebView des tablettes Fire selon le modèle.
- La disponibilité des roues Android d'aiohttp et des autres dépendances pour Chaquopy (option 2c).
- Le calendrier de la vérification des développeurs Android selon les pays.
- L'acceptation par le Play Store d'un `onReceivedSslError` limité à une empreinte épinglée.
