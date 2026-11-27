import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';

// Cada cenário tem seu próprio banco, sem integrações ou arquivos da empresa.
function executar(cenario) {
  const pasta = mkdtempSync(join(tmpdir(), 'ljcore-integracao-operacional-rh-'));
  const modulo = nome => JSON.stringify(new URL(`../dist/${nome}.js`, import.meta.url).href);
  try {
    const resultado = spawnSync(process.execPath, ['--input-type=module', '-e', `
      import assert from 'node:assert/strict';
      const { database, inicializarBanco } = await import(${modulo('database/database')});
      const formacoes = await import(${modulo('database/formacao.repository')});
      const planos = await import(${modulo('database/obra-planejada.repository')});
      const exclusoes = await import(${modulo('database/exclusao-operacional.repository')});
      const relatorios = await import(${modulo('services/relatorio-operacional.service')});
      const evidencias = await import(${modulo('services/evidencia-contrato.service')});
      const { calcularCompetenciaMensal } = await import(${modulo('services/competencia.service')});
      const { salvarJornadaRastreador } = await import(${modulo('database/rastreador.repository')});
      globalThis.fetch = () => { throw new Error('Integração externa não permitida neste teste.'); };
      process.env.BACKUP_DESTINO_EXTERNO='';
      inicializarBanco();
      const equipeId = Number(database.prepare("INSERT INTO equipes(nome) VALUES ('Equipe simulada')").run().lastInsertRowid);
      const funcionarioId = Number(database.prepare("INSERT INTO funcionarios(nome,numero_folha,admissao) VALUES ('Pessoa simulada','TESTE-INTEGRACAO','2026-01-01')").run().lastInsertRowid);
      const veiculoId = Number(database.prepare("INSERT INTO veiculos(placa) VALUES ('TST1A23')").run().lastInsertRowid);
      const planejar = (extra = {}) => planos.cadastrarObraPlanejada({ contratante:'Cliente simulado', servico:'CISTERNA', tipoFluxo:'ENTREGA_COM_MONTAGEM', ...extra });
      const escalar = (plano, tipoExecucao = 'ENTREGA', data = '2026-10-15') => formacoes.cadastrarFormacao({
        equipeId, liderId:funcionarioId, integrantesIds:[], veiculosIds:[veiculoId], tipoExecucao,
        dataInicio:data, confirmarConflitos:true,
        obras:[{ obraPlanejadaId:plano.id, obraPlanejadaVersao:plano.versao, servico:plano.servico,
          contratante:plano.contratante, dataInicio:data, dataFimPrevista:data }],
      });
      const concluir = (f, resultado = 'COMPLETA') => {
        const atual = formacoes.registrarResultadosEtapas(f.id, { revisaoObras:formacoes.buscarFormacaoPorId(f.id).revisaoObras,
          obras:[{ obraId:f.obras[0].id, resultado, materialEntregue:'Fundo e ferragem', confirmarEntregaParcial:true }] });
        return formacoes.encerrarFormacao(f.id, f.dataInicio, null, null, { confirmarPendencias:true, revisaoObras:atual.revisaoObras });
      };
      const linhas = tabela => database.prepare('SELECT * FROM '+tabela+' ORDER BY id').all();
      const prepararEvidencia = () => {
        database.prepare("UPDATE funcionarios SET desligamento='2026-10-14',ativo=0 WHERE id=?").run(funcionarioId);
        const cartaoId = Number(database.prepare("INSERT INTO cartoes_importados(funcionario_id,arquivo_original,periodo_inicio,periodo_fim) VALUES (?,'SIMULADO','2026-09-24','2026-10-25')").run(funcionarioId).lastInsertRowid);
        database.prepare("INSERT INTO marcacoes_secullum(cartao_id,funcionario_id,data,entrada_1,saida_1,entrada_1_original,saida_1_original,horas_normais_minutos) VALUES (?,?,'2026-10-15','08:00','12:00','08:00','12:00',240)").run(cartaoId,funcionarioId);
        return evidencias.registrarDecisaoEvidencia(funcionarioId,'2026-10-15',{
          decisao:'CONFIRMAR_FORA_CONTRATO', confirmar:true, observacao:'Rescisão conferida; evidência posterior excluída dos cálculos.',
          revisao:evidencias.estadoEvidenciaContrato(funcionarioId,'2026-10-15').revisao,
        });
      };
      ${cenario}
      assert.equal(database.prepare('PRAGMA foreign_key_check').all().length, 0);
      database.close();
    `], { cwd:pasta, encoding:'utf8' });
    assert.equal(resultado.status, 0, resultado.stderr || resultado.stdout);
  } finally {
    rmSync(pasta, { recursive:true, force:true });
  }
}

