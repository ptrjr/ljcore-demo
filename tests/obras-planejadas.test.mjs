import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";

function executar(cenario) {
  const pasta = mkdtempSync(join(tmpdir(), "ljcore-planejamento-"));
  const modulo = nome => JSON.stringify(new URL(`../dist/${nome}.js`, import.meta.url).href);
  try {
    const resultado = spawnSync(process.execPath, ["--input-type=module", "-e", `
      import assert from "node:assert/strict";
      const { database, inicializarBanco } = await import(${modulo("database/database")});
      const planos = await import(${modulo("database/obra-planejada.repository")});
      const formacoes = await import(${modulo("database/formacao.repository")});
      process.env.BACKUP_DESTINO_EXTERNO='';
      inicializarBanco();
      const dados = {nome:'Instalação de geomembrana',contratante:'Empresa A',servico:'LAGOA',
        dataInicio:'2026-10-19',dataFimPrevista:'2026-10-25',localizacaoNome:'Linha São Pedro',
        localizacaoUrl:'https://maps.example/AbC?q=XyZ',observacoes:'Levar lona',escalacoesNecessarias:2};
      const planejada = planos.cadastrarObraPlanejada(dados);
      const equipeId = Number(database.prepare("INSERT INTO equipes (nome) VALUES ('Equipe teste')").run().lastInsertRowid);
      const veiculos = ['ABC1D23','XYZ4E56'].map(placa=>Number(database.prepare('INSERT INTO veiculos (placa) VALUES (?)').run(placa).lastInsertRowid));
      const lideres = ['Líder um','Líder dois'].map(nome=>Number(database.prepare('INSERT INTO funcionarios (nome) VALUES (?)').run(nome).lastInsertRowid));
      const obra = (p = planejada) => ({nome:p.nome,servico:p.servico,contratante:p.contratante,localizacaoNome:p.localizacaoNome,
        localizacaoUrl:p.localizacaoUrl,observacoes:p.observacoes,dataInicio:p.dataInicio,dataFimPrevista:p.dataFimPrevista,
        obraPlanejadaId:p.id,obraPlanejadaVersao:p.versao});
      const escalar = (indice=0,obras=[obra()],extra={}) => formacoes.cadastrarFormacao({equipeId,liderId:lideres[indice],
        integrantesIds:[lideres[indice]],veiculosIds:[veiculos[indice]],dataInicio:obras[0].dataInicio,obras,...extra});
      const ler = () => planos.buscarObraPlanejada(planejada.id);
      ${cenario}
      database.close();
    `], { cwd: pasta, encoding: "utf8" });
    assert.equal(resultado.status, 0, resultado.stderr || resultado.stdout);
  } finally { rmSync(pasta, { recursive: true, force: true }); }
}

