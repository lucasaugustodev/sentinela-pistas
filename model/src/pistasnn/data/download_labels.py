"""Baixa todas as fontes públicas de rótulos (ANAC, OSM, MapBiomas).

Cada fonte é independente: falha em uma não bloqueia as demais. A etapa de
amostragem (pistasnn.data.sampling) exige pelo menos uma fonte de positivos
(OSM ou MapBiomas) e usa a ANAC como registro de aeródromos regulares.
"""

from __future__ import annotations

from . import anac, mapbiomas, nyt, osm


def main() -> None:
    ok, fail = [], []

    for label, fn in [
        ("ANAC", anac.main),
        ("OSM", osm.main),
        ("MapBiomas", mapbiomas.main),
        ("NYT/Intercept", nyt.main),
    ]:
        try:
            fn()
            ok.append(label)
        except Exception as err:  # noqa: BLE001
            fail.append(label)
            print(f"[AVISO] {label} falhou: {err}")

    print(f"\nFontes OK: {ok or 'nenhuma'} | Falharam: {fail or 'nenhuma'}")


if __name__ == "__main__":
    main()
