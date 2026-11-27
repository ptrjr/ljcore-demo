import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
import vm from 'node:vm';
import {stripTypeScriptTypes} from 'node:module';

function executar(cenario){
  const pasta=mkdtempSync(join(tmpdir(),'ljcore-secullum-simulado-'));
  const modulo=nome=>JSON.stringify(new URL(`../dist/${nome}.js`,import.meta.url).href);
  try{
    const resultado=spawnSync(process.execPath,['--input-type=module','-e',`
      import assert from 'node:assert/strict';
      const {database,inicializarBanco}=await import(${modulo('database/database')});
      const servico=await import(${modulo('services/secullum.service')});
      const {salvarImportacao}=await import(${modulo('database/importacao.repository')});
      const {calcularCompetenciaMensal}=await import(${modulo('services/competencia.service')});
      const {estadoEvidenciaContrato,registrarDecisaoEvidencia}=await import(${modulo('services/evidencia-contrato.service')});
      const {listarSincronizacoesSecullum,listarItensSincronizacaoSecullum}=await import(${modulo('database/sincronizacao-secullum.repository')});
      process.env.BACKUP_DESTINO_EXTERNO='';
      inicializarBanco();
      process.env.SECULLUM_USUARIO='conta-ficticia';process.env.SECULLUM_SENHA='senha-ficticia';
      let remotos=[{Id:10,NumeroFolha:'TESTE1',Nome:'Pessoa simulada',Cpf:'529.982.247-25',NumeroPis:'12345678901',Admissao:'2026-01-01',Demissao:null}];
      let falhaCadastro=false,erroCalculo=null,extraFora=false,semSegundaFaixa=false,bancosRemotos=1;
      const chamadas=[];
      const colunas=['Entrada 1','Saída 1','Entrada 2','Saída 2','Normais','Extras','Faltas','DSR','Carga'];
      const valores=['08:00','12:00','13:00','17:00','08:00','00:00','00:00','00:00','08:00'];
      // Nenhuma chamada passa para o fetch real, nem em cenários de falha.
      globalThis.fetch=async(url,opcoes)=>{
        chamadas.push({url,body:opcoes?.body});
        if(url.endsWith('/Token'))return Response.json({access_token:'token-ficticio'});
        if(url.includes('/ListarBancos/'))return Response.json(Array.from({length:bancosRemotos},(_,i)=>({id:i+1,nome:'Banco simulado',clienteId:3,identificador:'teste'})));
        if(url.includes('/Funcionarios?'))return falhaCadastro?new Response('erro privado',{status:503}):Response.json(remotos);
        if(url.endsWith('/Calcular')){
          const corpo=JSON.parse(opcoes.body);
          assert.ok(corpo.DataInicial<=corpo.DataFinal);
          if(erroCalculo&&(!erroCalculo.cpf||erroCalculo.cpf===corpo.FuncionarioCpf))return new Response(erroCalculo.corpo,{status:erroCalculo.status});
          if(semSegundaFaixa&&corpo.DataInicial.startsWith('2026-10'))return Response.json({Colunas:colunas,Linhas:[]});
          return Response.json({Colunas:colunas,Linhas:[{Key:corpo.DataFinal,Value:valores},...(extraFora?[{Key:'2026-10-15',Value:valores}]:[])]});
        }
        throw Error('Chamada inesperada: acesso real bloqueado pelo teste');
      };
      const cadastrar=(folha='TESTE1',admissao='2026-01-01',desligamento=null,ativo=1)=>Number(database.prepare('INSERT INTO funcionarios(nome,numero_folha,admissao,desligamento,ativo) VALUES (?,?,?,?,?)').run('Pessoa simulada',folha,admissao,desligamento,ativo).lastInsertRowid);
      const importacao=(dia='15/10/2026')=>({arquivo:'EVIDENCIA_ANTIGA',periodo:'24/09/2026 a 25/10/2026',funcionario:{nome:'Pessoa simulada',numeroFolha:'TESTE1',admissao:'01/01/2026',funcao:null,departamento:null},marcacoes:[{data:dia,entrada1:'07:00',saida1:'12:00',entrada2:'13:00',saida2:'17:00',entrada3:null,saida3:null,horasNormais:'08:00',horasExtras:'01:00',faltas:'02:00',dsr:null,carga:'08:00'}]});
      const calculos=()=>chamadas.filter(c=>c.url.endsWith('/Calcular')).map(c=>JSON.parse(c.body));
      ${cenario}
      database.close();
    `],{cwd:pasta,encoding:'utf8'});
    assert.equal(resultado.status,0,resultado.stderr||resultado.stdout);
  }finally{rmSync(pasta,{recursive:true,force:true});}
}

test('A2 resposta Secullum iniciada antes do fechamento não modifica a base após ele',()=>executar(`
  const {fecharCompetenciaMensal}=await import(${JSON.stringify(new URL('../dist/services/fechamento.service.js',import.meta.url).href)});
  const id=cadastrar('TESTE1','2026-10-14','2026-10-14',0);salvarImportacao({...importacao('14/10/2026'),funcionario:{...importacao().funcionario,admissao:'14/10/2026'}});
  remotos[0].Admissao='2026-10-14';remotos[0].Demissao='2026-10-14';
  const fetchSimulado=globalThis.fetch;let liberar,avisar;
  const iniciada=new Promise(resolve=>avisar=resolve),espera=new Promise(resolve=>liberar=resolve);
  globalThis.fetch=async(url,opcoes)=>{if(url.endsWith('/Calcular')){avisar();await espera;}return fetchSimulado(url,opcoes);};
  const pendente=servico.sincronizarCompetenciaSecullum(id,2026,10);await iniciada;
  fecharCompetenciaMensal(id,2026,10);
  const marcacoes=database.prepare('SELECT * FROM marcacoes_secullum').all(),fechamentos=database.prepare('SELECT * FROM fechamentos_mensais').all(),cartoes=database.prepare('SELECT * FROM cartoes_importados').all();
  liberar();await assert.rejects(pendente,/fechada/);
  assert.deepEqual(database.prepare('SELECT * FROM marcacoes_secullum').all(),marcacoes);
  assert.deepEqual(database.prepare('SELECT * FROM fechamentos_mensais').all(),fechamentos);
  assert.deepEqual(database.prepare('SELECT * FROM cartoes_importados').all(),cartoes);
`));

