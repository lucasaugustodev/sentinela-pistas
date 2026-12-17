# Patrulha de Pistas — campanha do Tapajós

## Briefing em três telas

**1 · Chamado do Tapajós**  
“Recruta, abra o mapa. Em 2021, Intercept e The New York Times identificaram 1.269 pistas clandestinas na Amazônia. Hoje, sua patrulha começa perto de Novo Progresso.”  
**[Ver varredura]**

**2 · O radar precisa de você**  
“O radar varreu 7.569 janelas e detectou só 52% das pistas conhecidas. Também marcou 69 novas candidatas. Estradas, drenagens e áreas de garimpo podem enganá-lo.”  
**[Receber missão]**

**3 · Sua ordem de missão**  
“Inspecione 12 imagens do Sentinel-2. Procure uma faixa reta dentro do quadrado tracejado. A 10 metros por pixel, uma pista pode ter só 2 ou 3 pixels de largura. Na dúvida, marque ‘Não sei’.”  
**[Iniciar treino]**

## Treino guiado em dois recortes

Preparar dois exemplos com gabarito revisado, fora dos 72 da campanha. O treino pode ser repetido, sem XP nem votos científicos.

1. **Encontre as pontas.** Em uma pista conhecida, pedir “Ative Falsa cor e toque nas duas extremidades da faixa clara”. A cada toque fora do alvo, destacar a ponta que falta. Após a classificação, traçar o eixo e revelar “É pista. Veja como a largura se mantém entre as duas pontas”.
2. **Siga a estrada.** Escolher uma estrada com uma curva visível em 2023. Pedir “Segure Ver 2023. Siga a faixa até sair do quadrado. Solte e vote”. Revelar o trajeto nas duas datas. “Não é pista. A reta continua numa curva e se divide em ramais.” Em caso de erro ou dúvida, permitir rever a comparação antes de avançar.

## Seis missões de 12 recortes

Cada missão mistura dez controles com gabarito e duas candidatas inéditas, em ordem sorteada. Esconder o tipo e a previsão do radar até a resposta. Salvar o progresso a cada decisão.

**Objetivo** — Revisar os 12 recortes e acertar pelo menos oito controles. Completar a rodada abre a próxima missão. Atingir a meta rende **30 XP extras** e uma estrela no mapa. Sem cronômetro.

## XP e patentes

Cada controle correto vale **10 XP**, com **5 XP extras** se o radar errou. Nas candidatas, as três respostas valem **3 XP** pela análise. “Não sei” registra abstenção em qualquer recorte e vale zero nos controles. Só a primeira passagem rende XP e conquistas. Repetições servem para treinar.

| Patente | XP acumulado | Desbloqueio |
|---|---:|---|
| Recruta | 0 | Treino, primeira missão e todas as ferramentas de inspeção |
| Observador | 100 | Galeria dos controles já vistos, com gabarito |
| Analista | 300 | Revanche contra o radar nos controles que um dos dois errou |
| Sentinela | 600 | Emblema dourado e cartão da campanha com mapa e desempenho |

## Seis conquistas

| Insígnia | Condição |
|---|---|
| Dupla exposição | Usar Falsa cor e Ver 2023 no mesmo recorte da campanha antes de responder. |
| Olho treinado | Acertar cinco controles consecutivos. Candidatas pausam a sequência, erro ou abstenção em controle a zeram. |
| Ponto cego | Identificar uma pista com gabarito que o radar deixou passar. |
| Precisão total | Acertar os dez controles de uma missão. |
| Três estrelas | Atingir a meta em três missões distintas. |
| Tapajós completo | Concluir as seis missões. |

## Relatório de impacto

Ao concluir, iluminar os 12 pontos da missão. Comparar jogador e radar nos mesmos controles respondidos e listar abstenções à parte. Tocar em um ponto reabre a imagem com a decisão registrada.

**Exemplo na demo** — “Você acertou 9 de 10 controles. O radar acertou 8. Você reconheceu uma pista conhecida que ele deixou passar. Nas duas candidatas, você deu um voto e marcou uma dúvida. Essas respostas ficaram neste navegador.”

**Com a fila coletiva ativa**, mostrar a mudança real após o envio. “Seu voto foi o terceiro em g056. O caso atingiu consenso visual e segue para consulta à ANAC.” Usar essa mensagem apenas se mais de 70% do peso dos votos indicar pista, com 3 a 5 votantes e pesos pela precisão nos controles. Enquanto faltar consenso, exibir “Em revisão”. A imagem sozinha não comprova clandestinidade.

## Três microinterações

1. **Mira no mapa** — Ao abrir um recorte, um anel no canvas encolhe sobre o ponto em 300 ms.
2. **Troca de época** — Ao segurar Ver 2023, a data desliza 6 px e ganha uma borda. Ao soltar, volta à posição original.
3. **Diário de bordo** — A cada resposta, preencher um dos 12 segmentos em HTML e CSS. No último, revelar a estrela se a meta foi atingida.

Com movimento reduzido, aplicar os estados finais imediatamente.