test("equipe extra mantém análise, Excel e conflitos independentes da obra original", () => executar(`
  const original=escalar();
  const extra=escalar(1,[{...obra(),equipeExtra:true}]);
  assert.equal(extra.obras[0].equipeExtra,true);
  assert.equal(extra.obras[0].reescalaObraId,null);
  assert.equal(extra.rastreamento.aplicavel,true);
  assert.deepEqual(new Set(formacoes.listarFormacoesAtivasNaData('2026-10-20').map(f=>f.id)),new Set([original.id,extra.id]));
  assert.throws(()=>escalar(0,[{...obra(),equipeExtra:true}],{confirmarConflitos:true}),e=>e.conflitos.some(c=>c.tipo==='VEICULO') && e.conflitos.some(c=>c.tipo==='FUNCIONARIO'));
  const editada=formacoes.atualizarFormacao(extra.id,{observacoes:'Reforço'});
  assert.equal(editada.obras[0].equipeExtra,true);
  inicializarBanco(); inicializarBanco();
  assert.equal(formacoes.buscarFormacaoPorId(extra.id).obras[0].equipeExtra,true);
  const {criarPlanilhaEscalacoes}=await import(${JSON.stringify(new URL('../dist/services/relatorio-excel.service.js', import.meta.url).href)});
  const {default:ExcelJS}=await import(${JSON.stringify(new URL('../node_modules/exceljs/excel.js', import.meta.url).href)});
  const workbook=new ExcelJS.Workbook();
  criarPlanilhaEscalacoes(workbook,2026,10);
  const copia=new ExcelJS.Workbook();await copia.xlsx.load(await workbook.xlsx.writeBuffer());
  const linhas=copia.getWorksheet('ESCALAÇÕES').getSheetValues().slice(2);
  assert.equal(linhas.length,2);
  assert.deepEqual(linhas.map(l=>l[1]),[original.id,extra.id]);
  assert.equal(linhas[1][2],'EQUIPE EXTRA');
  assert.equal(linhas[1][3],planejada.id);
  assert.equal(linhas[1][5],extra.obras[0].contratante);
  assert.match(linhas[1][10],/XYZ4E56/);
  assert.equal(linhas[1][11],extra.liderNome);
  assert.throws(()=>formacoes.atualizarFormacao(original.id,{veiculosIds:[veiculos[1]],confirmarConflitos:true}),e=>e.conflitos.some(c=>c.tipo==='VEICULO'));
  const terceirizada=escalar(0,[{...obra(),equipeExtra:true}],{equipeTerceirizada:true,veiculoTerceirizado:true,liderId:null,integrantesIds:[],veiculosIds:[]});
  assert.equal(terceirizada.rastreamento.aplicavel,false);
  assert.ok(!formacoes.listarFormacoesAtivasNaData('2026-10-20').some(f=>f.id===terceirizada.id));
  const {cadastrarTerceirizado}=await import(${JSON.stringify(new URL('../dist/database/terceirizado.repository.js', import.meta.url).href)});
  const terceiro=cadastrarTerceirizado('Diarista');
  const mista=formacoes.atualizarFormacao(extra.id,{equipeTerceirizada:true,terceirizadosIds:[terceiro.id]});
  assert.equal(mista.rastreamento.aplicavel,true);
  assert.deepEqual(mista.integrantes.map(i=>i.id),[lideres[1]]);
  const soTerceiros=formacoes.atualizarFormacao(extra.id,{liderId:null,integrantesIds:[]});
  assert.equal(soTerceiros.rastreamento.aplicavel,false);
  assert.ok(!formacoes.listarFormacoesAtivasNaData('2026-10-20').some(f=>f.id===extra.id));
  formacoes.alterarSituacaoFormacao(extra.id,'CANCELADA');
  assert.equal(formacoes.buscarFormacaoPorId(original.id).situacaoExecucao,original.situacaoExecucao);
  assert.deepEqual(formacoes.listarFormacoesAtivasNaData('2026-10-20').map(f=>f.id),[original.id]);
`));

test("cliente e serviço bastam para cadastrar sem previsão; datas são obrigatórias apenas ao escalar", () => executar(`
  const semPeriodo=planos.cadastrarObraPlanejada({contratante:'Cliente sem data',servico:'CISTERNA',localizacaoNome:'Maravilha'});
  assert.equal(semPeriodo.nome,'CISTERNA');
  assert.equal(semPeriodo.dataInicio,null);
  assert.equal(semPeriodo.dataFimPrevista,null);
  assert.equal(semPeriodo.status,'PENDENTE');
  assert.ok(planos.listarObrasPlanejadas({disponiveis:true}).some(o=>o.id===semPeriodo.id));
  assert.ok(planos.listarObrasPlanejadas({inicio:'2027-01-01',fim:'2027-01-07',disponiveis:true}).some(o=>o.id===semPeriodo.id));
  assert.throws(()=>escalar(0,[obra(semPeriodo)]),/data inicial/);
  const f=escalar(0,[{...obra(semPeriodo),dataInicio:'2026-11-02',dataFimPrevista:'2026-11-06'}]);
  assert.equal(f.obras[0].obraPlanejadaId,semPeriodo.id);
  assert.equal(planos.buscarObraPlanejada(semPeriodo.id).status,'ESCALADA');
  assert.equal(planos.buscarObraPlanejada(semPeriodo.id).dataInicio,null);
  assert.equal(f.obras[0].concluida,false);
  formacoes.alterarSituacaoFormacao(f.id,'CANCELADA');
  assert.equal(planos.buscarObraPlanejada(semPeriodo.id).status,'PENDENTE');
  assert.throws(()=>planos.cadastrarObraPlanejada({contratante:'Cliente',servico:'CISTERNA',dataInicio:'2026-11-02'}),/datas válidas/);
`));