test('A4 sincronização histórica após recontratação não substitui o vínculo atual nem apaga lacuna',()=>executar(`
  const {recontratarFuncionario}=await import(${JSON.stringify(new URL('../dist/database/funcionario.repository.js',import.meta.url).href)});
  const {listarContratos,contratoValidoNaData}=await import(${JSON.stringify(new URL('../dist/services/contrato-funcionario.service.js',import.meta.url).href)});
  const id=cadastrar('TESTE1','2026-01-01','2026-08-14',0);recontratarFuncionario(id,'2026-11-10');
  remotos[0].Demissao='2026-08-14';remotos.push({...remotos[0],Id:11,Admissao:'2026-11-10',Demissao:null});
  const resposta=await servico.sincronizarFuncionariosAtivosSecullum(2026,8);assert.equal(resposta.quantidadeSincronizados,1);
  const atual=database.prepare('SELECT admissao,desligamento,ativo FROM funcionarios WHERE id=?').get(id);
  assert.equal(atual.admissao,'2026-11-10');assert.equal(atual.desligamento,null);assert.equal(atual.ativo,1);
  assert.equal(listarContratos(id).length,2);assert.equal(contratoValidoNaData(id,'2026-10-15'),false);
  assert.equal(calcularCompetenciaMensal(id,2026,8).resumo.horasRegistradasMinutos,960);
`));

test('desligamento retroativo em 14/10 é atualizado antes do cálculo; evidência de 15/10 permanece sem horas ou faltas na folha',()=>executar(`
  const id=cadastrar();salvarImportacao(importacao());
  const antes=database.prepare("SELECT * FROM marcacoes_secullum WHERE data='2026-10-15'").get();
  remotos[0].Demissao='2026-10-14T00:00:00';
  const resultado=await servico.sincronizarFuncionariosAtivosSecullum(2026,10);
  assert.equal(database.prepare('SELECT ativo,desligamento FROM funcionarios WHERE id=?').get(id).ativo,0);
  assert.deepEqual(calculos().map(c=>[c.DataInicial,c.DataFinal]),[['2026-09-25','2026-09-30'],['2026-10-01','2026-10-14']]);
  assert.ok(calculos().every(c=>c.FuncionarioCpf==='52998224725'&&c.FuncionarioPis===''));
  assert.equal(resultado.status,'PARCIAL');assert.equal(resultado.quantidadePendencias,1);
  assert.deepEqual(database.prepare("SELECT * FROM marcacoes_secullum WHERE data='2026-10-15'").get(),antes);
  const competencia=calcularCompetenciaMensal(id,2026,10);
  const dia=competencia.dias.find(d=>d.data==='2026-10-15');
  assert.equal(dia.evidenciaForaContrato.tipo,'APOS_DESLIGAMENTO');assert.equal(dia.entrada1,'07:00');
  assert.equal(dia.horasRegistradasMinutos,0);assert.equal(dia.faltasMinutos,0);assert.equal(dia.cargaObrigatoriaMinutos,0);
  assert.equal(dia.pendenciaPonto,null);assert.equal(competencia.resumo.horasRegistradasMinutos,960);
  assert.equal(competencia.conferencia.completa,false);
  assert.ok(listarItensSincronizacaoSecullum(resultado.sincronizacaoId).some(i=>i.motivo?.startsWith('REVISAR:')));
  inicializarBanco();assert.equal(database.prepare("SELECT entrada_1 FROM marcacoes_secullum WHERE data='2026-10-15'").get().entrada_1,'07:00');
`));

test('seleção contratual inclui desligado na competência e exclui desligado anterior e admissão futura',()=>executar(`
  remotos=[remotos[0],{...remotos[0],Id:11,NumeroFolha:'TESTE2',Cpf:'52998224726',Demissao:'2026-10-14'},
    {...remotos[0],Id:12,NumeroFolha:'TESTE3',Cpf:'52998224727',NumeroPis:'12345678903',Demissao:'2026-09-23'},
    {...remotos[0],Id:13,NumeroFolha:'TESTE4',Cpf:'52998224728',NumeroPis:'12345678904',Admissao:'2026-10-26'}];
  remotos[1].NumeroPis='12345678902';
  const resultado=await servico.sincronizarFuncionariosAtivosSecullum(2026,10);
  assert.equal(resultado.quantidadeElegiveis,2);assert.equal(resultado.quantidadeSincronizados,2);assert.equal(resultado.status,'SUCESSO');
  assert.equal(resultado.quantidadeIgnoradosDesligamento,1);
  assert.deepEqual(calculos().map(c=>c.DataFinal),['2026-09-30','2026-10-24','2026-09-30','2026-10-14']);
`));

