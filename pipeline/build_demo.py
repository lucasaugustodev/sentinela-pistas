"""Monta o demo: escolhe uma região, baixa recortes Sentinel-2 (antes/depois),
roda o modelo SNN-Pistas e gera web/data/tiles.json + web/img/*.png.

Fontes de rótulo (já baixadas por pistasnn.data.download_labels):
  - model/data/labels/nyt.parquet          1.269 pistas ilegais (Intercept/NYT, 2021)
  - model/data/labels/anac_*.parquet       aeródromos registrados (ANAC)
"""
from __future__ import annotations

import concurrent.futures as cf
import json
import sys
import threading
import time
from functools import lru_cache
from pathlib import Path

import numpy as np
import pandas as pd
import rasterio
import torch
from PIL import Image
from pyproj import Transformer
from pystac_client import Client
from rasterio.windows import Window
from scipy.spatial import cKDTree

ROOT = Path(__file__).resolve().parents[1]
MODEL = ROOT / "model"
LABELS = MODEL / "data" / "labels"
CHIPS = ROOT / "pipeline" / "chips"
WEB = ROOT / "web"
IMG = WEB / "img"
for d in (CHIPS, IMG, WEB / "data"):
    d.mkdir(parents=True, exist_ok=True)
sys.path.insert(0, str(MODEL))
sys.path.insert(0, str(MODEL / "src"))
from predict import load_model  # noqa: E402

STAC_URL = "https://earth-search.aws.element84.com/v1"
BANDS = ("blue", "green", "red", "nir")
SCL_INVALID = (0, 1, 3, 8, 9, 10)
DISPLAY = 192          # px a 10 m = 1,92 km de lado (contexto pro jogador)
MODEL_PX = 128         # recorte central que o modelo vê
PERIODS = {
    "after": "2026-05-01/2026-12-17",
    "before": "2023-05-01/2023-11-30",
}
N_POS, N_REG, N_NEG, N_HARD = 22, 8, 18, 12
SEED = 7
rng = np.random.default_rng(SEED)

GDAL_ENV = dict(
    GDAL_DISABLE_READDIR_ON_OPEN="EMPTY_DIR",
    GDAL_HTTP_MERGE_CONSECUTIVE_RANGES="YES",
    GDAL_HTTP_MAX_RETRY="3",
    GDAL_HTTP_RETRY_DELAY="2",
    VSI_CACHE="TRUE",
)
_tl = threading.local()
_TO_M = Transformer.from_crs("EPSG:4326", "EPSG:5880", always_xy=True)


def metric(lon, lat):
    x, y = _TO_M.transform(np.asarray(lon, float), np.asarray(lat, float))
    return np.column_stack([x, y])


# ------------------------------------------------------------------ amostras
def pick_cell(nyt: pd.DataFrame) -> tuple[float, float]:
    c = nyt.assign(cx=np.floor(nyt.lon * 2) / 2, cy=np.floor(nyt.lat * 2) / 2)
    g = c.groupby(["cx", "cy"]).size().sort_values(ascending=False)
    (lon0, lat0), n = g.index[0], g.iloc[0]
    print(f"célula escolhida: lon {lon0}..{lon0+0.5}, lat {lat0}..{lat0+0.5}  ({n} pistas NYT)")
    return float(lon0), float(lat0)


