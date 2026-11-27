# Ambiente demonstrativo local

Na raiz do projeto, com as dependências instaladas, execute o comando abaixo.

```powershell
npm.cmd run dev:demo
```

O comando compila e inicia o LJ Core em **http://localhost:3000/equipes.html**, acessível somente na máquina local. O terminal e as telas com navegação LJ Core identificam **DEMONSTRAÇÃO — dados fictícios**. O servidor normal mantém a porta existente; o demo também usa 3000. Se a porta estiver ocupada, o comando falha sem tentar encerrar outro servidor nem escolher outra porta.

O SQLite fica exclusivamente em `.demo/controle-ponto-demo.db`, ignorado pelo Git junto dos arquivos auxiliares. Não é uma cópia: tabelas e dados são criados do zero pela aplicação. O comando não abre, cria, altera nem copia `data/controle-ponto.db`; funciona mesmo sem existir a pasta `data`.

Para parar, use **Ctrl+C**. Iniciar novamente preserva as alterações manuais e não duplica a semente. Os cenários usam a semana da primeira criação, de segunda a sexta, no calendário de São Paulo. O período aparece no terminal e no aviso das telas; se necessário, use essas datas nos filtros. Para gerar cenários na semana atual, recrie o demo.

## Recriar do zero

Bancos demonstrativos de versões anteriores precisam ser recriados para usar a base fictícia da versão de portfólio.

Pare o demo antes e execute o comando abaixo.

```powershell
npm.cmd run demo:recriar
```

Digite exatamente **RECRIAR DEMO** quando solicitado. Qualquer outra resposta cancela e preserva o banco. A confirmação remove somente o SQLite fictício e seus arquivos `-wal`/`-shm`, recria os cenários e inicia novamente em localhost:3000. Isso descarta apenas as alterações manuais feitas no demo.

O launcher impede duas instâncias demonstrativas simultâneas. Se houve encerramento abrupto, ele verifica o PID registrado antes de recuperar um lock obsoleto. Um arquivo SQLite sem identificação demonstrativa, links simbólicos e hardlinks são recusados, inclusive na recriação. Se a primeira carga foi interrompida, o comando não tenta duplicá-la: orienta a recriar com a confirmação explícita.

## Dados fictícios disponíveis

Todos os nomes usam `DEMO`, clientes e localidades são imaginários, e as placas são `DEM0A01`, `DEM0A02` e `DEM0A03`. Não há telefones reais, unidades remotas, credenciais ou mapas de clientes. Observações e históricos se referem exclusivamente aos cenários sintéticos.

| Cenário | Onde conferir |
| --- | --- |
| 7 funcionários ativos, incluindo recontratado com dois vínculos; 1 desligado | RH e histórico contratual |
| 2 terceiros/diaristas e 3 veículos próprios | Cadastros e seletores do Operacional |
| Própria em andamento com duas obras | Escalações cadastradas; Comunicação |
| Equipe e veículo terceirizados | Card “Terceirizada e veículo terceirizado”; veículo externo sem vínculo com frota própria |
| Escalação mista com próprios, recontratado e diarista | Card “Mista — próprios e diarista” |
| Encerrada com duas obras completas | Card “Todas concluídas”; sem pendências |
| Encerrada com uma completa e uma parcial, apta a retificação | Card “Retificar resultado — concluída e parcial” |
| Encerrada com obra não executada | Card “Não executada — reescalar” |
| 3 pendências individuais iniciais | Planejamento → Obras não concluídas: parcial de montagem, não executada e entrega parcial |
| Entrega pendente, parcial e concluída com montagem pendente | Planejamento / Obras da semana e relatório operacional |
| Montagem em andamento com equipe extra na mesma obra | Cards “Montagem principal” e “Equipe extra — recursos distintos”; líder, integrantes e veículo do reforço distintos dos da principal |
| Jornada manual fictícia conferida | Rastreador → escalação própria com múltiplas obras → segunda-feira do período demonstrativo |

São 10 escalações iniciais, além das obras planejadas. Os exemplos reutilizam alguns recursos entre cenários para facilitar comparação, com conflitos confirmados explicitamente e registrados no histórico fictício. A equipe extra possui recursos próprios diferentes da principal.

## Roteiro visual e manual

1. Em Operacional, consulte o período exibido no aviso e confira os cards próprios, terceirizados, mistos e com múltiplas obras.
2. Na escalação “Retificar resultado”, altere a parcial para concluída, justifique e confirme. Confira a saída daquela pendência e o histórico. Reabra a retificação para testar o caminho inverso.
3. Na escalação própria aberta, teste **Concluir escalação**, cancele o modal e confira que nada mudou. Depois registre resultados diferentes para as duas obras e confirme o resumo.
4. Expanda Obras não concluídas, confira origem/cliente/motivo e teste uma nova reescalação. Cancelar ou excluir a tentativa não conclui artificialmente a origem.
5. Confira entrega parcial, entrega concluída com montagem pendente e equipe extra no Planejamento e nos relatórios. Em Comunicação, visualize e copie o texto fictício sem enviar mensagens para ninguém.
6. No Rastreador, selecione a escalação própria com múltiplas obras e a segunda-feira indicada. A jornada manual já está salva: confira/edite os horários e observações locais. Não é necessário importar eventos nem sincronizar.

## Isolamento e integrações

- O launcher define `LJCORE_MODO=DEMO` **antes** de importar qualquer módulo de banco. O caminho demo é fixo; não há parâmetro para apontá-lo ao banco empresarial.
- O `.env` não é carregado. Variáveis herdadas de Khronos, Secullum e destino externo de backup são removidas do processo demo.
- Agendadores de Khronos, Secullum, notificações e backup automático não são iniciados. Os endpoints dessas funções respondem HTTP 403. A configuração pela interface também fica bloqueada.
- Chamadas HTTP externas por `fetch` no processo são bloqueadas. O navegador recebe política de conexões restrita à própria origem. Nenhum exemplo requer acesso aos serviços externos.
- Uma eventual proteção de migração de um banco demo antigo salva snapshot somente dentro de `.demo/backups`; nunca copia para destino externo.
- O servidor normal continua usando sua configuração habitual quando iniciado pelos comandos normais. O modo demo é uma opção explícita, não o padrão.

## Testes e arquivos

`npm.cmd test` e `npm.cmd run test:browser` continuam usando seus próprios bancos temporários. Eles não dependem de `.demo`, não reaproveitam sua semente e não exigem que o demo esteja aberto. Os testes novos também criam seu demo em diretórios temporários, validam idempotência, confirmação, identidade, bloqueios de rede/agendadores e preservação de uma sentinela fictícia no caminho do banco padrão. O teste HTTP verifica que a aplicação solicita porta 3000 e endereço local, interceptando somente o listener do teste para usar porta efêmera.

Implementação: `scripts/demo.mjs` (início/recriação/lock), `src/ambiente.ts` (isolamento), `src/demo/semente.ts` (cenários), seleção do caminho em `src/database/database.ts`, proteções de início/HTTP em `src/server.ts`, snapshots em `src/services/snapshot-sqlite.service.ts` e aviso em `public/assets/lj-core.js`. Os comandos ficam no `package.json`; `.demo/` está no `.gitignore`.