test('individual posterior ao desligamento não acessa API, não importa cartão e registra IGNORADO sem pendência técnica',()=>executar(`
  const id=cadastrar('TESTE1','2026-01-01','2026-09-23',0);
  globalThis.fetch=async()=>{throw Error('Não deve autenticar nem consultar API');};
  const antes=database.prepare('SELECT * FROM marcacoes_secullum').all();
  const resultado=await servico.sincronizarCompetenciaSecullum(id,2026,10);
  assert.equal(resultado.ignoradoPorDesligamento,true);assert.equal(resultado.cartaoId,null);
  assert.equal(chamadas.length,0);assert.equal(resultado.marcacoesSincronizadas,0);
  const historico=listarSincronizacoesSecullum()[0];assert.equal(historico.status,'SUCESSO');assert.equal(historico.quantidadeErros,0);
  assert.equal(historico.quantidadeIgnoradosDesligamento,1);
  const itens=listarItensSincronizacaoSecullum(historico.id);assert.equal(itens.length,1);assert.equal(itens[0].status,'IGNORADO');
  assert.equal(itens[0].motivo,'Funcionário desligado em 23/09/2026; competência posterior ao vínculo. Consulta externa não realizada.');
  assert.deepEqual(database.prepare('SELECT * FROM marcacoes_secullum').all(),antes);
  assert.equal(database.prepare('SELECT COUNT(*) AS n FROM cartoes_importados').get().n,0);
`));

test('lote registra desligado anterior como ignorado e dia do desligamento ainda consulta cartão',()=>executar(`
  remotos[0].Demissao='2026-09-23';
  const lote=await servico.sincronizarFuncionariosAtivosSecullum(2026,10);
  assert.equal(calculos().length,0);assert.equal(lote.quantidadeIgnoradosDesligamento,1);
  assert.equal(lote.quantidadePendencias,0);assert.equal(lote.quantidadeErros,0);assert.equal(lote.status,'SUCESSO');
  remotos[0].Demissao='2026-09-25';
  const limite=await servico.sincronizarFuncionariosAtivosSecullum(2026,10);
  assert.equal(limite.quantidadeSincronizados,1);assert.equal(calculos().length,1);
  assert.equal(calculos()[0].DataInicial,'2026-09-25');assert.equal(calculos()[0].DataFinal,'2026-09-25');
`));

test('inativo sem desligamento permanece revisão cadastral sem consulta externa individual',()=>executar(`
  const id=cadastrar('TESTE1','2026-01-01',null,0);
  await assert.rejects(()=>servico.sincronizarCompetenciaSecullum(id,2026,10),/Cadastro inativo sem data/);
  assert.equal(chamadas.length,0);const h=listarSincronizacoesSecullum()[0];
  assert.equal(h.quantidadeErros,0);assert.equal(h.quantidadePendencias,1);
`));

test('admissão e desligamento no mesmo dia geram somente uma faixa válida; PIS só é usado sem CPF',()=>executar(`
  remotos[0].Admissao='2026-10-14';remotos[0].Demissao='2026-10-14';remotos[0].Cpf=null;
  const resultado=await servico.sincronizarFuncionariosAtivosSecullum(2026,10);
  assert.equal(resultado.status,'SUCESSO');assert.equal(calculos().length,1);
  assert.equal(calculos()[0].DataInicial,'2026-10-14');assert.equal(calculos()[0].DataFinal,'2026-10-14');
  assert.equal(calculos()[0].FuncionarioCpf,'');assert.equal(calculos()[0].FuncionarioPis,'12345678901');
`));

test('falha cadastral aborta antes de /Calcular, mantém dados e registra erro sem conteúdo privado',()=>executar(`
  const id=cadastrar();salvarImportacao(importacao());falhaCadastro=true;
  const antes=database.prepare('SELECT * FROM marcacoes_secullum').all();
  await assert.rejects(()=>servico.sincronizarFuncionariosAtivosSecullum(2026,10),/Atualização cadastral obrigatória falhou/);
  assert.equal(calculos().length,0);assert.deepEqual(database.prepare('SELECT * FROM marcacoes_secullum').all(),antes);
  assert.equal(database.prepare('SELECT ativo FROM funcionarios WHERE id=?').get(id).ativo,1);
  const historico=listarSincronizacoesSecullum()[0];assert.equal(historico.status,'ERRO');assert.doesNotMatch(historico.erroGeral,/erro privado/);
`));

test('400 de funcionário não encontrado preserva cartão e histórico, gera revisão e não revela CPF/token',()=>executar(`
  cadastrar();salvarImportacao(importacao());remotos[0].Demissao='2026-10-14';
  erroCalculo={status:400,corpo:'FuncionarioCpf 52998224725: Funcionário não encontrado; token-ficticio senha-ficticia'};
  const antes=database.prepare('SELECT * FROM marcacoes_secullum').all();
  const resultado=await servico.sincronizarFuncionariosAtivosSecullum(2026,10);
  assert.equal(resultado.quantidadeSincronizados,0);assert.equal(resultado.status,'PARCIAL');assert.equal(resultado.quantidadePendencias,1);
  assert.deepEqual(database.prepare('SELECT * FROM marcacoes_secullum').all(),antes);
  const texto=JSON.stringify([resultado,listarItensSincronizacaoSecullum(resultado.sincronizacaoId)]);
  assert.doesNotMatch(texto,/52998224725|token-ficticio|senha-ficticia/);assert.match(texto,/HTTP 400/);
`));

