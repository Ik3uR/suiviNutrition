# Format d'import d'une journée (version 2)

Une journée = un objet JSON. Coller dans l'app : **Importer** → aperçu → valider.
Si la date existe déjà, l'app demande confirmation puis **remplace toute la journée** (aliments, séances, poids, pas, sommeil, eau, notes).

```json
{
  "version": 2,
  "date": "2026-12-08",
  "poids_kg": 74.5,
  "pas": 9500,
  "sommeil_h": 7.5,
  "eau_l": 2,
  "repas": [
    {"moment": "dejeuner", "aliments": [
      {"nom": "riz blanc cuit", "grammes": 200, "ciqual": 9104, "code_barres": null, "source": "ciqual", "kcal": 310, "p": 6.2, "g": 66.4, "l": 1.4},
      {"nom": "barre protéinée X", "grammes": 45, "ciqual": null, "code_barres": "3700000000000", "source": "off", "kcal": 180, "p": 15, "g": 18, "l": 6}
    ]}
  ],
  "seances": [
    {"type": "lutte", "duree_min": 120, "distance_m": null, "focus": "combats-renfo", "intensite": 4, "ressenti": null, "nage": null, "exercices": []},
    {"type": "renfo", "duree_min": 40, "distance_m": null, "focus": null, "intensite": null, "ressenti": 3, "nage": null, "exercices": [
      {"nom": "tractions", "series": [{"reps": 7, "charge_kg": 0, "duree_s": null}]},
      {"nom": "gainage", "series": [{"reps": null, "charge_kg": null, "duree_s": 60}]}
    ]}
  ],
  "notes": ""
}
```

## Champs

| Champ | Type | Remarque |
|---|---|---|
| `version` | 1 ou 2 | 1 = ancien format (sans `ciqual` ni `source`) : accepté |
| `date` | `"AAAA-MM-JJ"` | obligatoire |
| `poids_kg`, `pas`, `sommeil_h`, `eau_l` | nombre ou `null` | `null` reste vide (jamais compté 0) |
| `repas[].moment` | `petit-dejeuner`, `dejeuner`, `collation`, `diner` | |
| `aliments[].nom` | texte | obligatoire |
| `aliments[].grammes` | nombre | obligatoire |
| `aliments[].ciqual` | entier ou `null` | code de la table Ciqual (`public/ciqual-claude.csv`) |
| `aliments[].code_barres` | texte ou `null` | produit emballé → Open Food Facts |
| `aliments[].source` | `ciqual`, `off`, `etiquette`, `approche`, `estime` | |
| `aliments[].kcal`, `p`, `g`, `l` | nombre ou `null` | **pour la quantité mangée** (pas pour 100 g) |
| `seances[].type` | `lutte`, `renfo` (ou `force`), `course`, `natation` | |
| `seances[].duree_min`, `distance_m` | nombre ou `null` | distance en mètres |
| `seances[].focus` | `standard`, `combats`, `combats-renfo`, `renfo`, `technique` | lutte |
| `seances[].intensite` | 1 à 4 | lutte : légère, modérée, intense, très intense |
| `seances[].ressenti` | 1 à 5 | autres séances |
| `exercices[].series[]` | `reps`, `charge_kg`, `duree_s` | `charge_kg: 0` = poids du corps |

## Comment l'app calcule

Les totaux sont toujours **recalculés par l'app** à partir des aliments :

1. `ciqual` présent → valeurs de la copie Ciqual intégrée à l'app (les kcal du JSON servent seulement à vérifier : écart > 10 % signalé).
2. `code_barres` présent → Open Food Facts (réseau nécessaire).
3. `source` `etiquette` / `estime` avec kcal → valeurs du JSON.
4. Sinon → recherche du `nom` dans Ciqual (correspondance modifiable dans l'aperçu).
5. Rien trouvé → valeurs du JSON marquées « estimé », ou vide si absentes.

Le bilan affiche la **fiabilité du jour** : part des kcal venant de Ciqual, Open Food Facts ou d'une étiquette.
