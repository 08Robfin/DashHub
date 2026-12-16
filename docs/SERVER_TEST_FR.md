# Tester DashHub Server (branche feat/dashboard-server)

Ce guide suit le parcours complet en 30 à 45 minutes. Il te faut une machine Linux avec Docker qui reste allumée, ton PC Windows et si possible une TV ou un Nest Hub, un téléphone Android et Home Assistant.

Tout ce qui est marqué **simulé** a été vérifié automatiquement sans vrai matériel. Le but de ce test est surtout de confirmer le reste.

## 0. Préparer

Sur la machine Linux :

```sh
git clone -b feat/dashboard-server https://github.com/alexistb2904/DashHub
cd DashHub
docker build -t ghcr.io/alexistb2904/dashhub-server:latest .
docker compose -f packaging/docker/compose.yaml up -d
docker compose -f packaging/docker/compose.yaml logs dashhub
```

Le journal affiche l'adresse des écrans, celle de l'éditeur, l'empreinte du certificat et un code de configuration.

Sur le PC Windows, lance DashHub depuis la même branche :

```powershell
git clone -b feat/dashboard-server https://github.com/alexistb2904/DashHub
cd DashHub\web; pnpm install; pnpm build; cd ..\server
python -m pip install -r requirements.txt
python -m dashhub
```

Ferme d'abord l'app DashHub installée pour libérer le port.

## 1. Démarrage sans écran

Attendu dans le journal Docker : `DashHub server is running` puis les deux adresses et le code. `docker ps` montre le conteneur `healthy` après une trentaine de secondes.

À vérifier : l'adresse affichée est bien celle de la machine sur ton réseau et pas une adresse en 172.x.

## 2. Ouvrir l'éditeur depuis un autre appareil

1. Sur le PC ou le téléphone, ouvre l'adresse de l'éditeur (https, port 8771).
2. Le navigateur prévient pour le certificat. Compare l'empreinte avec celle du journal puis continue.
3. Saisis le code de configuration et choisis un mot de passe d'au moins 10 caractères.

Attendu : l'éditeur s'ouvre. Ouvrir `http://…:8770/edit` renvoie vers la page de connexion en https.

## 3. Importer un profil

Dans l'éditeur, Profils, importe un profil exporté depuis ton PC.

Attendu : les pages apparaissent. Les widgets qui dépendent du PC (média, Discord, notifications) n'ont pas de données tant que le PC n'est pas lié. C'est normal.

## 4. Afficher

1. Téléphone ou navigateur : ouvre l'adresse des écrans (http, port 8770). Le serveur demande l'accord dans Réglages, Appareils, comme sur le PC.
2. Android : dans l'app DashHub, ajoute l'adresse du serveur. **À tester sur un vrai appareil.**
3. Cast : Réglages, Appareils, Écrans Cast. Choisis la TV et lance le Cast puis arrête-le. **Le test automatique simule la TV**, c'est ici qu'on vérifie la vraie découverte mDNS et l'affichage.

À noter : si aucune TV n'apparaît, vérifie que le conteneur est bien en `network_mode: host`.

## 5. Lier le PC

1. Sur le serveur, Réglages, Serveur, Lier un PC. Copie le lien.
2. Sur le PC, Réglages, Serveur lié. Choisis Serveur DashHub, colle le lien, nomme le PC « PC Bureau » et valide.
3. Garde Recommandé.

Attendu : le PC passe « En ligne » des deux côtés. Sur le serveur, la ligne indique combien d'actions sont autorisées.

Essaie aussi « Tout autoriser » puis reviens à Recommandé. Un récapitulatif doit s'afficher avant de confirmer.

## 6. Action sur le PC lié

1. Dans l'éditeur du serveur, ajoute un bouton « PC Bureau · Lecture/Pause » ou « PC Bureau · Couper le son ».
2. Appuie dessus depuis le téléphone.

Attendu : la musique ou le son du PC réagit. L'historique des actions du serveur dit « Fait ».