test('400 genérico em ativo é erro técnico, não diagnóstico de rescisão',()=>executar(`
  erroCalculo={status:400,corpo:'Parametro DataInicial inválido: 52998224725'};
  const resultado=await servico.sincronizarFuncionariosAtivosSecullum(2026,10);
  assert.equal(resultado.status,'ERRO');assert.equal(resultado.quantidadeErros,1);assert.equal(resultado.quantidadePendencias,0);
  assert.doesNotMatch(JSON.stringify(resultado),/52998224725/);
`));

test('lote continua após erro técnico e nunca grava uma faixa sem receber a outra',()=>executar(`
  cadastrar();salvarImportacao(importacao());semSegundaFaixa=true;
  const antes=database.prepare('SELECT * FROM marcacoes_secullum').all();
  const incompleta=await servico.sincronizarFuncionariosAtivosSecullum(2026,10);
  assert.equal(incompleta.quantidadeSincronizados,0);assert.equal(incompleta.quantidadePendencias,1);
  assert.deepEqual(database.prepare('SELECT * FROM marcacoes_secullum').all(),antes);
  semSegundaFaixa=false;
  remotos.push({...remotos[0],Id:11,NumeroFolha:'TESTE2',Cpf:'52998224726',NumeroPis:'12345678902'});
  erroCalculo={status:400,cpf:'52998224725',corpo:'Outro parâmetro inválido'};
  const parcial=await servico.sincronizarFuncionariosAtivosSecullum(2026,10);
  assert.equal(parcial.status,'PARCIAL');assert.equal(parcial.quantidadeSincronizados,1);assert.equal(parcial.quantidadeErros,1);
`));

test('identificação ambígua ou datas cadastrais inválidas não permitem consultar outro contrato por engano',()=>executar(`
  remotos.push({...remotos[0],Id:11,NumeroFolha:'TESTE2'});
  const ambiguo=await servico.sincronizarFuncionariosAtivosSecullum(2026,10);
  assert.equal(ambiguo.quantidadePendencias,2);assert.equal(calculos().length,0);
  remotos=[remotos[0]];remotos[0].Demissao='2026-02-31';
  await assert.rejects(()=>servico.sincronizarFuncionariosAtivosSecullum(2026,10),/cadastral obrigatória falhou/);
  assert.equal(calculos().length,0);
`));

test('admissão no mês elimina a faixa anterior e preserva evidência pré-contratual',()=>executar(`
  const id=cadastrar();salvarImportacao(importacao('01/10/2026'));remotos[0].Admissao='2026-10-08';
  const resultado=await servico.sincronizarFuncionariosAtivosSecullum(2026,10);
  assert.deepEqual(calculos().map(c=>[c.DataInicial,c.DataFinal]),[['2026-10-08','2026-10-24']]);
  assert.equal(resultado.quantidadePendencias,1);
  const dia=calcularCompetenciaMensal(id,2026,10).dias.find(d=>d.data==='2026-10-01');
  assert.equal(dia.evidenciaForaContrato.tipo,'ANTES_ADMISSAO');assert.equal(dia.faltasMinutos,0);
`));

test('relatórios usam o corte empresarial 25 a 24; jornadas pós-desligamento também ficam fora dos totais',()=>executar(`
  const {gerarRelatorioFaltasMensal}=await import(${JSON.stringify(new URL('../dist/services/relatorio-faltas.service.js',import.meta.url).href)});
  const {gerarRelatorioMensal}=await import(${JSON.stringify(new URL('../dist/services/relatorio-mensal.service.js',import.meta.url).href)});
  const id=cadastrar();
  const dados=importacao('25/09/2026');
  dados.marcacoes[0]={...dados.marcacoes[0],entrada1:'FALTA',saida1:null,entrada2:null,saida2:null,horasNormais:'00:00',horasExtras:'00:00',faltas:'08:48'};
  salvarImportacao(dados);
  const competencia=calcularCompetenciaMensal(id,2026,10);
  assert.equal(competencia.competencia.inicio,'2026-09-25');assert.equal(competencia.competencia.fim,'2026-10-24');
  assert.equal(gerarRelatorioFaltasMensal(2026,10).faltas.filter(f=>f.data==='2026-09-25').length,1);
  const relatorio=gerarRelatorioMensal(2026,10);
  assert.equal(relatorio.competencia.inicio,'2026-09-25');
  const formacoes=await import(${JSON.stringify(new URL('../dist/database/formacao.repository.js',import.meta.url).href)});
  const jornadas=await import(${JSON.stringify(new URL('../dist/database/rastreador.repository.js',import.meta.url).href)});
  const equipeId=Number(database.prepare("INSERT INTO equipes(nome) VALUES ('Equipe simulação')").run().lastInsertRowid);
  const veiculoId=Number(database.prepare("INSERT INTO veiculos(placa) VALUES ('TST1A23')").run().lastInsertRowid);
  const formacao=formacoes.cadastrarFormacao({equipeId,liderId:id,veiculosIds:[veiculoId],integrantesIds:[],dataInicio:'2026-10-01',obras:[{servico:'CISTERNA',contratante:'Teste',dataInicio:'2026-10-01',dataFimPrevista:'2026-10-24'}]});
  jornadas.salvarJornadaRastreador({formacaoId:formacao.id,data:'2026-10-15',entrada1:'08:00',saida1:'12:00',entrada2:'13:00',saida2:'17:00',conferido:true});
  remotos[0].Demissao='2026-10-14';await servico.sincronizarFuncionariosAtivosSecullum(2026,10);
  const atual=calcularCompetenciaMensal(id,2026,10);
  assert.equal(atual.dias.find(d=>d.data==='2026-10-15').rastreador.horasMinutos,null);
  assert.equal(atual.resumo.horasRastreadorMinutos,0);
`));

