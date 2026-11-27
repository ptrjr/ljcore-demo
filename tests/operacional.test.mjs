import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";

function executar(cenario) {
  const pasta = mkdtempSync(join(tmpdir(), "ljcore-operacional-"));
  const modulo = nome => JSON.stringify(new URL(`../dist/${nome}.js`, import.meta.url).href);
  try {
    const resultado = spawnSync(process.execPath, ["--input-type=module", "-e", `
      import assert from "node:assert/strict";
      const { database, inicializarBanco } = await import(${modulo("database/database")});
      const repo = await import(${modulo("database/formacao.repository")});
      const rastreador = await import(${modulo("database/rastreador.repository")});
      process.env.BACKUP_DESTINO_EXTERNO='';
      inicializarBanco();
      const equipeId = Number(database.prepare("INSERT INTO equipes (nome) VALUES ('Equipe teste')").run().lastInsertRowid);
      const veiculos = ['ABC1D23','XYZ4E56'].map(placa=>Number(database.prepare('INSERT INTO veiculos (placa) VALUES (?)').run(placa).lastInsertRowid));
      const pessoas = ['Líder um','Integrante um','Líder dois','Integrante dois'].map(nome=>Number(database.prepare('INSERT INTO funcionarios (nome) VALUES (?)').run(nome).lastInsertRowid));
      const obras = [
        {servico:'Cobertura',contratante:'João',localizacaoNome:'Linha São Pedro',localizacaoUrl:'https://maps.example/AbC?q=XyZ',observacoes:'Usar proteção',dataInicio:'2026-10-05',dataFimPrevista:'2026-10-09'},
        {servico:'Lagoa',contratante:'Cliente dois',observacoes:'Levar lona',dataInicio:'2026-10-07',dataFimPrevista:'2026-10-09'},
      ];
      const dados = {equipeId,veiculosIds:veiculos,liderId:pessoas[0],integrantesIds:[pessoas[1]],dataInicio:'2026-10-05',obras,observacoes:'Hospedagem na cidade'};
      ${cenario}
      database.close();
    `], { cwd: pasta, encoding: "utf8" });
    assert.equal(resultado.status, 0, resultado.stderr || resultado.stdout);
  } finally { rmSync(pasta, { recursive: true, force: true }); }
}

test("salvar libera sem aprovação e editar todos os dados mantém o número e a execução", () => executar(`
  const criada = repo.cadastrarFormacao(dados);
  assert.equal(criada.statusAprovacao,'LIBERADA');
  assert.equal(criada.aprovadoEm,null);
  assert.equal(criada.obras[0].servico,'COBERTURA');
  assert.equal(criada.obras[0].contratante,'JOÃO');
  assert.equal(criada.obras[0].localizacaoNome,'LINHA SÃO PEDRO');
  assert.equal(criada.obras[0].observacoes,'USAR PROTEÇÃO');
  assert.equal(criada.obras[0].localizacaoUrl,obras[0].localizacaoUrl);
  repo.alterarSituacaoFormacao(criada.id,'EM_ANDAMENTO');
  const novas = obras.map((obra,i)=>({...obra,servico:'Nova obra '+i,contratante:'Novo cliente '+i,localizacaoNome:'Outra cidade',localizacaoUrl:'https://maps.example/Outra?q=TeSte',observacoes:'Nova orientação',dataInicio:'2026-10-06',dataFimPrevista:'2026-10-12'}));
  const editada = repo.atualizarFormacao(criada.id,{obras:novas,liderId:pessoas[2],integrantesIds:[pessoas[3]],veiculosIds:[veiculos[1],veiculos[0]],observacoes:'Geral alterada'});
  assert.equal(editada.id,criada.id);
  assert.equal(editada.criadoEm,criada.criadoEm);
  assert.equal(editada.situacaoExecucao,'EM_ANDAMENTO');
  assert.equal(editada.statusAprovacao,'LIBERADA');
  assert.equal(editada.veiculoId,veiculos[1]);
  assert.equal(editada.liderId,pessoas[2]);
  assert.deepEqual(editada.integrantes.map(p=>p.id).sort(),[pessoas[2],pessoas[3]].sort());
  assert.equal(editada.obras.length,2);
  assert.equal(editada.obras[1].servico,'NOVA OBRA 1');
  assert.equal(editada.obras[1].localizacaoUrl,novas[1].localizacaoUrl);
  assert.equal(editada.dataInicio,'2026-10-06');
  assert.equal(editada.dataFimPrevista,'2026-10-12');
  assert.equal(editada.observacoes,'GERAL ALTERADA');
  assert.equal(repo.listarFormacoes().length,1);
  const historico = repo.listarHistoricoFormacao(criada.id).find(item=>item.tipo==='ALTERACAO');
  assert.equal(JSON.parse(historico.dadosAnterioresJson).liderId,pessoas[0]);
  assert.equal(JSON.parse(historico.dadosNovosJson).liderId,pessoas[2]);
`));

test("rascunho permanece opcional e não pode iniciar nem rebaixar um serviço em andamento", () => executar(`
  const criada = repo.cadastrarFormacao({...dados,rascunho:true});
  assert.equal(criada.statusAprovacao,'RASCUNHO');
  assert.throws(()=>repo.alterarSituacaoFormacao(criada.id,'EM_ANDAMENTO'),/Salve a escalação/);
  const salva = repo.atualizarFormacao(criada.id,{});
  assert.equal(salva.statusAprovacao,'LIBERADA');
  repo.alterarSituacaoFormacao(criada.id,'EM_ANDAMENTO');
  assert.throws(()=>repo.atualizarFormacao(criada.id,{rascunho:true}),/não pode voltar/);
  assert.equal(repo.buscarFormacaoPorId(criada.id).statusAprovacao,'LIBERADA');
`));

