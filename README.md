# Refaire (widget Grist)

Rejoue la dernière action du document, comme F4 dans Google Sheets : insérer une colonne, ajouter une table, supprimer une ligne, saisir une valeur, mettre en forme une colonne…

## Installation

Deux fichiers seulement : `index.html` (HTML + CSS) et `redo.js`.

**Avec le Custom Widget Builder de Grist** (rien à héberger) :
1. Ajouter un widget **Personnalisé** et choisir **Custom Widget Builder**.
2. Coller `index.html` dans l'onglet **HTML** et `redo.js` dans l'onglet **JavaScript**, puis **Preview** et **Save**.
3. Accepter l'**accès complet au document** quand Grist le demande.

**Ou par URL** : widget **Personnalisé**, URL `https://lombre33.github.io/grist-widget-Redo/`, accès complet.

Dans les deux cas, le widget peut être replié : il continue de fonctionner. Facultatif : dans « Sélectionner par », choisir la table de travail, pour que le clic suive la ligne sélectionnée.

## Utilisation

- **Ctrl+;** dans une cellule de la grille : refait la dernière action à cet endroit. Grist y insère la date du jour, le widget la voit passer, l'annule et rejoue l'action précédente sur cette ligne et cette colonne.
- **Clic** sur le widget : refait la dernière action sur la ligne sélectionnée. Tant que le widget garde le focus, **F4**, **Entrée** ou **Espace** la refont encore.
- **Ctrl+Z** annule le tout en une fois.

Ce qui s'adapte à la cellule visée :
- modifier ou supprimer une ligne : appliqué à la ligne visée (et à la colonne visée pour une valeur) ;
- modifier, renommer ou supprimer une colonne, changer son format : appliqué à la colonne visée ;
- le reste (ajouter une colonne, une table, une ligne…) est rejoué tel quel, étapes liées comprises.

## Limites

- Aucune touche de la grille n'arrive au widget (c'est une iframe d'une autre origine), d'où le détour par Ctrl+;. Tant que le widget est sur la page, Ctrl+; ne sert donc plus à insérer la date du jour, et saisir à la main la date du jour seule dans une cellule déclenche aussi le widget.
- Ctrl+; sur une cellule de formule ou sur la ligne « nouvelle » ne déclenche rien.
- Le widget interroge l'historique environ une fois par seconde.
- « Dernière action » = la dernière du document, quel que soit l'utilisateur.
- Il faut pouvoir lire tout le document (pas de règle d'accès qui en masque une partie), car l'historique est lu via l'API `/sql`.
- L'historique (`_gristsys_ActionHistory`) est un format interne de Grist, qui pourrait changer.

## Sécurité

- Aucune dépendance hors de `grist-plugin-api.js` (docs.getgrist.com).
- L'historique est lu avec un jeton **en lecture seule**. Les écritures passent par `applyUserActions`, donc par les droits de l'utilisateur.
- Aucun contenu du document n'est affiché ni envoyé ailleurs qu'au serveur Grist.