test('marcação posterior retornada fora da faixa é preservada como evidência; CPF inválido não é enviado',()=>executar(`
  remotos[0].Demissao='2026-10-14';extraFora=true;
  const resultado=await servico.sincronizarFuncionariosAtivosSecullum(2026,10);
  assert.equal(resultado.quantidadePendencias,1);assert.ok(database.prepare("SELECT id FROM marcacoes_secullum WHERE data='2026-10-15'").get());
  remotos[0].Cpf='123';const tamanho=calculos().length;
  const recusado=await servico.sincronizarFuncionariosAtivosSecullum(2026,10);
  assert.equal(calculos().length,tamanho);assert.equal(recusado.quantidadePendencias,1);
`));

test('interface RH distingue sucesso, parcial, erro técnico e revisão',()=>{
  const html=readFileSync(new URL('../public/rh.html',import.meta.url),'utf8');
  const inicio=html.indexOf('function resumoSincronizacaoSecullum(');
  const fim=html.indexOf('formularioSincronizacao.addEventListener(',inicio);
  const contexto=vm.createContext({});vm.runInContext(html.slice(inicio,fim),contexto);
  for(const [status,sincronizados,revisoes,erros,esperado] of [
    ['SUCESSO',1,[],[],'Sincronização concluída'],['PARCIAL',1,[{motivo:'conferir'}],[],'Sincronização parcial'],
    ['PARCIAL',0,[{motivo:'conferir'}],[],'Pendência de conferência manual'],['ERRO',0,[],[{erro:'HTTP 400'}],'Erro técnico'],
  ]) assert.ok(contexto.resumoSincronizacaoSecullum({status,quantidadeSincronizados:sincronizados,pendencias:revisoes,erros},'10/2026').texto.includes(esperado));
});

test('API individual informa dispensa de consulta em vez de cartão sincronizado',async()=>{
  const fonte=stripTypeScriptTypes(readFileSync(new URL('../src/server.ts',import.meta.url),'utf8').replaceAll('\r\n','\n'));
  const caminho='/api/integracoes/secullum/sincronizar/:funcionarioId/:ano/:mes';
  const inicio=fonte.indexOf('app.post(\n  "'+caminho+'"'),fim=fonte.indexOf('\napp.',inicio+1);
  assert.ok(inicio>0&&fim>inicio);let handler,corpo;
  const aviso='Funcionário desligado em 23/09/2026; competência posterior ao vínculo. Consulta externa não realizada.';
  vm.runInNewContext(fonte.slice(inicio,fim),{app:{post:(_url,fn)=>handler=fn},console:{error(){}},
    sincronizarCompetenciaSecullum:async()=>({ignoradoPorDesligamento:true,aviso,evidenciasForaContrato:[]})});
  await handler({params:{funcionarioId:'1',ano:'2026',mes:'10'}},{json:b=>corpo=b});
  assert.equal(corpo.mensagem,aviso);assert.doesNotMatch(corpo.mensagem,/sincronizada com.*sucesso/);
});

for (const caso of ['Alex equivalente','André equivalente','Pedrinho equivalente','Flávio equivalente']) {
  test(`${caso}: histórico encerrado e vínculo futuro não criam falsa ambiguidade`,()=>executar(`
    remotos[0].Nome=${JSON.stringify(caso)};
    remotos[0].Admissao='2026-09-01';
    remotos.push({...remotos[0],Id:11,NumeroFolha:'ANTIGO',Admissao:'2020-01-01',Demissao:'2025-12-31'},
      {...remotos[0],Id:12,NumeroFolha:'FUTURO',Admissao:'2027-01-01'});
    const resultado=await servico.sincronizarFuncionariosAtivosSecullum(2026,10);
    assert.equal(resultado.quantidadePendencias,0);assert.equal(resultado.quantidadeSincronizados,1);
    assert.equal(calculos().length,2);
    const historico=listarItensSincronizacaoSecullum(resultado.sincronizacaoId);
    assert.match(historico[0].motivo,/Vínculo único elegível/);
    assert.doesNotMatch(JSON.stringify([resultado,historico]),/52998224725|12345678901|token-ficticio|senha-ficticia/);
  `));
}

test('histórico da mesma folha é resolvido pelo período, sem escolher por ordem ou recência',()=>executar(`
  remotos.push({...remotos[0],Id:11,Admissao:'2020-01-01',Demissao:'2025-12-31'});
  remotos.reverse();
  const resultado=await servico.sincronizarFuncionariosAtivosSecullum(2026,10);
  assert.equal(resultado.quantidadePendencias,0);assert.equal(resultado.quantidadeSincronizados,1);
  assert.equal(calculos().length,2);
`));

test('dois cadastros elegíveis da mesma folha sem cadastro local geram revisão manual',()=>executar(`
  remotos.push({...remotos[0],Id:11});
  const resultado=await servico.sincronizarFuncionariosAtivosSecullum(2026,10);
  assert.equal(resultado.quantidadePendencias,1);assert.equal(resultado.status,'PARCIAL');
  assert.equal(calculos().length,0);assert.equal(database.prepare('SELECT COUNT(*) AS n FROM funcionarios').get().n,0);
`));

