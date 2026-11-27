import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { formacaoNoPeriodo } from "../dist/services/periodo-formacao.service.js";

const servidor = readFileSync(new URL("../src/server.ts", import.meta.url), "utf8")
  .replace(/\r\n/g, "\n");
const inicioRota = servidor.indexOf('app.get(\n  "/api/formacoes/periodo/:inicio/:fim"');
const fimRota = servidor.indexOf('app.get(\n  "/api/formacoes/:id"', inicioRota);
assert.ok(inicioRota >= 0 && fimRota > inicioRota);
let consultar;
const formacoes = [
  { id: 1, dataInicio: "2026-10-01", dataFimPrevista: "2026-10-25", dataFim: null,
    obras: [
      {dataInicio:"2026-10-01",dataFimPrevista:"2026-10-05"},
      {dataInicio:"2026-10-20",dataFimPrevista:"2026-10-25"},
    ], statusAprovacao: "AGUARDANDO_APROVACAO", situacaoExecucao: "PLANEJADA" },
  { id: 2, dataInicio: "2026-10-01", dataFimPrevista: "2026-10-25", dataFim: null,
    obras: [], statusAprovacao: "AGUARDANDO_APROVACAO", situacaoExecucao: "CANCELADA" },
];
vm.runInNewContext(servidor.slice(inicioRota, fimRota), {
  app: { get: (_rota, handler) => { consultar = handler; } },
  listarFormacoes: () => formacoes,
  formacaoNoPeriodo,
});

function buscar(inicio, fim) {
  let resposta;
  let status = 200;
  consultar({ params: { inicio, fim } }, {
    status(codigo) { status = codigo; return this; },
    json(dados) { resposta = dados; },
  });
  return { resposta, status };
}

test("endpoint filtra por obra, mantém canceladas para histórico e as exclui dos contadores", () => {
  const intervaloVazio = buscar("2026-10-10", "2026-10-15");
  assert.equal(intervaloVazio.status, 200);
  assert.deepEqual(Array.from(intervaloVazio.resposta.formacoes, item => item.id), [2]);
  assert.equal(intervaloVazio.resposta.quantidade, 0);
  assert.equal(intervaloVazio.resposta.quantidadeAguardandoAprovacao, 0);
  const segundaObra = buscar("2026-10-20", "2026-10-21");
  assert.deepEqual(Array.from(segundaObra.resposta.formacoes, item => item.id), [1, 2]);
  assert.equal(segundaObra.resposta.quantidade, 1);
  assert.equal(segundaObra.resposta.quantidadeAguardandoAprovacao, 1);
});

test("endpoint recusa intervalo invertido e formato inválido", () => {
  assert.equal(buscar("2026-10-20", "2026-10-01").status, 400);
  assert.equal(buscar("20/10/2026", "2026-10-21").status, 400);
});
