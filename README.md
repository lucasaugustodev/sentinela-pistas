# Patrulha de Pistas

Jogo de ciência cidadã: o jogador olha recortes Sentinel-2 da Amazônia e diz se há uma pista de pouso. Um modelo de detecção faz a varredura e aponta candidatas; o jogador filtra os alarmes falsos. Pistas confirmadas longe do cadastro da ANAC são suspeitas de clandestinas.

**[Jogar em patrulhadepistas.com](https://patrulhadepistas.com/)**

Nas áreas ainda não mapeadas, todo voto importa. O [painel de consenso](https://patrulhadepistas.com/web/painel.html) reúne as análises e as coordenadas de possíveis pistas para que a equipe possa encaminhá-las aos órgãos responsáveis para verificação.

A abertura apresenta a proposta da patrulha. **Começar missão** mostra como os votos ajudam na revisão e permite experimentar as camadas de uma imagem de treino. **Já sei jogar** leva direto ao avião. Se já houver uma partida salva, escolha **Continuar voo**.

No celular, gire a tela para ter uma visão mais ampla do voo. Também dá para decolar na vertical e girar a tela durante a partida sem perder a rota ou a foto selecionada.

O primeiro voo tem um guia de três passos. O menu **?** permite rever a introdução ou o tutorial. As setas permitem pilotar e **Rota** retoma o piloto automático. Sobrevoe um círculo amarelo no cenário ou no minimapa. O círculo fica verde e libera uma área para revisão. O avião continua voando.

Ao entrar no círculo, toque em **Dar veredito** na parte inferior da tela. O número da área no botão corresponde ao local sobrevoado. O contador mostra quantas áreas aguardam revisão. Você pode voar por vários setores e responder fora de ordem. O atalho no canto superior esquerdo abre outra foto pendente. Sair sem votar mantém a área disponível.

Cada setor usa a imagem Sentinel-2 da própria análise e o relevo relativo do Copernicus DEM no mesmo local. O centro de 1,28 km de lado mantém a escala de 10 m por pixel e a orientação do recorte. A simulação aproxima os setores e usa as margens dos recortes para fazer a transição para os cenários do Tapajós. A vegetação, os reflexos e a altura aparente são efeitos visuais. A identificação, as coordenadas e os votos sempre se referem à imagem original. Depois dos dois treinos, o jogo envia as análises das seis missões à API do painel. Se a conexão falhar, os votos entram na fila de reenvio.

Cada navegador começa a versão de voo do zero. O progresso novo fica em `patrulha-voo-v1` e o guia em `patrulha-guia-voo-v1`. O jogador e a fila de votos pendentes continuam disponíveis. Reiniciar o voo só reposiciona o avião. Para zerar a partida, use o Diário durante uma análise.

Pesquisa de dados em `docs/pesquisa-dados.md`. Proposta de gamificação em `docs/gamificacao.md`.

## Estrutura

```
model/      modelo SNN-Pistas (Hugging Face, Apache-2.0) + pipeline de rótulos e recortes
pipeline/   build_demo.py: escolhe região, baixa recortes, roda o modelo, gera o jogo
voo/        fontes do voo 3D, avião, pintura, terreno e controles
web/        index.html, voo/ com recursos e bundle, analise.* e painel.html
web/data/   catálogo dos recortes originais de web/img/
tests/      testes de integração do voo e da análise com API simulada
docs/       pesquisa e notas de design
```

## Rodar

Com Node.js e Chrome instalados, os arquivos publicados já estão em `web/`. Para alterar o voo, gere o bundle a partir dos fontes e inclua `web/voo/game.js` na mesma publicação.

```powershell
npm ci
npm test
npx http-server web -p 8322
```

`npm test` executa `npm run build`, compara os 72 setores dos dois mapas com as fotos originais e testa as telas de computador e celular. O navegador de teste intercepta as requisições externas para evitar votos reais.

## Regenerar os recortes

```powershell
uv venv .venv
uv pip install --python .venv/Scripts/python.exe rasterio pystac-client numpy pillow geopandas pyproj shapely requests pandas pyarrow tqdm scipy snntorch safetensors huggingface_hub
uv pip install --python .venv/Scripts/python.exe torch --index-url https://download.pytorch.org/whl/cpu

# rótulos (ANAC + Intercept/NYT; MapBiomas exige download manual)
$env:PYTHONPATH="model/src"; .venv/Scripts/python.exe -m pistasnn.data.download_labels

# demo (região com mais pistas do Intercept, ~70 recortes antes/depois)
.venv/Scripts/python.exe pipeline/build_demo.py

# Regerar o relevo e os mapas dos 72 setores com Chrome e FFmpeg instalados
.venv/Scripts/python.exe pipeline/dem_setores.py
node pipeline/setores.cjs
npm test

```

## Créditos

- Imagens: Copernicus Sentinel-2 L2A via Earth Search (Element 84 / AWS).
- Pistas conhecidas: Intercept Brasil / NYT via Earth Genome (CC BY 4.0).
- Cadastro de aeródromos: ANAC (dados abertos).
- Modelo: Sec365/sec365-snn-pistas (Apache-2.0).
- Relevo simulado com Copernicus DEM GLO-30 © DLR e.V. 2010–2014 e © Airbus Defence and Space GmbH 2014–2018, fornecido sob licença da União Europeia e ESA.
- Motor 3D [Three.js](web/voo/THREE-LICENSE.txt).
- Dados da abertura publicados pelo [MapBiomas](https://brasil.mapbiomas.org/wp-content/uploads/sites/4/2025/11/MapBiomas_cop30_06.11_v2.pdf#page=39). Tipos Bricolage Grotesque, IBM Plex Sans e IBM Plex Mono distribuídos sob a [SIL Open Font License](web/art/fontes/).
