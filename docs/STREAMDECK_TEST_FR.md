# Tester le mode Stream Deck (build de test)

Merci de tester. Ce build ajoute un mode Stream Deck à DashHub. Il a été développé sans Stream Deck, sur un appareil simulé, donc tout ce qui touche au vrai matériel reste à confirmer. C'est le but de ce test.

Compte 15 à 20 minutes. Il te faut un Stream Deck MK.2 branché en USB et Windows 10 ou 11. Avec un Stream Deck +, fais aussi l'étape 6 sur les molettes.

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

1. Sous la grille, "Première page" propose une page toute prête ("Commandes du PC" par défaut) ou "Page vide". Laisse le choix par défaut.
2. Dans l'assistant, continue jusqu'au bout et clique sur "Ouvrir l'éditeur" : DashHub crée le profil et ouvre l'éditeur sur les touches. Dans l'éditeur, clique sur "Créer le profil". Dans les deux cas, les 15 touches apparaissent à l'écran et les vraies touches affichent la page.
3. La page contient déjà le bouton qui coupe ou rétablit le son du PC. Si tu es parti d'une page vide, cherche "son du PC" dans la bibliothèque et ajoute-le.
4. Appuie sur la vraie touche.

Attendu : le son se coupe, la touche change de couleur et d'icône. Si tu coupes le son depuis Windows, la touche suit en une ou deux secondes.

À noter : l'image est-elle à l'endroit, nette, bien cadrée ? Y a-t-il un délai gênant entre l'appui et le changement ?

## 3. Jauge sur plusieurs touches

1. La page "Commandes du PC" a déjà une jauge du processeur sur deux touches, en bas à gauche. Regarde-la sur les vraies touches.
2. Pour la voir sur trois touches, ajoute une page avec le bouton + à côté du nom de la page, ajoute une Jauge depuis Essentiels, puis tire son bord droit.

Attendu : la première touche affiche "cpu" et le pourcentage. Les touches suivantes dessinent une barre qui bouge avec la charge du processeur.

À noter : la barre passe-t-elle proprement d'une touche à l'autre ? Le texte est-il lisible à distance normale ?

Si tu as cinq minutes de plus, ajoute aussi une Horloge, un Minuteur (un appui le lance, un appui long le remet à zéro) et "Lecture en cours" sur trois touches pendant qu'une musique joue. Dis ce qui te paraît réussi ou raté visuellement.

## 4. Conflit avec l'application Elgato

1. Laisse DashHub afficher ses touches, puis lance l'application Elgato.

Attendu : en quelques secondes, DashHub cesse d'écrire sur les touches. L'éditeur affiche que l'application Elgato tourne, avec trois choix : "Garder l'application Elgato", "Fermer l'application Elgato" et "Je l'ai quittée, réessayer". DashHub ne ferme rien tout seul.

2. Clique sur "Je l'ai quittée, réessayer" sans quitter l'application Elgato.

Attendu : DashHub répond qu'elle tourne encore et ne touche pas aux touches.

3. Quitte vraiment l'application Elgato (clic droit sur son icône, Quitter), puis clique de nouveau sur "Je l'ai quittée, réessayer".

Attendu : les touches DashHub reviennent.

4. Relance l'application Elgato, clique sur "Garder l'application Elgato", puis quitte-la.

Attendu : DashHub ne reprend pas les touches tant que tu n'as pas cliqué sur "L'utiliser avec DashHub".

5. Relance l'application Elgato, puis clique sur "Fermer l'application Elgato".

Attendu : l'application Elgato se ferme (son icône disparaît près de l'horloge) et les touches DashHub reviennent en quelques secondes. Si elle reste ouverte, DashHub le dit.

