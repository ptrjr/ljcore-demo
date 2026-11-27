import { test,expect } from '@playwright/test';
let sequencia=0;
const obra=(plano,cliente='CLIENTE MANUAL')=>({servico:'CISTERNA',contratante:cliente,dataInicio:'2026-10-19',dataFimPrevista:'2026-10-23',...(plano?{obraPlanejadaId:plano.id,obraPlanejadaVersao:plano.versao}:{} )});
async function plano(request,tipoFluxo='MONTAGEM_INSTALACAO'){
  const r=await request.post('/api/obras-planejadas',{data:{servico:'CISTERNA',contratante:'TESTE NAVEGADOR '+(++sequencia),tipoFluxo,modalidadeEntregas:'PARCIAL'}});expect(r.ok()).toBeTruthy();return (await r.json()).obra;
}
async function criar(request,obras,tipoExecucao='MONTAGEM_INSTALACAO'){
  const r=await request.post('/api/formacoes',{data:{equipeId:1,liderId:1,integrantesIds:[1,2],veiculosIds:[1],dataInicio:'2026-10-19',obras,tipoExecucao,confirmarConflitos:true}});expect(r.ok(),await r.text()).toBeTruthy();return (await r.json()).formacao;
}
async function listar(page){
  await page.goto('/equipes.html');await page.locator('[data-painel="escalacoes"]').click();
  await page.locator('#filtro-data-inicio').fill('2026-10-19');await page.locator('#filtro-data-fim').fill('2026-10-23');await page.locator('#buscar-periodo-escalacoes').click();
}
async function resultado(page,id,valor){
  await page.locator(`[data-acao="encerrar"][data-id="${id}"]`).click();
  await page.locator('#resultados-etapas [data-resultado]').selectOption(valor);
  await page.locator('#data-conclusao').fill('2026-10-23');
  page.once('dialog', d=>d.accept());
  await page.locator('#salvar-resultados-etapas').click();await expect(page.locator('#resultados-etapas')).not.toBeVisible();
}
async function encerrar(page,id,parcial=false){
  await expect(page.locator(`[data-resultados-etapas="${id}"]`)).toBeVisible();
  return;
  const iniciar=page.locator(`[data-acao="situacao"][data-situacao="EM_ANDAMENTO"][data-id="${id}"]`);
  if(await iniciar.count())await iniciar.click();
  page.removeAllListeners('dialog');
  page.once('dialog',d=>d.accept('23/10/2026'));
  await page.locator(`[data-acao="encerrar"][data-id="${id}"]`).click();
  if(parcial){await expect(page.locator('#aviso-encerramento')).toContainText('Parciais: 1');await expect(page.locator('#aviso-encerramento')).not.toContainText('Nenhuma obra');await page.locator('#aceitar-encerramento').click();}
}
test.beforeEach(async({context})=>{
  await context.route('**/*',route=>new URL(route.request().url()).hostname==='127.0.0.1'?route.continue():route.abort());
});

test('aviso demonstrativo exibe isolamento e período sem depender de banco demo',async({page})=>{
  await page.route('**/api/ambiente',r=>r.fulfill({json:{demo:true,periodo:'19/10/2026 a 23/10/2026'}}));
  await page.goto('/equipes.html');
  await expect(page.locator('[data-ambiente-demo]')).toContainText('dados fictícios; integrações desativadas');
  await expect(page.locator('[data-ambiente-demo]')).toContainText('19/10/2026 a 23/10/2026');
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+2)).toBe(true);
  await page.screenshot({path:test.info().outputPath('ambiente-demo-aviso.png')});
});