def build_samples() -> pd.DataFrame:
    nyt = pd.read_parquet(LABELS / "nyt.parquet")
    anac = pd.concat([pd.read_parquet(LABELS / f"anac_{k}.parquet") for k in ("publicos", "privados")])
    lon0, lat0 = pick_cell(nyt)
    # alarga a janela em 1° pra ter registradas e negativos variados
    box = dict(lon_min=lon0 - 0.75, lon_max=lon0 + 1.25, lat_min=lat0 - 0.75, lat_max=lat0 + 1.25)
    inbox = lambda df: df[df.lon.between(box["lon_min"], box["lon_max"]) & df.lat.between(box["lat_min"], box["lat_max"])]
    nyt_in, anac_in = inbox(nyt), inbox(anac)
    print(f"na janela: {len(nyt_in)} NYT, {len(anac_in)} ANAC")

    all_strips = metric(pd.concat([nyt_in.lon, anac_in.lon]), pd.concat([nyt_in.lat, anac_in.lat]))
    tree = cKDTree(all_strips)

    pos = nyt_in.sample(min(N_POS, len(nyt_in)), random_state=SEED)
    reg = anac_in.sample(min(N_REG, len(anac_in)), random_state=SEED)

    def random_negs(n, dmin, dmax=None):
        out = []
        while len(out) < n:
            lon = rng.uniform(box["lon_min"], box["lon_max"])
            lat = rng.uniform(box["lat_min"], box["lat_max"])
            d, _ = tree.query(metric([lon], [lat])[0])
            if d >= dmin and (dmax is None or d <= dmax):
                out.append((lon, lat))
        return out

    neg = random_negs(N_NEG, 2500)
    hard = random_negs(N_HARD, 3000, 8000)

    rows = []
    for i, r in enumerate(pos.itertuples()):
        rows.append(dict(id=f"p{i:02d}", lon=r.lon, lat=r.lat, truth="pista", kind="nyt_2021", name=""))
    for i, r in enumerate(reg.itertuples()):
        rows.append(dict(id=f"r{i:02d}", lon=r.lon, lat=r.lat, truth="pista", kind="anac_registrada", name=str(r.name)))
    for i, (lon, lat) in enumerate(neg):
        rows.append(dict(id=f"n{i:02d}", lon=lon, lat=lat, truth="nao", kind="aleatorio", name=""))
    for i, (lon, lat) in enumerate(hard):
        rows.append(dict(id=f"h{i:02d}", lon=lon, lat=lat, truth="nao", kind="vizinho_3a8km", name=""))
    df = pd.DataFrame(rows)
    df.attrs["box"] = box
    return df


# --------------------------------------------------------------- Sentinel-2
def client() -> Client:
    if not hasattr(_tl, "c"):
        _tl.c = Client.open(STAC_URL)
    return _tl.c


@lru_cache(maxsize=64)
def transformer(epsg: int) -> Transformer:
    return Transformer.from_crs("EPSG:4326", epsg, always_xy=True)


def item_epsg(item):
    p = item.properties
    if "proj:epsg" in p:
        return int(p["proj:epsg"])
    if "proj:code" in p:
        return int(str(p["proj:code"]).split(":")[-1])
    return None


def search(lon, lat, period):
    for attempt in range(4):
        try:
            s = client().search(
                collections=["sentinel-2-l2a"],
                intersects={"type": "Point", "coordinates": [lon, lat]},
                datetime=period,
                query={"eo:cloud_cover": {"lt": 40}},
                sortby=[{"field": "properties.eo:cloud_cover", "direction": "asc"}],
                max_items=10,
            )
            return list(s.items())
        except Exception:
            time.sleep(2 ** attempt)
    return []


def read_window(href, x, y, size):
    with rasterio.open(href) as ds:
        row, col = ds.index(x, y)
        half = size // 2
        r0, c0 = row - half, col - half
        if r0 < 0 or c0 < 0 or r0 + size > ds.height or c0 + size > ds.width:
            return None
        return ds.read(1, window=Window(c0, r0, size, size))


