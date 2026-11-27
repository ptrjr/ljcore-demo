import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";

test("obras e observações persistem, e canceladas não podem ser reenviadas ou aprovadas", () => {
  const pasta = mkdtempSync(join(tmpdir(), "ljcore-regressao-"));
  const bancoUrl = new URL("../dist/database/database.js", import.meta.url).href;
  const repositorioUrl = new URL("../dist/database/formacao.repository.js", import.meta.url).href;
  try {
    const resultado = spawnSync(process.execPath, ["--input-type=module", "-e", `
      import assert from "node:assert/strict";
      const { database, inicializarBanco } = await import(${JSON.stringify(bancoUrl)});
      const repo = await import(${JSON.stringify(repositorioUrl)});
      process.env.BACKUP_DESTINO_EXTERNO='';
      inicializarBanco();
      const equipeId = Number(database.prepare("INSERT INTO equipes (nome) VALUES (?)").run("Equipe teste").lastInsertRowid);
      const veiculoId = Number(database.prepare("INSERT INTO veiculos (placa) VALUES (?)").run("ABC1D23").lastInsertRowid);
      const liderId = Number(database.prepare("INSERT INTO funcionarios (nome) VALUES (?)").run("Líder teste").lastInsertRowid);
      const integranteId = Number(database.prepare("INSERT INTO funcionarios (nome) VALUES (?)").run("Integrante teste").lastInsertRowid);
      const obras = [
        {servico:"Cisterna", contratante:"Cliente um", dataInicio:"2026-10-01", dataFimPrevista:"2026-10-05", observacoes:"Primeira observação"},
        {servico:"Cobertura", contratante:"Cliente dois", dataInicio:"2026-10-20", dataFimPrevista:"2026-10-25", observacoes:"Segunda observação"},
      ];
      const criada = repo.cadastrarFormacao({rascunho:true,equipeId, veiculosIds:[veiculoId], liderId, integrantesIds:[integranteId], dataInicio:"2026-10-01", obras, observacoes:"Observação geral"});
      // Simula nova inicialização e leitura após salvar/recarregar.
      inicializarBanco();
      const lida = repo.buscarFormacaoPorId(criada.id);
      assert.equal(lida.obras.length, 2);
      assert.deepEqual(lida.obras.map(obra=>obra.observacoes),["PRIMEIRA OBSERVAÇÃO","SEGUNDA OBSERVAÇÃO"]);
      assert.equal(lida.observacoes,"OBSERVAÇÃO GERAL");
      repo.enviarFormacaoParaAprovacao(criada.id);
      repo.alterarSituacaoFormacao(criada.id, "CANCELADA");
      assert.throws(()=>repo.aprovarFormacao(criada.id),/cancelada/);
      assert.throws(()=>repo.enviarFormacaoParaAprovacao(criada.id),/cancelada/);
      assert.equal(repo.listarFormacoes().find(item=>item.id===criada.id).situacaoExecucao,"CANCELADA");
      database.close();
    `], { cwd: pasta, encoding: "utf8" });
    assert.equal(resultado.status, 0, resultado.stderr || resultado.stdout);
  } finally {
    rmSync(pasta, { recursive: true, force: true });
  }
});
