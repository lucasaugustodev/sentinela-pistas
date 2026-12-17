# Patrulha de Pistas — o que precisa de dado pra funcionar

Pesquisa feita em 2026-12-17. Objetivo: jogo em que o jogador valida candidatos a pista de pouso clandestina na Amazônia, apontados por um modelo sobre imagem de satélite.

## Resumo

Tudo que o pipeline precisa existe, é gratuito e acessível sem login, com uma exceção (MapBiomas, que exige download manual pela plataforma). Já existe inclusive um modelo treinado e publicado com licença Apache-2.0, com o pipeline inteiro de rótulos e recortes. O demo foi construído em cima dele.

| Peça | Fonte | Acesso | Status |
|---|---|---|---|
| Imagem de satélite | Copernicus Sentinel-2 L2A, 10 m, revisita 5 dias | Earth Search (AWS, STAC, anônimo) | OK, usado no demo |
| Pistas conhecidas (positivos) | Intercept/NYT via Earth Genome, 1.269 pontos de 2021, CC BY 4.0 | GeoJSON no GitHub `earthrise-media/mining-detector` | OK, usado no demo |
| Pistas conhecidas (positivos, mais recentes) | MapBiomas Pistas de Pouso v2.1 (ago/2025), 2.869 pistas, 1.851 sem registro, CC BY-SA | Shapefile só via plataforma (o link direto no GCS devolve 403) | Pendente: baixar manualmente |
| Cadastro de aeródromos (filtro de legalidade) | ANAC, 496 públicos + 3.967 privados | CSV em `sistemas.anac.gov.br/dadosabertos` | OK, usado no demo |
| Modelo de detecção | `Sec365/sec365-snn-pistas` (espelho `delvek/versalit-snn-pistas` com código) | Hugging Face, Apache-2.0 | OK, usado no demo |
| Negativos difíceis (estradas) | Imazon, 3,46 milhões de km de estradas mapeadas por IA | Não há download público direto; pedir ao Imazon | Opcional |
| Dataset SAR (chuva/nuvem) | Sentinel-1, 1.040 pistas, Mendeley DOI 10.17632/x7rn78ymtn.1 | Download público | Opcional, fase 2 |
| Limite da Amazônia Legal | IBGE | Shapefile público | Opcional |

## Detalhe por peça

### Imagem: Sentinel-2

- 10 m por pixel nas bandas B02, B03, B04 (RGB) e B08 (infravermelho próximo). Uma pista tem 500 a 1.500 m de comprimento e 20 a 30 m de largura, então ocupa 2 a 3 pixels de largura e 50 a 150 de comprimento. É visível, mas o infravermelho ajuda muito (solo exposto contra floresta).
- Acesso via Earth Search (`https://earth-search.aws.element84.com/v1`, coleção `sentinel-2-l2a`), sem chave. Os arquivos são COGs, então dá pra ler só a janela de 1,28 km em vez de baixar a cena de 100 km.
- Estação seca (junho a outubro) é a janela com menos nuvem. No demo, 120 de 120 recortes vieram válidos pedindo cenas com menos de 40% de nuvem e descartando recortes com mais de 15% de nuvem pela máscara SCL.
- Custo: zero. Limitação: a Amazônia Legal tem cerca de 5 milhões de km², ou seja, cerca de 3 milhões de janelas de 1,28 km. Varrer tudo com o modelo em CPU leva dias; em GPU, horas. O jogo só precisa das janelas que o modelo marcou.

### Positivos: pistas conhecidas

- **Intercept/NYT (2021)**: 1.269 pistas clandestinas, levantamento feito com modelo da Earthrise e verificação manual das redações. Pontos, não polígonos. Parte das pistas já foi abandonada e revegetou (o modelo tem recall de só 58% nessa categoria por isso).
- **MapBiomas v2.1 (2025)**: 2.869 pistas, polígonos, feitas por interpretação visual de imagem Planet. É a melhor base, mas o download é pela plataforma (`plataforma.brasil.mapbiomas.org`, Camadas adicionais → Infraestrutura → 6.1 Aeroviário). Duas camadas: registradas (1.102) e não registradas (1.851).
- Os dois conjuntos servem de **recortes de controle** no jogo: janelas de resposta conhecida misturadas na fila pra medir a confiabilidade de cada jogador.