def fetch_chip(sample: dict, period_key: str) -> dict:
    sid, lon, lat = sample["id"], sample["lon"], sample["lat"]
    out = CHIPS / f"{sid}_{period_key}.npy"
    meta_path = out.with_suffix(".json")
    if out.exists() and meta_path.exists():
        return json.loads(meta_path.read_text())
    items = search(lon, lat, PERIODS[period_key])
    with rasterio.Env(**GDAL_ENV):
        for item in items:
            epsg = item_epsg(item)
            if epsg is None or "scl" not in item.assets:
                continue
            x, y = transformer(epsg).transform(lon, lat)
            try:
                scl = read_window(item.assets["scl"].href, x, y, DISPLAY // 2)
                if scl is None:
                    continue
                invalid = float(np.isin(scl, SCL_INVALID).mean())
                if invalid > 0.15:
                    continue
                bands = []
                for key in BANDS:
                    arr = read_window(item.assets[key].href, x, y, DISPLAY)
                    if arr is None:
                        break
                    bands.append(arr)
                if len(bands) != 4:
                    continue
                chip = np.stack(bands).astype(np.uint16)
                if (chip == 0).mean() > 0.3:
                    continue
                np.save(out, chip)
                meta = dict(id=sid, period=period_key, status="ok", scene=item.id,
                            date=str(item.datetime.date()), cloud=item.properties.get("eo:cloud_cover"),
                            invalid=invalid)
                meta_path.write_text(json.dumps(meta))
                return meta
            except Exception as e:  # noqa: BLE001
                print(f"  {sid}/{period_key}: falha em {item.id}: {e}")
                continue
    return dict(id=sid, period=period_key, status="sem_chip")


# ----------------------------------------------------------------- imagens
def to_png(chip: np.ndarray, path: Path, mode: str = "rgb", scale: int = 2) -> None:
    # Os COGs do Earth Search já vêm sem o offset de 1000 (floresta: B02≈110,
    # B08≈3000 DN). Refletância = DN/10000. Floresta reflete 1–5% no visível,
    # por isso o teto da escala é baixo e o gamma abre as sombras.
    b, g, r, n = (chip[i].astype(np.float32) / 10000.0 for i in range(4))
    if mode == "rgb":
        chans = [(r, 0.16), (g, 0.16), (b, 0.16)]
        gamma = 0.65
    else:  # falsa cor NIR-R-G: vegetação vermelha, solo exposto claro/ciano
        chans = [(n, 0.50), (r, 0.16), (g, 0.16)]
        gamma = 0.8
    img = np.stack([np.clip(c / hi, 0, 1) ** gamma for c, hi in chans], axis=-1)
    im = Image.fromarray((img * 255).astype(np.uint8))
    im = im.resize((chip.shape[1] * scale, chip.shape[2] * scale), Image.BICUBIC)
    im.save(path.with_suffix(".jpg"), quality=88, optimize=True)


# ------------------------------------------------- candidatas do radar (varredura)
N_SEEDS, GRID, STEP_M, N_CAND, FAR_M = 6, 7, 640.0, 12, 1_000.0


def radar_candidates(samples: pd.DataFrame, model, thr: float) -> pd.DataFrame:
    """Varre vizinhanças 7×7 (passo 640 m) ao redor de pistas conhecidas e devolve
    janelas em que o modelo dispara LONGE de qualquer pista conhecida: candidatas
    reais, sem gabarito. É o que o jogador vê na versão de verdade."""
    nyt = pd.read_parquet(LABELS / "nyt.parquet")
    anac = pd.concat([pd.read_parquet(LABELS / f"anac_{k}.parquet") for k in ("publicos", "privados")])
    known = cKDTree(metric(pd.concat([nyt.lon, anac.lon]), pd.concat([nyt.lat, anac.lat])))
    seeds = samples[samples.kind == "nyt_2021"].head(N_SEEDS)
    grid = []
    for s in seeds.itertuples():
        dlat = STEP_M / 111_320.0
        dlon = STEP_M / (111_320.0 * np.cos(np.radians(s.lat)))
        for i in range(GRID):
            for j in range(GRID):
                lon = s.lon + (i - GRID // 2) * dlon
                lat = s.lat + (j - GRID // 2) * dlat
                d, _ = known.query(metric([lon], [lat])[0])
                if d >= FAR_M:
                    grid.append(dict(id=f"g{len(grid):03d}", lon=lon, lat=lat))
    print(f"varredura: {len(grid)} janelas longe de pistas conhecidas")
    metas = {}
    with cf.ThreadPoolExecutor(max_workers=8) as pool:
        for m in pool.map(lambda g: fetch_chip(g, "after"), grid):
            metas[m["id"]] = m
    off = (DISPLAY - MODEL_PX) // 2
    rows = []
    for g in grid:
        if metas[g["id"]].get("status") != "ok":
            continue
        chip = np.load(CHIPS / f"{g['id']}_after.npy")
        x = np.clip((chip[:, off:off + MODEL_PX, off:off + MODEL_PX].astype(np.float32) - 1000) / 10000, 0, 1)
        with torch.no_grad():
            g["prob"] = float(torch.sigmoid(model(torch.from_numpy(x)[None])).item())
        rows.append(g)
    df = pd.DataFrame(rows)
    print(f"varredura: {len(df)} janelas avaliadas, {(df.prob >= thr).sum()} acima do limiar")
    cand = df[df.prob >= thr].sort_values("prob", ascending=False).head(N_CAND)
    return pd.DataFrame([dict(id=r.id, lon=r.lon, lat=r.lat, truth="desconhecido", kind="candidata_radar", name="") for r in cand.itertuples()])


# -------------------------------------------------------------------- main
def main() -> None:
    samples = build_samples()
    box = samples.attrs["box"]
    model, cfg = load_model("cpu")
    thr = cfg["threshold"]
    cand = radar_candidates(samples, model, thr)
    samples = pd.concat([samples, cand], ignore_index=True)
    print(f"{len(samples)} amostras: {samples.kind.value_counts().to_dict()}")

    jobs = [(s, p) for s in samples.to_dict("records") for p in PERIODS]
    metas = {}
    with cf.ThreadPoolExecutor(max_workers=8) as pool:
        futs = {pool.submit(fetch_chip, s, p): (s["id"], p) for s, p in jobs}
        done = 0
        for f in cf.as_completed(futs):
            m = f.result()
            metas[(m["id"], m["period"])] = m
            done += 1
            if done % 10 == 0:
                print(f"  chips {done}/{len(jobs)}")
    ok = sum(1 for m in metas.values() if m["status"] == "ok")
    print(f"chips ok: {ok}/{len(jobs)}")

    tiles = []
    off = (DISPLAY - MODEL_PX) // 2
    for s in samples.to_dict("records"):
        ma = metas.get((s["id"], "after"), {})
        if ma.get("status") != "ok":
            continue
        chip = np.load(CHIPS / f"{s['id']}_after.npy")
        x = np.clip((chip[:, off:off + MODEL_PX, off:off + MODEL_PX].astype(np.float32) - 1000) / 10000, 0, 1)
        with torch.no_grad():
            prob = float(torch.sigmoid(model(torch.from_numpy(x)[None])).item())
        to_png(chip, IMG / f"{s['id']}_after.png", "rgb")
        to_png(chip, IMG / f"{s['id']}_after_fc.png", "fc")
        mb = metas.get((s["id"], "before"), {})
        has_before = mb.get("status") == "ok"
        if has_before:
            to_png(np.load(CHIPS / f"{s['id']}_before.npy"), IMG / f"{s['id']}_before.png", "rgb")
        tiles.append(dict(
            id=s["id"], lat=round(s["lat"], 5), lon=round(s["lon"], 5),
            truth=s["truth"], kind=s["kind"], name=s["name"],
            prob=round(prob, 3), model_says="pista" if prob >= thr else "nao",
            date_after=ma["date"], date_before=mb.get("date") if has_before else None,
            scene_after=ma["scene"], cloud_after=round(ma["cloud"] or 0, 1),
        ))
    rng.shuffle(tiles)
    meta = dict(
        generated="2026-12-17", n=len(tiles), threshold=thr, box=box,
        display_m=DISPLAY * 10, model_m=MODEL_PX * 10, periods=PERIODS,
        model="Sec365/sec365-snn-pistas (SNN, ROC-AUC 0.923)",
        sources=["Intercept/NYT via Earth Genome (2021, CC BY 4.0)", "ANAC cadastro de aeródromos", "Copernicus Sentinel-2 L2A via Earth Search"],
    )
    (WEB / "data" / "tiles.json").write_text(json.dumps(dict(meta=meta, tiles=tiles), ensure_ascii=False, indent=1), encoding="utf-8")

    df = pd.DataFrame(tiles)
    df = df[df.truth != "desconhecido"]
    df["pred"] = df.model_says == "pista"
    df["is_pista"] = df.truth == "pista"
    tp = int((df.pred & df.is_pista).sum()); fp = int((df.pred & ~df.is_pista).sum())
    fn = int((~df.pred & df.is_pista).sum()); tn = int((~df.pred & ~df.is_pista).sum())
    print(f"\nmodelo no demo (limiar {thr}): TP={tp} FP={fp} FN={fn} TN={tn}")
    print(df.groupby("kind").prob.describe()[["count", "mean", "min", "max"]])


if __name__ == "__main__":
    main()
