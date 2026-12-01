# Refaire (widget Grist)

Rejoue la dernière action du document, comme F4 dans Google Sheets : insérer une colonne, ajouter une table, supprimer une ligne, saisir une valeur…

## Installation

1. Dans Grist, ajouter un widget **Personnalisé** (il peut être tout petit).
2. URL : `https://lombre33.github.io/grist-widget-Redo/`
3. Accès : **Accès complet au document**.
4. Dans « Sélectionner par », choisir la table sur laquelle vous travaillez, pour que le widget suive la ligne sélectionnée.

## Utilisation

Faites une action dans Grist, puis cliquez sur **↻ Refaire**. Tant que le widget garde le focus, **F4**, **Entrée** ou **Espace** refont l'action encore.

- Une action en plusieurs étapes (ex. « Insérer une colonne ») est rejouée en entier.
- Modifier ou supprimer **une** ligne de la table suivie s'applique à la ligne sélectionnée.
- Le reste est rejoué tel quel.

## Limites

- **Pas de touche dans la grille.** Le widget est une iframe isolée : le navigateur ne lui transmet le clavier que quand on a cliqué dedans. Un widget replié ne peut donc pas être déclenché.
- **La colonne sélectionnée est inconnue** du widget. Les actions sur une colonne (renommer, changer le type, supprimer) visent la même colonne qu'à l'origine.
- « Dernière action » = la dernière du document, quel que soit l'utilisateur.
- Il faut pouvoir lire tout le document (pas de règle d'accès qui en masque une partie), car l'historique est lu via l'API `/sql`.
- L'historique (`_gristsys_ActionHistory`) est un format interne de Grist, qui pourrait changer.

## Sécurité

- Aucune dépendance hors de `grist-plugin-api.js` (docs.getgrist.com).
- Politique CSP : seuls ce dépôt et docs.getgrist.com peuvent fournir du script (`'unsafe-eval'` est requis par la version de `grist-plugin-api.js` servie par docs.getgrist.com).
- L'historique est lu avec un jeton **en lecture seule**. Les écritures passent par `applyUserActions`, donc par les droits de l'utilisateur.
- Aucun contenu du document n'est affiché ni envoyé ailleurs qu'au serveur Grist.