test("deixar para depois e retomar não inventa datas e mantém o histórico do cadastro", () => executar(`
  const p=planos.cadastrarObraPlanejada({contratante:'Cliente novo',servico:'CALHA'});
  const depois=planos.atualizarObraPlanejada(p.id,{versao:p.versao,acao:'ADIAR'});
  assert.equal(depois.status,'ADIADA');
  assert.equal(depois.dataInicio,null);
  assert.equal(depois.dataFimPrevista,null);
  const retomada=planos.atualizarObraPlanejada(p.id,{versao:depois.versao,acao:'RETOMAR'});
  assert.equal(retomada.status,'PENDENTE');
  assert.equal(retomada.dataInicio,null);
  assert.deepEqual(planos.listarHistoricoObraPlanejada(p.id).map(h=>h.tipo),['RETOMAR','ADIAR','CADASTRO']);
`));

test("migração do cadastro antigo torna previsões opcionais sem perder IDs, escalações ou histórico", () => executar(`
  const f=escalar();
  const registroAntes=database.prepare('SELECT * FROM obras_planejadas WHERE id=?').get(planejada.id);
  const formacaoAntes=formacoes.buscarFormacaoPorId(f.id);
  const historicoAntes=planos.listarHistoricoObraPlanejada(planejada.id);
  // Reproduz a tabela anterior, com NOT NULL nas datas, no banco isolado do teste.
  database.exec("PRAGMA foreign_keys=OFF; BEGIN; CREATE TABLE planejamento_antigo (" +
    "id INTEGER PRIMARY KEY AUTOINCREMENT, nome TEXT NOT NULL, contratante TEXT NOT NULL, servico TEXT NOT NULL," +
    "localizacao_nome TEXT, localizacao_url TEXT, observacoes TEXT, data_inicio TEXT NOT NULL, data_fim_prevista TEXT NOT NULL," +
    "escalacoes_necessarias INTEGER, situacao TEXT NOT NULL DEFAULT 'ATIVA', versao INTEGER NOT NULL DEFAULT 1," +
    "criado_em TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, atualizado_em TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);" +
    "INSERT INTO planejamento_antigo SELECT id,nome,contratante,servico,localizacao_nome,localizacao_url,observacoes,data_inicio,data_fim_prevista,escalacoes_necessarias,situacao,versao,criado_em,atualizado_em FROM obras_planejadas; DROP TABLE obras_planejadas;" +
    "ALTER TABLE planejamento_antigo RENAME TO obras_planejadas; COMMIT; PRAGMA foreign_keys=ON;");
  inicializarBanco();
  assert.deepEqual(database.prepare('SELECT * FROM obras_planejadas WHERE id=?').get(planejada.id),registroAntes);
  assert.deepEqual(formacoes.buscarFormacaoPorId(f.id),formacaoAntes);
  assert.deepEqual(planos.listarHistoricoObraPlanejada(planejada.id),historicoAntes);
  assert.equal(database.prepare('PRAGMA foreign_key_check').all().length,0);
  assert.equal(database.prepare('PRAGMA foreign_keys').get().foreign_keys,1);
  const nova=planos.cadastrarObraPlanejada({contratante:'Novo cliente',servico:'CISTERNA'});
  assert.ok(nova.id>planejada.id);
  assert.equal(nova.dataInicio,null);
  inicializarBanco();
  assert.deepEqual(formacoes.buscarFormacaoPorId(f.id),formacaoAntes);
  assert.equal(planos.buscarObraPlanejada(nova.id).dataInicio,null);
`));

