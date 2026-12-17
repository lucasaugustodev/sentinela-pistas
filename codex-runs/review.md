## Revisão de `web/index.html`

Nenhum arquivo alterado. Conferi os IDs referenciados pelo JavaScript e os caminhos das imagens, sem encontrar referências ausentes. Simulei partidas em memória com os 72 recortes reais. A validação visual no navegador ficou limitada pelo ambiente somente leitura.

### P0 — Erros de funcionamento

1. **A sexta estrela é impossível de conquistar** — linhas 468–469.

   ```js
   if (state.i>=state.order.length){ finishAll(); return; }
   if (m>=0 && missionOf(state.i)!==m){ debrief(m); return; }
   ```

   A última missão pula o cálculo de estrelas, bônus e conquistas. Confirmei uma partida perfeita terminando com **5 de 6 estrelas**.

   Substituir por:

   ```js
   if (m>=0 && (state.i>=state.order.length || missionOf(state.i)!==m)){
     debrief(m);
     return;
   }
   ```

   Na linha 518, separar a ação de ver o resultado final da ação de reiniciar, usando uma variável `state.finished` definida em `finishAll()` e limpa em `reset()`.

2. **Recarregar a página permite ganhar XP infinito** — linhas 367, 400 e 462.

   ```js
   state.answered=false;
   ```
   ```js
   checkBadges(); renderPips(); updateStats(); drawMap(); save();
   ```

   O voto é salvo com o índice atual, mas a recarga libera outra resposta. Reproduzi no recorte `n16`, passando de 10 para 22 XP ao repetir o mesmo voto.

   Após restaurar o progresso em `load()`, recuperar a resposta e avançar pelo fluxo existente:

   ```js
   if (cur() && state.votes[cur().id]) {
     state.answered = true;
     show('s-game');
     next();
     return;
   }
   ```

   Aplicar antes das condições da linha 371.

3. **Um progresso incompleto pode impedir a inicialização** — linha 367.

   ```js
   if(s && s.n===d.tiles.length) Object.assign(state,{...});
   ```

   Testei um registro contendo apenas `{"n":72}`. O jogo quebra em `state.badges.includes()`.

   Validar o registro antes de restaurá-lo:

   ```js
   if (s && s.n===order.length &&
       Number.isInteger(s.i) && s.i>=0 && s.i<=order.length &&
       Number.isFinite(s.xp) && s.xp>=0 &&
       Number.isInteger(s.streak) && s.streak>=0 &&
       Array.isArray(s.badges) && Array.isArray(s.stars) &&
       s.votes && typeof s.votes==='object' &&
       Number.isFinite(s.uses?.fc) &&
       Number.isFinite(s.uses?.before)) {
     // manter o Object.assign com os campos permitidos
   }
   ```

   Salvar também uma versão do conjunto de dados para evitar reaproveitar votos de outra coleção com os mesmos 72 registros.

4. **Falha ao carregar o JSON deixa o jogo sem recuperação** — linhas 356 e 562.

   ```js
   const d = await (await fetch('data/tiles.json')).json();
   ```
   ```js
   load();
   ```

   Substituir por:

   ```js
   const res = await fetch('data/tiles.json');
   if (!res.ok) throw new Error(`HTTP ${res.status}`);
   const d = await res.json();
   ```

   ```js
   load().catch(err=>{
     console.error(err);
     show('s-intro');
     $('b-start').textContent='Tentar carregar novamente';
     $('b-start').onclick=()=>location.reload();
     $('b-skip-intro').disabled=true;
     toast('!', 'Falha ao carregar', 'Verifique sua conexão e tente novamente.');
   });
   ```

   Desabilitar os dois botões de entrada enquanto `load()` estiver pendente.

### P1 — Progressão e experiência

5. **A última missão promete 10 controles, mas contém apenas 8** — linhas 409 e 500.

   ```js
   meta: ${GOAL} de 10 controles
   ```
   ```js
   const star = hits>=GOAL;
   ```

   Os dados têm 60 controles, dos quais dois são usados no treino. Sobram cinco missões com dez controles e uma com oito.

   Criar uma função compartilhada pelo cabeçalho e relatório:

   ```js
   function missionGoal(m){
     const [a,b]=missionRange(m);
     const total=state.order.slice(a,b)
       .filter(id=>state.tiles.find(t=>t.id===id).truth!=='desconhecido').length;
     return {total, goal:Math.ceil(total*.8)};
   }
   ```

   Mostrar `7 de 8` na última missão e usar essa meta no cálculo da estrela. Na linha 321, trocar `Acertou os 10 controles de uma missão` por `Acertou todos os controles de uma missão`.