test("prorrogação mantém as obras, estende as finais e verifica conflitos antes de gravar", () => executar(`
  const criada = repo.cadastrarFormacao({...dados,obras:[{...obras[0],dataFimPrevista:'2026-10-07'},...obras]});
  const outra = repo.cadastrarFormacao({...dados,liderId:pessoas[2],integrantesIds:[pessoas[3]],obras:[{...obras[0],dataInicio:'2026-10-12',dataFimPrevista:'2026-10-16'}]});
  assert.throws(()=>repo.prorrogarFormacao(criada.id,'2026-10-13'),repo.ConflitoFormacaoError);
  assert.equal(repo.buscarFormacaoPorId(criada.id).dataFimPrevista,'2026-10-09');
  assert.equal(repo.listarHistoricoFormacao(criada.id).filter(item=>item.tipo==='PRORROGACAO').length,0);
  const prorrogada = repo.prorrogarFormacao(criada.id,'2026-10-13',true);
  assert.equal(prorrogada.id,criada.id);
  assert.deepEqual(prorrogada.obras.map(obra=>obra.dataFimPrevista),['2026-10-07','2026-10-13','2026-10-13']);
  assert.equal(prorrogada.obras[0].localizacaoUrl,obras[0].localizacaoUrl);
  assert.equal(prorrogada.statusAprovacao,'LIBERADA');
  assert.equal(repo.listarFormacoes().length,2);
  assert.equal(repo.listarHistoricoFormacao(criada.id)[0].tipo,'PRORROGACAO');
  assert.throws(()=>repo.prorrogarFormacao(criada.id,'2026-10-13'),/posterior/);
  assert.throws(()=>repo.prorrogarFormacao(criada.id,'2026-10-12'),/posterior/);
  assert.throws(()=>repo.prorrogarFormacao(criada.id,'2026-02-31'),/formato/);
  repo.alterarSituacaoFormacao(criada.id,'CANCELADA');
  assert.throws(()=>repo.prorrogarFormacao(criada.id,'2026-10-20'),/cancelada/);
`));

test("edição com jornadas preserva autoria dos horários e aceita alterações das obras", () => executar(`
  const criada = repo.cadastrarFormacao(dados);
  repo.alterarSituacaoFormacao(criada.id,'EM_ANDAMENTO');
  const jornada = rastreador.salvarJornadaRastreador({formacaoId:criada.id,data:'2026-10-06',entrada1:'08:00',saida1:'12:00',conferido:true});
  for (const alteracao of [{liderId:pessoas[2]}, {integrantesIds:[pessoas[3]]}, {veiculosIds:[veiculos[1]]}, {veiculosIds:[veiculos[1],veiculos[0]]}]) {
    assert.throws(()=>repo.atualizarFormacao(criada.id,alteracao),/preservar os horários/);
  }
  assert.throws(()=>repo.atualizarFormacao(criada.id,{obras:obras.map(obra=>({...obra,dataInicio:'2026-10-07'}))}),/após uma jornada/);
  const editada = repo.atualizarFormacao(criada.id,{obras:obras.map(obra=>({...obra,servico:'Serviço atualizado',contratante:'Outro cliente'}))});
  assert.equal(editada.obras[0].servico,'SERVIÇO ATUALIZADO');
  assert.equal(rastreador.buscarJornadaRastreador(criada.id,'2026-10-06').id,jornada.id);
  assert.equal(editada.liderId,pessoas[0]);
  for (const obra of editada.obras) repo.alterarConclusaoObra(criada.id,obra.id,true);
  repo.encerrarFormacao(criada.id,'2026-10-09');
  assert.throws(()=>repo.atualizarFormacao(criada.id,{}),/concluída/);
`));

test("migração retira pendências operacionais uma só vez sem reativar canceladas ou concluídas", () => executar(`
  const estados = [['AGUARDANDO_APROVACAO','PLANEJADA'],['APROVADA','EM_ANDAMENTO'],['REJEITADA','PLANEJADA'],['AGUARDANDO_APROVACAO','CANCELADA'],['APROVADA','CONCLUIDA']];
  const ids = estados.map(([status,situacao])=>{
    const f=repo.cadastrarFormacao({...dados,confirmarConflitos:true});
    database.prepare('UPDATE formacoes_equipe SET status_aprovacao=?,situacao_execucao=? WHERE id=?').run(status,situacao,f.id);
    return f.id;
  });
  database.prepare("DELETE FROM configuracoes WHERE chave='operacional_sem_aprovacao'").run();
  inicializarBanco();
  assert.deepEqual(ids.map(id=>repo.buscarFormacaoPorId(id).statusAprovacao),['LIBERADA','LIBERADA','RASCUNHO','AGUARDANDO_APROVACAO','APROVADA']);
  assert.deepEqual(ids.map(id=>repo.buscarFormacaoPorId(id).situacaoExecucao),estados.map(item=>item[1]));
  const quantidadeHistorico=database.prepare("SELECT COUNT(*) AS quantidade FROM historico_formacoes_equipe WHERE tipo='FLUXO_OPERACIONAL'").get().quantidade;
  assert.equal(quantidadeHistorico,3);
  inicializarBanco();
  assert.equal(database.prepare("SELECT COUNT(*) AS quantidade FROM historico_formacoes_equipe WHERE tipo='FLUXO_OPERACIONAL'").get().quantidade,3);
  assert.ok(ids.every(id=>repo.buscarFormacaoPorId(id).obras.length===2));
`));