## 7. Refus d'une action non autorisée

Avec Recommandé, ajoute un bouton « PC Bureau · Alimentation » réglé sur Éteindre et appuie.

Attendu : rien ne s'éteint. Le message dit que le PC a refusé l'action et l'historique indique « Refusé par le PC ».

## 8. Arrêt avec délai annulable

1. Sur le PC, active le droit Arrêt et laisse un délai de 60 s.
2. Appuie de nouveau sur le bouton Éteindre.

Attendu : une notification Windows annonce l'arrêt dans 60 s. Dans Réglages, Serveur lié, un bandeau propose Annuler. Annule. **Le test automatique ne fait qu'enregistrer l'arrêt**, ici c'est le vrai Windows qui doit se comporter correctement. Si tu veux aller jusqu'à l'arrêt, laisse passer le délai.

## 9. Cas de référence avec Home Assistant

1. Sur le serveur, active l'extension Home Assistant et connecte-la.
2. Crée une automatisation à l'heure qui vient : Home Assistant éteint une lumière puis « PC Bureau · Alimentation, Éteindre ».
3. Éteins le PC (ou ferme DashHub dessus) avant l'heure.

Attendu : à l'heure dite la lumière s'éteint. L'historique de l'automatisation dit que PC Bureau était hors ligne et que l'action ne sera pas rejouée. Rallume le PC et vérifie qu'il ne s'éteint pas tout seul. L'automatisation affiche aussi « Déclenché par le serveur » et la puce PC Bureau avec son état.

## 10. Redémarrage, persistance, reconnexion

1. `docker compose -f packaging/docker/compose.yaml restart`
2. Recharge l'éditeur.

Attendu : tu restes connecté, le profil et le PC lié sont toujours là. Le PC se reconnecte seul en quelques secondes.

## 10 bis. Écrans d'un PC lié et appareils

1. Branche le Stream Deck sur le PC Bureau (ou caste un Nest Hub depuis le PC).
2. Sur le PC, Réglages, Serveur lié. Dans « Pages sur les écrans de ce PC » garde « Les pages du serveur ».
3. Appuie sur un bouton du serveur depuis le Stream Deck, par exemple une lumière Home Assistant. Puis sur une action du PC comme Lecture/Pause.
4. Sur le serveur, Réglages, Serveur, Appareils. Sous un appareil du serveur, décoche PC Bureau puis appuie depuis cet appareil sur un bouton du PC.
5. Sur le serveur, ouvre « Droits » de PC Bureau et active « Gérer les appareils ». Sur le PC, change ce que peut faire un appareil du serveur.
6. Sur le PC, choisis « Les pages de ce PC » puis reviens aux pages du serveur.

Attendu :
- Étape 3, la lumière change via le serveur et la musique se met en pause sur le PC.
- Étape 4, l'appui est refusé avec « … n'a pas le droit de contrôler PC Bureau » et l'historique du serveur indique « Appareil non autorisé ».
- Étape 5, le changement apparaît aussi dans l'éditeur du serveur. Sans ce droit, le PC voit les appareils mais ne peut rien changer côté serveur.
- Étape 6, les pages d'avant reviennent telles quelles, puis celles du serveur.
- PC éteint, un écran appairé au serveur reste affiché et ses actions vers le PC sont marquées hors ligne.

**Le test automatique simule les appuis des écrans et le PC sous Linux**, c'est ici qu'on vérifie avec le vrai matériel.

## 11. Révocation

Sur le serveur, retire PC Bureau.

Attendu : sur le PC, Réglages, Serveur lié indique que le serveur a retiré ce PC. Ses actions disparaissent du serveur.

## 12. Mode local inchangé

Délie le PC si besoin puis utilise DashHub normalement sur le PC. Tout doit marcher comme sur main.

## Ce qu'il faut me remonter

Pour chaque étape qui coince, le numéro, ce que tu as vu et les dernières lignes de `docker compose logs dashhub` ou du journal du PC.