test("planejamento independente aparece no período correto, com busca sem acento e migração idempotente", () => executar(`
  assert.equal(planejada.status,'PENDENTE');
  assert.equal(planejada.quantidadeEscalacoes,0);
  assert.equal(planos.listarObrasPlanejadas({inicio:'2026-10-19',fim:'2026-10-25',disponiveis:true})[0].id,planejada.id);
  assert.equal(planos.listarObrasPlanejadas({inicio:'2026-10-12',fim:'2026-10-18'}).length,0);
  assert.equal(planos.listarObrasPlanejadas({busca:'instalacao'}).length,1);
  assert.equal(planos.listarObrasPlanejadas({busca:'empresa a',status:'PENDENTE'}).length,1);
  const antiga=planos.cadastrarObraPlanejada({...dados,nome:'Obra antiga',dataInicio:'2026-09-28',dataFimPrevista:'2026-10-02'});
  assert.equal(planos.listarObrasPlanejadas({inicio:'2026-09-28',fim:'2026-10-04'})[0].id,antiga.id);
  inicializarBanco(); inicializarBanco();
  assert.equal(ler().localizacaoUrl,dados.localizacaoUrl);
  assert.equal(planos.listarHistoricoObraPlanejada(planejada.id).length,1);
`));

test("encerramento parcial devolve somente obras não executadas, preservando fontes, snapshots e histórico", () => executar(`
  const outra=planos.cadastrarObraPlanejada({...dados,nome:'Outra obra',contratante:'Cliente B'});
  const f=escalar(0,[obra(),obra(outra)]);
  formacoes.alterarConclusaoObra(f.id,f.obras[0].id,true);
  const antes=formacoes.buscarFormacaoPorId(f.id);
  formacoes.encerrarFormacao(f.id,'2026-10-25',null,null,{confirmarPendencias:true,revisaoObras:antes.revisaoObras});
  assert.notEqual(ler().status,'PENDENTE_REESCALACAO');
  assert.equal(planos.buscarObraPlanejada(outra.id).status,'PENDENTE_REESCALACAO');
  assert.equal(planos.buscarObraPlanejada(outra.id).pendenciasReescalacao[0].obraId,f.obras[1].id);
  assert.deepEqual(formacoes.buscarFormacaoPorId(f.id).obras,antes.obras);
  assert.equal(planos.listarObrasPlanejadas().length,2);
  assert.equal(planos.listarObrasPlanejadas({status:'PENDENTE_REESCALACAO',disponiveis:true})[0].id,outra.id);
  inicializarBanco();
  assert.equal(planos.buscarObraPlanejada(outra.id).status,'PENDENTE_REESCALACAO');
`));

test("reescalações atendem uma pendência por vez; novas falhas, rascunhos e cancelamentos não perdem obrigações", () => executar(`
  const fechar=f=>formacoes.encerrarFormacao(f.id,'2026-10-25',null,null,{confirmarPendencias:true,revisaoObras:formacoes.buscarFormacaoPorId(f.id).revisaoObras});
  const a=escalar(),b=escalar(1);
  fechar(a); fechar(b);
  assert.equal(ler().pendenciasReescalacao.length,2);
  const rascunho=escalar(0,[obra()],{rascunho:true,confirmarConflitos:true});
  assert.equal(ler().pendenciasReescalacao.length,2);
  const tentativa=escalar(0,[obra()],{confirmarConflitos:true});
  assert.equal(ler().pendenciasReescalacao.length,2);
  assert.equal(formacoes.buscarFormacaoPorId(rascunho.id).statusAprovacao,'RASCUNHO');
  formacoes.alterarSituacaoFormacao(tentativa.id,'CANCELADA');
  assert.equal(ler().pendenciasReescalacao.length,2);
  const retry=escalar(0,[obra()],{confirmarConflitos:true});
  fechar(retry);
  assert.equal(ler().pendenciasReescalacao.length,2);
  assert.ok(ler().pendenciasReescalacao.some(p=>p.obraId===a.obras[0].id));
  const sucesso1=escalar(0,[obra()],{confirmarConflitos:true});
  formacoes.alterarConclusaoObra(sucesso1.id,sucesso1.obras[0].id,true);
  fechar(sucesso1);
  assert.equal(ler().status,'PENDENTE_REESCALACAO');
  assert.equal(ler().pendenciasReescalacao.length,1);
  const sucesso2=escalar(1,[obra()],{confirmarConflitos:true});
  formacoes.alterarConclusaoObra(sucesso2.id,sucesso2.obras[0].id,true);
  fechar(sucesso2);
  assert.equal(ler().pendenciasReescalacao.length,0);
  assert.equal(ler().status,'ESCALADA');
  assert.equal(ler().quantidadeEscalacoes,2);
  assert.equal(planos.listarObrasPlanejadas().length,1);
  assert.ok([a,b,retry].every(f=>formacoes.buscarFormacaoPorId(f.id).obras[0].concluida===false));
  assert.equal(database.prepare('PRAGMA foreign_key_check').all().length,0);
`));