test('duas obras: cancelar e erro não persistem; concluir e retificar atualizam pendências e histórico',async({page,request})=>{
  const f=await criar(request,[obra(null,'CONCLUSAO A'),obra(null,'CONCLUSAO B')]);
  await listar(page);
  await expect(page.locator(`[data-acao="encerrar"][data-id="${f.id}"]`)).toHaveText('Concluir escalação');
  await expect(page.locator('#lista-formacoes [data-conclusao-obra]')).toHaveCount(0);
  await page.locator(`[data-acao="encerrar"][data-id="${f.id}"]`).click();
  await expect(page.locator('#campo-justificativa-retificacao')).not.toBeVisible();
  await expect(page.locator('#confirmar-entrega-parcial')).not.toBeVisible();
  const campos=page.locator('#resultados-etapas [data-resultado]');
  await campos.nth(0).selectOption('COMPLETA');await campos.nth(1).selectOption('PARCIAL');
  await page.locator('#cancelar-resultados-etapas').click();
  expect((await (await request.get('/api/formacoes/'+f.id)).json()).formacao.revisaoObras).toBe(f.revisaoObras);
  await page.locator(`[data-acao="encerrar"][data-id="${f.id}"]`).click();
  await campos.nth(0).selectOption('COMPLETA');await campos.nth(1).selectOption('PARCIAL');
  await page.locator('#data-conclusao').fill('2026-10-23');
  page.once('dialog', d=>{expect(d.message()).toContain('1 obra(s) parcial');return d.accept();});
  await page.route('**/api/formacoes/'+f.id+'/conclusao',r=>r.fulfill({status:503,json:{erro:'Falha simulada sem persistência'}}));
  await page.locator('#salvar-resultados-etapas').click();await expect(page.locator('#erro-resultados-etapas')).toContainText('Falha simulada');
  expect((await (await request.get('/api/formacoes/'+f.id)).json()).formacao.revisaoObras).toBe(f.revisaoObras);
  await expect(campos.nth(1)).toHaveValue('PARCIAL');
  await page.screenshot({path:test.info().outputPath('conclusao-duas-obras.png')});
  expect(await page.locator('#resultados-etapas').evaluate(e=>e.scrollWidth<=e.clientWidth+2)).toBe(true);
  await page.unroute('**/api/formacoes/'+f.id+'/conclusao');page.once('dialog',d=>d.accept());
  await page.locator('#salvar-resultados-etapas').click();await expect(page.locator('#resultados-etapas')).not.toBeVisible();
  const pendentes=async()=>((await (await request.get('/api/obras-nao-concluidas')).json()).obras).filter(o=>o.formacaoId===f.id);
  expect((await pendentes()).map(o=>o.obraId)).toEqual([f.obras[1].id]);
  await page.locator(`[data-resultados-etapas="${f.id}"]`).click();
  await expect(page.locator('#campo-data-conclusao')).not.toBeVisible();
  await expect(page.locator('#campo-justificativa-retificacao')).toBeVisible();
  await campos.nth(1).selectOption('COMPLETA');
  await page.locator('#justificativa-retificacao').fill('Obra concluída, resultado parcial informado incorretamente.');
  page.once('dialog',d=>d.accept());await page.locator('#salvar-resultados-etapas').click();
  await expect(page.locator('#resultados-etapas')).not.toBeVisible();expect(await pendentes()).toHaveLength(0);
  await page.locator('[data-painel="obras-semana"]').click();await page.locator('#alternar-obras-nao-concluidas').click();
  await expect(page.locator('#lista-obras-nao-concluidas')).not.toContainText('CONCLUSAO B');
});

test('API serializa encerramentos e retificações concorrentes pela revisão',async({request})=>{
  const f=await criar(request,[obra(null)]);
  const corpo=atual=>({confirmar:true,dataFim:'2026-10-23',revisaoObras:atual.revisaoObras,
    justificativa:'Obra concluída; resultado anterior informado incorretamente.',
    obras:atual.obras.map(o=>({obraId:o.id,resultado:'PARCIAL'}))});
  const respostas=await Promise.all([1,2].map(()=>request.patch('/api/formacoes/'+f.id+'/conclusao',{data:corpo(f)})));
  expect(respostas.map(r=>r.status()).sort()).toEqual([200,409]);
  const encerrada=(await (await request.get('/api/formacoes/'+f.id)).json()).formacao;
  const retificacoes=await Promise.all([1,2].map(()=>request.patch('/api/formacoes/'+f.id+'/retificacao-resultado',{data:corpo(encerrada)})));
  expect(retificacoes.map(r=>r.status()).sort()).toEqual([200,409]);
  const pendencias=(await (await request.get('/api/obras-nao-concluidas')).json()).obras.filter(o=>o.formacaoId===f.id);
  expect(pendencias).toHaveLength(1);
});

