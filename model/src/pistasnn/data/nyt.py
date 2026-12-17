"""Pistas ilegais da investigação NYT / The Intercept Brasil (Earth Genome, 2021).

1.269 pistas não registradas em uso na Amazônia Legal, publicadas como dados
abertos (CC BY 4.0) no repositório earthrise-media/mining-detector.
"""

from __future__ import annotations

import pandas as pd
import requests

from .. import config

NYT_GEOJSON_URL = (
    "https://raw.githubusercontent.com/earthrise-media/mining-detector/main/"
    "data/airstrips/Illegal-Airstrips-NYT-Intercept-Public.geojson"
)


def fetch_nyt() -> pd.DataFrame:
    r = requests.get(NYT_GEOJSON_URL, timeout=120)
    r.raise_for_status()
    feats = r.json()["features"]
    rows = []
    for f in feats:
        lon, lat = f["geometry"]["coordinates"][:2]
        props = f.get("properties", {})
        fid = props.get("Airstrip ID") or props.get("id") or len(rows)
        rows.append(
            {
                "source": "nyt",
                "source_id": f"nyt/{fid}",
                "name": "",
                "registered": False,
                "lat": lat,
                "lon": lon,
            }
        )
    return pd.DataFrame(rows)


def main() -> None:
    df = fetch_nyt()
    out = config.LABELS / "nyt.parquet"
    df.to_parquet(out, index=False)
    print(f"NYT/Intercept: {len(df)} pistas ilegais salvas em {out}")


if __name__ == "__main__":
    main()
