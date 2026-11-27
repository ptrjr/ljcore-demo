import { listarObrasNaoConcluidas } from "./obra-nao-concluida.repository.js";
import { fluxoDaObra, type TipoFluxo } from "./fluxo-obra.repository.js";
import { database } from "./database.js";

export type StatusObraPlanejada = "PENDENTE" | "PENDENTE_REESCALACAO" | "PARCIALMENTE_ESCALADA" | "ESCALADA" | "ADIADA" | "CANCELADA";
export interface DadosObraPlanejada {
  tipoFluxo?: TipoFluxo;
  modalidadeEntregas?: "UNICA" | "PARCIAL";
  nome?: string | null;
  contratante: string;
  servico: string;
  localizacaoNome?: string | null;
  localizacaoUrl?: string | null;
  observacoes?: string | null;
  dataInicio?: string | null;
  dataFimPrevista?: string | null;
  escalacoesNecessarias?: number | null;
}
export interface VinculoObraPlanejada {
  concluida: boolean;
  reescalaObraId: number | null;
  formacaoId: number;
  obraId: number;
  equipeNome: string;
  liderNome: string;
  dataInicio: string;
  dataFimPrevista: string;
  statusAprovacao: string;
  situacaoExecucao: string;
  versaoPlanejamento: number;
  ativo: boolean;
}
export interface ObraPlanejada extends DadosObraPlanejada {
  fluxoGerenciado: boolean;
  fluxo: ReturnType<typeof fluxoDaObra>;
  pendenciasReescalacao: VinculoObraPlanejada[];
  nome: string;
  id: number;
  versao: number;
  situacao: "ATIVA" | "ADIADA" | "CANCELADA";
  status: StatusObraPlanejada;
  quantidadeEscalacoes: number;
  periodoCoberto: boolean;
  vinculos: VinculoObraPlanejada[];
  criadoEm: string;
  atualizadoEm: string;
}
export class VinculosObraPlanejadaError extends Error {
  constructor(public obra: ObraPlanejada) {
    super("Esta obra tem escalações vinculadas. Confirme a alteração do planejamento; as escalações salvas serão preservadas.");
  }
}

