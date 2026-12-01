# quintette-atout-vent

Site du Quintette Atout Vent — HTML/CSS/JS statique, sans dépendance (GitHub Pages).

- `index.html`, `archives.html`, `presse.html`, `404.html`
- `style.css`, `site.js`, `admin.js`, images WebP optimisées

## Direction « salle obscure » (déc. 2026)

Thème sombre unique, cinématographique : faisceau de projecteur sur le hero, grain de pellicule et vignettage, verre fumé, filets dorés, portraits éclairés (fond blanc du studio fondu en `multiply`). Titres en Cormorant Garamond, interface en Poppins, texte en Lora. Le calque final de `style.css` (section « REFONTE ») surcharge les tokens ; `prefers-reduced-transparency` et `prefers-contrast` sont gérés.

## Palette & animations

- Palette « salle de concert » : porcelaine bleutée, or champagne, carmin, cuivre — une teinte par instrument (tokens en tête de `style.css`, contrastes AA vérifiés en clair et en sombre).
- Hero : canvas « Souffle » (`site.js`) — cinq lignes de portée qui ondulent sur une même respiration de 6,4 s ; survoler un instrument fait ressortir sa ligne. Se met en pause hors écran / onglet caché, image fixe si « réduire les animations ».
- Révélations au scroll (titres masqués, affiches qui se dévoilent, éventail d'affiches), barre de progression de lecture, lien de section actif, reflet doré sur les boutons.

## Ajouter un concert à l'agenda

Dans `index.html`, section `#agenda`, un modèle de `<li data-date="AAAA-MM-JJ">` est en commentaire : copiez-le dans `<ol id="events">`. Le concert disparaît tout seul le lendemain de sa date ; sans concert à venir, la carte « Les prochaines dates arrivent bientôt » revient.

## Mode édition (administrateur)

`admin.js` n'est chargé que sur demande : ajouter `?admin` à l'adresse d'une page, ou taper **Ctrl+Alt+E**, ou si une session existe déjà sur l'appareil. Un visiteur ordinaire ne le télécharge jamais.

1. Créer un jeton GitHub « fine-grained » limité à ce dépôt, permission **Contents : Read and write** (https://github.com/settings/personal-access-tokens/new).
2. Ouvrir la page voulue avec `?admin`, saisir `utilisateur/depot` et le jeton, puis « Modifier cette page ».
3. Cliquer sur un texte pour le modifier (gras/italique/liens conservés, Entrée désactivée), cliquer sur une image pour la remplacer (convertie en WebP dans le navigateur). Boutons « Agenda » (page d'accueil) et « Archives » (page archives) pour ajouter, réordonner ou supprimer des concerts.
4. « Enregistrer » (ou Ctrl+S) crée un seul commit ; GitHub Pages publie en ~1 minute.

La sécurité repose sur GitHub : sans jeton autorisé à écrire dans le dépôt, rien ne peut être enregistré.