test('migração de base operacional conserva entregas, montagem, materiais e auditoria ao adicionar decisões de RH', () => executar(`
  const plano = planejar(); concluir(escalar(plano)); concluir(escalar(planos.buscarObraPlanejada(plano.id),'MONTAGEM_INSTALACAO'));
  const descartavel = escalar(planejar()), selecao = {escopo:'ISOLADA'};
  const previa = exclusoes.previaExclusaoOperacional(descartavel.id,selecao);
  exclusoes.excluirOperacional(descartavel.id,{...selecao,revisao:previa.revisao,confirmar:true,palavra:'EXCLUIR'});
  // Estado relevante da develop anterior: fluxo operacional presente e tabela de decisões ausente.
  database.exec('DROP TABLE decisoes_evidencias_contrato');
  const tabelas = ['funcionarios','obras_planejadas','formacoes_equipe','obras_formacao','historico_obras_planejadas','historico_formacoes_equipe','exclusoes_operacionais'];
  const antes = tabelas.map(linhas);
  inicializarBanco(); inicializarBanco();
  assert.deepEqual(tabelas.map(linhas),antes);
  assert.equal(planos.buscarObraPlanejada(plano.id).fluxo.situacaoGeral,'OBRA_CONCLUIDA');
  assert.deepEqual(linhas('decisoes_evidencias_contrato'),[]);
  assert.ok(database.prepare("SELECT 1 FROM sqlite_master WHERE type='index' AND name='indice_decisoes_evidencias_contrato'").get());
  assert.equal(prepararEvidencia().conferida,true);
`));

test('migração de base RH conserva batidas, decisão e escalação legada ao adicionar colunas de entrega', () => executar(`
  const plano = planos.cadastrarObraPlanejada({contratante:'Legado',servico:'MONTAGEM'});
  const antiga = escalar(plano,'MONTAGEM_INSTALACAO');
  formacoes.alterarConclusaoObra(antiga.id,antiga.obras[0].id,true);
  formacoes.encerrarFormacao(antiga.id,'2026-10-15'); prepararEvidencia();
  // Estado relevante da fix anterior: decisões de RH presentes, sem colunas/auditoria de entregas.
  database.exec('DROP INDEX indice_entrega_origem_obra; DROP TABLE exclusoes_operacionais');
  for (const [tabela,colunas] of [
    ['obras_formacao',['entrega_origem_obra_id','resultado_etapa','material_entregue','observacao_etapa']],
    ['formacoes_equipe',['tipo_execucao','modalidade_entrega','operador_entrega']],
    ['obras_planejadas',['tipo_fluxo','modalidade_entregas','fluxo_gerenciado']],
  ]) for (const coluna of colunas) database.exec('ALTER TABLE '+tabela+' DROP COLUMN '+coluna);
  const tabelas = ['funcionarios','marcacoes_secullum','cartoes_importados','decisoes_evidencias_contrato','historico_formacoes_equipe','historico_obras_planejadas'];
  const antes = tabelas.map(linhas), obraAntes = linhas('obras_formacao')[0], formacaoAntes = linhas('formacoes_equipe')[0], planoAntes = linhas('obras_planejadas')[0];
  inicializarBanco(); inicializarBanco();
  assert.deepEqual(tabelas.map(linhas),antes);
  for (const [tabela,anterior] of [['obras_formacao',obraAntes],['formacoes_equipe',formacaoAntes],['obras_planejadas',planoAntes]]) {
    const atual = linhas(tabela)[0];
    assert.deepEqual(Object.fromEntries(Object.keys(anterior).map(chave=>[chave,atual[chave]])),{...anterior});
  }
  assert.equal(linhas('formacoes_equipe')[0].tipo_execucao,'MONTAGEM_INSTALACAO');
  assert.equal(linhas('obras_formacao')[0].resultado_etapa,null);
  assert.equal(planos.buscarObraPlanejada(plano.id).fluxoGerenciado,false);
  assert.equal(formacoes.buscarFormacaoPorId(antiga.id).obras[0].concluida,true);
  assert.equal(evidencias.estadoEvidenciaContrato(funcionarioId,'2026-10-15').conferida,true);
  assert.equal(calcularCompetenciaMensal(funcionarioId,2026,10).dias.find(d=>d.data==='2026-10-15').horasRegistradasMinutos,0);
  assert.deepEqual(linhas('exclusoes_operacionais'),[]);
`));

test('entrega/montagem e jornada pós-contrato coexistem sem somar horas; exclusão protege auditoria do RH', () => executar(`
  const plano = planejar(), entrega = escalar(plano);
  salvarJornadaRastreador({formacaoId:entrega.id,data:'2026-10-15',entrada1:'08:00',saida1:'12:00',conferido:true});
  concluir(entrega);
  assert.equal(relatorios.gerarRelatorioOperacional().resumo.entregasCompletas,1);
  assert.equal(relatorios.gerarRelatorioOperacional().resumo.obrasConcluidas,0);
  const montagem = escalar(planos.buscarObraPlanejada(plano.id),'MONTAGEM_INSTALACAO','2026-10-16'); concluir(montagem);
  assert.equal(relatorios.gerarRelatorioOperacional().resumo.obrasConcluidas,1);
  prepararEvidencia();
  const dia = calcularCompetenciaMensal(funcionarioId,2026,10).dias.find(d=>d.data==='2026-10-15');
  assert.equal(dia.evidenciaForaContrato.conferida,true); assert.equal(dia.horasRegistradasMinutos,0);
  assert.equal(dia.faltasMinutos,0); assert.equal(dia.cargaObrigatoriaMinutos,0);
  assert.equal(dia.rastreador.horasMinutos,null); assert.equal(dia.rastreador.entrada1,'08:00');
  const tabelas = ['decisoes_evidencias_contrato','marcacoes_secullum','jornadas_rastreador','formacoes_equipe','obras_formacao'];
  const antes = tabelas.map(linhas), selecao = {escopo:'CADEIA',obraPlanejadaId:plano.id};
  const previa = exclusoes.previaExclusaoOperacional(entrega.id,selecao);
  assert.match(previa.bloqueios.join(' '),/Rastreador/);
  assert.throws(()=>exclusoes.excluirOperacional(entrega.id,{...selecao,revisao:previa.revisao,palavra:'EXCLUIR',confirmar:true}),/Rastreador/);
  assert.deepEqual(tabelas.map(linhas),antes);
`));

