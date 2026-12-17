"""Constrói o conjunto de amostras: positivos (pistas) e negativos, com split espacial.

Negativos de dois tipos:
- "aleatorio": pontos uniformes na Amazônia Legal, longe de qualquer pista;
- "vizinho":   pontos a 3–8 km de uma pista (mesmo contexto de paisagem —
               estradas, desmatamento, garimpo — sem a pista), os negativos
               difíceis que forçam o modelo a aprender a forma da pista.

O split treino/val/teste é POR BLOCO de 1°×1° (não por amostra), evitando que
chips vizinhos da mesma região caiam em conjuntos diferentes (vazamento).
"""

from __future__ import annotations

import hashlib

import numpy as np
import pandas as pd
from pyproj import Transformer
from scipy.spatial import cKDTree

from .. import config

_TO_METRIC = Transformer.from_crs("EPSG:4326", config.CRS_METRIC, always_xy=True)
_TO_WGS = Transformer.from_crs(config.CRS_METRIC, "EPSG:4326", always_xy=True)


def _metric(lon: np.ndarray, lat: np.ndarray) -> np.ndarray:
    x, y = _TO_METRIC.transform(lon, lat)
    return np.column_stack([x, y])


def _load_positives() -> tuple[pd.DataFrame, np.ndarray]:
    """Retorna (positivos deduplicados no bbox, coords métricas de TODAS as pistas)."""
    frames = []
    for name in ("mapbiomas", "nyt", "osm", "anac_publicos", "anac_privados"):
        path = config.LABELS / f"{name}.parquet"
        if path.exists():
            df = pd.read_parquet(path)
            df["priority"] = {"mapbiomas": 0, "nyt": 1, "osm": 2}.get(name, 3)
            if "registered" not in df.columns:
                # ANAC = cadastro oficial => registrada; OSM = desconhecido
                df["registered"] = True if name.startswith("anac") else None
            frames.append(df[["source", "source_id", "name", "lat", "lon", "registered", "priority"]])
    if not frames:
        raise FileNotFoundError("nenhuma fonte de rótulos em data/labels/ — rode download_labels antes")

    allstrips = pd.concat(frames, ignore_index=True).dropna(subset=["lat", "lon"])
    all_xy = _metric(allstrips.lon.to_numpy(), allstrips.lat.to_numpy())

    w, s, e, n = config.AMAZONIA_BBOX
    pos = allstrips[
        (allstrips.lon >= w) & (allstrips.lon <= e) & (allstrips.lat >= s) & (allstrips.lat <= n)
    ].sort_values(["priority"], kind="stable").reset_index(drop=True)

    # deduplicação entre fontes: mantém a de maior prioridade num raio DEDUP_DIST_M
    xy = _metric(pos.lon.to_numpy(), pos.lat.to_numpy())
    tree = cKDTree(xy)
    suppressed = np.zeros(len(pos), dtype=bool)
    for i in range(len(pos)):
        if suppressed[i]:
            continue
        for j in tree.query_ball_point(xy[i], config.DEDUP_DIST_M):
            if j > i:
                suppressed[j] = True
    pos = pos[~suppressed].reset_index(drop=True)
    return pos, all_xy


_AREA_POLY: object = "unloaded"


def _inside_area(lon: np.ndarray, lat: np.ndarray) -> np.ndarray:
    """Máscara de pontos dentro da Amazônia Legal (polígono IBGE se disponível)."""
    global _AREA_POLY
    if _AREA_POLY == "unloaded":
        if config.AMAZONIA_POLY.exists():
            import geopandas as gpd

            _AREA_POLY = gpd.read_file(config.AMAZONIA_POLY).to_crs("EPSG:4326").union_all()
        else:
            _AREA_POLY = None
    if _AREA_POLY is None:
        return np.ones(len(lon), dtype=bool)
    import shapely

    return shapely.contains_xy(_AREA_POLY, lon, lat)


