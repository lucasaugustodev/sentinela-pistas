"""Gera o relevo do modo de voo com o Copernicus DEM GLO-30.

Execute `python pipeline/dem_setores.py` depois de gerar web/data/tiles.json.
Dependências Python: numpy, pyproj e rasterio com suporte a HTTPS.

Arquivo sem cabeçalho: [índice em tiles][linha norte→sul][coluna oeste→leste].
Cada campo tem 64 × 64 elevações de superfície em metros, uint16 little-endian.
Dados modificados do Copernicus DEM © DLR e.V. 2010–2014 e © Airbus Defence
and Space GmbH 2014–2018, fornecidos sob licença da União Europeia e ESA.
"""

from collections import defaultdict
from concurrent.futures import ProcessPoolExecutor
import json
from math import floor
from pathlib import Path

import numpy as np
from pyproj import Transformer
import rasterio
from rasterio.transform import from_origin
from rasterio.warp import Resampling, reproject

WEB = Path(__file__).resolve().parents[1] / "web"
SOURCE = "https://copernicus-dem-30m.s3.amazonaws.com"
CRS = "EPSG:32721"  # WGS 84 / UTM 21S, mesmo fuso dos recortes Sentinel-2
SIZE, PIXEL_M = 64, 30
HALF = SIZE * PIXEL_M / 2


def source_url(tile):
    lat, lon = floor(tile["lat"]), floor(tile["lon"])
    if not (-80 <= lat < 0 and -60 <= lon < -54):
        raise ValueError(f"{tile['id']} fora do fuso UTM 21S")
    name = f"Copernicus_DSM_COG_10_S{-lat:02}_00_W{-lon:03}_00_DEM"
    return f"{SOURCE}/{name}/{name}.tif"


def sample_group(group):
    url, entries = group
    project = Transformer.from_crs("EPSG:4326", CRS, always_xy=True)
    result = []
    # Um COG por grupo. O GDAL lê só os blocos necessários e reutiliza o cache.
    with rasterio.Env(
        GDAL_DISABLE_READDIR_ON_OPEN="EMPTY_DIR",
        CPL_VSIL_CURL_ALLOWED_EXTENSIONS=".tif",
        GDAL_HTTP_MAX_RETRY="3",
        GDAL_HTTP_RETRY_DELAY="2",
        GDAL_HTTP_TIMEOUT="45",
    ), rasterio.open(url) as src:
        for i, tile in entries:
            x, y = project.transform(tile["lon"], tile["lat"])
            grid = np.empty((SIZE, SIZE), dtype=np.float32)
            reproject(
                rasterio.band(src, 1),
                grid,
                dst_crs=CRS,
                dst_transform=from_origin(x - HALF, y + HALF, PIXEL_M, PIXEL_M),
                dst_nodata=np.nan,
                resampling=Resampling.bilinear,
            )
            # Não exportar lacunas como altitude zero ao converter para inteiro.
            if not np.isfinite(grid).all() or grid.min() < 0 or grid.max() > 9000:
                raise ValueError(f"{tile['id']}: cobertura incompleta ou elevação inválida em {url}")
            result.append((i, np.rint(grid).astype("<u2")))
    return result


def main():
    doc = json.loads((WEB / "data" / "tiles.json").read_text(encoding="utf-8"))
    tiles = doc["tiles"]
    if not tiles or len(tiles) != doc["meta"]["n"] or doc["meta"]["display_m"] != 2 * HALF:
        raise ValueError("Quantidade de setores ou tamanho dos recortes inconsistente")
    groups = defaultdict(list)
    for i, tile in enumerate(tiles):
        groups[source_url(tile)].append((i, tile))

    fields = np.empty((len(tiles), SIZE, SIZE), dtype="<u2")
    # Cada processo mantém seu próprio ambiente GDAL durante a reprojeção.
    with ProcessPoolExecutor(max_workers=4) as pool:
        for result in pool.map(sample_group, groups.items()):
            for i, field in result:
                fields[i] = field

    target = WEB / "voo" / "setores-dem.bin"
    target.parent.mkdir(exist_ok=True)
    target.write_bytes(fields.tobytes(order="C"))
    print(f"{target.name}: {len(tiles)} setores, {fields.nbytes} bytes, {fields.min()}–{fields.max()} m")


if __name__ == "__main__":
    main()