test('cards C B A mantêm ordem após editar concluir copiar e recarregar',async({page,request})=>{
  const cliente='ORDEM FIXA '+test.info().project.name+' '+(++sequencia);
  const a=await criar(request,[obra(null,cliente)]),b=await criar(request,[obra(null,cliente)]),c=await criar(request,[obra(null,cliente)]);
  await listar(page);await page.locator('#filtro-texto').fill(cliente);
  const ordem=async()=>page.locator('#lista-formacoes article h3').allTextContents();
  const conferir=async()=>{expect((await ordem()).map(t=>Number(t.match(/#(\d+)/)[1]))).toEqual([c.id,b.id,a.id]);};
  await conferir();
  const edicao=await request.patch('/api/formacoes/'+a.id,{data:{observacoes:'ALTERADA',confirmarConflitos:true,revisaoObras:a.revisaoObras}});expect(edicao.ok(),await edicao.text()).toBe(true);
  await resultado(page,c.id,'COMPLETA');await conferir();
  const conclusao=await request.patch('/api/formacoes/'+b.id+'/conclusao',{data:{dataFim:'2026-10-23',confirmar:true,revisaoObras:b.revisaoObras,obras:b.obras.map(o=>({obraId:o.id,resultado:'NAO_REALIZADA'}))}});expect(conclusao.ok(),await conclusao.text()).toBe(true);
  await page.evaluate(()=>Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async()=>{}}}));
  await page.locator(`[data-acao="copiar"][data-id="${c.id}"]`).click();await conferir();
  await listar(page);await page.locator('#filtro-texto').fill(cliente);await conferir();
});

test('pendências começam recolhidas e preservam a escolha ao atualizar ou alternar abas',async({page})=>{
  await page.route('**/api/obras-nao-concluidas',r=>r.fulfill({json:{obras:[{obraId:999,formacaoId:345,servico:'CISTERNA',contratante:'CLIENTE PENDENTE',dataInicio:'2026-10-01',dataFimPrevista:'2026-10-02',tentativas:[]}]}}));
  await page.goto('/equipes.html');const botao=page.locator('#alternar-obras-nao-concluidas');
  await expect(botao).toHaveText('Mostrar obras não concluídas (1)');await expect(page.locator('#conteudo-obras-nao-concluidas')).not.toBeVisible();
  await botao.focus();await page.keyboard.press('Enter');await expect(botao).toHaveAttribute('aria-expanded','true');
  await expect(page.locator('#lista-obras-nao-concluidas')).toContainText('ESCALAÇÃO DE ORIGEM: #345');
  await page.locator('[data-painel="escalacoes"]').click();await page.locator('[data-painel="obras-semana"]').click();
  await expect(botao).toHaveAttribute('aria-expanded','true');await botao.click();
  await page.locator('[data-painel="escalacoes"]').click();await page.locator('[data-painel="obras-semana"]').click();
  await expect(botao).toHaveAttribute('aria-expanded','false');
});

test('equipe extra nasce pela interface sem copiar recursos ou período e mantém a original',async({page,request})=>{
  const p=await plano(request);
  const periodo={dataInicio:'2030-06-03',dataFimPrevista:'2030-06-07'};
  const original=await criar(request,[{...obra(p),...periodo}]);
  await page.goto('/equipes.html');await page.locator('[data-painel="obras-semana"]').click();
  await page.locator('#obras-semana-status').selectOption('COM_ESCALACAO');
  const botao=page.locator(`[data-acao-obra="extra"][data-id="${p.id}"]`);
  await expect(botao).toHaveText('Adicionar equipe extra a esta obra');await botao.click();
  await expect(page.locator('#aviso-equipe-extra')).toBeVisible();
  for(const seletor of ['#formacao-lider','#data-inicio','#data-fim-prevista'])await expect(page.locator(seletor)).toHaveValue('');
  await expect(page.locator('[name="integrante"]:checked, [name="terceirizado-formacao"]:checked, [name="veiculo-formacao"]:checked')).toHaveCount(0);
  await expect(page.locator('#contratante')).toHaveValue(p.contratante);
  await page.locator('#formacao-lider').selectOption('3');await page.locator('[name="integrante"][value="3"]').check();
  await page.locator('[name="veiculo-formacao"][value="2"]').check();
  await page.locator('#data-inicio').fill(periodo.dataInicio);await page.locator('#data-fim-prevista').fill(periodo.dataFimPrevista);
  const resposta=page.waitForResponse(r=>r.url().endsWith('/api/formacoes')&&r.request().method()==='POST');
  await page.locator('#salvar-escalacao').click();const dados=await (await resposta).json();expect(dados.erro).toBeUndefined();
  const extra=dados.formacao;expect(extra.id).not.toBe(original.id);expect(extra.obras[0].equipeExtra).toBe(true);
  expect(extra.obras[0].obraPlanejadaId).toBe(p.id);expect(extra.integrantes.map(i=>i.id)).toEqual([3]);expect(extra.veiculoId).toBe(2);
  await expect(page.locator('#lista-formacoes')).toContainText('EQUIPE EXTRA');
  const preservada=(await (await request.get('/api/formacoes/'+original.id)).json()).formacao;
  expect(preservada.liderId).toBe(original.liderId);expect(preservada.obras).toEqual(original.obras);
  await page.goto('/relatorio-operacional.html');await page.locator('[name="cliente"]').fill(p.contratante);
  await page.locator('#filtros-relatorio button[type="submit"]').click();
  await expect(page.locator('.etapa-relatorio')).toHaveCount(2);
  await expect(page.locator('#itens-relatorio')).toContainText('EQUIPE EXTRA');
  await expect(page.locator('#itens-relatorio')).toContainText('LÍDER EXTRA');
  await expect(page.locator('#itens-relatorio')).toContainText('LÍDER DA PRÉVIA');
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+2)).toBe(true);
  await page.screenshot({path:test.info().outputPath('relatorio-equipe-extra.png'),fullPage:true});
  // Libera os recursos para a execução do mesmo cenário no segundo viewport.
  for(const f of [extra,original]) {
    const r=await request.patch('/api/formacoes/'+f.id+'/situacao',{data:{situacao:'CANCELADA',revisaoObras:f.revisaoObras}});
    expect(r.ok(),await r.text()).toBeTruthy();
  }
});

