# Patrulha de Pistas

Jogo de ciência cidadã: o jogador olha recortes Sentinel-2 da Amazônia e diz se há uma pista de pouso. Um modelo de detecção faz a varredura e aponta candidatas; o jogador filtra os alarmes falsos. Pistas confirmadas longe do cadastro da ANAC são suspeitas de clandestinas.

**Jogar:** https://lucasaugustodev.github.io/sentinela-pistas/ (GitHub Pages, estático, progresso salvo no navegador via localStorage).

Pesquisa de dados em `docs/pesquisa-dados.md`. Proposta de gamificação em `docs/gamificacao.md`.

## Estrutura

```
model/      modelo SNN-Pistas (Hugging Face, Apache-2.0) + pipeline de rótulos e recortes
pipeline/   build_demo.py: escolhe região, baixa recortes, roda o modelo, gera o jogo
web/        index.html + data/tiles.json + img/*.jpg (o jogo, estático)
docs/       pesquisa e notas de design
```

## Rodar

```powershell
uv venv .venv
uv pip install --python .venv/Scripts/python.exe rasterio pystac-client numpy pillow geopandas pyproj shapely requests pandas pyarrow tqdm scipy snntorch safetensors huggingface_hub
uv pip install --python .venv/Scripts/python.exe torch --index-url https://download.pytorch.org/whl/cpu

# rótulos (ANAC + Intercept/NYT; MapBiomas exige download manual)
$env:PYTHONPATH="model/src"; .venv/Scripts/python.exe -m pistasnn.data.download_labels

# demo (região com mais pistas do Intercept, ~70 recortes antes/depois)
.venv/Scripts/python.exe pipeline/build_demo.py

# jogar
npx http-server web -p 8322
```

## Créditos

- Imagens: Copernicus Sentinel-2 L2A via Earth Search (Element 84 / AWS).
- Pistas conhecidas: Intercept Brasil / NYT via Earth Genome (CC BY 4.0).
- Cadastro de aeródromos: ANAC (dados abertos).
- Modelo: Sec365/sec365-snn-pistas (Apache-2.0).
