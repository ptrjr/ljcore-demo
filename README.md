# LJ Core

**Desenvolvimento encerrado. Versão preservada para portfólio, demonstração e estudo, sem manutenção ativa.**

O LJ Core surgiu da necessidade de organizar, em uma mesma aplicação, a escala de equipes de campo, o andamento de obras e a conferência das jornadas. O sistema relaciona equipes, veículos, obras, registros de ponto e rastreamento para dar contexto à revisão de pendências e aos fechamentos.

## Funcionalidades

- Planejamento de obras, entregas e montagens, com escalações próprias, terceirizadas ou mistas, reforço de equipe e registro de conflitos de recursos.
- Conclusão e retificação de escalações, acompanhamento de obras pendentes e reescalação.
- Cadastros de funcionários, vínculos contratuais, terceiros e veículos.
- Conferência de ponto e jornada, ajustes manuais de rastreamento, banco de horas e fechamento por competência.
- Relatórios operacionais, mensais e de faltas, exportação em Excel e geração de mensagens para conferência.

## Arquitetura

O servidor monolítico em TypeScript usa Node.js e Express para expor a API HTTP e servir páginas HTML, CSS e JavaScript. Os repositórios persistem os dados em SQLite por meio de `node:sqlite`. Os serviços concentram as regras de negócio, relatórios, leitura e exportação de planilhas e integrações com Secullum e Khronos.

## Executar a demonstração

Use **Node.js 24.x** com o npm incluído. Essa é a série usada na integração contínua, fornece `node:sqlite` e atende aos requisitos das dependências. Na raiz do projeto, execute:

```sh
npm ci
npm run dev:demo
```

No PowerShell, use `npm.cmd` se a política local bloquear o script `npm.ps1`.

Abra [Operacional no navegador](http://localhost:3000/equipes.html) e selecione o período indicado no aviso **Demonstração — dados fictícios**. O servidor escuta somente em loopback na porta 3000. Encerre com **Ctrl+C**.

A demonstração cria seu próprio SQLite em `.demo/` e dispensa `.env`, contas externas e banco empresarial. Integrações, agendadores, envios externos e cópias de segurança automáticas ficam desativados. Os cadastros e cenários iniciais são fictícios.

Para recriar os cenários, pare o servidor, execute `npm run demo:recriar` e confirme com `RECRIAR DEMO`. A confirmação descarta as alterações feitas no banco demonstrativo. Bancos demo de versões anteriores exigem essa recriação. Veja os cenários e o roteiro de exploração na [documentação da demo](docs/ambiente-demo.md).

## Testes

```sh
npm test
npx playwright install chromium
npm run test:browser
```

`npm test` compila o TypeScript e executa a suíte de backend com o runner nativo do Node.js. A suíte Playwright exercita os fluxos no Chromium em resoluções de desktop e celular. As suítes usam bancos descartáveis.

## Limitações e autoria

A versão de portfólio destina-se à execução local com dados fictícios. Os cenários cobrem exemplos de operação e a conferência manual de jornada. As integrações com serviços reais exigem configuração e validação próprias. A documentação técnica em `docs/` inclui registros de etapas anteriores do desenvolvimento.

**Autoria:** Mauricio Petri Junior. O desenvolvimento contou com assistência de IA na elaboração e revisão de código e documentação.