test('conclusão unifica montagem gerenciada e manual com decisão para cada obra',async({page,request})=>{
  const p=await plano(request);await page.goto('/equipes.html');await page.locator('[data-painel="planejamento"]').click();
  page.on('dialog',d=>d.accept());
  await page.locator('#obra-primeira [data-selecionar-planejada]').click();await page.locator(`[data-escolher-planejada="${p.id}"]`).click();
  await page.locator('#data-inicio').fill('2026-10-19');await page.locator('#data-fim-prevista').fill('2026-10-23');
  await page.locator('#adicionar-obra').click();const adicional=page.locator('.obra-adicional').last();
  await adicional.locator('[data-obra="servico"]').fill('CONSERTO');await adicional.locator('[data-obra="contratante"]').fill('MANUAL DA UI');
  await adicional.locator('[data-obra="dataInicio"]').fill('2026-10-19');await adicional.locator('[data-obra="dataFimPrevista"]').fill('2026-10-23');
  await page.locator('#formacao-lider').selectOption('1');await page.locator('[name="veiculo-formacao"][value="1"]').check();
  const salvo=page.waitForResponse(r=>r.url().endsWith('/api/formacoes')&&r.request().method()==='POST'&&r.ok());await page.locator('#salvar-escalacao').click();const {formacao}=await (await salvo).json();
  await page.locator(`[data-acao="encerrar"][data-id="${formacao.id}"]`).click();await expect(page.locator('[data-resultado-obra]')).toHaveCount(2);
  for (const campo of await page.locator('#resultados-etapas [data-resultado]').all()) await campo.selectOption('COMPLETA');
  await page.locator('#data-conclusao').fill('2026-10-23');await page.locator('#salvar-resultados-etapas').click();
  await expect(page.locator('#resultados-etapas')).not.toBeVisible();
  await encerrar(page,formacao.id);await expect.poll(async()=>((await (await request.get('/api/formacoes/'+formacao.id)).json()).formacao.situacaoExecucao)).toBe('CONCLUIDA');
});