test('PIS compartilhado com CPFs conflitantes e datas insuficientes exigem revisão, sem tentativas externas',()=>executar(`
  remotos.push({...remotos[0],Id:11,NumeroFolha:'TESTE2',Cpf:'52998224726'});
  const conflito=await servico.sincronizarFuncionariosAtivosSecullum(2026,10);
  assert.equal(conflito.quantidadePendencias,2);assert.equal(calculos().length,0);
  assert.doesNotMatch(JSON.stringify(conflito),/5299822472[56]|12345678901/);
  remotos[1].Cpf=remotos[0].Cpf;remotos[1].Admissao=null;remotos[1].Demissao=null;
  const insuficiente=await servico.sincronizarFuncionariosAtivosSecullum(2026,10);
  assert.equal(insuficiente.quantidadePendencias,2);assert.equal(calculos().length,0);
`));

test('desligado válido na competência anterior sincroniza somente seu intervalo; PIS resolve recontratação sem CPF',()=>executar(`
  remotos[0].Cpf=null;remotos[0].Admissao='2026-08-15';remotos[0].Demissao='2026-09-14';
  remotos.push({...remotos[0],Id:11,NumeroFolha:'ANTIGO',Admissao:'2020-01-01',Demissao:'2025-01-01'});
  const resultado=await servico.sincronizarFuncionariosAtivosSecullum(2026,9);
  assert.equal(resultado.quantidadePendencias,0);assert.equal(resultado.quantidadeSincronizados,1);
  assert.deepEqual(calculos().map(c=>[c.DataInicial,c.DataFinal]),[['2026-08-25','2026-08-31'],['2026-09-01','2026-09-14']]);
  assert.ok(calculos().every(c=>c.FuncionarioCpf===''&&c.FuncionarioPis==='12345678901'));
`));

test('decisão do RH exige observação, confirmação, versão atual e dia fora do contrato; cancelar/consultar não grava',()=>executar(`
  const id=cadastrar();salvarImportacao(importacao());remotos[0].Demissao='2026-10-14';
  await servico.sincronizarFuncionariosAtivosSecullum(2026,10);
  const estado=estadoEvidenciaContrato(id,'2026-10-15');
  const decisao={decisao:'CONFIRMAR_FORA_CONTRATO',observacao:'Rescisão efetiva em 14/10/2026; batida posterior não será contabilizada.',confirmar:true,revisao:estado.revisao};
  assert.equal(database.prepare('SELECT COUNT(*) AS n FROM decisoes_evidencias_contrato').get().n,0);
  for(const alteracao of [{observacao:''},{observacao:'  '},{confirmar:false},{confirmar:'true'},{revisao:'antiga'},{decisao:'VALIDAR_PONTO'},
    {observacao:'Documento 529.982.247-25'},{observacao:'token secreto'}])assert.throws(()=>registrarDecisaoEvidencia(id,'2026-10-15',{...decisao,...alteracao}));
  assert.throws(()=>registrarDecisaoEvidencia(id,'2026-10-14',decisao),/fora do contrato/);
  const antes=database.prepare('SELECT * FROM marcacoes_secullum').all();
  const contrato=database.prepare('SELECT * FROM funcionarios WHERE id=?').get(id);
  const pendente=registrarDecisaoEvidencia(id,'2026-10-15',{...decisao,decisao:'MANTER_PENDENTE',confirmar:false});
  assert.equal(pendente.conferida,false);assert.equal(pendente.historico.length,1);
  const conferida=registrarDecisaoEvidencia(id,'2026-10-15',decisao);
  assert.equal(conferida.conferida,true);assert.equal(conferida.historico.length,2);
  assert.ok(conferida.historico[0].responsavel);assert.ok(conferida.historico[0].criadoEm);
  assert.deepEqual(database.prepare('SELECT * FROM marcacoes_secullum').all(),antes);
  assert.deepEqual(database.prepare('SELECT * FROM funcionarios WHERE id=?').get(id),contrato);
  const comp=calcularCompetenciaMensal(id,2026,10),dia=comp.dias.find(d=>d.data==='2026-10-15');
  assert.equal(dia.evidenciaForaContrato.conferida,true);assert.equal(dia.entrada1,'07:00');assert.equal(dia.horasRegistradasMinutos,0);
  assert.equal(dia.faltasMinutos,0);assert.equal(dia.cargaObrigatoriaMinutos,0);assert.equal(dia.precisaRevisao,false);
  assert.ok(!comp.conferencia.diasParaRevisar.includes('2026-10-15'));
  inicializarBanco();assert.equal(estadoEvidenciaContrato(id,'2026-10-15').conferida,true);
`));

test('falha na auditoria desfaz decisão e nova batida ou alteração contratual invalida a conferência antiga',()=>executar(`
  const id=cadastrar();salvarImportacao(importacao());remotos[0].Demissao='2026-10-14';await servico.sincronizarFuncionariosAtivosSecullum(2026,10);
  const dados=()=>({decisao:'CONFIRMAR_FORA_CONTRATO',observacao:'Rescisão conferida; manter exclusão dos cálculos.',confirmar:true,revisao:estadoEvidenciaContrato(id,'2026-10-15').revisao});
  database.exec("CREATE TRIGGER falhar_decisao AFTER INSERT ON decisoes_evidencias_contrato BEGIN SELECT RAISE(ABORT,'falha simulada'); END");
  assert.throws(()=>registrarDecisaoEvidencia(id,'2026-10-15',dados()),/falha simulada/);
  assert.equal(estadoEvidenciaContrato(id,'2026-10-15').historico.length,0);
  database.exec('DROP TRIGGER falhar_decisao');registrarDecisaoEvidencia(id,'2026-10-15',dados());
  database.exec("UPDATE marcacoes_secullum SET entrada_1_original='06:00' WHERE data='2026-10-15'");
  assert.equal(estadoEvidenciaContrato(id,'2026-10-15').conferida,false);
  registrarDecisaoEvidencia(id,'2026-10-15',dados());database.prepare("UPDATE funcionarios SET desligamento='2026-10-13' WHERE id=?").run(id);
  assert.equal(estadoEvidenciaContrato(id,'2026-10-15').conferida,false);
`));