6. **A comparação com o radar usa denominadores diferentes** — linhas 478–479.

   ```js
   const mr=(t.model_says==='pista')===truth; mdlN++; if(mr) mdlC++;
   if(v==='skip') continue;
   ```

   O radar é avaliado nos recortes pulados, enquanto o jogador é avaliado apenas nos respondidos. Isso permite vencer respondendo somente um recorte.

   Mover o teste de pulo para antes da contagem do radar:

   ```js
   if(v==='skip') continue;
   const mr=(t.model_says==='pista')===truth;
   mdlN++;
   if(mr) mdlC++;
   ```

   Na linha 504, tratar `s.you===null` com `Sem respostas suficientes para comparar.`

7. **Candidatas interrompem a sequência mesmo sem existir resposta certa** — linha 446.

   ```js
   state.streak=0;
   ```

   Remover essa linha do bloco `t.truth==='desconhecido'`. As candidatas aparecem sistematicamente no meio da missão e penalizam o jogador independentemente da resposta.

   Na linha 318, ajustar a descrição para `5 acertos seguidos em recortes com gabarito`.

8. **O jogo promete funcionalidades inexistentes na versão estática** — linhas 312–314, 296 e 444.

   ```js
   perk:'desbloqueia fila de candidatas'
   ```
   ```html
   <span>candidatas reais enviadas ao consenso</span>
   ```
   ```js
   'Seu voto se soma ao de outros jogadores; com consenso, vira alerta ou é descartada.'
   ```

   As candidatas já aparecem para Recrutas. Os votos ficam exclusivamente no `localStorage`.

   Substituir os três benefícios de patente por descrições de progressão, como `Alcançou 80 XP`, `Alcançou 220 XP` e `Patente máxima`. Trocar os demais textos por:

   ```html
   <span>candidatas avaliadas nesta partida</span>
   ```

   ```js
   'Candidata real, sem gabarito conhecido. Nesta demonstração, seu voto fica salvo apenas neste navegador.'
   ```

9. **A interface pode registrar um voto quando o gesto é cancelado** — linha 555.

   ```js
   view.addEventListener('pointercancel', end);
   ```

   `end()` confirma o voto quando o deslocamento ultrapassa 110 pixels, inclusive quando o navegador cancela o gesto.

   Substituir por:

   ```js
   view.addEventListener('pointercancel', ()=>{
     dx=0;
     end();
   });
   ```

   Na linha 558, acrescentar também:

   ```js
   $('t-before').addEventListener('pointercancel',beforeUp);
   window.addEventListener('blur',beforeUp);
   ```

   Isso evita deixar a imagem histórica presa após uma interrupção.

### P2 — Polimento visual barato

10. **A escala de 500 metros está visualmente incorreta** — CSS de `.frame .scale i`.

    ```css
    .frame .scale i{display:block;width:52px;height:3px;background:#fff;margin-bottom:3px}
    ```

    O JSON informa `display_m: 1920`. A barra precisa ocupar aproximadamente 26,04% da imagem em qualquer resolução.

    ```css
    .frame .scale{width:26.0417%}
    .frame .scale i{width:100%}
    ```

11. **O carimbo de resposta desaparece com movimento reduzido** — linhas 113–115 e 191.

    ```css
    .verdict.show span{animation:stamp .28s cubic-bezier(.2,1.4,.4,1) forwards}
    ```
    ```css
    @media (prefers-reduced-motion:reduce){*{animation:none!important;transition:none!important}}
    ```

    O elemento começa com `opacity:0` e depende da animação para aparecer. Acrescentar:

    ```css
    @media (prefers-reduced-motion:reduce){
      .verdict.show span{
        opacity:1;
        transform:rotate(-6deg);
      }
    }
    ```

    Aproveitar para trocar `font-size:46px` em `.verdict span` por `font-size:clamp(24px,7vw,46px)` para reduzir cortes em celulares.

12. **A barra de XP pode continuar visível na introdução** — CSS de `.xpbar` e linha 353.

    ```css
    .xpbar{display:flex;align-items:center;gap:12px;flex:1;min-width:240px;max-width:460px}
    ```

    O `display:flex` pode sobrescrever a ocultação padrão do atributo `hidden`, usado pelo JavaScript.

    Acrescentar:

    ```css
    .xpbar[hidden]{display:none}
    ```

    Assim, a introdução mantém o foco nos botões de entrada e a barra aparece nas demais telas.