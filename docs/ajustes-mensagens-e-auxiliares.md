# Mensagens e auxiliares — 20/10/2026

## Evidência visual e causa

As cinco imagens fornecidas correspondem a public/equipes.html, Operacional → Escalar equipe (formulario-formacao).

| Captura | Card | Elemento |
| --- | --- | --- |
| 15.57.46 | 1 — Obra 1 e período | rastreamento-previsto, após a grade de execução/transportadora/material |
| 15.58.27 | 2 — Equipe / pessoas | checkbox equipe-terceirizada imediatamente seguido dos campos Líder e Pesquisar integrante |
| 15.58.53 | 4 — Veículos | instrução de seleção após veiculo-terceirizado |
| 16.07.18 | 2 — Equipe / pessoas | aviso-equipe-terceirizada, quando marcado |
| 16.07.55 | 4 — Veículos | aviso-veiculo-terceirizado, quando marcado |

A classe subtitulo tinha margem superior de -6px. Nos auxiliares após controles, essa margem puxava o texto para a área do campo. A correção se limita a #formulario-formacao .subtitulo: margem positiva de 8px, entrelinha 1.5 e quebra de palavras longas, sem altura fixa. No estado desmarcado da segunda imagem não há texto auxiliar visível: o aviso é oculto; o teste cobre a transição para marcado. As imagens não comprovam cortes em rh.html; essa página não recebeu mudanças por suposição.

## Contrato das mensagens

- Ponto: montarMensagemAgrupada usa o agrupamento já existente de pendências filtradas. Nome completo em caixa alta, datas em DD/MM/AAAA ordenadas e únicas, sem menções nem detalhes técnicos; pessoas separadas por linha em branco. Competência explícita MM/AAAA, lista vazia retorna string vazia e não copia aviso enganoso. Cópia individual e agrupada chamam esse gerador. Não altera cálculo nem notificações/remessas de envio.
- Escalações: textoEscalacaoComunicacao é compartilhado por prévia, cópia individual e geral. A mensagem de campo começa com Opa e primeiros nomes de próprios e diaristas, sem repetir o líder. Exibe período, blocos de obra/serviço — cliente — localização e observações específicas e gerais, sem rótulos administrativos, veículo, número ou mapa automático. Períodos diferentes ficam dentro de cada obra; data única inclui ano e intervalos entre anos incluem os dois anos. Preserva quebras de linha e URLs das observações literalmente. Campos em caixa alta ganham leitura normal apenas na mensagem; cadastros e cards completos são preservados.

## Arquivos

- public/equipes.html: espaçamento localizado e mensagem de escalações.
- public/pendencias.html: mensagem de ponto e proteção de lista vazia.
- tests/comunicacao.test.mjs: contrato de escalações próprias, terceirizadas e mistas.
- tests/mensagem-pendencias.test.mjs: nomes, competência, ordenação, deduplicação e lista vazia.
- tests/browser/operacional.spec.mjs: desktop/celular, estados das imagens, texto longo e zoom 150%; prévias de mensagens.

## Validação e roteiro manual

Executar npm.cmd ci, npm.cmd run build, npm.cmd test, npm.cmd run test:browser, npm.cmd audit e git diff --check. O Playwright inicia apenas tests/helpers/operacional-preview.mjs em 127.0.0.1:3207, com SQLite temporário e integrações bloqueadas; não inicia o servidor de produção.

1. Em Escalar equipe, conferir o aviso de rastreamento abaixo dos campos do card 1.
2. No card 2, marcar/desmarcar Equipe terceirizada e verificar aviso e rótulos de líder/integrantes.
3. No card 4, marcar/desmarcar Veículo terceirizado e conferir aviso e instruções de seleção.
4. Repetir em 1440px, 390px e zoom 150%, incluindo texto auxiliar longo. Capturas do teste ficam em test-results.
5. Em Comunicação, conferir próprias, terceirizadas, mistas com observação e múltiplas obras; comparar prévia, cópia individual e geral e conferir URLs com letras maiúsculas/minúsculas.
6. Em Pendências de ponto, selecionar competência anterior, consultar, copiar filtros e copiar uma pessoa; conferir nomes e datas, ausência de @ e detalhes de batidas. Sem pendências, o botão geral fica desabilitado.

A inspeção visual por capturas complementa os testes de geometria. Envio real de WhatsApp e integrações externas não fazem parte desta validação.

## Resultado da primeira entrega (1269da2)

218 testes de unidade/integração aprovados; 22 testes de navegador aprovados nos dois viewports. Após o último ajuste de cópia individual, os 23 testes de mensagens foram repetidos e aprovados. Build e diff --check aprovados; audit: zero vulnerabilidades. Capturas de desktop/celular e das mensagens própria, terceirizada, mista e com múltiplas obras foram inspecionadas. A mensagem de ponto foi verificada pela execução do gerador no navegador com dados sintéticos; a conferência interativa com dados da empresa fica no roteiro acima.

## Correção do CI e nova mensagem operacional

O teste de prévia injetava estado em page.evaluate após abrir a aba. A resposta assíncrona de carregarComunicacaoOperacional podia chegar depois e substituir esse estado. O teste agora registra page.route antes de page.goto para as consultas de período e detalhe da escalação #75. Cada cenário navega em um documento novo, recebe apenas o fixture controlado pela API e verifica a mensagem exata, os botões de cópia e a recarga da aba. As rotas são locais à página do teste; os outros testes conservam o banco sintético e as rotas reais. Não há sleep, retry extra, alteração de timeout nem mudança do carregamento de produção.

Mantidos os quatro cenários: própria, terceirizada, mista e múltiplas obras, nos dois viewports. Os testes de unidade cobrem o exemplo completo do pedido, líder duplicado, saudação sem nomes, períodos iguais/diferentes, data única, virada de ano, observações com múltiplas linhas, URLs e ausência de mapa e campos administrativos. Entregas, montagens e equipes extras usam o mesmo gerador; os cards conservam os dados administrativos.

Validação desta revisão: npm ci e build aprovados; npm test: 220/220; três execuções consecutivas de npm run test:browser: 22/22 cada (45,8s, 40,1s e 42,8s). npm audit: zero vulnerabilidades. git diff --check aprovado. Prévia com múltiplas obras inspecionada por captura. Nenhum servidor ou banco da empresa foi usado.