test("rascunho anterior à falha atende a pendência ao salvar; rollback não consome a reescalação", () => executar(`
  const original=escalar();
  const rascunho=escalar(1,[obra()],{rascunho:true});
  formacoes.encerrarFormacao(original.id,'2026-10-25',null,null,{confirmarPendencias:true,revisaoObras:original.revisaoObras});
  assert.equal(ler().pendenciasReescalacao.length,1);
  database.exec("CREATE TRIGGER falhar_nova_tentativa BEFORE INSERT ON historico_formacoes_equipe BEGIN SELECT RAISE(ABORT, 'Falha de teste'); END");
  assert.throws(()=>formacoes.atualizarFormacao(rascunho.id,{}),/Falha de teste/);
  assert.equal(ler().pendenciasReescalacao.length,1);
  assert.equal(formacoes.buscarFormacaoPorId(rascunho.id).statusAprovacao,'RASCUNHO');
  database.exec('DROP TRIGGER falhar_nova_tentativa');
  formacoes.atualizarFormacao(rascunho.id,{});
  assert.equal(ler().pendenciasReescalacao.length,1);
  const vinculo=ler().vinculos.find(v=>v.formacaoId===rascunho.id);
  assert.equal(vinculo.reescalaObraId,original.obras[0].id);
  formacoes.atualizarFormacao(rascunho.id,{observacoes:'Revisão'});
  assert.equal(ler().vinculos.find(v=>v.formacaoId===rascunho.id).reescalaObraId,original.obras[0].id);
  formacoes.alterarSituacaoFormacao(rascunho.id,'CANCELADA');
  assert.equal(ler().status,'PENDENTE_REESCALACAO');
`));

test("vínculos persistem; duas escalações completam o total sem concluir a execução, e cancelar libera o planejamento", () => executar(`
  const primeira=escalar();
  assert.equal(primeira.obras[0].obraPlanejadaId,planejada.id);
  assert.equal(primeira.obras[0].nome,planejada.nome);
  assert.equal(ler().status,'PARCIALMENTE_ESCALADA');
  const segunda=escalar(1);
  assert.equal(ler().status,'ESCALADA');
  assert.equal(ler().quantidadeEscalacoes,2);
  assert.ok([primeira,segunda].every(f=>f.situacaoExecucao==='PLANEJADA' && f.obras[0].concluida===false));
  inicializarBanco();
  assert.equal(formacoes.buscarFormacaoPorId(primeira.id).obras[0].obraPlanejadaId,planejada.id);
  formacoes.alterarSituacaoFormacao(segunda.id,'CANCELADA');
  assert.equal(ler().status,'PARCIALMENTE_ESCALADA');
  assert.equal(ler().vinculos.length,2);
  formacoes.alterarConclusaoObra(primeira.id,primeira.obras[0].id,true);
  formacoes.encerrarFormacao(primeira.id,'2026-10-25');
  assert.equal(ler().status,'PARCIALMENTE_ESCALADA');
  assert.equal(ler().quantidadeEscalacoes,1);
`));

