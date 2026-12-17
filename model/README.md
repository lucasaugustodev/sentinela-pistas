---
license: apache-2.0
language:
  - pt
  - en
library_name: pytorch
pipeline_tag: image-classification
tags:
  - remote-sensing
  - earth-observation
  - sentinel-2
  - airstrip-detection
  - amazon
  - spiking-neural-network
  - snn
  - snntorch
  - neuromorphic
  - pytorch
  - versalit
metrics:
  - roc_auc
  - f1
---

# Versalit SNN-Pistas &middot; pistas de pouso na Amazônia vistas por uma rede neural de pulsos

<p align="center"><strong>Versalit</strong> &mdash; engenharia de IA e software em produção</p>

Classificador de recortes Sentinel-2 (10 m) que responde se há uma **pista de pouso** no recorte. O modelo é uma **Spiking Neural Network (SNN)** convolucional: neurônios LIF com vazamento e limiar aprendidos, em snnTorch. Foi treinado só com dados públicos da Amazônia Legal, como etapa de triagem de baixo consumo para achar pistas que não constam no cadastro da ANAC.

**Autor:** Delvek de Sousa — Engenheiro de IA & Pesquisador da UFPA

Página do modelo, com explicação completa: [versalit.ia.br/modelos/snn-pistas.html](https://versalit.ia.br/modelos/snn-pistas.html)

> **English summary.** Spiking CNN (snnTorch, learnable LIF leak and threshold, T=4, 1.17M parameters) that classifies 128×128 Sentinel-2 L2A tiles (B02, B03, B04, B08 at 10 m) as containing an airstrip or not, trained on public Amazon data (MapBiomas, NYT/The Intercept via Earth Genome, the ANAC aerodrome registry). Spatially held-out test set (3,504 tiles in 1°×1° blocks never seen in training): **ROC-AUC 0.923**, F1 0.721 at the validation-chosen threshold 0.32. The same-shape CNN (0.948) and a MobileNetV3-Small (0.945) are more accurate; the energy figures are analytical estimates, not measurements. A screening aid, not evidence of illegality. Apache-2.0.

<p align="center"><img src="demo/positivo_aerodromo_publico.png" alt="Recorte Sentinel-2 de um aeródromo público registrado na ANAC, do conjunto de teste; o modelo dá P(pista) = 0,58" width="45%"> <img src="demo/negativo.png" alt="Recorte Sentinel-2 sem pista, do conjunto de teste; o modelo dá P(pista) = 0,03" width="45%"></p>
<p align="center"><sub>Os dois recortes de <code>demo/</code>, do conjunto de teste: aeródromo público registrado na ANAC (P = 0,58) e área sem pista (P = 0,03). Contém dados modificados do Copernicus Sentinel (2024).</sub></p>

| dado | valor |
|------|-------|
| Tarefa | classificação binária de recorte: há pista de pouso ou não |
| Entrada | Sentinel-2 L2A, 128×128 px a 10 m (1,28 km de lado), bandas B02, B03, B04, B08 |
| Parâmetros | 1.173.777 |
| Neurônio | LIF com vazamento (β) e limiar treináveis, gradiente substituto arctan |
| Passos de tempo | T = 4 (o mesmo recorte é apresentado 4 vezes) |
| ROC-AUC (teste espacial) | **0,923** |
| F1 no limiar 0,32 | 0,721 (precisão 0,723, recall 0,719) |
| Energia estimada | 840 µJ por recorte (CMOS 45 nm, analítica) |
| Licença | Apache-2.0 (pesos e código) |

---

## Como funciona

Cada recorte passa quatro vezes pela rede. Na primeira camada a entrada é a reflectância contínua; dali em diante as camadas só trocam pulsos (0 ou 1). A saída é a média dos logits nos quatro passos, e a probabilidade é o sigmoide dessa média.

```
recorte 4x128x128 (B02,B03,B04,B08) ──[reflectância = (DN-1000)/10000, 4 passos]──>
  [Conv 3x3 + BN + LIF] x2 + MaxPool    32 canais
  [Conv 3x3 + BN + LIF] x2 + MaxPool    64 canais
  [Conv 3x3 + BN + LIF] x2 + MaxPool   128 canais
  [Conv 3x3 + BN + LIF] x2 + MaxPool   256 canais
  → média espacial → FC(1) → média dos 4 passos → sigmoide = P(pista)
```

- **Vazamento e limiar aprendidos.** Cada camada LIF aprende o próprio β e o próprio limiar. Contra a primeira versão (LIF fixo, treino em bf16), isso levou o ROC-AUC de teste de 0,875 para 0,914, e o treino em fp32 completou até 0,923. A rede também passou a disparar menos, e a energia estimada caiu de 988 para 840 µJ.
- **Mesma topologia da CNN de referência.** Trocando LIF por ReLU e tirando os passos de tempo, sai a CNN usada como comparação. A diferença de resultado entre as duas vem do neurônio, não da arquitetura.
- **Energia estimada, não medida.** O número vem da contagem de operações por camada, com o custo de Horowitz (ISSCC 2014) para CMOS 45 nm: 4,6 pJ por multiplicação-acumulação e 0,9 pJ por acumulação. Camadas que recebem pulsos só acumulam, na proporção da taxa de disparo.

## Dados

| fonte | uso | licença |
|---|---|---|
| [MapBiomas](https://brasil.mapbiomas.org), mapeamento de pistas de pouso v2.1 | pistas registradas e não registradas (positivos) | CC BY-SA |
| NYT/The Intercept, via [Earth Genome](https://www.earthgenome.org) | pontos de pistas ilegais de 2021 (positivos) | CC BY 4.0 |
| [ANAC](https://www.gov.br/anac), cadastro de aeródromos públicos e privados | positivos e cruzamento de registro | dados abertos |
| Copernicus Sentinel-2 L2A (estação seca de 2024) | imagens | uso livre com atribuição |

Os negativos são pontos aleatórios da Amazônia Legal a mais de 2 km de qualquer pista, mais negativos "vizinhos" a 3–8 km de uma pista. A divisão treino/validação/teste é feita por blocos de 1°×1°: nenhum bloco aparece em dois conjuntos, e o recorte de treino mais próximo de um recorte de teste está a 2,6 km. Este repositório **não redistribui** rótulos nem imagens, só os dois recortes de `demo/`. O código em `src/pistasnn/data/` baixa tudo das fontes originais.

## Métricas

Conjunto de teste com 3.504 recortes (686 com pista) em blocos geográficos nunca vistos no treino. O checkpoint publicado (época 43, melhor validação) e o limiar (0,32, melhor F1 na validação) foram escolhidos **sem olhar o teste**. Rodar este repositório no teste completo, na GPU, reproduz exatamente os números abaixo, com a mesma matriz de confusão. Na CPU as probabilidades mudam na terceira casa decimal.

| modelo | parâmetros | ROC-AUC | PR-AUC | F1 | energia estimada |
|---|---|---|---|---|---|
| **esta SNN (T = 4)** | 1,17 M | **0,923** | 0,796 | 0,721 | 840 µJ |
| CNN de mesma topologia | 1,17 M | 0,948 | 0,869 | 0,791 | 3.907 µJ |
| MobileNetV3-Small | 1,52 M | 0,945 | 0,872 | 0,790 | 89 µJ |
| Random Forest | — | 0,890 | 0,662 | 0,611 | — |

- Intervalo de 95% (bootstrap) do ROC-AUC da SNN: 0,910 a 0,934. A CNN fica à frente por 0,025 (0,016 a 0,034).
- Três sementes de treino dão 0,927 ± 0,008.
- **A MobileNetV3-Small é mais precisa e, nesta mesma contabilidade, gasta menos energia.** A vantagem da SNN aparece só contra a CNN de mesma forma (4,7× menos energia estimada) e depende de hardware que execute pulsos de forma esparsa.

Recall da SNN no teste, por origem do rótulo:

| categoria | recortes | recall |
|---|---|---|
| MapBiomas, sem registro na ANAC | 306 | 0,729 |
| MapBiomas, registrada | 193 | 0,736 |
| ANAC, cadastrada | 154 | 0,708 |
| NYT/The Intercept (2021) | 33 | 0,576 |

A categoria NYT/The Intercept é a mais difícil: são pontos de 2021 que não aparecem no mapeamento de 2024, em boa parte pistas abandonadas ou que voltaram a ter vegetação.

### Varredura de uma região inteira

No teste por recorte, cerca de 20% dos recortes têm pista. No terreno real a proporção é muito menor, e a precisão cai junto. Varrendo uma célula de 0,5°×0,5° do teste na região da BR-163 (Novo Progresso, PA), em 7.569 janelas sobrepostas:

- o modelo encontrou **16 das 31 pistas não registradas conhecidas** na célula (52%);
- das 103 detecções, 26 coincidem com pistas não registradas conhecidas, 8 com registradas e **69 são "novas candidatas"**, na maioria solo exposto de garimpo, estradas e drenagem;
- em área agrícola (MT), 13,9% das janelas dão positivo; em floresta intacta, 0,05%.

## Uso rápido

```bash
git clone https://huggingface.co/delvek/versalit-snn-pistas
cd versalit-snn-pistas
pip install -r requirements.txt

python predict.py demo/positivo_aerodromo_publico.npy demo/negativo.npy
# demo/positivo_aerodromo_publico.npy: P(pista) = 0.58 -> PISTA (limiar 0.32)
# demo/negativo.npy: P(pista) = 0.03 -> sem pista (limiar 0.32)
```

A entrada é um recorte de 4×128×128 em número digital do Sentinel-2 L2A (baseline de processamento 04.00 ou mais nova), nas bandas B02, B03, B04 e B08, em `.npy` ou GeoTIFF de 4 bandas (este pede `rasterio`). Em Python:

```python
from predict import load_model, read_chip
import torch

model, cfg = load_model("cpu")
x = torch.from_numpy(read_chip("demo/negativo.npy"))[None]
with torch.no_grad():
    p = torch.sigmoid(model(x)).item()
print(p >= cfg["threshold"], round(p, 2))   # False 0.03
```

### Pipeline completo: rótulos, recortes, treino, avaliação e varredura

```bash
pip install -e .
python -m pistasnn.data.download_labels     # ANAC, MapBiomas, NYT/Intercept (e OSM, não usado nos rótulos)
python -m pistasnn.data.sampling            # positivos, negativos e divisão espacial
python -m pistasnn.data.s2chips             # recortes Sentinel-2 via STAC (Earth Search, acesso anônimo)
python -m pistasnn.train --model snn --learnable --no-amp --epochs 60 --patience 15 --tag v2 --no-wandb
python -m pistasnn.eval --model snn --tag v2
python -m pistasnn.inference --cell=-57.0,-8.0   # varre uma célula de 0,5° a partir do canto SW
```

Os dados baixados ocupam alguns GB. `pistasnn.inference` usa os pesos de `results/snn-v2/best.pt` quando existe um treino local; sem ele, usa `model.safetensors`. O cruzamento das detecções com os cadastros pede os rótulos baixados no primeiro passo.

---

## Estrutura do repositório

```
model.safetensors        pesos (época 43, melhor validação)
config.json              bandas, normalização, T, limiar e hiperparâmetros do treino
predict.py               inferência em recortes .npy ou GeoTIFF
src/pistasnn/            pipeline: rótulos, recortes, treino, avaliação, energia e varredura
results/snn-v2/          métricas de teste e histórico de treino do checkpoint publicado
demo/                    dois recortes de teste (.npy) e as imagens em cor natural
```

## Limitações e uso responsável

- **Pista fora do cadastro da ANAC não é pista ilegal.** Há pistas privadas antigas, pistas em processo de registro e erros de cadastro. Toda detecção precisa de confirmação humana em imagem de maior resolução antes de qualquer conclusão.
- **Muitos falsos positivos em varredura real.** Solo exposto de garimpo, estradas e áreas agrícolas parecem pista a 10 m. Use como primeira passada barata, seguida de um classificador mais preciso ou de revisão humana.
- A 10 m, pistas estreitas ou curtas ocupam poucos pixels, e nuvem ou sombra derrubam a detecção. Os recortes do treino têm no máximo 20% de pixels inválidos.
- Treinado só na Amazônia Legal, com imagens da estação seca de 2024. Em outras regiões e estações, reavalie antes de usar.
- A energia por inferência é uma estimativa analítica. Não foi medida em chip neuromórfico.

---

## Citação

```bibtex
@misc{versalit2026snnpistas,
  title  = {Versalit SNN-Pistas: detecção de pistas de pouso na Amazônia com Spiking Neural Network em imagens Sentinel-2},
  author = {de Sousa, Delvek},
  year   = {2026},
  url    = {https://huggingface.co/delvek/versalit-snn-pistas}
}
```

Atribuições: contém dados modificados do Copernicus Sentinel (2024). Rótulos derivados do Projeto MapBiomas (mapeamento de pistas de pouso, CC BY-SA), dos dados de pistas ilegais de NYT/The Intercept publicados pela Earth Genome (CC BY 4.0) e do cadastro de aeródromos da ANAC.

## Links

- **Modelos abertos da Versalit:** [versalit.ia.br/modelos](https://versalit.ia.br/modelos/)
- **Mesma série neuromórfica:** [SNN-OCR](https://huggingface.co/delvek/versalit-snn-ocr) · [SNN-Tracker](https://huggingface.co/delvek/versalit-snn-tracker) · [SNN-Forecast](https://huggingface.co/delvek/versalit-snn-forecast) · [Match-Analytics](https://huggingface.co/delvek/versalit-match-analytics)
- **Coleção no Hugging Face:** [Versalit · Modelos abertos](https://huggingface.co/collections/delvek/versalit-modelos-abertos-6b0b97b74d46769c4e036f25)

---

<p align="center">
Feito pela <strong>Versalit</strong> &mdash; engenharia de IA e software em produção.<br>
<strong>Delvek de Sousa</strong> &mdash; Engenheiro de IA &amp; Pesquisador da UFPA<br>
<a href="https://versalit.ia.br">versalit.ia.br</a>
</p>