test('cartão externo indisponível não bloqueia revisão já decidida, preserva todos os registros e informa ausência de cartão local',()=>executar(`
  const id=cadastrar();salvarImportacao(importacao());remotos[0].Demissao='2026-10-14';
  erroCalculo={status:400,corpo:'Funcionário não localizado: 52998224725 token-ficticio'};
  const antes=database.prepare('SELECT * FROM marcacoes_secullum').all();
  const pendente=await servico.sincronizarFuncionariosAtivosSecullum(2026,10);
  assert.equal(pendente.quantidadePendencias,1);assert.equal(pendente.quantidadeSincronizados,0);
  assert.match(pendente.pendencias[0].motivo,/Cartão externo indisponível após desligamento/);
  registrarDecisaoEvidencia(id,'2026-10-15',{decisao:'CONFIRMAR_FORA_CONTRATO',confirmar:true,observacao:'Rescisão efetiva em 14/10/2026; evidência posterior excluída.',revisao:estadoEvidenciaContrato(id,'2026-10-15').revisao});
  const decidido=await servico.sincronizarFuncionariosAtivosSecullum(2026,10);
  assert.equal(decidido.quantidadePendencias,0);assert.equal(decidido.quantidadeSincronizados,0);
  assert.equal(decidido.quantidadeIgnorados,1);assert.match(decidido.ignorados[0].motivo,/registros locais preservados/);
  assert.deepEqual(database.prepare('SELECT * FROM marcacoes_secullum').all(),antes);
  assert.doesNotMatch(JSON.stringify([decidido,listarItensSincronizacaoSecullum(decidido.sincronizacaoId)]),/52998224725|token-ficticio/);
  const semLocal=await servico.sincronizarFuncionariosAtivosSecullum(2026,8);
  assert.equal(semLocal.quantidadePendencias,1);assert.match(semLocal.pendencias[0].motivo,/Não há cartão local.*relatório.origem/);
`));

