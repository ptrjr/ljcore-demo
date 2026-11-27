import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";

function executarIsolado(cenario) {
  const pasta = mkdtempSync(join(tmpdir(), "ljcore-conclusao-"));
  const modulo = nome => JSON.stringify(new URL(`../dist/${nome}.js`, import.meta.url).href);
  try {
    const resultado = spawnSync(process.execPath, ["--input-type=module", "-e", `
      import assert from "node:assert/strict";
      const { database, inicializarBanco } = await import(${modulo("database/database")});
      const repo = await import(${modulo("database/formacao.repository")});
      const rastreador = await import(${modulo("database/rastreador.repository")});
      const ajustes = await import(${modulo("database/ajuste-rastreador.repository")});
      const { processarJornadasAutomaticasKhronos } = await import(${modulo("services/sincronizacao-khronos-automatica.service")});
      const { calcularCompetenciaMensal } = await import(${modulo("services/competencia.service")});
      process.env.BACKUP_DESTINO_EXTERNO='';
      inicializarBanco();
      const equipeId = Number(database.prepare("INSERT INTO equipes (nome) VALUES ('Equipe teste')").run().lastInsertRowid);
      const veiculoId = Number(database.prepare("INSERT INTO veiculos (placa) VALUES ('ABC1D23')").run().lastInsertRowid);
      const liderId = Number(database.prepare("INSERT INTO funcionarios (nome) VALUES ('Líder teste')").run().lastInsertRowid);
      const formacao = repo.cadastrarFormacao({equipeId, veiculosIds:[veiculoId], liderId, integrantesIds:[liderId], dataInicio:"2026-09-28",
        obras:[{servico:"Obra teste",contratante:"Cliente teste",dataInicio:"2026-09-28",dataFimPrevista:"2026-10-02"}]});
      assert.equal(formacao.statusAprovacao,"LIBERADA");
      repo.alterarConclusaoObra(formacao.id,formacao.obras[0].id,true);
      // Jornada excepcional explicitamente solicitada; o processamento automático continua ignorando o domingo.
      const dados = { excecaoPeriodo:true,motivoExcecao:"Serviço excepcional conferido pelo gerente",formacaoId:formacao.id, data:"2026-10-04", entrada1:"08:00", saida1:"12:00", entrada2:"13:00", saida2:"17:00" };
      ${cenario}
      database.close();
    `], { cwd: pasta, encoding: "utf8" });
    assert.equal(resultado.status, 0, resultado.stderr || resultado.stdout);
  } finally {
    rmSync(pasta, { recursive: true, force: true });
  }
}

test("sugestão não conferida posterior não bloqueia conclusão e fica no histórico, fora da competência", () => executarIsolado(`
  rastreador.salvarSugestaoAutomaticaJornada({...dados, data:"2026-10-02"});
  const sugestao = rastreador.salvarSugestaoAutomaticaJornada(dados).jornada;
  assert.equal(repo.encerrarFormacao(formacao.id,"2026-10-02"),true);
  assert.equal(repo.buscarFormacaoPorId(formacao.id).situacaoExecucao,"CONCLUIDA");
  assert.equal(rastreador.listarJornadasRastreador(formacao.id).length,2);
  assert.equal(rastreador.buscarJornadaRastreador(formacao.id,"2026-10-04").id,sugestao.id);
  assert.throws(()=>rastreador.confirmarJornadaRastreador(sugestao.id),/fora do período/);
  assert.throws(()=>rastreador.salvarJornadaRastreador(dados),/fora do período/);
  assert.throws(()=>ajustes.salvarAjusteRastreador({jornadaRastreadorId:sugestao.id,funcionarioId:liderId,entrada1:"08:00",saida1:"12:00"}),/fora do período/);
  const competencia = calcularCompetenciaMensal(liderId,2026,10);
  assert.ok(competencia.dias.find(dia=>dia.data==="2026-10-02").rastreador);
  assert.equal(competencia.dias.find(dia=>dia.data==="2026-10-04").rastreador,null);
  assert.ok(repo.listarHistoricoFormacao(formacao.id).some(item=>item.tipo==="CONCLUSAO"));
`));

test("jornada manual, conferida ou com ajuste posterior exige revisão, inclusive no domingo", () => executarIsolado(`
  let jornada = rastreador.salvarJornadaRastreador(dados);
  assert.throws(()=>repo.encerrarFormacao(formacao.id,"2026-10-02"),/04\\/10\\/2026/);
  jornada = rastreador.salvarSugestaoAutomaticaJornada(dados).jornada;
  rastreador.confirmarJornadaRastreador(jornada.id);
  assert.throws(()=>repo.encerrarFormacao(formacao.id,"2026-10-02"),/conferidas/);
  // Um novo salvamento manual nunca herda a origem automática.
  rastreador.salvarJornadaRastreador({...dados, observacao:"Sugestão automática gerada pelo Khronos."});
  assert.equal(database.prepare("SELECT origem FROM jornadas_rastreador WHERE id=?").get(jornada.id).origem,"MANUAL");
  assert.throws(()=>repo.encerrarFormacao(formacao.id,"2026-10-02"),/manuais/);
  rastreador.salvarSugestaoAutomaticaJornada(dados);
  database.prepare("INSERT INTO ajustes_rastreador_funcionario (jornada_rastreador_id,funcionario_id,conferido) VALUES (?,?,0)").run(jornada.id,liderId);
  assert.throws(()=>repo.encerrarFormacao(formacao.id,"2026-10-02"),/ajustes/);
  assert.equal(repo.buscarFormacaoPorId(formacao.id).dataFim,null);
`));

test("processamento solicitado manualmente ignora fins de semana e registro excepcional continua disponível", () => executarIsolado(`
  for (const data of ["2026-10-03","2026-10-04"]) {
    const resultado = processarJornadasAutomaticasKhronos(data);
    assert.equal(resultado.quantidadeFormacoes,0);
    assert.equal(resultado.criadas,0);
    assert.equal(resultado.erros,0);
  }
  assert.equal(rastreador.listarJornadasRastreador(formacao.id).length,0);
  // Dia útil salvo segue sendo analisado (sem eventos na fixture).
  assert.equal(processarJornadasAutomaticasKhronos("2026-10-02").quantidadeFormacoes,1);
  const manual = rastreador.salvarJornadaRastreador({...dados,conferido:true});
  assert.equal(manual.conferido,1);
  assert.equal(repo.encerrarFormacao(formacao.id,"2026-10-04"),true);
`));

test("migração reconhece sugestões antigas, preserva jornadas e não reclassifica edições manuais", () => executarIsolado(`
  const antiga = rastreador.salvarJornadaRastreador({...dados,observacao:"Sugestão automática gerada pelo Khronos. Tipo de jornada: NORMAL."});
  rastreador.salvarJornadaRastreador({...dados,data:"2026-10-02",observacao:"Registro manual"});
  database.exec("ALTER TABLE jornadas_rastreador DROP COLUMN origem");
  inicializarBanco();
  assert.equal(database.prepare("SELECT origem FROM jornadas_rastreador WHERE id=?").get(antiga.id).origem,"KHRONOS");
  assert.equal(database.prepare("SELECT origem FROM jornadas_rastreador WHERE data='2026-10-02'").get().origem,"MANUAL");
  rastreador.salvarJornadaRastreador({...dados,observacao:"Sugestão automática gerada pelo Khronos."});
  inicializarBanco();
  assert.equal(database.prepare("SELECT origem FROM jornadas_rastreador WHERE id=?").get(antiga.id).origem,"MANUAL");
  assert.equal(rastreador.listarJornadasRastreador(formacao.id).length,2);
`));