### Filtro de legalidade: ANAC

- Dois CSVs (públicos e privados), separador `;`, latin-1, coordenadas ora em decimal ora em graus-minutos-segundos. O parser do modelo trata os dois formatos.
- Toda detecção a menos de 2 km de um aeródromo cadastrado sai da fila. Na célula do demo, 22 aeródromos registrados contra 115 pistas do Intercept.

### Modelo: SNN-Pistas

- Classificador binário por janela de 128×128 px (1,28 km), 1,17 M parâmetros, ROC-AUC 0,923 em teste espacial. Threshold 0,32.
- Treinado com MapBiomas + Intercept + ANAC, imagens de 2024. Roda em CPU: cerca de 20 ms por janela.
- Comportamento real que justifica o jogo: numa varredura de 7.569 janelas perto de Novo Progresso, achou 52% das pistas conhecidas e gerou 69 "novas candidatas", a maioria solo exposto de garimpo, estrada e drenagem. **Esses 69 são exatamente o trabalho do jogador.**
- No demo (60 recortes de controle): 27 acertos, 3 pistas perdidas, 0 alarmes falsos nos negativos aleatórios. Os alarmes falsos aparecem na varredura densa, não em pontos aleatórios, por isso o demo inclui 12 candidatas reais da varredura.

## O que falta pra versão real

1. **Rótulos MapBiomas**: baixar manualmente e juntar aos do Intercept (deduplicar a 750 m).
2. **Varredura contínua**: rodar o modelo sobre a Amazônia Legal a cada passagem do Sentinel-2 (ou mensalmente), guardando probabilidade por janela. Em GPU local (RTX 5060) é viável.
3. **Fila de consenso**: cada candidata vai pra 3 a 5 jogadores. Peso do voto vem da precisão nos recortes de controle. Consenso ponderado acima de 0,7 vira "confirmada".
4. **Série temporal**: pra cada confirmada, buscar a primeira cena em que a pista aparece. É o dado que ninguém tem hoje e que faz um procurador agir.
5. **Saída**: GeoJSON público + alerta pra MapBiomas, ISA, Ibama, imprensa.
6. **Modelo melhor**: o próprio autor mostra que uma MobileNetV3-Small dá ROC-AUC 0,945. Os votos dos jogadores viram dado de retreino.

## Fontes

- Intercept Brasil, "Amazônia tem 362 pistas de pouso clandestinas perto de áreas devastadas pelo garimpo" (2022): https://www.intercept.com.br/2022/08/02/amazonia-pistas-clandestinas-garimpo/
- Earth Genome / earthrise-media, dataset: https://github.com/earthrise-media/mining-detector
- MapBiomas, Pistas de Pouso: https://brasil.mapbiomas.org/iniciativas-e-produtos/cobertura-e-uso-da-terra/infraestrutura/pistas-de-pouso/
- ANAC, dados abertos de aeródromos: https://www.anac.gov.br/dadosabertos/areas-de-atuacao/aerodromos
- Modelo SNN-Pistas: https://huggingface.co/Sec365/sec365-snn-pistas e https://huggingface.co/delvek/versalit-snn-pistas
- Dataset Sentinel-1 de pistas (PMC12859435): https://pmc.ncbi.nlm.nih.gov/articles/PMC12859435/
- Earth Search STAC: https://earth-search.aws.element84.com/v1
- Mongabay, "Amazon Airstrips" (2024): https://news.mongabay.com/specials/2024/12/amazon-airstrips/
- GIJN, "Finding Illegal Airstrips Using Machine Learning": https://gijn.org/stories/investigating-rainforest-destruction-finding-illegal-airstrips-using-machine-learning/
