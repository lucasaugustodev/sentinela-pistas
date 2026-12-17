"""Pistas de pouso mapeadas pelo MapBiomas na Amazônia (v2.1, ago/2025).

Duas camadas oficiais (CC-BY, download anônimo no GCS do MapBiomas):
- PISTAS_REGISTRADAS.zip     (1.102 pistas com registro na ANAC)
- PISTAS_NAO_REGISTRADAS.zip (1.851 pistas sem registro — candidatas a clandestinas)

Shapefiles de polígonos em EPSG:4674; usamos o ponto representativo de cada
polígono como centro do chip.
"""

from __future__ import annotations

import geopandas as gpd
import pandas as pd
import requests

from .. import config

MAPBIOMAS_URLS = {
    "registradas": (
        "https://storage.googleapis.com/mapbiomas-workspace/INFRASTRUCTURE/"
        "ORIGINALS/BRAZIL/WORKSPACE/PISTAS_REGISTRADAS.zip"
    ),
    "nao_registradas": (
        "https://storage.googleapis.com/mapbiomas-workspace/INFRASTRUCTURE/"
        "ORIGINALS/BRAZIL/WORKSPACE/PISTAS_NAO_REGISTRADAS.zip"
    ),
}


def _fetch_layer(name: str, url: str) -> gpd.GeoDataFrame:
    dest = config.RAW / f"mapbiomas_pistas_{name}.zip"
    if not dest.exists():
        r = requests.get(url, timeout=300)
        r.raise_for_status()
        dest.write_bytes(r.content)
    gdf = gpd.read_file(f"zip://{dest}")
    if gdf.crs is None:
        gdf = gdf.set_crs("EPSG:4674")
    return gdf.to_crs("EPSG:4326")


def load_mapbiomas() -> pd.DataFrame:
    frames = []
    for name, url in MAPBIOMAS_URLS.items():
        gdf = _fetch_layer(name, url)
        pts = gdf.geometry.representative_point()
        name_col = next((c for c in gdf.columns if "nome" in c.lower()), None)
        frames.append(
            pd.DataFrame(
                {
                    "source": "mapbiomas",
                    "source_id": [f"mb_{name}/{i}" for i in range(len(gdf))],
                    "name": gdf[name_col].astype(str) if name_col else "",
                    "registered": name == "registradas",
                    "lat": pts.y,
                    "lon": pts.x,
                }
            )
        )
    return pd.concat(frames, ignore_index=True)


def main() -> None:
    df = load_mapbiomas()
    out = config.LABELS / "mapbiomas.parquet"
    df.to_parquet(out, index=False)
    n_reg = int(df.registered.sum())
    print(f"MapBiomas: {len(df)} pistas ({n_reg} registradas, {len(df) - n_reg} não registradas) em {out}")


if __name__ == "__main__":
    main()