test("o catálogo indica equipes escaladas, ignora rascunhos e preserva os períodos antigos apenas como dados", () => executar(`
  const p=planos.atualizarObraPlanejada(planejada.id,{versao:1,escalacoesNecessarias:null});
  const rascunho=escalar(0,[obra(p)],{rascunho:true});
  assert.equal(ler().status,'PENDENTE');
  formacoes.atualizarFormacao(rascunho.id,{});
  assert.equal(ler().status,'ESCALADA');
  const atualizado=planos.atualizarObraPlanejada(p.id,{versao:p.versao,escalacoesNecessarias:2,confirmarVinculos:true});
  assert.equal(ler().status,'PARCIALMENTE_ESCALADA');
  formacoes.atualizarFormacao(rascunho.id,{obras:[{...rascunho.obras[0],dataFimPrevista:'2026-10-21'}]});
  const segunda=escalar(1,[{...obra(atualizado),dataInicio:'2026-10-23'}]);
  assert.equal(ler().quantidadeEscalacoes,2);
  assert.equal(ler().periodoCoberto,false);
  assert.equal(ler().status,'ESCALADA');
  formacoes.atualizarFormacao(segunda.id,{obras:[{...segunda.obras[0],dataInicio:'2026-10-22'}]});
  assert.equal(ler().status,'ESCALADA');
`));

test("edição e conclusão da escalação preservam a fonte original, incluindo observações e múltiplas obras manuais", () => executar(`
  const manual={servico:'CISTERNA',contratante:'Cliente manual',dataInicio:'2026-10-20',dataFimPrevista:'2026-10-21',observacoes:'Observação manual'};
  const f=escalar(0,[obra(),manual],{observacoes:'Hospedagem'});
  assert.equal(f.obras[1].obraPlanejadaId,null);
  const atualizada=formacoes.atualizarFormacao(f.id,{obras:[{...f.obras[0],nome:'Nome específico',contratante:'Cliente específico',observacoes:'Orientação da equipe'},f.obras[1]]});
  assert.equal(atualizada.obras[0].obraPlanejadaId,planejada.id);
  assert.deepEqual(ler().nome,planejada.nome);
  assert.equal(ler().contratante,planejada.contratante);
  assert.equal(ler().observacoes,planejada.observacoes);
  formacoes.alterarConclusaoObra(f.id,atualizada.obras[0].id,true);
  assert.equal(ler().situacao,'ATIVA');
  const semVinculo=escalar(1,[manual]);
  assert.equal(semVinculo.obras[0].obraPlanejadaId,null);
`));

test("adiar registra períodos anteriores, sinaliza vínculos e não altera escalações, inclusive ao cancelar", () => executar(`
  const adiada=planos.atualizarObraPlanejada(planejada.id,{versao:1,acao:'ADIAR',dataInicio:'2026-10-26',dataFimPrevista:'2026-11-03'});
  assert.equal(adiada.status,'ADIADA');
  assert.equal(planos.listarObrasPlanejadas({inicio:'2026-11-01',fim:'2026-11-07'})[0].id,planejada.id);
  const f=escalar(0,[obra(adiada)]);
  const antes=formacoes.buscarFormacaoPorId(f.id);
  assert.throws(()=>planos.atualizarObraPlanejada(adiada.id,{versao:adiada.versao,nome:'Nova identificação'}),planos.VinculosObraPlanejadaError);
  assert.equal(ler().nome,adiada.nome);
  const editada=planos.atualizarObraPlanejada(adiada.id,{versao:adiada.versao,nome:'Nova identificação',confirmarVinculos:true});
  const preservada=formacoes.buscarFormacaoPorId(f.id);
  assert.deepEqual(preservada.obras.map(({planejamentoVersaoAtual,...resto})=>resto),antes.obras.map(({planejamentoVersaoAtual,...resto})=>resto));
  assert.equal(preservada.obras[0].planejamentoVersaoAtual,editada.versao);
  assert.throws(()=>planos.atualizarObraPlanejada(editada.id,{versao:editada.versao,acao:'CANCELAR'}),planos.VinculosObraPlanejadaError);
  const cancelada=planos.atualizarObraPlanejada(editada.id,{versao:editada.versao,acao:'CANCELAR',confirmarVinculos:true});
  assert.equal(cancelada.status,'CANCELADA');
  assert.equal(planos.listarObrasPlanejadas({disponiveis:true}).length,0);
  assert.throws(()=>escalar(1,[obra(cancelada)]),/cancelada/);
  const ajuste=formacoes.atualizarFormacao(f.id,{observacoes:'Revisar planejamento'});
  assert.equal(ajuste.obras[0].obraPlanejadaId,planejada.id);
  assert.equal(ajuste.obras[0].nome,adiada.nome);
  assert.equal(ajuste.obras[0].planejamentoSituacao,'CANCELADA');
  const historico=planos.listarHistoricoObraPlanejada(planejada.id);
  assert.deepEqual(historico.map(h=>h.tipo),['CANCELAR','EDITAR','ADIAR','CADASTRO']);
  const anterior=JSON.parse(historico.find(h=>h.tipo==='ADIAR').dadosAnterioresJson);
  assert.equal(anterior.dataInicio,'2026-10-19');
`));

