"""Génère la table Ciqual à déposer dans le projet Claude (public/ciqual-claude.csv).

Usage : python3 scripts/build_ciqual_claude.py public/ciqual.json public/ciqual-claude.csv
"""
import json
import sys


def fmt(v):
    if v is None:
        return ""
    return ("%g" % v).replace(".", ",")


def main(src, dst):
    d = json.load(open(src, encoding="utf-8"))
    lines = [
        "# Table Ciqual 2025 (ANSES, licence CC-BY 4.0) - valeurs pour 100 g de partie comestible",
        "# Colonnes : code;nom;kcal;proteines_g;glucides_g;lipides_g - case vide = valeur non mesurée",
        "code;nom;kcal;proteines_g;glucides_g;lipides_g",
    ]
    for code, nom, _grp, kcal, p, g, l, *_ in d["foods"]:
        lines.append(";".join([str(code), nom.replace(";", ","), fmt(kcal), fmt(p), fmt(g), fmt(l)]))
    with open(dst, "w", encoding="utf-8") as fh:
        fh.write("\n".join(lines) + "\n")
    print(f"{len(lines) - 3} aliments -> {dst}")


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
