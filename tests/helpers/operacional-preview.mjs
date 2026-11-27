// Prévia isolada: usa um SQLite temporário e as rotas reais, sem iniciar integrações ou tocar o banco da empresa.
import express from "express";
import { readFileSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { stripTypeScriptTypes } from "node:module";
import vm from "node:vm";

if (process.argv[2] === "--encerrar") {
  const url = new URL(process.argv[3]);
  if (url.hostname !== "127.0.0.1" || url.protocol !== "http:" || url.pathname !== "/__teste/encerrar") throw new Error("URL de prévia inválida.");
  await fetch(url, { method: "POST" });
  process.exit(0);
}

const raiz = fileURLToPath(new URL("../../", import.meta.url));
const pasta = mkdtempSync(join(tmpdir(), "ljcore-previa-isolada-"));
process.chdir(pasta);
globalThis.fetch=async()=>{throw Error('Integrações externas proibidas na prévia sintética.');};
const { database, inicializarBanco } = await import("../../dist/database/database.js");
const planos = await import("../../dist/database/obra-planejada.repository.js");
const pendencias = await import("../../dist/database/obra-nao-concluida.repository.js");
const exclusoes = await import("../../dist/database/exclusao-operacional.repository.js");
const relatorios = await import("../../dist/services/relatorio-operacional.service.js");
const formacoes = await import("../../dist/database/formacao.repository.js");
const terceirizados = await import("../../dist/database/terceirizado.repository.js");
const { formacaoNoPeriodo } = await import("../../dist/services/periodo-formacao.service.js");
process.env.BACKUP_DESTINO_EXTERNO='';
      inicializarBanco();
database.prepare("INSERT INTO equipes (nome) VALUES ('EQUIPE DA PRÉVIA')").run();
database.prepare("INSERT INTO funcionarios (nome, numero_folha) VALUES ('LÍDER DA PRÉVIA', 'TESTE1')").run();
database.prepare("INSERT INTO funcionarios (nome, numero_folha) VALUES ('INTEGRANTE DA PRÉVIA', 'TESTE2')").run();
database.prepare("INSERT INTO veiculos (placa, descricao) VALUES ('TST1A23', 'VEÍCULO DA PRÉVIA')").run();
database.prepare("INSERT INTO funcionarios (nome, numero_folha) VALUES ('LÍDER EXTRA', 'TESTE3')").run();
database.prepare("INSERT INTO veiculos (placa, descricao) VALUES ('EXT1A23', 'VEÍCULO EXTRA')").run();
const app = express();
app.use(express.json());
app.use(express.static(join(raiz, "public")));
const contexto = vm.createContext({ app, ...planos, ...pendencias, ...exclusoes, ...relatorios, ...formacoes, ...terceirizados, formacaoNoPeriodo, console, Error });
const servidor = stripTypeScriptTypes(readFileSync(join(raiz, "src/server.ts"), "utf8").replace(/\r\n/g, "\n"));
const inicio = servidor.indexOf('app.get("/api/obras-nao-concluidas"');
const fim = servidor.indexOf('app.get(\n  "/api/formacoes/periodo/:inicio/:fim"', inicio);
if (inicio < 0 || fim < 0) throw new Error("Rotas de planejamento não encontradas.");
vm.runInContext(servidor.slice(inicio, fim), contexto);
for (const caminho of ["/api/formacoes/:id/encerramento", "/api/formacoes/:id/situacao", "/api/formacoes/:id", "/api/formacoes/:id/obras/:obraId/conclusao"]) {
  const multiline=servidor.indexOf(`app.patch(\n  "${caminho}"`);
  const primeiro=multiline>=0?multiline:servidor.indexOf(`app.patch("${caminho}"`), proximo = servidor.indexOf("\napp.", primeiro + 1);
  if (primeiro < 0 || proximo < 0) throw new Error("Rota de encerramento/situação não encontrada.");
  vm.runInContext(servidor.slice(primeiro, proximo), contexto);
}
app.get("/api/equipes", (_req, res) => res.json({ equipes: database.prepare("SELECT id, nome, ativo FROM equipes").all() }));
app.get("/api/veiculos", (_req, res) => res.json({ veiculos: database.prepare("SELECT id, placa, descricao, ativo FROM veiculos").all() }));
app.get("/api/funcionarios", (_req, res) => res.json({ funcionarios: database.prepare("SELECT id, nome, numero_folha AS numeroFolha, ativo FROM funcionarios").all() }));
app.get("/api/formacoes/periodo/:inicio/:fim", (req, res) => res.json({ formacoes: formacoes.listarFormacoes().filter(f=>formacaoNoPeriodo(f, req.params.inicio, req.params.fim)) }));
app.get("/api/formacoes/:id", (req, res) => res.json({ formacao: formacoes.buscarFormacaoPorId(Number(req.params.id)) }));
app.get("/api/formacoes/:id/rastreador", (_req, res) => res.json({ jornadas: [] }));
if (process.argv.includes("--pendencias")) {
  const obra = { servico: "CISTERNA", contratante: "CLIENTE DE TESTE", localizacaoNome: "Local da prévia",
    observacoes: "Levar material para concluir", dataInicio: "2026-01-01", dataFimPrevista: "2026-01-05" };
  const origem = formacoes.cadastrarFormacao({ equipeId: 1, liderId: 1, integrantesIds: [2], veiculosIds: [1], dataInicio: obra.dataInicio, obras: [obra] });
  formacoes.encerrarFormacao(origem.id, "2026-01-05", null, null, { confirmarPendencias: true, revisaoObras: origem.revisaoObras });
}
const porta=Number(process.argv.find(a=>a.startsWith('--porta='))?.slice(8)||0);
const http = app.listen(porta, "127.0.0.1", () => console.log(`Prévia isolada: http://127.0.0.1:${http.address().port}/equipes.html`));
let encerrando = false;
function encerrar() {
  if (encerrando) return;
  encerrando = true;
  http.close(() => {
    database.close();
    process.chdir(raiz);
    const alvo = resolve(pasta);
    if (alvo.startsWith(resolve(tmpdir()) + sep) && alvo.includes("ljcore-previa-isolada-")) rmSync(alvo, { recursive: true, force: true });
  });
}
app.post("/__teste/encerrar", (_req, res) => { res.json({ ok: true }); encerrar(); });
process.on("SIGINT", encerrar);
process.on("SIGTERM", encerrar);