test("referências duplicadas, seleção desatualizada e troca de vínculo de obra concluída são recusadas", () => executar(`
  assert.throws(()=>escalar(0,[obra(),obra()]),/duas vezes/);
  assert.equal(formacoes.listarFormacoes().length,0);
  assert.throws(()=>escalar(0,[{...obra(),obraPlanejadaId:9999}]),/não encontrada/);
  const p=planos.atualizarObraPlanejada(planejada.id,{versao:1,nome:'Atualizada'});
  assert.throws(()=>escalar(),/alterada/);
  assert.throws(()=>planos.atualizarObraPlanejada(p.id,{versao:1,nome:'Perder alteração'}),/outro usuário/);
  const f=escalar(0,[obra(p)]);
  formacoes.alterarConclusaoObra(f.id,f.obras[0].id,true);
  assert.throws(()=>formacoes.atualizarFormacao(f.id,{obras:[{...f.obras[0],obraPlanejadaId:null}]}),/Desmarque/);
  const outra=planos.cadastrarObraPlanejada({...dados,nome:'Outra obra'});
  const segundo=escalar(1,[obra(p),obra(outra)]);
  // Trocar vínculos entre cards preserva a unicidade da lista final, sem colisões intermediárias.
  const trocada=formacoes.atualizarFormacao(segundo.id,{obras:[{...segundo.obras[0],...obra(outra)}, {...segundo.obras[1],...obra(p)}]});
  assert.deepEqual(trocada.obras.map(o=>o.obraPlanejadaId),[outra.id,p.id]);
`));

test("campos, datas impossíveis, links e totais inválidos são rejeitados, sem gravação parcial", () => executar(`
  for (const alteracao of [{contratante:''},{servico:''},{dataInicio:'2026-02-31'},{dataFimPrevista:'2026-10-01'},
    {escalacoesNecessarias:0},{escalacoesNecessarias:1.5},{escalacoesNecessarias:'2'},{localizacaoUrl:'javascript:alert(1)'}]) {
    assert.throws(()=>planos.cadastrarObraPlanejada({...dados,...alteracao}));
    assert.equal(planos.listarObrasPlanejadas().length,1);
  }
  assert.throws(()=>planos.listarObrasPlanejadas({inicio:'2026-02-31',fim:'2026-03-01'}),/válidas/);
  assert.throws(()=>planos.atualizarObraPlanejada(planejada.id,{versao:1,acao:'ADIAR',dataInicio:'2026-10-18',dataFimPrevista:'2026-10-25'}),/posterior/);
  database.exec("CREATE TRIGGER falhar_historico_obra BEFORE INSERT ON historico_obras_planejadas BEGIN SELECT RAISE(ABORT, 'Falha simulada'); END");
  assert.throws(()=>planos.atualizarObraPlanejada(planejada.id,{versao:1,nome:'Não salvar'}),/Falha simulada/);
  assert.equal(ler().nome,planejada.nome);
  assert.equal(ler().versao,1);
`));
