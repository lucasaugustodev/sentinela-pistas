"""Pistas de pouso do OpenStreetMap (Overpass API) na Amazônia Legal."""

from __future__ import annotations

import time

import pandas as pd
import requests

from .. import config

ENDPOINTS = (
    "https://overpass-api.de/api/interpreter",
    "https://overpass.kumi.systems/api/interpreter",
)

# Ordem do bbox no Overpass: (sul, oeste, norte, leste)
_QUERY = """
[out:json][timeout:300];
(
  way["aeroway"="runway"]({s},{w},{n},{e});
  way["aeroway"="aerodrome"]({s},{w},{n},{e});
  node["aeroway"="aerodrome"]({s},{w},{n},{e});
);
out center tags;
"""


def fetch_osm_airstrips() -> pd.DataFrame:
    w, s, e, n = config.AMAZONIA_BBOX
    query = _QUERY.format(s=s, w=w, n=n, e=e)
    last_err: Exception | None = None
    for url in ENDPOINTS:
        try:
            r = requests.post(url, data={"data": query}, timeout=360)
            r.raise_for_status()
            elements = r.json()["elements"]
            break
        except Exception as err:  # noqa: BLE001 — tenta o próximo espelho
            last_err = err
            time.sleep(5)
    else:
        raise RuntimeError(f"Overpass indisponível em todos os espelhos: {last_err}")

    rows = []
    for el in elements:
        if el["type"] == "node":
            lat, lon = el["lat"], el["lon"]
        else:
            center = el.get("center")
            if not center:
                continue
            lat, lon = center["lat"], center["lon"]
        tags = el.get("tags", {})
        rows.append(
            {
                "source": "osm",
                "source_id": f"{el['type']}/{el['id']}",
                "name": tags.get("name", ""),
                "kind": tags.get("aeroway", ""),
                "surface": tags.get("surface", ""),
                "lat": lat,
                "lon": lon,
            }
        )
    return pd.DataFrame(rows).drop_duplicates(subset="source_id")


def main() -> None:
    df = fetch_osm_airstrips()
    out = config.LABELS / "osm.parquet"
    df.to_parquet(out, index=False)
    print(f"OSM: {len(df)} feições aeroway salvas em {out}")


if __name__ == "__main__":
    main()
