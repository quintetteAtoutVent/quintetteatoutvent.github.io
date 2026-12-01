# quintette-atout-vent

Site du Quintette Atout Vent — HTML/CSS/JS statique, sans dépendance (GitHub Pages).

- `index.html`, `archives.html`, `presse.html`, `404.html`
- `style.css`, `site.js`, `` (WebP optimisés)

## Direction « salle obscure » (déc. 2026)

Thème sombre unique, cinématographique : faisceau de projecteur sur le hero, grain de pellicule et vignettage, verre fumé, filets dorés, portraits éclairés (fond blanc du studio fondu en `multiply`). Titres en Cormorant Garamond, interface en Poppins, texte en Lora. Le calque final de `style.css` (section « REFONTE ») surcharge les tokens ; `prefers-reduced-transparency` et `prefers-contrast` sont gérés.

## Palette & animations

- Palette « salle de concert » : porcelaine bleutée, or champagne, carmin, cuivre — une teinte par instrument (tokens en tête de `style.css`, contrastes AA vérifiés en clair et en sombre).
- Hero : canvas « Souffle » (`site.js`) — cinq lignes de portée qui ondulent sur une même respiration de 6,4 s ; survoler un instrument fait ressortir sa ligne. Se met en pause hors écran / onglet caché, image fixe si « réduire les animations ».
- Révélations au scroll (titres masqués, affiches qui se dévoilent, éventail d'affiches), barre de progression de lecture, lien de section actif, reflet doré sur les boutons.

## Ajouter un concert à l'agenda

Dans `index.html`, section `#agenda`, un modèle de `<li data-date="AAAA-MM-JJ">` est en commentaire : copiez-le dans `<ol id="events">`. Le concert disparaît tout seul le lendemain de sa date ; sans concert à venir, la carte « Les prochaines dates arrivent bientôt » revient.

## Mode édition (administrateur)

Fichiers : `admin.js`, `admin.css` (chargés par `site.js` **uniquement** pour l'administrateur ; les visiteurs ne les téléchargent pas).

**Sécurité.** Le site étant statique, le verrou est GitHub : on ne peut rien publier sans un jeton d'accès ayant le droit d'écriture sur le dépôt. Le code d'`admin.js` est public mais ne contient aucun secret et ne sert à rien sans jeton.

**Première connexion.**
1. Sur GitHub : *Settings → Developer settings → Personal access tokens → Fine-grained tokens → Generate*. Dépôt : uniquement `quintetteatoutvent.github.io` ; permission **Contents : Read and write** ; durée limitée (ex. 1 an).
2. Ouvrir le site avec `#admin` à la fin de l'adresse (ex. `https://quintetteatoutvent.github.io/#admin`), coller le jeton. Cocher « Rester connecté » seulement sur son propre appareil.
3. Une barre apparaît en bas : **Modifier cette page**.

**Ce qu'on peut faire** (accueil, archives, gazette) : modifier les textes sur place (gras/italique avec Ctrl+B / Ctrl+I) · cliquer une photo ou une affiche pour la remplacer (convertie en WebP) · **Agenda** : ajouter, modifier, supprimer des concerts · **Archives** : ajouter ou supprimer un concert. **Publier** envoie tout en un seul commit ; le site se met à jour en ~1 minute.

**Limites.** Les titres principaux (hero, bandeaux de page) et le texte alternatif des images ne sont pas modifiables ici. Supprimer une carte d'archive ne supprime pas ses images du dépôt. Un jeton révoqué sur GitHub coupe immédiatement l'accès.
