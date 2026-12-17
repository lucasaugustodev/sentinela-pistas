"""Cadastro público de aeródromos da ANAC (públicos e privados).

Os CSVs oficiais usam separador ';', codificação latin-1 e coordenadas ora em
graus decimais, ora em GMS ("05° 52' 08'' S"); o parser abaixo aceita ambos.
"""

from __future__ import annotations

import io
import math
import re

import pandas as pd
import requests

from .. import config

# URLs dos dados abertos da ANAC (atualizar se a ANAC mover os arquivos).
ANAC_URLS = {
    "anac_publicos": (
        "https://sistemas.anac.gov.br/dadosabertos/Aerodromos/"
        "Aer%C3%B3dromos%20P%C3%BAblicos/Lista%20de%20aer%C3%B3dromos%20p%C3%BAblicos/AerodromosPublicos.csv"
    ),
    "anac_privados": (
        "https://sistemas.anac.gov.br/dadosabertos/Aerodromos/"
        "Aer%C3%B3dromos%20Privados/Lista%20de%20aer%C3%B3dromos%20privados/"
        "Aerodromos%20Privados/AerodromosPrivados.csv"
    ),
}

_DMS_RE = re.compile(r"(\d+)\D+(\d+)\D+(\d+(?:[.,]\d+)?)\D*([NSEWO])", re.I)


def parse_coord(val: object) -> float | None:
    """Converte coordenada ANAC (decimal ou GMS) para graus decimais."""
    if val is None:
        return None
    if isinstance(val, (int, float)):
        return None if math.isnan(val) else float(val)
    s = str(val).strip()
    if not s:
        return None
    try:
        return float(s.replace(",", "."))
    except ValueError:
        pass
    m = _DMS_RE.search(s)
    if not m:
        return None
    deg, mnt, sec, hemi = m.groups()
    dec = int(deg) + int(mnt) / 60.0 + float(sec.replace(",", ".")) / 3600.0
    if hemi.upper() in ("S", "W", "O"):  # 'O' = Oeste
        dec = -dec
    return dec


def _read_anac_csv(content: bytes) -> pd.DataFrame:
    """Lê CSV da ANAC tolerando preâmbulo antes do cabeçalho."""
    for enc in ("utf-8-sig", "latin-1"):
        try:
            text = content.decode(enc)
            break
        except UnicodeDecodeError:
            continue
    else:
        raise ValueError("codificação desconhecida")

    lines = text.splitlines()
    header_idx = 0
    for i, line in enumerate(lines[:20]):
        if "LAT" in line.upper() and ";" in line:
            header_idx = i
            break
    return pd.read_csv(
        io.StringIO("\n".join(lines[header_idx:])),
        sep=";",
        dtype=str,
        on_bad_lines="skip",
    )


def _find_col(df: pd.DataFrame, *needles: str) -> str | None:
    for col in df.columns:
        up = str(col).upper()
        if any(n in up for n in needles):
            return col
    return None


def fetch_anac(name: str, url: str) -> pd.DataFrame:
    r = requests.get(url, timeout=120)
    r.raise_for_status()
    raw = _read_anac_csv(r.content)

    lat_col = _find_col(raw, "LAT")
    lon_col = _find_col(raw, "LON")
    if lat_col is None or lon_col is None:
        raise ValueError(f"colunas de coordenada não encontradas: {list(raw.columns)[:12]}")

    df = pd.DataFrame(
        {
            "source": name,
            "source_id": raw[_find_col(raw, "OACI", "CIAD", "CÓDIGO", "CODIGO") or raw.columns[0]],
            "name": raw[_find_col(raw, "NOME") or raw.columns[0]],
            "uf": raw[_find_col(raw, "UF") or raw.columns[0]],
            "lat": raw[lat_col].map(parse_coord),
            "lon": raw[lon_col].map(parse_coord),
        }
    )
    df = df.dropna(subset=["lat", "lon"])
    # descarta coordenadas absurdas (fora do território brasileiro ampliado)
    df = df[(df.lat > -35) & (df.lat < 6) & (df.lon > -75) & (df.lon < -32)]
    return df.reset_index(drop=True)


def main() -> None:
    for name, url in ANAC_URLS.items():
        df = fetch_anac(name, url)
        out = config.LABELS / f"{name}.parquet"
        df.to_parquet(out, index=False)
        print(f"{name}: {len(df)} aeródromos salvos em {out}")


if __name__ == "__main__":
    main()