À noter : c'est l'étape la plus incertaine. Dis exactement ce que montrent les touches à chaque moment (les images DashHub, celles d'Elgato, un mélange, du noir) et ce qu'affichent les deux pastilles. Vérifie à la fin que tes profils Elgato sont intacts.

## 5. Débranchement et rebranchement

1. Application Elgato fermée et touches DashHub affichées, débranche le câble USB.

Attendu : l'éditeur indique qu'aucun Stream Deck n'est branché.

2. Rebranche-le.

Attendu : les touches se redessinent toutes seules en quelques secondes, sans rien cliquer.

3. Si tu peux, mets le PC en veille puis réveille-le.

À noter : le temps de retour, et toute touche restée noire ou figée.

## 6. Molettes et bande tactile (Stream Deck + seulement)

Dans l'éditeur, la bande tactile s'affiche sous les touches et les quatre molettes sous la bande, comme sur l'appareil. Avec la page "Commandes du PC", les molettes ont déjà un rôle : volume, musique, luminosité de l'écran, changement de page.

1. Tourne la première molette, puis enfonce-la.

Attendu : le volume du PC bouge de 2 % par cran et la bande affiche le niveau juste au-dessus. L'enfoncer coupe le son.

2. Lance une musique, tourne la deuxième molette d'un cran dans chaque sens, puis enfonce-la.

Attendu : morceau suivant, morceau précédent, puis pause. La bande affiche la pochette et le titre.

3. Dans l'éditeur, clique sur la troisième molette et change son rôle, par exemple "Lance tes actions" avec une action à gauche et une à droite. Clique sur une "Page toute prête" dans le panneau de droite pour avoir une deuxième page, puis tourne la quatrième molette.

Attendu : la troisième molette fait ce que tu as choisi sur cette page seulement. La quatrième passe d'une page à l'autre, et chaque page a ses propres rôles de molette.

4. Touche la bande au-dessus de la première molette, à gauche puis à droite. Glisse ensuite le doigt le long de la bande.

Attendu : la moitié gauche baisse le volume, la moitié droite le monte. Le glissement change de page.

À noter : l'image de la bande est-elle à l'endroit et bien alignée avec les molettes ? Le sens de rotation est-il le bon ? Les touchers tombent-ils au bon endroit ? Le glissement change-t-il de page dans le sens attendu ?

## Sans Stream Deck sous la main

Dans le mode Stream Deck, ouvre "Tester sans Stream Deck" et active "Simuler un Stream Deck". "Modèle simulé" propose le MK.2 ou le Stream Deck +. Les interrupteurs permettent de le débrancher, de faire comme si l'application Elgato tournait, et de cliquer sur les touches, la bande et les molettes à l'écran (fais défiler la souris sur une molette pour la tourner). Pense à désactiver la simulation avant de tester le vrai appareil, sinon il est ignoré.

## Quoi renvoyer

- Pour chaque étape : ça marche, ça marche à moitié, ou ça ne marche pas, avec une phrase sur ce que tu as vu.
- Une photo des touches avec le bouton, la jauge et, si possible, l'horloge. Avec un Stream Deck +, une photo de la bande et des molettes.
- Le journal de DashHub si quelque chose a planté : dans DashHub, ouvre Réglages puis les journaux de l'application, et copie les lignes qui commencent par "Stream Deck:".
- Ta version de l'application Elgato et le numéro de firmware affiché par DashHub.

## Ce qui est déjà vérifié, et ce qui ne l'est pas

Vérifié sur l'appareil simulé (MK.2 et Stream Deck +) : le choix Stream Deck dans l'assistant de démarrage, la détection, l'envoi des images, les appuis, l'état en direct, la jauge sur deux touches, le minuteur, le curseur, les pages toutes prêtes, les rôles de molette, les touchers et le glissement sur la bande, le refus d'écrire quand l'application Elgato tourne, le débranchement et le rebranchement.

Jamais vérifié sur un vrai Stream Deck : tout ce que tu vas tester. En particulier le sens et les couleurs des images, la bande et les molettes du Stream Deck +, la détection de la vraie application Elgato, et ce que répond Windows quand les deux veulent l'appareil.
