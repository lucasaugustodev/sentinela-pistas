p='web/index.html'; s=open(p,encoding='utf-8').read()
def rep(a,b):
    global s
    assert a in s, 'NOT FOUND: '+a[:70]
    s=s.replace(a,b,1)

# ---- DOM: tira target-prompt, coach, toolbar e reveal de dentro da .view e põe como irmãos do .deck
tp = '<div class="target-prompt" id="target-prompt"><b>Mira:</b> toque onde está a pista · <kbd>↵</kbd> pula</div>\n'
rep('            '+tp, '')
coach = '<div class="coach" id="coach"></div>\n'
rep('            '+coach, '')
i = s.index('            <div class="toolbar">'); j = s.index('            <div class="reveal" id="reveal">')
toolbar = s[i:j]; s = s[:i] + s[j:]
j = s.index('            <div class="reveal" id="reveal">')
endm = '<button class="next" id="b-next">Próximo ↵</button></div>\n            </div>\n'
k = s.index(endm, j) + len(endm)
reveal = s[j:k]; s = s[:j] + s[k:]
# agora fecha view/card/deck/stage e insere os blocos antes do fechamento do stage
rep('          </div>\n        </div>\n      </div>\n    </div>\n    <div class="actions">',
    '          </div>\n        </div>\n      </div>\n      ' + tp + '      ' + coach + toolbar.replace('            ','      ',1) + reveal.replace('            ','      ',1) + '    </div>\n    <div class="actions">')
rep('<div class="stage">', '<div class="stage" id="stage">')

# ---- CSS
rep('.view.revealed .toolbar,.view.revealed .zoomtip{display:none}', '.stage.revealed .toolbar,.stage.revealed .zoomtip{display:none}')
rep('.reveal{position:absolute;left:0;right:0;bottom:0;', '.reveal{position:absolute;left:0;right:0;bottom:0;border-radius:0 0 18px 18px;')
rep('  .scale{bottom:58px;left:8px}', '  .scale{bottom:12px;left:8px}\n  .ov.tl{display:none}\n  .toolbar{position:static;margin-top:8px;gap:6px}\n  .toolbar button{background:var(--surface);border-color:var(--line2);backdrop-filter:none}\n  .coach{position:static;margin-top:8px;box-shadow:none}\n  .target-prompt{position:static;transform:none;margin-top:8px;white-space:normal;text-align:center;border-radius:12px}\n  .reveal{position:static;transform:none;display:none;margin-top:8px;background:var(--surface);border:1px solid var(--line);border-radius:14px;padding:12px}\n  .reveal.show{display:grid}')

# ---- JS
rep("$('view').classList.add('revealed');", "$('stage').classList.add('revealed');")
rep("$('view').classList.remove('revealed');", "$('stage').classList.remove('revealed');")
open(p,'w',encoding='utf-8').write(s); print('mobile2 patched')