test('interface de conferência mantém cancelar sem gravação e o selo de evidência conferida',()=>{
  const html=readFileSync(new URL('../public/competencia.html',import.meta.url),'utf8');
  assert.match(html,/Fora do contrato — conferido/);assert.match(html,/id="observacao-evidencia" required/);
  assert.match(html,/cancelar-evidencia"\).addEventListener\("click", \(\) => dialogEvidencia.close\(\)\)/);
  assert.match(html,/dados.decisao === "CONFIRMAR_FORA_CONTRATO" && !dados.confirmar/);
});

test('decisão libera bloqueio causado só pela evidência e nunca altera fechamento histórico',()=>executar(`
  const {fecharCompetenciaMensal}=await import(${JSON.stringify(new URL('../dist/services/fechamento.service.js',import.meta.url).href)});
  const id=cadastrar();salvarImportacao(importacao());
  remotos[0].Admissao='2026-10-14';remotos[0].Demissao='2026-10-14';
  await servico.sincronizarFuncionariosAtivosSecullum(2026,10);
  assert.equal(calcularCompetenciaMensal(id,2026,10).conferencia.completa,false);
  const decisao={decisao:'CONFIRMAR_FORA_CONTRATO',confirmar:true,observacao:'Rescisão conferida. Batida posterior excluída dos cálculos.',revisao:estadoEvidenciaContrato(id,'2026-10-15').revisao};
  registrarDecisaoEvidencia(id,'2026-10-15',decisao);
  assert.equal(calcularCompetenciaMensal(id,2026,10).conferencia.completa,true);
  fecharCompetenciaMensal(id,2026,10);
  const antes=database.prepare('SELECT * FROM fechamentos_mensais').all();
  assert.throws(()=>registrarDecisaoEvidencia(id,'2026-10-15',{...decisao,decisao:'MANTER_PENDENTE'}),/já está fechada/);
  assert.deepEqual(database.prepare('SELECT * FROM fechamentos_mensais').all(),antes);
`));

test('conferência não muda totais do relatório mensal, faltas ou Excel; batida pós-rescisão continua zero',()=>executar(`
  const {gerarRelatorioMensal}=await import(${JSON.stringify(new URL('../dist/services/relatorio-mensal.service.js',import.meta.url).href)});
  const {gerarRelatorioFaltasMensal}=await import(${JSON.stringify(new URL('../dist/services/relatorio-faltas.service.js',import.meta.url).href)});
  const {gerarExcelRelatorioMensal}=await import(${JSON.stringify(new URL('../dist/services/relatorio-excel.service.js',import.meta.url).href)});
  const {default:ExcelJS}=await import(${JSON.stringify(new URL('../node_modules/exceljs/excel.js',import.meta.url).href)});
  const id=cadastrar();salvarImportacao(importacao());remotos[0].Demissao='2026-10-14';
  await servico.sincronizarFuncionariosAtivosSecullum(2026,10);
  database.prepare('INSERT INTO configuracoes_funcionario(funcionario_id,usa_rastreador) VALUES (?,1) ON CONFLICT(funcionario_id) DO UPDATE SET usa_rastreador=1').run(id);
  const antes=calcularCompetenciaMensal(id,2026,10).resumo;
  const relatorioAntes=gerarRelatorioMensal(2026,10),faltasAntes=gerarRelatorioFaltasMensal(2026,10);
  registrarDecisaoEvidencia(id,'2026-10-15',{decisao:'CONFIRMAR_FORA_CONTRATO',confirmar:true,observacao:'Rescisão conferida; batida posterior excluída.',revisao:estadoEvidenciaContrato(id,'2026-10-15').revisao});
  assert.deepEqual(calcularCompetenciaMensal(id,2026,10).resumo,antes);
  assert.deepEqual(gerarRelatorioFaltasMensal(2026,10),faltasAntes);
  assert.deepEqual(gerarRelatorioMensal(2026,10).totais,relatorioAntes.totais);
  const wb=new ExcelJS.Workbook();await wb.xlsx.load(await gerarExcelRelatorioMensal(2026,10));
  const aba=wb.worksheets.find(s=>s.name!=='RESUMO'&&s.name!=='TOTAL EFETIVO');assert.ok(aba);
  let encontrou=false;aba.eachRow(row=>{if(String(row.getCell(1).value).startsWith('15/10/2026')){
    const valor=row.getCell(6).value;
    assert.equal(valor instanceof Date ? (valor.getTime()-Date.UTC(1899,11,30))/86400000 : valor,0);
    encontrou=true;
  }});
  assert.equal(encontrou,true);
`));

test('mais de um banco autorizado exige revisão sem escolher empresa ou consultar cartões',()=>executar(`
  bancosRemotos=2;
  const resultado=await servico.sincronizarFuncionariosAtivosSecullum(2026,10);
  assert.equal(resultado.status,'PARCIAL');assert.equal(resultado.quantidadePendencias,1);assert.equal(resultado.quantidadeErros,0);
  assert.equal(calculos().length,0);assert.match(resultado.pendencias[0].motivo,/Mais de um banco/);
`));

test('consulta individual registra regra sem identificadores pessoais no histórico e ausência do cadastro remoto preserva locais',()=>executar(`
  const id=cadastrar();salvarImportacao(importacao());
  await servico.sincronizarCompetenciaSecullum(id,2026,10);
  const h=listarSincronizacoesSecullum()[0];assert.equal(h.tipo,'INDIVIDUAL');
  assert.match(listarItensSincronizacaoSecullum(h.id)[0].motivo,/Vínculo único elegível/);
  assert.doesNotMatch(JSON.stringify(listarItensSincronizacaoSecullum(h.id)),/52998224725|12345678901/);
  database.prepare("UPDATE funcionarios SET desligamento='2026-10-14',ativo=0 WHERE id=?").run(id);
  remotos=[{...remotos[0],Id:22,NumeroFolha:'OUTRA',Cpf:'52998224726',NumeroPis:'12345678902'}];
  const antes=database.prepare('SELECT * FROM marcacoes_secullum WHERE funcionario_id=?').all(id);
  const resultado=await servico.sincronizarCompetenciaSecullum(id,2026,10);
  assert.equal(resultado.cartaoExternoIndisponivel,true);assert.equal(resultado.marcacoesSincronizadas,0);
  assert.deepEqual(database.prepare('SELECT * FROM marcacoes_secullum WHERE funcionario_id=?').all(id),antes);
`));

test('evidência somente em ajuste individual do Rastreador pode ser conferida sem entrar em horas',()=>executar(`
  const formacoes=await import(${JSON.stringify(new URL('../dist/database/formacao.repository.js',import.meta.url).href)});
  const id=cadastrar();
  const equipeId=Number(database.prepare("INSERT INTO equipes(nome) VALUES ('Equipe simulação')").run().lastInsertRowid);
  const veiculoId=Number(database.prepare("INSERT INTO veiculos(placa) VALUES ('TST1A23')").run().lastInsertRowid);
  const f=formacoes.cadastrarFormacao({equipeId,liderId:id,integrantesIds:[id],veiculosIds:[veiculoId],dataInicio:'2026-10-01',obras:[{servico:'Teste',contratante:'Cliente',dataInicio:'2026-10-01',dataFimPrevista:'2026-10-24'}]});
  const jornadaId=Number(database.prepare("INSERT INTO jornadas_rastreador(formacao_id,data) VALUES (?,'2026-10-15')").run(f.id).lastInsertRowid);
  database.prepare("INSERT INTO ajustes_rastreador_funcionario(jornada_rastreador_id,funcionario_id,entrada_1,saida_1) VALUES (?,?,'08:00','12:00')").run(jornadaId,id);
  database.prepare("UPDATE funcionarios SET desligamento='2026-10-14',ativo=0 WHERE id=?").run(id);
  const antes=estadoEvidenciaContrato(id,'2026-10-15');assert.equal(antes.temEvidencia,true);
  registrarDecisaoEvidencia(id,'2026-10-15',{decisao:'CONFIRMAR_FORA_CONTRATO',confirmar:true,observacao:'Rescisão conferida; evidência posterior excluída.',revisao:antes.revisao});
  const dia=calcularCompetenciaMensal(id,2026,10).dias.find(d=>d.data==='2026-10-15');
  assert.equal(dia.evidenciaForaContrato.conferida,true);assert.equal(dia.precisaRevisao,false);assert.equal(dia.horasRegistradasMinutos,0);
  assert.equal(dia.rastreador.entrada1,'08:00');assert.equal(dia.rastreador.horasMinutos,null);
`));