def _sample_random_negatives(n: int, strip_tree: cKDTree, rng: np.random.Generator) -> pd.DataFrame:
    w, s, e, n_lat = config.AMAZONIA_BBOX
    out_lon, out_lat = [], []
    while len(out_lon) < n:
        m = max(2 * (n - len(out_lon)), 1000)
        lon = rng.uniform(w, e, m)
        lat = rng.uniform(s, n_lat, m)
        ok = _inside_area(lon, lat)
        lon, lat = lon[ok], lat[ok]
        if len(lon) == 0:
            continue
        d, _ = strip_tree.query(_metric(lon, lat), k=1)
        far = d >= config.MIN_DIST_NEG_M
        out_lon.extend(lon[far].tolist())
        out_lat.extend(lat[far].tolist())
    return pd.DataFrame({"lon": out_lon[:n], "lat": out_lat[:n], "kind": "aleatorio"})


def _sample_hard_negatives(pos: pd.DataFrame, strip_tree: cKDTree, rng: np.random.Generator) -> pd.DataFrame:
    """Um negativo a 3–8 km de cada pista (quando possível)."""
    px, py = _TO_METRIC.transform(pos.lon.to_numpy(), pos.lat.to_numpy())
    rows = []
    for x, y in zip(px, py):
        for _ in range(10):
            ang = rng.uniform(0, 2 * np.pi)
            dist = rng.uniform(3_000, 8_000)
            nx, ny = x + dist * np.cos(ang), y + dist * np.sin(ang)
            d, _ = strip_tree.query([nx, ny], k=1)
            if d < config.MIN_DIST_NEG_M:
                continue
            lon, lat = _TO_WGS.transform(nx, ny)
            if _inside_area(np.array([lon]), np.array([lat]))[0]:
                rows.append({"lon": lon, "lat": lat, "kind": "vizinho"})
                break
    return pd.DataFrame(rows)


def _assign_split(lon: pd.Series, lat: pd.Series) -> tuple[pd.Series, pd.Series]:
    blk = (
        np.floor(lon / config.BLOCK_DEG).astype(int).astype(str)
        + "_"
        + np.floor(lat / config.BLOCK_DEG).astype(int).astype(str)
    )

    def block_split(b: str) -> str:
        h = int(hashlib.md5(f"{b}:{config.SEED}".encode()).hexdigest()[:8], 16) / 0xFFFFFFFF
        f = config.SPLIT_FRACTIONS
        if h < f["train"]:
            return "train"
        if h < f["train"] + f["val"]:
            return "val"
        return "test"

    return blk, blk.map(block_split)


def main() -> None:
    rng = np.random.default_rng(config.SEED)
    pos, all_xy = _load_positives()
    strip_tree = cKDTree(all_xy)

    n_pos = len(pos)
    neg_rand = _sample_random_negatives(n_pos * config.NEG_POS_RATIO, strip_tree, rng)
    neg_hard = (
        _sample_hard_negatives(pos, strip_tree, rng)
        if config.HARD_NEG_RATIO > 0
        else pd.DataFrame(columns=["lon", "lat", "kind"])
    )

    pos_out = pd.DataFrame(
        {
            "id": [f"p{i:06d}" for i in range(n_pos)],
            "lat": pos.lat,
            "lon": pos.lon,
            "label": 1,
            "kind": pos.source,
            "source_id": pos.source_id,
            "registered": pos.registered,
        }
    )
    negs = pd.concat([neg_rand, neg_hard], ignore_index=True)
    neg_out = pd.DataFrame(
        {
            "id": [f"n{i:06d}" for i in range(len(negs))],
            "lat": negs.lat,
            "lon": negs.lon,
            "label": 0,
            "kind": negs.kind,
        }
    )

    samples = pd.concat([pos_out, neg_out], ignore_index=True)
    samples["block"], samples["split"] = _assign_split(samples.lon, samples.lat)

    out = config.LABELS / "samples.parquet"
    samples.to_parquet(out, index=False)

    resumo = samples.groupby(["split", "label"]).size().unstack(fill_value=0)
    print(f"Amostras salvas em {out}\n\n{resumo}\n\nTotal: {len(samples)} "
          f"({n_pos} positivos, {len(neg_rand)} aleatórios, {len(neg_hard)} vizinhos)")


if __name__ == "__main__":
    main()
