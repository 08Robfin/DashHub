# Tester le mode Stream Deck (build de test)

Merci de tester. Ce build ajoute un mode Stream Deck à DashHub. Il a été développé sans Stream Deck, sur un appareil simulé, donc tout ce qui touche au vrai matériel reste à confirmer. C'est le but de ce test.

Compte 15 à 20 minutes. Il te faut un Stream Deck MK.2 branché en USB et Windows 10 ou 11.

## Avant de commencer

1. Installe `DashHub_0.4.0_x64-setup.exe`. Windows peut afficher un avertissement SmartScreen parce que le build de test n'est pas signé : clique sur "Informations complémentaires", puis "Exécuter quand même".
2. Lance DashHub. Si c'est ta première installation, l'assistant de démarrage s'ouvre : avance jusqu'à l'étape Écran. Si tu avais déjà DashHub, tout se passe dans l'éditeur.
3. Tes profils Elgato ne risquent rien. DashHub ne les lit pas et ne les modifie pas.

Si tu avais déjà DashHub, tes pages restent en place. Le build de test porte le même numéro que la version publique, donc la prochaine mise à jour automatique le remplacera par une version sans le mode Stream Deck.

## 1. Détection

1. Laisse l'application Elgato fermée pour l'instant : clic droit sur son icône près de l'horloge, puis Quitter. Fermer sa fenêtre ne suffit pas.
2. Branche le Stream Deck.
3. Dans l'assistant, à l'étape Écran, choisis Stream Deck. Si tu avais déjà DashHub, ouvre l'éditeur et choisis Stream Deck dans le sélecteur en haut, à côté de Écrans.

Attendu : DashHub affiche "Stream Deck détecté", le modèle MK.2 et une grille de 5 × 3. Deux pastilles indiquent "Application Elgato : fermée" et "Accès USB : DashHub peut l'ouvrir".

À noter : le modèle et la grille affichés, et le temps que met la détection.

## 2. Bouton avec état en direct

1. Dans l'assistant, continue jusqu'au bout et clique sur "Ouvrir l'éditeur" : DashHub crée le profil et ouvre l'éditeur sur les touches. Dans l'éditeur, clique sur "Créer le profil". Dans les deux cas, les 15 touches apparaissent à l'écran et les vraies touches deviennent noires.
2. Dans la bibliothèque, cherche "son du PC" et ajoute le bouton qui coupe ou rétablit le son du PC. À défaut, prends n'importe quel bouton qui s'allume quand il est actif.
3. Appuie sur la vraie touche.

Attendu : le son se coupe, la touche change de couleur et d'icône. Si tu coupes le son depuis Windows, la touche suit en une ou deux secondes.

À noter : l'image est-elle à l'endroit, nette, bien cadrée ? Y a-t-il un délai gênant entre l'appui et le changement ?

## 3. Jauge sur plusieurs touches

1. Dans Essentiels, ajoute une Jauge. Elle prend deux touches.
2. Tire son bord droit pour l'étendre sur trois touches.

Attendu : la première touche affiche "cpu" et le pourcentage. Les touches suivantes dessinent une barre qui bouge avec la charge du processeur.

À noter : la barre passe-t-elle proprement d'une touche à l'autre ? Le texte est-il lisible à distance normale ?

Si tu as cinq minutes de plus, ajoute aussi une Horloge, un Minuteur (un appui le lance, un appui long le remet à zéro) et "Lecture en cours" sur trois touches pendant qu'une musique joue. Dis ce qui te paraît réussi ou raté visuellement.

## 4. Conflit avec l'application Elgato

1. Laisse DashHub afficher ses touches, puis lance l'application Elgato.

Attendu : en quelques secondes, DashHub cesse d'écrire sur les touches. L'éditeur affiche que l'application Elgato tourne, avec deux choix : "Garder l'application Elgato" et "Je l'ai quittée, réessayer". DashHub ne ferme rien tout seul.

2. Clique sur "Je l'ai quittée, réessayer" sans quitter l'application Elgato.

Attendu : DashHub répond qu'elle tourne encore et ne touche pas aux touches.

3. Quitte vraiment l'application Elgato (clic droit sur son icône, Quitter), puis clique de nouveau sur "Je l'ai quittée, réessayer".

Attendu : les touches DashHub reviennent.

4. Relance l'application Elgato, clique sur "Garder l'application Elgato", puis quitte-la.

Attendu : DashHub ne reprend pas les touches tant que tu n'as pas cliqué sur "L'utiliser avec DashHub".

À noter : c'est l'étape la plus incertaine. Dis exactement ce que montrent les touches à chaque moment (les images DashHub, celles d'Elgato, un mélange, du noir) et ce qu'affichent les deux pastilles. Vérifie à la fin que tes profils Elgato sont intacts.

## 5. Débranchement et rebranchement

1. Application Elgato fermée et touches DashHub affichées, débranche le câble USB.

Attendu : l'éditeur indique qu'aucun Stream Deck n'est branché.

2. Rebranche-le.

Attendu : les touches se redessinent toutes seules en quelques secondes, sans rien cliquer.

3. Si tu peux, mets le PC en veille puis réveille-le.

À noter : le temps de retour, et toute touche restée noire ou figée.

## Sans Stream Deck sous la main

Dans le mode Stream Deck, ouvre "Tester sans Stream Deck" et active "Simuler un Stream Deck MK.2". Les interrupteurs permettent de le débrancher, de faire comme si l'application Elgato tournait, et de cliquer sur les touches à l'écran. Pense à désactiver la simulation avant de tester le vrai appareil, sinon il est ignoré.

## Quoi renvoyer

- Pour chaque étape : ça marche, ça marche à moitié, ou ça ne marche pas, avec une phrase sur ce que tu as vu.
- Une photo des touches avec le bouton, la jauge et, si possible, l'horloge.
- Le journal de DashHub si quelque chose a planté : dans DashHub, ouvre Réglages puis les journaux de l'application, et copie les lignes qui commencent par "Stream Deck:".
- Ta version de l'application Elgato et le numéro de firmware affiché par DashHub.

## Ce qui est déjà vérifié, et ce qui ne l'est pas

Vérifié sur l'appareil simulé : le choix Stream Deck dans l'assistant de démarrage, la détection, l'envoi des images, les appuis, l'état en direct, la jauge sur deux touches, le minuteur, le curseur, le refus d'écrire quand l'application Elgato tourne, le débranchement et le rebranchement.

Jamais vérifié sur un vrai Stream Deck : tout ce que tu vas tester. En particulier le sens et les couleurs des images, la détection de la vraie application Elgato, et ce que répond Windows quand les deux veulent l'appareil.