test('rotas reais de entrega, relatório e conferência contratual ficam disponíveis juntas', () => executar(`
  const {readFileSync} = await import('node:fs'), {stripTypeScriptTypes} = await import('node:module'), vm = await import('node:vm');
  const fonte = stripTypeScriptTypes(readFileSync(new URL(${JSON.stringify(new URL('../src/server.ts',import.meta.url).href)}),'utf8').replaceAll('\\r\\n','\\n'));
  const handlers = new Map(), app = Object.fromEntries(['get','post','patch','delete'].map(metodo=>[metodo,(url,fn)=>{
    const chave=metodo.toUpperCase()+' '+url; assert.equal(handlers.has(chave),false,'Rota duplicada: '+chave); handlers.set(chave,fn);
  }]));
  const inicio = fonte.indexOf('app.get("/api/funcionarios/:id/evidencias-fora-contrato/:data"');
  const fim = fonte.indexOf('app.get(\\n  "/api/formacoes/periodo/:inicio/:fim"',inicio);
  assert.ok(inicio>=0&&fim>inicio);
  vm.runInNewContext(fonte.slice(inicio,fim),{app,Error,...evidencias,...formacoes,...planos,...exclusoes,...relatorios});
  const chamar = (metodo,url,req) => {
    const res = {codigo:200,status(n){this.codigo=n;return this;},json(body){this.body=body;return this;}};
    handlers.get(metodo+' '+url)(req,res); return res;
  };
  prepararEvidencia();
  const estado = chamar('GET','/api/funcionarios/:id/evidencias-fora-contrato/:data',{params:{id:String(funcionarioId),data:'2026-10-15'}});
  assert.equal(estado.codigo,200); assert.equal(estado.body.conferida,true);
  const decisao = chamar('POST','/api/funcionarios/:id/evidencias-fora-contrato/:data',{
    params:{id:String(funcionarioId),data:'2026-10-15'},body:{decisao:'MANTER_PENDENTE',observacao:'Solicitada nova conferência interna.',revisao:estado.body.revisao},
  });
  assert.equal(decisao.codigo,200); assert.equal(decisao.body.conferida,false);
  const plano=planejar(), criacao=chamar('POST','/api/formacoes',{body:{equipeId,liderId:null,integrantesIds:[],veiculosIds:[],tipoExecucao:'ENTREGA',
    modalidadeEntrega:'TRANSPORTADORA',operadorEntrega:'Transportadora simulada',obras:[{obraPlanejadaId:plano.id,obraPlanejadaVersao:plano.versao,
      servico:plano.servico,contratante:plano.contratante,dataInicio:'2026-10-15',dataFimPrevista:'2026-10-15'}]}});
  assert.equal(criacao.codigo,201); assert.equal(criacao.body.formacao.tipoExecucao,'ENTREGA'); assert.equal(criacao.body.formacao.liderId,null);
  const f=criacao.body.formacao, resultado=chamar('PATCH','/api/formacoes/:id/resultados-etapas',{params:{id:String(f.id)},
    body:{revisaoObras:f.revisaoObras,obras:[{obraId:f.obras[0].id,resultado:'COMPLETA'}]}});
  assert.equal(resultado.codigo,200);
  formacoes.encerrarFormacao(f.id,'2026-10-15',null,null,{revisaoObras:resultado.body.formacao.revisaoObras});
  const relatorio=chamar('GET','/api/relatorios/operacional',{query:{etapa:'ENTREGA'}});
  assert.equal(relatorio.codigo,200); assert.equal(relatorio.body.resumo.entregasCompletas,1); assert.equal(relatorio.body.resumo.obrasConcluidas,0);
  const invalida=chamar('POST','/api/formacoes',{body:{equipeId,liderId:funcionarioId,integrantesIds:[],veiculosIds:[veiculoId],tipoExecucao:'MONTAGEM_INSTALACAO',
    equipeTerceirizada:'true',obras:[{servico:'MONTAGEM',contratante:'Teste',dataInicio:'2026-10-15',dataFimPrevista:'2026-10-15'}]}});
  assert.equal(invalida.codigo,400); assert.match(invalida.body.erro,/controles de terceirização/);
`));
