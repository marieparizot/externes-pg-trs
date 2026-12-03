# Relier le site à la Google Sheet (une seule fois, environ 5 minutes)

Tant que ce n'est pas fait, le site marche en « mode démo » : chaque téléphone garde ses propres
données, et les externes ne voient pas les inscriptions des autres.

La Google Sheet **« Site des externes - données »** a déjà été créée dans votre Google Drive.

1. Ouvrez la Google Sheet « Site des externes - données » (dans votre Drive).
2. Menu **Extensions › Apps Script**.
3. Effacez le petit code présent, puis collez tout le contenu de ce fichier :
   https://raw.githubusercontent.com/marieparizot/externes-pg-trs/main/backend/Code.gs
   (sélectionnez tout, copiez, collez). Cliquez sur l'icône 💾 **Enregistrer**.
4. En haut à droite : **Déployer › Nouveau déploiement**.
   - Roue dentée « Sélectionner le type » › **Application Web**.
   - Exécuter en tant que : **Moi**.
   - Qui a accès : **Tout le monde**.
   - Cliquez **Déployer**, puis **Autoriser l'accès** et choisissez votre compte Gmail.
   - Google affiche « Google n'a pas validé cette application » : cliquez **Paramètres avancés**,
     puis **Accéder à Site des externes (non sécurisé)**, puis **Autoriser**.
     (C'est normal : c'est votre propre script, il n'est vu que par vous.)
5. Copiez l'**URL de l'application Web** (elle se termine par `/exec`) et donnez-la à votre agent :
   il la met dans `config.js` et republie le site.
6. Revenez sur la Google Sheet et rechargez la page : un menu **Site des externes** apparaît.
   Cliquez **Site des externes › Définir mon code Marie** et choisissez un code
   (6 caractères minimum). Il vous sera demandé quand vous entrez sur le site avec le prénom « Marie ».

## Ce que vous retrouvez dans la Google Sheet
- **Cases** : toutes les inscriptions (ARC/ECOS, évaluations, médecins, consultations cochées).
- **Mur** : les messages visibles par tous.
- **Messages à Marie** : les messages privés. Chacun vous est aussi envoyé par mail
  (menu *Site des externes › Envoyer les messages privés par mail : oui / non* pour couper).
- **Quiz** : les questions que vous avez modifiées, ajoutées ou supprimées depuis le site
  (bouton ✏️ dans le quiz, connectée en « Marie »). Une ligne vide dans la colonne « question » = question supprimée.
  Effacer une ligne entière = revenir à la version d'origine de la question.
- **ECOS** : pareil pour les grilles d'ECOS (bouton ✏️ en haut de chaque grille).

Vous pouvez corriger ou effacer une ligne directement dans la feuille si besoin.

## Nouveau groupe d'externes
Les dates (cours, ARC, évaluations) et les prénoms sont dans `data/embedded_data.js`.
Demandez à votre agent de les mettre à jour à partir du nouveau livret, puis videz les onglets
**Cases** et **Mur** de la Google Sheet (gardez la ligne de titres).
