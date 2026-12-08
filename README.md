# Suivi Nutrition

Tableau de bord personnel (PWA iPhone) : nutrition, effort, pas, sommeil, poids.
Les journées sont racontées à Claude, qui produit un JSON ; l'app l'importe, **recalcule tout avec Ciqual**, et affiche bilans et courbes.
Toutes les données restent **dans le téléphone** : aucun compte, aucun serveur, aucune donnée dans ce dépôt.

**Adresse :** https://ik3ur.github.io/suiviNutrition/

## Installer sur l'iPhone

1. Ouvrir l'adresse ci-dessus dans **Safari**.
2. Partager → **Sur l'écran d'accueil**.
3. Toujours ouvrir l'app depuis cette icône (Safari garde une mémoire séparée).

## Circuit quotidien

1. Projet Claude « Nutrition » : consigne + table Ciqual dans ses connaissances (Réglages ⚙ de l'app → *Copier la consigne*, *Télécharger la table Ciqual*).
2. Raconter sa journée à Claude → bilan + JSON.
3. App → **Importer** → coller → aperçu (correspondances, écarts, fiabilité) → valider.

Une seule journée par date : réimporter une date existante la **remplace entièrement** (après confirmation).
Format détaillé : [`docs/format-journee.md`](docs/format-journee.md).

## Tableau de bord

| Vue | Contenu |
|---|---|
| **Jour** | Anneau kcal vs cible, protéines / glucides / lipides, fiabilité (% des kcal sourcées), pas, sommeil, eau, poids, séances, repas aliment par aliment avec leur source, notes |
| **Semaine** | Moyennes, jours dans la cible, protéines, pas, effort, poids moyen et évolution, barre kcal jour par jour |
| **Courbes** | 30 jours ou 3 mois : poids (pesées + moyenne 7 jours), énergie, protéines, pas, effort par semaine |

Cible fixe : **2 000 kcal · 130 g protéines · 225 g glucides · 65 g lipides**. Elle ne varie jamais avec l'effort ; la dépense des séances est indicative.

## Sources des valeurs nutritionnelles

- **ANSES, Table Ciqual 2025** (licence CC-BY 4.0), https://zenodo.org/records/17550133 — copie intégrée (`public/ciqual.json`) et version pour Claude (`public/ciqual-claude.csv`).
- **Open Food Facts** (licence ODbL) : produits emballés, via le code-barres du JSON.
- Valeurs d'étiquette ou estimations : acceptées, mais marquées comme telles et exclues de la fiabilité.

## Sauvegarde

Réglages ⚙ → **Exporter** (« Enregistrer dans Fichiers ») / **Importer** (restaure tout l'historique).
Un rappel s'affiche si aucune sauvegarde depuis 7 jours.

## Développement

```bash
npm install
npm run dev      # serveur local
npm run build    # version de production dans dist/
```

Chaque push sur `main` est publié sur GitHub Pages (`.github/workflows/deploy.yml`).

Mise à jour de Ciqual :

```bash
python3 scripts/build_ciqual.py <dossier alim.xml, alim_grp.xml, compo.xml> public/ciqual.json
python3 scripts/build_ciqual_claude.py public/ciqual.json public/ciqual-claude.csv
```

Stack : Vite, Preact, Dexie (IndexedDB), vite-plugin-pwa. Graphiques en SVG, sans librairie.

## Pour plus tard

Import Strava, bilan mensuel, déverrouillage Face ID.