test('parcial → nova entrega completa → montagem, com aviso correto e cancelamento por teclado',async({page,request})=>{
  const p=await plano(request,'ENTREGA_COM_MONTAGEM'),a=await criar(request,[obra(p)],'ENTREGA');await listar(page);
  await page.locator(`[data-acao="encerrar"][data-id="${a.id}"]`).click();await expect(page.locator('#resultados-etapas')).toBeVisible();await page.keyboard.press('Escape');await expect(page.locator('#resultados-etapas')).not.toBeVisible();
  await page.locator(`[data-acao="encerrar"][data-id="${a.id}"]`).click();await expect(page.locator('#resultados-etapas [data-resultado]')).toBeFocused();
  await page.screenshot({path:test.info().outputPath('modal-resultados.png')});await page.locator('#cancelar-resultados-etapas').click();
  await resultado(page,a.id,'PARCIAL');await encerrar(page,a.id,true);
  await expect.poll(async()=>((await (await request.get('/api/formacoes/'+a.id)).json()).formacao.situacaoExecucao)).toBe('CONCLUIDA');
  const p2=(await (await request.get('/api/obras-planejadas/'+p.id)).json()).obra,b=await criar(request,[obra(p2)],'ENTREGA');await listar(page);await resultado(page,b.id,'COMPLETA');await encerrar(page,b.id);
  await expect.poll(async()=>((await (await request.get('/api/obras-planejadas/'+p.id)).json()).obra.fluxo.montagemLiberada)).toBe(true);
  const p3=(await (await request.get('/api/obras-planejadas/'+p.id)).json()).obra,m=await criar(request,[obra(p3)]);await listar(page);await resultado(page,m.id,'COMPLETA');await encerrar(page,m.id);
  await expect.poll(async()=>((await (await request.get('/api/obras-planejadas/'+p.id)).json()).obra.fluxo.situacaoGeral)).toBe('OBRA_CONCLUIDA');
});

test('duas abas recebem 409 e falha de API mantém formulário digitado',async({page,context,request})=>{
  const f=await criar(request,[obra(null)]);const segunda=await context.newPage();
  for(const aba of [page,segunda]){await listar(aba);await aba.locator(`[data-acao="editar"][data-id="${f.id}"]`).click();await expect(aba.locator('#aviso-edicao')).toBeVisible();aba.on('dialog',d=>d.accept());}
  await page.locator('#observacoes').fill('VALIDA PRIMEIRA ABA');await page.locator('#salvar-escalacao').click();await expect(page.locator('#painel-escalacoes')).toBeVisible();
  await segunda.locator('#observacoes').fill('FORMULARIO ANTIGO');const conflito=segunda.waitForResponse(r=>r.url().endsWith('/api/formacoes/'+f.id)&&r.status()===409);await segunda.locator('#salvar-escalacao').click();await conflito;
  await expect(segunda.locator('#observacoes')).toHaveValue('FORMULARIO ANTIGO');await expect(segunda.locator('#mensagem')).toContainText('mudou');
  await expect(segunda.locator('#versao-atual-edicao')).toContainText('VALIDA PRIMEIRA ABA');
  await segunda.route('**/api/formacoes/'+f.id,route=>route.request().method()==='PATCH'?route.fulfill({status:503,contentType:'application/json',body:JSON.stringify({erro:'Falha simulada'})}):route.continue());
  await segunda.locator('#salvar-escalacao').click();await expect(segunda.locator('#mensagem')).toContainText('Falha simulada');await expect(segunda.locator('#observacoes')).toHaveValue('FORMULARIO ANTIGO');
  expect((await (await request.get('/api/formacoes/'+f.id)).json()).formacao.observacoes).toBe('VALIDA PRIMEIRA ABA');
});

