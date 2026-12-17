"""Versalit SNN-Pistas — inferência em recortes Sentinel-2 L2A de 128×128 px (10 m).

Entrada: recorte 4×128×128 com as bandas B02, B03, B04 e B08 em número digital (DN) do L2A,
como .npy ou GeoTIFF de 4 bandas (este último precisa de rasterio).

Uso:
    python predict.py demo/positivo_aerodromo_publico.npy demo/negativo.npy
    python predict.py recorte.tif --threshold 0.5
"""
import argparse
import json
import sys
from pathlib import Path

import numpy as np
import torch
from safetensors.torch import load_file

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE / "src"))
from pistasnn.models.snn import SpikingCNN  # noqa: E402


def load_model(device: str = "cpu"):
    cfg = json.loads((HERE / "config.json").read_text(encoding="utf-8"))
    model = SpikingCNN(in_ch=cfg["in_channels"], T=cfg["T"], beta=cfg["beta_init"],
                       learnable=cfg["learnable_beta_threshold"])
    model.load_state_dict(load_file(str(HERE / "model.safetensors")))
    return model.to(device).eval(), cfg


def read_chip(path: str) -> np.ndarray:
    p = Path(path)
    if p.suffix.lower() == ".npy":
        x = np.load(p)
    else:
        import rasterio  # opcional: só para GeoTIFF
        with rasterio.open(p) as src:
            x = src.read()
    if x.shape != (4, 128, 128):
        raise ValueError(f"{p}: esperado 4×128×128 (B02, B03, B04, B08), veio {x.shape}")
    return np.clip((x.astype(np.float32) - 1000.0) / 10000.0, 0.0, 1.0)


def main() -> None:
    ap = argparse.ArgumentParser(description="Detecta pista de pouso em recortes Sentinel-2.")
    ap.add_argument("chips", nargs="+", help="recortes .npy ou .tif (4×128×128, DN do L2A)")
    ap.add_argument("--threshold", type=float, default=None, help="limiar de decisão (padrão: o do config.json)")
    args = ap.parse_args()

    device = "cuda" if torch.cuda.is_available() else "cpu"
    model, cfg = load_model(device)
    thr = cfg["threshold"] if args.threshold is None else args.threshold
    with torch.no_grad():
        for path in args.chips:
            x = torch.from_numpy(read_chip(path))[None].to(device)
            p = torch.sigmoid(model(x)).item()
            print(f"{path}: P(pista) = {p:.2f} -> {'PISTA' if p >= thr else 'sem pista'} (limiar {thr})")


if __name__ == "__main__":
    main()