function validarId(id: number): void {
  if (!Number.isSafeInteger(id) || id <= 0) throw new Error("Identificador da obra inválido.");
}
export function validarPeriodoObraPlanejada(inicio: string, fim: string): void {
  for (const data of [inicio, fim]) {
    if (typeof data !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(data)) throw new Error("Informe datas válidas no formato AAAA-MM-DD.");
    const valor = new Date(`${data}T12:00:00Z`);
    if (Number.isNaN(valor.getTime()) || valor.toISOString().slice(0, 10) !== data) throw new Error("Informe datas válidas.");
  }
  if (fim < inicio) throw new Error("O término previsto não pode anteceder o início.");
}
function texto(valor: unknown, limite: number, campo: string, obrigatorio = false, caixaAlta = true): string | null {
  if (valor != null && typeof valor !== "string") throw new Error(`${campo} deve ser um texto.`);
  const limpo = (valor as string | null | undefined)?.trim() || null;
  const resultado = caixaAlta ? limpo?.split(/(https?:\/\/[^\s<>]+)/gi).map(parte => /^https?:\/\//i.test(parte) ? parte : parte.toLocaleUpperCase("pt-BR")).join('') || null : limpo;
  if (obrigatorio && !resultado) throw new Error(`Informe ${campo}.`);
  if (resultado && resultado.length > limite) throw new Error(`${campo} deve ter no máximo ${limite} caracteres.`);
  return resultado;
}
function normalizar(dados: DadosObraPlanejada): DadosObraPlanejada & { nome: string; dataInicio: string | null; dataFimPrevista: string | null } {
  if (!dados || typeof dados !== "object") throw new Error("Dados da obra inválidos.");
  if (dados.tipoFluxo !== undefined && !["ENTREGA_COM_MONTAGEM","ENTREGA_SEM_MONTAGEM","MONTAGEM_INSTALACAO"].includes(dados.tipoFluxo)) throw new Error("Tipo de fluxo inválido.");
  if (dados.modalidadeEntregas !== undefined && !["UNICA","PARCIAL"].includes(dados.modalidadeEntregas)) throw new Error("Modalidade de entregas inválida.");
  const dataInicio = dados.dataInicio ?? null;
  const dataFimPrevista = dados.dataFimPrevista ?? null;
  if (dataInicio !== null || dataFimPrevista !== null) validarPeriodoObraPlanejada(dataInicio!, dataFimPrevista!);
  const escalacoesNecessarias = dados.escalacoesNecessarias ?? null;
  if (escalacoesNecessarias !== null && (!Number.isInteger(escalacoesNecessarias) || escalacoesNecessarias < 1 || escalacoesNecessarias > 99)) {
    throw new Error("Informe de 1 a 99 escalações necessárias, ou deixe o total em branco.");
  }
  const localizacaoUrl = texto(dados.localizacaoUrl, 1000, "o link da localização", false, false);
  if (localizacaoUrl) {
    try {
      if (!["http:", "https:"].includes(new URL(localizacaoUrl).protocol)) throw new Error();
    } catch { throw new Error("Informe um link de localização válido (http ou https)."); }
  }
  const servico = texto(dados.servico, 150, "o serviço", true)!;
  return {
    tipoFluxo: dados.tipoFluxo, modalidadeEntregas: dados.modalidadeEntregas,
    nome: texto(dados.nome, 200, "o nome da obra") || servico,
    contratante: texto(dados.contratante, 200, "o cliente", true)!,
    servico,
    localizacaoNome: texto(dados.localizacaoNome, 200, "a localização"), localizacaoUrl,
    observacoes: texto(dados.observacoes, 2000, "as observações"),
    dataInicio, dataFimPrevista, escalacoesNecessarias,
  };
}
const selectObras = `SELECT id, nome, contratante, servico, localizacao_nome AS localizacaoNome,
  localizacao_url AS localizacaoUrl, observacoes, data_inicio AS dataInicio, data_fim_prevista AS dataFimPrevista,
  escalacoes_necessarias AS escalacoesNecessarias, tipo_fluxo AS tipoFluxo, modalidade_entregas AS modalidadeEntregas,
  fluxo_gerenciado AS fluxoGerenciado, situacao, versao, criado_em AS criadoEm, atualizado_em AS atualizadoEm
  FROM obras_planejadas`;
const selectVinculos = `SELECT o.obra_planejada_id AS planejamentoId, f.id AS formacaoId, o.id AS obraId,
  o.concluida, o.reescala_obra_id AS reescalaObraId,
  e.nome AS equipeNome, COALESCE(l.nome,'Equipe terceirizada') AS liderNome, o.data_inicio AS dataInicio, o.data_fim_prevista AS dataFimPrevista,
  f.status_aprovacao AS statusAprovacao, f.situacao_execucao AS situacaoExecucao, o.obra_planejada_versao AS versaoPlanejamento
  FROM obras_formacao o JOIN formacoes_equipe f ON f.id = o.formacao_id
  JOIN equipes e ON e.id = f.equipe_id LEFT JOIN funcionarios l ON l.id = f.lider_id`;

// A união dos períodos deve cobrir todos os dias, sem confundir escalação com execução.
function periodoCoberto(inicio: string, fim: string, vinculos: VinculoObraPlanejada[]): boolean {
  let proximo = inicio;
  for (const vinculo of [...vinculos].sort((a, b) => a.dataInicio.localeCompare(b.dataInicio))) {
    if (vinculo.dataFimPrevista < proximo) continue;
    if (vinculo.dataInicio > proximo) return false;
    if (vinculo.dataFimPrevista >= fim) return true;
    const data = new Date(`${vinculo.dataFimPrevista}T12:00:00Z`);
    data.setUTCDate(data.getUTCDate() + 1);
    proximo = data.toISOString().slice(0, 10);
  }
  return false;
}
function completar(obra: ObraPlanejada, recebidos: VinculoObraPlanejada[], pendentes = new Set(listarObrasNaoConcluidas().map(o => o.obraId))): ObraPlanejada {
  const vinculos = recebidos.map((vinculo) => ({ ...vinculo,
    concluida: Boolean(vinculo.concluida),
    ativo: vinculo.situacaoExecucao !== "CANCELADA" && ["LIBERADA", "APROVADA"].includes(vinculo.statusAprovacao)
      && (vinculo.situacaoExecucao !== "CONCLUIDA" || Boolean(vinculo.concluida)),
  }));
  // Uma nova tentativa atende somente a pendência que originou seu vínculo.
  // Rascunhos e cancelamentos não consomem pendências; o histórico permanece intacto.
  const salvos = vinculos.filter((vinculo) => vinculo.situacaoExecucao !== "CANCELADA"
    && ["LIBERADA", "APROVADA"].includes(vinculo.statusAprovacao));
  const pendenciasReescalacao = salvos.filter(v => pendentes.has(v.obraId));
  const temPeriodo = Boolean(obra.dataInicio && obra.dataFimPrevista);
  const ativos = vinculos.filter((vinculo) => vinculo.ativo);
  const quantidadeEscalacoes = new Set(ativos.map((vinculo) => vinculo.formacaoId)).size;
  const coberto = temPeriodo ? periodoCoberto(obra.dataInicio!, obra.dataFimPrevista!, ativos) : false;
  const status: StatusObraPlanejada = obra.situacao === "CANCELADA" ? "CANCELADA"
    : pendenciasReescalacao.length ? "PENDENTE_REESCALACAO"
    : !quantidadeEscalacoes ? (obra.situacao === "ADIADA" ? "ADIADA" : "PENDENTE")
    : !obra.escalacoesNecessarias || quantidadeEscalacoes >= obra.escalacoesNecessarias ? "ESCALADA" : "PARCIALMENTE_ESCALADA";
  return { ...obra, fluxoGerenciado: Boolean(obra.fluxoGerenciado), fluxo: fluxoDaObra(obra.id), vinculos, status, quantidadeEscalacoes, periodoCoberto: coberto, pendenciasReescalacao };
}
export function buscarObraPlanejada(id: number): ObraPlanejada | null {
  validarId(id);
  const obra = database.prepare(`${selectObras} WHERE id = ?`).get(id) as unknown as ObraPlanejada | undefined;
  if (!obra) return null;
  const vinculos = database.prepare(`${selectVinculos} WHERE o.obra_planejada_id = ? ORDER BY f.id`).all(id) as unknown as VinculoObraPlanejada[];
  return completar(obra, vinculos);
}
export function listarObrasPlanejadas(filtro: { inicio?: string; fim?: string; busca?: string; status?: string; disponiveis?: boolean } = {}): ObraPlanejada[] {
  if (filtro.inicio || filtro.fim) validarPeriodoObraPlanejada(filtro.inicio!, filtro.fim!);
  const obras = database.prepare(`${selectObras}${filtro.inicio ? " WHERE data_inicio IS NULL OR (data_inicio <= ? AND data_fim_prevista >= ?)" : ""} ORDER BY servico, contratante, id`)
    .all(...(filtro.inicio ? [filtro.fim!, filtro.inicio] : [])) as unknown as ObraPlanejada[];
  const vinculos = database.prepare(`${selectVinculos} WHERE o.obra_planejada_id IS NOT NULL ORDER BY f.id`).all() as unknown as (VinculoObraPlanejada & { planejamentoId: number })[];
  const normalizarBusca = (valor: string) => valor.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleUpperCase("pt-BR");
  const termo = normalizarBusca(filtro.busca?.trim() || "");
  const statusValidos = ["PENDENTE", "PENDENTE_REESCALACAO", "PARCIALMENTE_ESCALADA", "ESCALADA", "ADIADA", "CANCELADA"];
  if (filtro.status && !statusValidos.includes(filtro.status)) throw new Error("Status do planejamento inválido.");
  const pendentes = new Set(listarObrasNaoConcluidas().map(o => o.obraId));
  return obras.map((obra) => completar(obra, vinculos.filter((vinculo) => vinculo.planejamentoId === obra.id), pendentes))
    .filter((obra) => (!filtro.disponiveis || obra.situacao !== "CANCELADA") && (!filtro.status || obra.status === filtro.status)
      && normalizarBusca(`${obra.nome} ${obra.contratante} ${obra.servico} ${obra.localizacaoNome || ""}`).includes(termo));
}
function registrarHistorico(id: number, tipo: string, descricao: string, anterior: unknown, novo: unknown): void {
  database.prepare(`INSERT INTO historico_obras_planejadas (obra_planejada_id, tipo, descricao, dados_anteriores_json, dados_novos_json)
    VALUES (?, ?, ?, ?, ?)`).run(id, tipo, descricao, anterior ? JSON.stringify(anterior) : null, JSON.stringify(novo));
}
export function cadastrarObraPlanejada(dados: DadosObraPlanejada): ObraPlanejada {
  const obra = normalizar(dados);
  database.exec("BEGIN");
  try {
    const id = Number(database.prepare(`INSERT INTO obras_planejadas
      (nome, contratante, servico, localizacao_nome, localizacao_url, observacoes, data_inicio, data_fim_prevista, escalacoes_necessarias)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(obra.nome, obra.contratante, obra.servico, obra.localizacaoNome ?? null,
      obra.localizacaoUrl ?? null, obra.observacoes ?? null, obra.dataInicio ?? null, obra.dataFimPrevista ?? null, obra.escalacoesNecessarias ?? null).lastInsertRowid);
    database.prepare("UPDATE obras_planejadas SET tipo_fluxo=?, modalidade_entregas=?, fluxo_gerenciado=? WHERE id=?")
      .run(obra.tipoFluxo ?? "MONTAGEM_INSTALACAO", obra.modalidadeEntregas ?? "UNICA", dados.tipoFluxo === undefined ? 0 : 1, id);
    registrarHistorico(id, "CADASTRO", "Obra planejada cadastrada.", null, obra);
    database.exec("COMMIT");
    return buscarObraPlanejada(id)!;
  } catch (error) { database.exec("ROLLBACK"); throw error; }
}
export function atualizarObraPlanejada(id: number, dados: Partial<DadosObraPlanejada> & {
  versao: number; confirmarVinculos?: boolean; acao?: "EDITAR" | "ADIAR" | "RETOMAR" | "CANCELAR";
}): ObraPlanejada {
  const atual = buscarObraPlanejada(id);
  if (!atual) throw new Error("Obra planejada não encontrada.");
  if (atual.situacao === "CANCELADA") throw new Error("Uma obra cancelada fica disponível apenas para consulta.");
  if (!dados || dados.versao !== atual.versao) throw new Error("Esta obra foi alterada por outro usuário. Recarregue e tente novamente.");
  const acao = dados.acao ?? "EDITAR";
  if (!["EDITAR", "ADIAR", "RETOMAR", "CANCELAR"].includes(acao)) throw new Error("Ação do planejamento inválida.");
  // Cancelamento e adiamento aceitam apenas os campos da ação, sem alterações ocultas.
  const obra = normalizar(acao === "CANCELAR" || acao === "RETOMAR" ? atual : acao === "ADIAR"
    ? dados.dataInicio !== undefined || dados.dataFimPrevista !== undefined
      ? { ...atual, dataInicio: dados.dataInicio, dataFimPrevista: dados.dataFimPrevista } : atual : { ...atual, ...dados });
  if (acao === "ADIAR" && dados.dataInicio !== undefined && atual.dataInicio && obra.dataInicio! <= atual.dataInicio) {
    throw new Error("Para adiar, informe um início posterior ao atual.");
  }
  if (atual.vinculos.length && dados.confirmarVinculos !== true) throw new VinculosObraPlanejadaError(atual);
  const situacao = acao === "CANCELAR" ? "CANCELADA" : acao === "ADIAR" ? "ADIADA" : acao === "RETOMAR" ? "ATIVA" : atual.situacao;
  database.exec("BEGIN IMMEDIATE");
  try {
    const vigente = buscarObraPlanejada(id)!;
    if (vigente.versao !== dados.versao) throw new Error("Esta obra foi alterada por outro usuário. Recarregue e tente novamente.");
    if (vigente.vinculos.length && (obra.tipoFluxo !== vigente.tipoFluxo || obra.modalidadeEntregas !== vigente.modalidadeEntregas
      || (!vigente.fluxoGerenciado && dados.tipoFluxo !== undefined))) throw new Error("Obra com histórico de escalações não pode trocar de fluxo. Preserve as etapas existentes.");
    database.prepare(`UPDATE obras_planejadas SET nome = ?, contratante = ?, servico = ?, localizacao_nome = ?, localizacao_url = ?,
      observacoes = ?, data_inicio = ?, data_fim_prevista = ?, escalacoes_necessarias = ?, situacao = ?, versao = versao + 1,
      atualizado_em = CURRENT_TIMESTAMP WHERE id = ?`).run(obra.nome, obra.contratante, obra.servico, obra.localizacaoNome ?? null,
      obra.localizacaoUrl ?? null, obra.observacoes ?? null, obra.dataInicio ?? null, obra.dataFimPrevista ?? null, obra.escalacoesNecessarias ?? null, situacao, id);
    database.prepare("UPDATE obras_planejadas SET tipo_fluxo=?, modalidade_entregas=?, fluxo_gerenciado=? WHERE id=?")
      .run(obra.tipoFluxo ?? atual.tipoFluxo!, obra.modalidadeEntregas ?? atual.modalidadeEntregas!, atual.fluxoGerenciado || dados.tipoFluxo !== undefined ? 1 : 0, id);
    registrarHistorico(id, acao, acao === "ADIAR" ? "Obra adiada; escalações existentes preservadas."
      : acao === "CANCELAR" ? "Planejamento cancelado; escalações existentes preservadas." : "Planejamento alterado; escalações existentes preservadas.",
      atual, { ...obra, situacao, versao: atual.versao + 1 });
    database.exec("COMMIT");
    return buscarObraPlanejada(id)!;
  } catch (error) { database.exec("ROLLBACK"); throw error; }
}
export function listarHistoricoObraPlanejada(id: number) {
  if (!buscarObraPlanejada(id)) throw new Error("Obra planejada não encontrada.");
  return database.prepare(`SELECT id, tipo, descricao, dados_anteriores_json AS dadosAnterioresJson,
    dados_novos_json AS dadosNovosJson, criado_em AS criadoEm FROM historico_obras_planejadas
    WHERE obra_planejada_id = ? ORDER BY id DESC`).all(id);
}