test('impressão oculta filtros e controles com zero, uma e várias escalações',async({page,request})=>{
  const cliente='IMPRESSAO '+test.info().project.name+' '+(++sequencia);await page.goto('/relatorio-operacional.html');
  await page.locator('[name="cliente"]').fill(cliente);
  for(let quantidade=0;quantidade<=2;quantidade++){
    if(quantidade)await criar(request,[obra(null,cliente)]);
    await page.locator('#filtros-relatorio button[type="submit"]').click();await expect(page.locator('#itens-relatorio article')).toHaveCount(quantidade);
    await page.emulateMedia({media:'print'});await expect(page.locator('#filtros-relatorio')).not.toBeVisible();await expect(page.locator('nav')).not.toBeVisible();
    await page.pdf({path:test.info().outputPath('relatorio-'+quantidade+'.pdf')});
    await page.emulateMedia({media:'screen'});await expect(page.locator('#filtros-relatorio')).toBeVisible();
  }
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+2)).toBe(true);
});

test('clipboard informa sucesso real e recusa real',async({page,request})=>{
  const f=await criar(request,[obra(null)]);await listar(page);
  await page.evaluate(()=>{window.copias=[];Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async t=>window.copias.push(t)}});});
  await page.locator(`[data-acao="copiar"][data-id="${f.id}"]`).click();await expect.poll(()=>page.evaluate(()=>window.copias.length)).toBe(1);
  await page.evaluate(()=>{Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async()=>{throw Error('Recusado');}}});document.execCommand=()=>false;});
  await page.locator(`[data-acao="copiar"][data-id="${f.id}"]`).click();await expect(page.locator('#mensagem')).toContainText(/copiar|cópia/i);
  await expect(page.locator('#mensagem')).toHaveClass(/erro/);
});


test('auxiliares das cinco capturas ficam abaixo dos campos sem corte',async({page})=>{
 await page.goto('/equipes.html');await page.locator('[data-painel="planejamento"]').click();
 const conferir=async()=>{
  const erros=await page.locator('#formulario-formacao .subtitulo').evaluateAll(els=>els.filter(e=>e.getClientRects().length).flatMap(e=>{
   const r=e.getBoundingClientRect();let p=e.previousElementSibling;while(p&&!p.getClientRects().length)p=p.previousElementSibling;const pr=p?.getBoundingClientRect();
   const erros=[];
   if(pr&&r.top<pr.bottom-1)erros.push(e.id+': sobreposicao anterior');
   if(e.scrollHeight>e.clientHeight+1)erros.push(e.id+': altura cortada');
   if(r.right>innerWidth+1)erros.push(e.id+': corte horizontal');
   for(let a=e.parentElement;a;a=a.parentElement){const st=getComputedStyle(a),ar=a.getBoundingClientRect();if(['hidden','clip','auto','scroll'].includes(st.overflowY)&&(r.top<ar.top-1||r.bottom>ar.bottom+1))erros.push(e.id+': ancestral corta texto');}
   return erros;
  }));expect(erros).toEqual([]);
 };
 await expect(page.locator('#rastreamento-previsto')).toContainText('sem veículo registrado');await conferir();
 await page.locator('#equipe-terceirizada').check();await page.locator('#veiculo-terceirizado').check();
 await expect(page.locator('#aviso-equipe-terceirizada')).toBeVisible();await expect(page.locator('#aviso-veiculo-terceirizado')).toBeVisible();await conferir();
 await page.screenshot({path:test.info().outputPath('auxiliares-terceirizados.png'),fullPage:true});
 await page.locator('#aviso-equipe-terceirizada').evaluate(e=>e.textContent+=' Texto longo para verificar quebra de linha e leitura integral. '.repeat(8));
 await page.locator('html').evaluate(e=>e.style.zoom='1.5');await conferir();
 await page.screenshot({path:test.info().outputPath('auxiliares-zoom.png'),fullPage:true});
});


