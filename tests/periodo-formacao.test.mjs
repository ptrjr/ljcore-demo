import test from "node:test";
import assert from "node:assert/strict";
import { formacaoNoPeriodo } from "../dist/services/periodo-formacao.service.js";

const formacao = {
  dataInicio: "2026-10-01",
  dataFimPrevista: "2026-10-25",
  dataFim: null,
  obras: [
    { dataInicio: "2026-10-01", dataFimPrevista: "2026-10-05" },
    { dataInicio: "2026-10-20", dataFimPrevista: "2026-10-25" },
  ],
};

test("não encontra uma escalação no intervalo sem obras", () => {
  assert.equal(formacaoNoPeriodo(formacao, "2026-10-10", "2026-10-15"), false);
});

test("encontra cada obra e inclui as datas de início e término", () => {
  for (const [inicio, fim] of [
    ["2026-10-01", "2026-10-01"],
    ["2026-10-05", "2026-10-05"],
    ["2026-10-20", "2026-10-20"],
    ["2026-10-24", "2026-10-26"],
    ["2026-09-25", "2026-11-01"],
  ]) {
    assert.equal(formacaoNoPeriodo(formacao, inicio, fim), true);
  }
  assert.equal(formacaoNoPeriodo(formacao, "2026-09-01", "2026-09-30"), false);
  assert.equal(formacaoNoPeriodo(formacao, "2026-10-26", "2026-11-02"), false);
});

test("encerramento antecipado impede consultar obras posteriores", () => {
  const encerrada = { ...formacao, dataFim: "2026-10-03" };
  assert.equal(formacaoNoPeriodo(encerrada, "2026-10-02", "2026-10-02"), true);
  assert.equal(formacaoNoPeriodo(encerrada, "2026-10-04", "2026-10-05"), false);
  assert.equal(formacaoNoPeriodo(encerrada, "2026-10-20", "2026-10-25"), false);
});

test("encerramento após a previsão estende a última obra, preservando o intervalo vazio", () => {
  const encerrada = { ...formacao, dataFim: "2026-10-30" };
  assert.equal(formacaoNoPeriodo(encerrada, "2026-10-26", "2026-10-30"), true);
  assert.equal(formacaoNoPeriodo(encerrada, "2026-10-10", "2026-10-15"), false);
  assert.equal(formacaoNoPeriodo(encerrada, "2026-10-31", "2026-11-01"), false);
});

test("registros antigos sem obras mantêm a consulta por datas da escalação", () => {
  for (const obras of [undefined, []]) {
    const antiga = { ...formacao, obras };
    assert.equal(formacaoNoPeriodo(antiga, "2026-10-10", "2026-10-15"), true);
    assert.equal(formacaoNoPeriodo({ ...antiga, dataFimPrevista: null }, "2027-01-01", "2027-01-02"), true);
    assert.equal(formacaoNoPeriodo({ ...antiga, dataFim: "2026-10-03" }, "2026-10-04", "2026-10-05"), false);
  }
});
