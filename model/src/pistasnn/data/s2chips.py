"""Baixa chips Sentinel-2 L2A (janelas de COGs na AWS) para cada amostra.

Para cada ponto: busca STAC (Earth Search v1, anônimo) na estação seca,
valida nuvem/nodata pela banda SCL (20 m) e recorta 128×128 px @10 m das
bandas B02/B03/B04/B08. Salva data/chips/{id}.npy (uint16, 4×128×128) e
consolida metadados em data/labels/chips_meta.parquet. Reexecutável: pula
chips já baixados.
"""

from __future__ import annotations

import argparse
import concurrent.futures as cf
import threading
import time
from functools import lru_cache

import numpy as np
import pandas as pd
import rasterio
from pyproj import Transformer
from pystac_client import Client
from rasterio.windows import Window

from .. import config

GDAL_ENV = dict(
    GDAL_DISABLE_READDIR_ON_OPEN="EMPTY_DIR",
    GDAL_HTTP_MERGE_CONSECUTIVE_RANGES="YES",
    GDAL_HTTP_MAX_RETRY="3",
    GDAL_HTTP_RETRY_DELAY="2",
    VSI_CACHE="TRUE",
)

_tl = threading.local()


def _client() -> Client:
    if not hasattr(_tl, "client"):
        _tl.client = Client.open(config.STAC_URL)
    return _tl.client


@lru_cache(maxsize=32)
def _transformer(epsg: int) -> Transformer:
    return Transformer.from_crs("EPSG:4326", epsg, always_xy=True)


def _item_epsg(item) -> int | None:
    props = item.properties
    if "proj:epsg" in props:
        return int(props["proj:epsg"])
    if "proj:code" in props:
        return int(str(props["proj:code"]).split(":")[-1])
    return None


def _search_items(lon: float, lat: float):
    for attempt in range(4):
        try:
            search = _client().search(
                collections=[config.S2_COLLECTION],
                intersects={"type": "Point", "coordinates": [lon, lat]},
                datetime=config.DATE_RANGE,
                query={"eo:cloud_cover": {"lt": config.MAX_SCENE_CLOUD}},
                sortby=[{"field": "properties.eo:cloud_cover", "direction": "asc"}],
                max_items=8,
            )
            return list(search.items())
        except Exception:  # noqa: BLE001 — backoff em 429/erros transitórios
            time.sleep(2 ** attempt)
    return []


def _read_window(href: str, x: float, y: float, size: int) -> np.ndarray | None:
    """Lê janela size×size centrada em (x, y) na projeção do arquivo."""
    with rasterio.open(href) as ds:
        row, col = ds.index(x, y)
        half = size // 2
        r0, c0 = row - half, col - half
        if r0 < 0 or c0 < 0 or r0 + size > ds.height or c0 + size > ds.width:
            return None  # ponto perto demais da borda da cena
        return ds.read(1, window=Window(c0, r0, size, size))


def _fetch_chip(sample: dict, out_dir=None) -> dict:
    sid, lon, lat = sample["id"], sample["lon"], sample["lat"]
    out_path = (out_dir or config.CHIPS) / f"{sid}.npy"
    if out_path.exists():
        return {"id": sid, "status": "ok", "cached": True}

    items = _search_items(lon, lat)
    if not items:
        return {"id": sid, "status": "sem_cena"}

    with rasterio.Env(**GDAL_ENV):
        for item in items:
            epsg = _item_epsg(item)
            if epsg is None or "scl" not in item.assets:
                continue
            x, y = _transformer(epsg).transform(lon, lat)

            try:
                scl = _read_window(item.assets["scl"].href, x, y, config.CHIP_SIZE // 2)
                if scl is None:
                    continue
                invalid = np.isin(scl, config.SCL_INVALID).mean()
                if invalid > config.MAX_CHIP_INVALID:
                    continue

                bands = []
                for key in config.BANDS:
                    arr = _read_window(item.assets[key].href, x, y, config.CHIP_SIZE)
                    if arr is None:
                        break
                    bands.append(arr)
                if len(bands) != len(config.BANDS):
                    continue

                chip = np.stack(bands).astype(np.uint16)
                if (chip == 0).mean() > 0.5:
                    continue  # nodata em excesso

                np.save(out_path, chip)
                return {
                    "id": sid,
                    "status": "ok",
                    "cached": False,
                    "item": item.id,
                    "datetime": str(item.datetime),
                    "scene_cloud": item.properties.get("eo:cloud_cover"),
                    "chip_invalid": float(invalid),
                }
            except Exception:  # noqa: BLE001 — tenta a próxima cena
                continue

    return {"id": sid, "status": "sem_chip_valido"}


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--workers", type=int, default=8)
    ap.add_argument("--limit", type=int, default=0, help="processa só as N primeiras amostras (debug)")
    args = ap.parse_args()

    samples = pd.read_parquet(config.LABELS / "samples.parquet")
    if args.limit:
        samples = samples.head(args.limit)
    todo = samples.to_dict("records")

    metas, stats = [], {}
    from tqdm import tqdm

    with cf.ThreadPoolExecutor(max_workers=args.workers) as pool:
        for meta in tqdm(pool.map(_fetch_chip, todo), total=len(todo), desc="chips"):
            stats[meta["status"]] = stats.get(meta["status"], 0) + 1
            if meta["status"] == "ok" and not meta.get("cached"):
                metas.append(meta)

    meta_path = config.LABELS / "chips_meta.parquet"
    if metas:
        new = pd.DataFrame(metas).drop(columns=["status", "cached"])
        if meta_path.exists():
            new = pd.concat([pd.read_parquet(meta_path), new]).drop_duplicates(subset="id", keep="last")
        new.to_parquet(meta_path, index=False)

    print(f"\nResumo: {stats}")
    print(f"Chips em {config.CHIPS}: {len(list(config.CHIPS.glob('*.npy')))}")


if __name__ == "__main__":
    main()