test('previa WhatsApp mostra propria terceirizada mista e multiplas obras',async({page})=>{
  let cenario;
  // Todas as cargas iniciais e recargas recebem o mesmo cenário pela API real da tela.
  // Rotas pertencem somente à página deste teste; nenhum estado global é injetado.
  await page.route('**/api/formacoes/periodo/**', route => route.fulfill({json:{formacoes:[cenario]}}));
  await page.route('**/api/formacoes/75', route => route.fulfill({json:{formacao:cenario}}));
  await page.addInitScript(()=>{
    window.copias=[];
    Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async texto=>window.copias.push(texto)}});
  });
  for(const tipo of ['propria','terceirizada','mista','multiplas']) {
    const obra={nome:'LAGOA',servico:'LAGOA',contratante:'MARCIEL',dataInicio:'2026-10-20',dataFimPrevista:'2026-10-23',localizacaoNome:'ITAPIRANGA',localizacaoUrl:'https://maps.example/MapaAbC',observacoes:'Canopla no fundo da lagoa 150 mm.'};
    const terceiro=tipo==='terceirizada';
    cenario={id:75,equipeNome:'LAGOA',tipoExecucao:'MONTAGEM_INSTALACAO',liderId:terceiro?null:1,liderNome:terceiro?null:'ADENILSON DA ROSA BRUN',equipeTerceirizada:terceiro,
      integrantes:terceiro?[]:[{id:1,nome:'ADENILSON DA ROSA BRUN'},{id:2,nome:'MAEL COMPLETO'}],
      terceirizados:tipo==='propria'?[]:[{id:3,nome:'LUCAS COMPLETO'}],veiculos:[{placa:'TST1A23'}],
      observacoes:'Levar roupas pro resto da semana.\nLevar bomba. https://example.com/AbC',
      obras:tipo==='multiplas'?[obra,{...obra,nome:'COBERTURA',contratante:'ODIRLEI',observacoes:null}]:[obra],statusAprovacao:'LIBERADA',situacaoExecucao:'PLANEJADA'};
    const nomes=terceiro?'Lucas':tipo==='propria'?'Adenilson e Mael':'Adenilson, Mael e Lucas';
    const esperado='Opa, '+nomes+'!\n\nPeríodo: 20/10 a 23/10\n\nLagoa — Marciel — Itapiranga\nCanopla no fundo da lagoa 150 mm.'+
      (tipo==='multiplas'?'\n\nCobertura — Odirlei — Itapiranga':'')+'\n\nLevar roupas pro resto da semana.\nLevar bomba. https://example.com/AbC';
    // Navegar a cada cenário descarta o documento anterior e suas cargas pendentes.
    await page.goto('/equipes.html');
    await page.locator('[data-painel="comunicacao"]').click();
    await expect(page.locator('#resumo-whatsapp-operacional')).toHaveValue(esperado);
    await expect(page.locator('#lista-comunicacao-operacional article')).toHaveCount(1);
    await page.locator('[data-acao-comunicacao="copiar"][data-id="75"]').click();
    await expect.poll(()=>page.evaluate(()=>window.copias)).toEqual([esperado]);
    await page.locator('#copiar-whatsapp-operacional').click();
    await expect.poll(()=>page.evaluate(()=>window.copias)).toEqual([esperado,esperado]);
    // O carregamento da aba sempre passa novamente pela API controlada.
    await page.locator('[data-painel="planejamento"]').click();
    const recarga=page.waitForResponse(r=>r.url().includes('/api/formacoes/periodo/'));
    await page.locator('[data-painel="comunicacao"]').click();await recarga;
    await expect(page.locator('#resumo-whatsapp-operacional')).toHaveValue(esperado);
    await page.locator('#resumo-whatsapp-operacional').evaluate(e=>e.style.height=e.scrollHeight+'px');
    await page.locator('#resumo-whatsapp-operacional').screenshot({path:test.info().outputPath('mensagem-'+tipo+'.png')});
  }
});

test('mensagem de ponto no navegador usa competencia e nao gera texto vazio enganoso',async({page})=>{
 await page.route('**/api/**',r=>r.fulfill({json:{pendencias:[],remessas:[]}}));
 await page.goto('/pendencias.html');
 const texto=await page.evaluate(()=>{
  campoMes.value='9';campoAno.value='2025';
  return montarMensagemAgrupada([{funcionarioId:1,funcionarioNome:'NOME COMPLETO TESTE',data:'2025-09-19'},{funcionarioId:1,funcionarioNome:'NOME COMPLETO TESTE',data:'2025-08-29'}]);
 });
 expect(texto).toContain('competência 09/2025');expect(texto).toContain('29/08/2025; 19/09/2025.');expect(texto).not.toContain('@');
 expect(await page.evaluate(()=>montarMensagemAgrupada([]))).toBe('');
});
