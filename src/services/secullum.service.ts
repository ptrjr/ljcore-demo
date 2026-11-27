import { faixasContratuaisFuncionario, contratoValidoNaData, listarContratos } from "./contrato-funcionario.service.js";
import { database } from "../database/database.js";
import { listarEvidenciasContratoPendentes } from "./evidencia-contrato.service.js";
import { dataContratoValida, recortarFaixasContrato, periodoCompetencia } from "./contrato-funcionario.service.js";

export class FalhaSecullum extends Error {
  constructor(public codigo: string, mensagem: string, public httpStatus?: number) { super(mensagem); }
}
export function mensagemSeguraSecullum(error: unknown): string {
  return error instanceof FalhaSecullum ? error.message : "Falha técnica na sincronização. Registros locais preservados; confira conexão, cadastro e disponibilidade do Secullum.";
}

import {
  salvarImportacao,
  type MarcacaoImportada,
} from "../database/importacao.repository.js";

import {
  finalizarSincronizacaoSecullum,
  iniciarSincronizacaoSecullum,
  salvarItemSincronizacaoSecullum,
  type TipoSincronizacaoSecullum,
} from "../database/sincronizacao-secullum.repository.js";

import {
  sincronizarCadastrosFuncionarios,
  type FuncionarioAtivoSecullum,
} from "../database/funcionario.repository.js";

const enderecoAutenticador =
  "https://autenticador.secullum.com.br";

const enderecoPontoWeb =
  "https://pontowebintegracaoexterna.secullum.com.br/IntegracaoExterna";

const clienteIdPontoWeb = "3";

interface RespostaAutenticacao {
  access_token?: string;
  token_type?: string;
  expires_in?: number;
  error?: string;
  error_description?: string;
}

interface BancoSecullumRecebido {
  id: string | number;
  nome: string;
  clienteId: string | number;
  identificador: string;
}

interface ContextoSincronizacaoSecullum {
  token: string;
  banco: BancoSecullum;
  funcionariosSecullum:
    FuncionarioSecullumRecebido[];
  periodo?: { periodoInicio: string; periodoFim: string };
}

interface FuncionarioSecullumRecebido {
  Id?: string | number;
  Nome?: string;
  NumeroFolha?: string | number;
  NumeroPis?: string;
  Cpf?: string;
  Admissao?: string;
  Demissao?: string | null;

  EmpresaId?: string | number;
  Empresa?: unknown;

  /*
   * O Secullum pode retornar esses
   * campos como texto ou objeto.
   */
  Funcao?: unknown;
  Departamento?: unknown;

  Invisivel?: boolean;
}

function resolverVinculoPeriodo(funcionarios: FuncionarioSecullumRecebido[], folha: string, inicio: string, fim: string) {
  const digitos = (v: unknown) => String(v ?? "").replace(/[^0-9]/g, "");
  const daFolha = funcionarios.filter(f => String(f.NumeroFolha ?? "").trim() === folha.trim());
  const elegivel = (f: FuncionarioSecullumRecebido) => {
    const admissao = normalizarDataSecullum(f.Admissao), desligamento = normalizarDataSecullum(f.Demissao);
    if (admissao && desligamento && admissao > desligamento) throw new FalhaSecullum("IDENTIFICACAO_AMBIGUA", "Datas contratuais incompatíveis. Confira os vínculos no Secullum.");
    return (!admissao || admissao <= fim) && (!desligamento || desligamento >= inicio);
  };
  const atuaisDaFolha = daFolha.filter(elegivel);
  if (!atuaisDaFolha.length) throw new FalhaSecullum(daFolha.length ? "FORA_COMPETENCIA" : "FUNCIONARIO_NAO_ENCONTRADO",
    "Funcionário sem cadastro elegível no período consultado. Registros locais preservados; confira o vínculo no Secullum.");
  if (atuaisDaFolha.length !== 1) throw new FalhaSecullum("IDENTIFICACAO_AMBIGUA", "Há mais de um cadastro externo elegível para esta folha no período. Revisão manual necessária.");
  const alvo = atuaisDaFolha[0];
  const cpf = digitos(alvo.Cpf), pis = digitos(alvo.NumeroPis);
  const relacionados = funcionarios.filter(f => cpf
    ? digitos(f.Cpf) === cpf || Boolean(pis && digitos(f.NumeroPis) === pis)
    : Boolean(pis && digitos(f.NumeroPis) === pis));
  const candidatos = relacionados.filter(elegivel);
  if (candidatos.some(f => (cpf && digitos(f.Cpf) && digitos(f.Cpf) !== cpf)
    || (pis && digitos(f.NumeroPis) && digitos(f.NumeroPis) !== pis))) {
    throw new FalhaSecullum("IDENTIFICACAO_AMBIGUA", "Identificações pessoais conflitantes entre cadastros elegíveis. Confira os vínculos; dados pessoais omitidos.");
  }
  if (candidatos.length !== 1 || candidatos.some(f => !normalizarDataSecullum(f.Admissao))) {
    throw new FalhaSecullum("IDENTIFICACAO_AMBIGUA", "Há contratos simultaneamente elegíveis ou datas insuficientes no período. Revisão manual necessária; confira os vínculos sem excluir o histórico.");
  }
  return { funcionario: alvo, regra: "Vínculo único elegível na competência, por identidade e intervalo contratual; contratos históricos e futuros fora do período desconsiderados." };
}

interface LinhaCalculoSecullum {
  Key?: string;
  Value?: unknown[];
}

interface RespostaCalculoSecullum {
  Colunas?: unknown[];
  Linhas?: LinhaCalculoSecullum[];
  Totais?: unknown[];
}

export interface BancoSecullum {
  id: string;
  nome: string;
  identificador: string;
}

const obterFaixasCompetenciaSecullum = periodoCompetencia;

function obterCredenciais(): {
  usuario: string;
  senha: string;
} {
  const usuario =
    process.env.SECULLUM_USUARIO
      ?.trim();

  const senha =
    process.env.SECULLUM_SENHA;

  if (!usuario || !senha) {
    throw new Error(
      "As credenciais do Secullum não foram configuradas no arquivo .env."
    );
  }

  return {
    usuario,
    senha,
  };
}

async function autenticarSecullum():
  Promise<string> {
  const {
    usuario,
    senha,
  } = obterCredenciais();

  const formulario =
    new URLSearchParams({
      grant_type: "password",
      username: usuario,
      password: senha,
      client_id:
        clienteIdPontoWeb,
    });

  const resposta = await fetch(
    `${enderecoAutenticador}/Token`,
    {
      method: "POST",

      headers: {
        "Content-Type":
          "application/x-www-form-urlencoded",
      },

      body:
        formulario.toString(),

      signal:
        AbortSignal.timeout(15000),
    }
  );

  const dados =
    await resposta.json() as
      RespostaAutenticacao;

  if (
    !resposta.ok ||
    !dados.access_token
  ) {
    throw new Error(
      "Não foi possível autenticar no Secullum."
    );
  }

  return dados.access_token;
}

async function listarBancosAutorizados(
  token: string
): Promise<BancoSecullum[]> {
  const resposta = await fetch(
    `${enderecoAutenticador}/ContasSecullumExterno/ListarBancos/`,
    {
      method: "GET",

      headers: {
        Authorization:
          `Bearer ${token}`,
      },

      signal:
        AbortSignal.timeout(15000),
    }
  );

  if (!resposta.ok) {
    throw new Error(
      "Não foi possível consultar os bancos autorizados no Secullum."
    );
  }

  const bancos =
    await resposta.json() as
      BancoSecullumRecebido[];

  return bancos
    .filter(
      (banco) =>
        String(
          banco.clienteId
        ) === clienteIdPontoWeb
    )
    .map((banco) => ({
      id:
        String(banco.id),

      nome:
        banco.nome,

      identificador:
        banco.identificador
          .replaceAll("-", ""),
    }));
}

async function obterContextoSecullum(): Promise<{
  token: string;
  banco: BancoSecullum;
}> {
  const token =
    await autenticarSecullum();

  const bancos =
    await listarBancosAutorizados(
      token
    );

  const banco =
    bancos[0];
  if (bancos.length > 1) throw new FalhaSecullum("BANCO_AMBIGUO", "Mais de um banco Secullum está autorizado. Confirme o banco da integração antes de sincronizar; nenhum banco foi escolhido automaticamente.");

  if (!banco) {
    throw new Error(
      "Nenhum banco do Ponto Web foi autorizado."
    );
  }

  return {
    token,
    banco,
  };
}

function montarCabecalhos(
  token: string,
  banco: BancoSecullum,
  incluirJson = false
): Record<string, string> {
  const cabecalhos:
    Record<string, string> = {
      Authorization:
        `Bearer ${token}`,

      "Accept-Language":
        "pt-BR",

      secullumidbancoselecionado:
        banco.id,
    };

  if (incluirJson) {
    cabecalhos["Content-Type"] =
      "application/json";
  }

  return cabecalhos;
}

async function consultarFuncionarios(
  token: string,
  banco: BancoSecullum
): Promise<FuncionarioSecullumRecebido[]> {
  const resposta = await fetch(
    `${enderecoPontoWeb}/Funcionarios?pis=`,
    {
      method: "GET",

      headers:
        montarCabecalhos(
          token,
          banco
        ),

      signal:
        AbortSignal.timeout(15000),
    }
  );

  if (!resposta.ok) {
    throw new FalhaSecullum("CADASTROS_INDISPONIVEIS", `Não foi possível atualizar os cadastros do Secullum (HTTP ${resposta.status}). Nenhum cartão será consultado.`, resposta.status);
  }

  const funcionarios = await resposta.json();
  if (!Array.isArray(funcionarios) || funcionarios.length === 0) throw new FalhaSecullum("CADASTROS_INVALIDOS", "O Secullum não retornou uma lista cadastral válida. Nenhum cartão será consultado.");
  return funcionarios;
}

function validarCompetencia(
  funcionarioId: number,
  ano: number,
  mes: number
): void {
  if (
    !Number.isInteger(funcionarioId) ||
    funcionarioId <= 0
  ) {
    throw new Error(
      "Funcionário inválido."
    );
  }

  if (
    !Number.isInteger(ano) ||
    ano < 2000 ||
    ano > 2100
  ) {
    throw new Error(
      "Ano inválido."
    );
  }

  if (
    !Number.isInteger(mes) ||
    mes < 1 ||
    mes > 12
  ) {
    throw new Error(
      "Mês inválido."
    );
  }
}

function formatarDataBrasileira(
  dataIso: string
): string {
  const resultado =
    dataIso.match(
      /^(\d{4})-(\d{2})-(\d{2})/
    );

  if (!resultado) {
    throw new Error(
      "Data inválida recebida do Secullum."
    );
  }

  const [, ano, mes, dia] =
    resultado;

  return `${dia}/${mes}/${ano}`;
}

function normalizarTexto(
  valor: unknown
): string | null {
  if (
    valor === null ||
    valor === undefined
  ) {
    return null;
  }

  const texto =
    String(valor).trim();

  return texto || null;
}

function normalizarDataSecullum(
  valor: unknown
): string | null {
  const texto =
    normalizarTexto(valor);

  if (!texto) {
    return null;
  }

  /*
   * Formato normalmente recebido:
   * 2026-08-03T00:00:00
   */
  const formatoIso =
    texto.match(
      /^(\d{4})-(\d{2})-(\d{2})/
    );

  if (formatoIso) {
    const [, ano, mes, dia] =
      formatoIso;

    const data = `${ano}-${mes}-${dia}`;
    if (!dataContratoValida(data)) throw new FalhaSecullum("CADASTRO_INVALIDO", "Data contratual inválida no cadastro do Secullum.");
    return data;
  }

  /*
   * Também aceita DD/MM/AAAA caso
   * alguma instalação retorne assim.
   */
  const formatoBrasileiro =
    texto.match(
      /^(\d{2})\/(\d{2})\/(\d{4})/
    );

  if (formatoBrasileiro) {
    const [, dia, mes, ano] =
      formatoBrasileiro;

    const data = `${ano}-${mes}-${dia}`;
    if (!dataContratoValida(data)) throw new FalhaSecullum("CADASTRO_INVALIDO", "Data contratual inválida no cadastro do Secullum.");
    return data;
  }

  throw new FalhaSecullum("CADASTRO_INVALIDO", "Formato de data contratual não reconhecido no Secullum.");
}

function extrairDescricaoCadastro(
  valor: unknown
): string | null {
  if (
    valor === null ||
    valor === undefined
  ) {
    return null;
  }

  if (
    typeof valor === "string" ||
    typeof valor === "number"
  ) {
    return normalizarTexto(valor);
  }

  if (
    typeof valor !== "object"
  ) {
    return null;
  }

  const objeto =
    valor as Record<
      string,
      unknown
    >;

  return normalizarTexto(
    objeto.Nome ??
    objeto.nome ??
    objeto.Descricao ??
    objeto.descricao
  );
}

function estaInvisivel(
  valor: unknown
): boolean {
  return (
    valor === true ||
    valor === 1 ||
    valor === "1" ||
    valor === "true"
  );
}

function obterValorColuna(
  colunas: string[],
  valores: unknown[],
  nomeColuna: string
): string | null {
  const indice =
    colunas.findIndex(
      (coluna) =>
        coluna.trim().toUpperCase() ===
        nomeColuna
          .trim()
          .toUpperCase()
    );

  if (indice < 0) {
    return null;
  }

  return normalizarTexto(
    valores[indice]
  );
}

async function calcularCartaoSecullum(
  token: string,
  banco: BancoSecullum,
  funcionario:
    FuncionarioSecullumRecebido,
  dataInicial: string,
  dataFinal: string
): Promise<RespostaCalculoSecullum> {
  if (!dataContratoValida(dataInicial) || !dataContratoValida(dataFinal) || dataInicial > dataFinal) {
    throw new FalhaSecullum("INTERVALO_INVALIDO", "Intervalo contratual inválido; cálculo não enviado.");
  }
  const cpfOriginal = normalizarTexto(funcionario.Cpf) || "";
  const cpf = cpfOriginal.replace(/[^0-9]/g, "");
  const pis = (normalizarTexto(funcionario.NumeroPis) || "").replace(/[^0-9]/g, "");
  const identificadorValido = (valor: string) => /^\d{11}$/.test(valor) && !/^(\d)\1+$/.test(valor);
  if (cpfOriginal ? !identificadorValido(cpf) : !identificadorValido(pis)) {
    throw new FalhaSecullum("IDENTIFICACAO_INVALIDA", "CPF/PIS ausente ou com formato inválido no cadastro atualizado. Confira a identificação no Secullum; valores não são registrados no diagnóstico.");
  }

  const resposta = await fetch(
    `${enderecoPontoWeb}/Calcular`,
    {
      method: "POST",

      headers:
        montarCabecalhos(
          token,
          banco,
          true
        ),

      body:
        JSON.stringify({
          FuncionarioCpf:
            cpf,

          FuncionarioPis:
            cpf ? "" : pis,

          DataInicial:
            dataInicial,

          DataFinal:
            dataFinal,

          CentrosDeCustos:
            [],
        }),

      signal:
        AbortSignal.timeout(30000),
    }
  );

  if (!resposta.ok) {
    const mensagem =
      await resposta.text();

    const naoEncontrado = /funcion[aá]rio n[aã]o (?:encontrado|localizado)/i.test(mensagem);
    throw new FalhaSecullum(naoEncontrado ? "FUNCIONARIO_NAO_ENCONTRADO" : "CALCULO_REJEITADO",
      `O Secullum recusou /Calcular (HTTP ${resposta.status}; identificação ${cpf ? "CPF" : "PIS"}; ${dataInicial} a ${dataFinal}). `
      + (naoEncontrado ? "Funcionário não localizado pela API. " : "Falha de cálculo. ")
      + "Confira identificação, banco autorizado, permissões e disponibilidade do cartão de rescisão. A resposta não comprova que a rescisão causou a falha. Registros locais preservados.", resposta.status);
  }

  return await resposta.json() as
    RespostaCalculoSecullum;
}

export async function testarConexaoSecullum(): Promise<{
  conectado: boolean;
  quantidadeBancos: number;
  bancos: BancoSecullum[];
}> {
  const token =
    await autenticarSecullum();

  const bancos =
    await listarBancosAutorizados(
      token
    );

  if (bancos.length === 0) {
    throw new Error(
      "A conta foi autenticada, mas nenhum banco do Ponto Web foi autorizado."
    );
  }

  return {
    conectado: true,

    quantidadeBancos:
      bancos.length,

    bancos,
  };
}

export async function testarConsultaFuncionariosSecullum(): Promise<{
  conectado: boolean;
  banco: string;
  quantidadeFuncionarios: number;
  camposDisponiveis: string[];
}> {
  const {
    token,
    banco,
  } =
    await obterContextoSecullum();

  const funcionarios =
    await consultarFuncionarios(
      token,
      banco
    );

  const primeiroFuncionario =
    funcionarios[0];

  return {
    conectado: true,

    banco:
      banco.nome,

    quantidadeFuncionarios:
      funcionarios.length,

    camposDisponiveis:
      primeiroFuncionario
        ? Object.keys(
            primeiroFuncionario
          )
        : [],
  };
}

export async function sincronizarCadastrosAtivosSecullum(contexto?: ContextoSincronizacaoSecullum): Promise<{
  banco: string;
  quantidadeRecebidaSecullum: number;
  quantidadeAtivosValidos: number;
  quantidadeDesligadosValidos: number;
  quantidadeIgnorados: number;
  recebidos: number;
  inseridos: number;
  atualizados: number;
  desativados: number;
}> {
  const {
    token,
    banco,
  } =
    contexto ?? await obterContextoSecullum();

  const funcionariosRecebidos =
    contexto?.funcionariosSecullum ?? await consultarFuncionarios(
      token,
      banco
    );

  const funcionariosPorFolha =
    new Map<
      string,
      FuncionarioAtivoSecullum
    >();

  for (
    const funcionario of
    funcionariosRecebidos.filter(f => {
      if (!contexto?.periodo) return true;
      const mesmaFolha = funcionariosRecebidos.filter(outro => String(outro.NumeroFolha ?? "").trim() === String(f.NumeroFolha ?? "").trim());
      if (mesmaFolha.length < 2) return true;
      const elegiveis = mesmaFolha.filter(outro => {
        const a = normalizarDataSecullum(outro.Admissao), d = normalizarDataSecullum(outro.Demissao);
        return (!a || a <= contexto.periodo!.periodoFim) && (!d || d >= contexto.periodo!.periodoInicio);
      });
      return elegiveis.length === 1 && elegiveis[0] === f;
    })
  ) {
    const numeroFolha =
      normalizarTexto(
        funcionario.NumeroFolha
      );

    const nome =
      normalizarTexto(
        funcionario.Nome
      );

    const desligamento =
      normalizarDataSecullum(
        funcionario.Demissao
      );

    const invisivel =
      estaInvisivel(
        funcionario.Invisivel
      );

    /*
     * Funcionários desligados continuam
     * sendo sincronizados para preservar
     * a data da demissão e o histórico.
     *
     * Um cadastro invisível sem demissão
     * permanece ignorado, pois pode ser
     * apenas um cadastro oculto ou de teste.
     */
    if (
      !numeroFolha ||
      !nome ||
      (
        invisivel &&
        !desligamento
      )
    ) {
      continue;
    }

    if (funcionariosPorFolha.has(numeroFolha)) throw new FalhaSecullum("IDENTIFICACAO_AMBIGUA", "Há números de folha duplicados no banco autorizado. Confira empresa/contrato e identificação no Secullum; nenhum cadastro foi alterado.");
    const admissao = normalizarDataSecullum(funcionario.Admissao);
    if (admissao && desligamento && admissao > desligamento) throw new FalhaSecullum("CADASTRO_INVALIDO", "Admissão posterior ao desligamento no cadastro. Nenhum cadastro foi alterado.");
    funcionariosPorFolha.set(
      numeroFolha,
      {
        numeroFolha,
        nome,

        admissao:
          admissao,

        desligamento,

        funcao:
          extrairDescricaoCadastro(
            funcionario.Funcao
          ),

        departamento:
          extrairDescricaoCadastro(
            funcionario.Departamento
          ),

        empresa:
          extrairDescricaoCadastro(
            funcionario.Empresa
          ),

        empresaIdSecullum:
          normalizarTexto(
            funcionario.EmpresaId
          ),

        ativo:
          desligamento === null,
      }
    );
  }

  const funcionariosSincronizados =
    Array.from(
      funcionariosPorFolha.values()
    );

  const quantidadeAtivosValidos =
    funcionariosSincronizados.filter(
      (funcionario) =>
        funcionario.ativo !== false
    ).length;

  const quantidadeDesligadosValidos =
    funcionariosSincronizados.filter(
      (funcionario) =>
        funcionario.ativo === false
    ).length;

  const resultado =
    sincronizarCadastrosFuncionarios(
      funcionariosSincronizados
    );

  return {
    banco:
      banco.nome,

    quantidadeRecebidaSecullum:
      funcionariosRecebidos.length,

    quantidadeAtivosValidos,

    quantidadeDesligadosValidos,

    quantidadeIgnorados:
      funcionariosRecebidos.length -
      funcionariosSincronizados.length,

    ...resultado,
  };
}

function dispensaPorDesligamento(funcionarioId: number, ano: number, mes: number) {
  const f = database.prepare('SELECT nome, numero_folha AS numeroFolha, desligamento FROM funcionarios WHERE id=?').get(funcionarioId) as
    { nome: string; numeroFolha: string; desligamento: string | null } | undefined;
  const { periodoInicio, periodoFim } = obterFaixasCompetenciaSecullum(ano, mes);
  if (!f?.desligamento || !dataContratoValida(f.desligamento) || f.desligamento >= periodoInicio) return null;
  // Recontratação e revisão cadastral não podem ser ocultadas pelo desligamento do cadastro resumo.
  const contratos = listarContratos(funcionarioId);
  if (contratos.some(c => c.revisaoNecessaria || (!c.admissao || c.admissao <= periodoFim) && (!c.desligamento || c.desligamento >= periodoInicio))) return null;
  const aviso = `Funcionário desligado em ${f.desligamento.split('-').reverse().join('/')}; competência posterior ao vínculo. Consulta externa não realizada.`;
  return { funcionarioId, funcionarioNome: f.nome, numeroFolha: f.numeroFolha, banco: 'Consulta externa não realizada',
    periodoInicio, periodoFim, marcacoesSincronizadas: 0, cartaoId: null, regraVinculo: aviso, aviso,
    ignoradoPorDesligamento: true, cartaoExternoIndisponivel: false,
    evidenciasForaContrato: listarEvidenciasContratoPendentes(funcionarioId, periodoInicio, periodoFim) };
}

export async function sincronizarCompetenciaSecullum(
  funcionarioId: number,
  ano: number,
  mes: number,
  contextoCompartilhado?:
    ContextoSincronizacaoSecullum
): Promise<{
  funcionarioId: number;
  funcionarioNome: string;
  numeroFolha: string;
  banco: string;
  periodoInicio: string;
  periodoFim: string;
  marcacoesSincronizadas: number;
  cartaoId: number | null;
  evidenciasForaContrato: Array<{data: string; tipo: string}>;
  regraVinculo: string;
  cartaoExternoIndisponivel?: boolean;
  ignoradoPorDesligamento?: boolean;
  aviso?: string;
}> {
  validarCompetencia(
    funcionarioId,
    ano,
    mes
  );
  const dispensa = dispensaPorDesligamento(funcionarioId, ano, mes);
  if (!contextoCompartilhado) {
    const historicoId = iniciarSincronizacaoSecullum("INDIVIDUAL", ano, mes);
    try {
      const cadastro = database.prepare('SELECT ativo, desligamento FROM funcionarios WHERE id=?').get(funcionarioId);
      if (cadastro && !cadastro.ativo && !cadastro.desligamento) throw new FalhaSecullum('CADASTRO_INATIVO', 'Cadastro inativo sem data de desligamento. Confira o vínculo antes de consultar o cartão.');
      const resultado = dispensa ?? await sincronizarCompetenciaSecullum(funcionarioId, ano, mes, await prepararContextoSincronizacao(ano, mes));
      const pendente = resultado.evidenciasForaContrato.length > 0;
      salvarItemSincronizacaoSecullum(historicoId, { funcionarioId, funcionarioNome: resultado.funcionarioNome,
        numeroFolha: resultado.numeroFolha, status: resultado.cartaoExternoIndisponivel || resultado.ignoradoPorDesligamento ? "IGNORADO" : "SINCRONIZADO",
        marcacoesSincronizadas: resultado.marcacoesSincronizadas, motivo: resultado.aviso || resultado.regraVinculo });
      if (pendente) salvarItemSincronizacaoSecullum(historicoId, { funcionarioId, funcionarioNome: resultado.funcionarioNome,
        numeroFolha: null, status: "IGNORADO", motivo: "REVISAR: Evidências locais fora do contrato aguardam decisão do RH; não contabilizadas na folha." });
      finalizarSincronizacaoSecullum(historicoId, { status: pendente || resultado.cartaoExternoIndisponivel ? "PARCIAL" : "SUCESSO",
        quantidadeAtivos: 1, quantidadeSincronizados: resultado.cartaoExternoIndisponivel || resultado.ignoradoPorDesligamento ? 0 : 1,
        quantidadeIgnorados: resultado.cartaoExternoIndisponivel || resultado.ignoradoPorDesligamento ? 1 : 0, quantidadeErros: 0 });
      return resultado;
    } catch (error) {
      const revisao = error instanceof FalhaSecullum && ["CADASTRO_INATIVO", "FUNCIONARIO_NAO_ENCONTRADO", "IDENTIFICACAO_INVALIDA", "IDENTIFICACAO_AMBIGUA", "CARTAO_INDISPONIVEL", "BANCO_AMBIGUO"].includes(error.codigo);
      salvarItemSincronizacaoSecullum(historicoId, { funcionarioId, funcionarioNome: "Consulta individual",
        numeroFolha: null, status: revisao ? "IGNORADO" : "ERRO", motivo: `${revisao ? "REVISAR: " : ""}${mensagemSeguraSecullum(error)}` });
      finalizarSincronizacaoSecullum(historicoId, { status: revisao ? "PARCIAL" : "ERRO", quantidadeAtivos: 1,
        quantidadeSincronizados: 0, quantidadeIgnorados: 0, quantidadeErros: revisao ? 0 : 1 });
      throw error;
    }
  }

  if (dispensa) return dispensa;

  const funcionarioLocal = database
    .prepare(`
      SELECT
        id,
        numero_folha AS numeroFolha,
        nome,
        admissao,
        desligamento,
        funcao,
        departamento
      FROM funcionarios
      WHERE id = ?
    `)
    .get(funcionarioId) as {
      id: number;
      numeroFolha: string;
      nome: string;
      admissao: string | null;
      desligamento: string | null;
      funcao: string | null;
      departamento: string | null;
    } | undefined;

  if (!funcionarioLocal) {
    throw new Error(
      "Funcionário não encontrado no sistema local."
    );
  }

  const fechamentoExistente =
    database
      .prepare(`
        SELECT id
        FROM fechamentos_mensais
        WHERE funcionario_id = ?
          AND ano = ?
          AND mes = ?
      `)
      .get(
        funcionarioId,
        ano,
        mes
      );

  if (fechamentoExistente) {
    throw new Error(
      "Esta competência já está fechada e não pode ser sincronizada."
    );
  }

  const contexto = contextoCompartilhado;

  const {
    token,
    banco,
    funcionariosSecullum,
  } = contexto;

  const mesFormatado =
    String(mes).padStart(2, "0");

  const {
    periodoInicio,
    periodoFim,
    faixas,
  } = obterFaixasCompetenciaSecullum(
    ano,
    mes
  );
  const contratosDoPeriodo=listarContratos(funcionarioId).filter(c=>(!c.admissao||c.admissao<=periodoFim)&&(!c.desligamento||c.desligamento>=periodoInicio));
  const desligamentoDoPeriodo=contratosDoPeriodo.length===1?contratosDoPeriodo[0].desligamento:funcionarioLocal.desligamento;
  function preservarCartaoLocal(error: unknown) {
    if (!(desligamentoDoPeriodo && error instanceof FalhaSecullum && error.codigo === "FUNCIONARIO_NAO_ENCONTRADO")) throw error;
    const aviso = "Cartão externo indisponível após desligamento — registros locais preservados";
    const local = database.prepare(`SELECT id FROM cartoes_importados WHERE funcionario_id=?
      AND periodo_inicio<=? AND periodo_fim>=? ORDER BY id DESC LIMIT 1`).get(funcionarioId, periodoFim, periodoInicio) as { id: number } | undefined;
    const diagnostico = error.httpStatus ? ` HTTP ${error.httpStatus}.` : "";
    if (!local) throw new FalhaSecullum("CARTAO_INDISPONIVEL", `${aviso}.${diagnostico} Não há cartão local no período; busque a evidência no relatório/origem disponível da empresa. A causa da indisponibilidade não foi confirmada.`);
    return { funcionarioId, funcionarioNome: funcionarioLocal!.nome, numeroFolha: funcionarioLocal!.numeroFolha,
      banco: banco.nome, periodoInicio, periodoFim, cartaoId: local.id, marcacoesSincronizadas: 0,
      regraVinculo: "Registros locais preservados para conferência interna; nenhum cartão externo importado.",
      cartaoExternoIndisponivel: true, aviso: `${aviso}.${diagnostico} A causa da indisponibilidade não foi confirmada.`,
      evidenciasForaContrato: listarEvidenciasContratoPendentes(funcionarioId, periodoInicio, periodoFim) };
  }
  let vinculo: ReturnType<typeof resolverVinculoPeriodo>;
  try { vinculo = resolverVinculoPeriodo(funcionariosSecullum, funcionarioLocal.numeroFolha, periodoInicio, periodoFim); }
  catch (error) { return preservarCartaoLocal(error); }
  const { funcionario: funcionarioSecullum, regra: regraVinculo } = vinculo;

  const resultadosCalculo: Array<{
    colunas: string[];
    linhas: LinhaCalculoSecullum[];
  }> = [];

  const faixasContratuais = faixasContratuaisFuncionario(funcionarioId, faixas);
  if (!faixasContratuais.length) throw new FalhaSecullum("FORA_COMPETENCIA", "Não existe vínculo contratual nesta competência; nenhum cálculo foi enviado.");
  for (const faixa of faixasContratuais) {
    let calculo: RespostaCalculoSecullum;
    try { calculo = await calcularCartaoSecullum(
        token,
        banco,
        funcionarioSecullum,
        faixa.inicio,
        faixa.fim
      ); } catch (error) {
      return preservarCartaoLocal(error);
    }

    if (!Array.isArray(calculo.Colunas) || !calculo.Colunas.length || !Array.isArray(calculo.Linhas) || !calculo.Linhas.length) {
      throw new FalhaSecullum("CARTAO_INDISPONIVEL", "Uma faixa contratual não foi retornada pelo Secullum. Nenhuma importação parcial foi gravada; registros locais preservados para conferência manual.");
    }
    resultadosCalculo.push({
      colunas:
        Array.isArray(calculo.Colunas)
          ? calculo.Colunas.map(
              (coluna) =>
                String(coluna)
            )
          : [],

      linhas:
        Array.isArray(calculo.Linhas)
          ? calculo.Linhas
          : [],
    });
  }

  const possuiResultado =
    resultadosCalculo.some(
      (resultado) =>
        resultado.colunas.length > 0 &&
        resultado.linhas.length > 0
    );

  if (!possuiResultado) {
    throw new FalhaSecullum("CARTAO_INDISPONIVEL", "O Secullum não retornou o cartão no intervalo contratual. Registros locais preservados; confira manualmente o cartão de rescisão quando aplicável.");
  }

  const marcacoes:
    MarcacaoImportada[] = [];

  for (
    const resultado
    of resultadosCalculo
  ) {
    const {
      colunas,
      linhas,
    } = resultado;

    if (colunas.length === 0) {
      continue;
    }

    for (const linha of linhas) {
      const dataIso =
        normalizarTexto(
          linha.Key
        );

      if (!dataIso) {
        continue;
      }
      const data = normalizarDataSecullum(dataIso)!;
      if (data < periodoInicio || data > periodoFim) continue;

      const valores =
        Array.isArray(linha.Value)
          ? linha.Value
          : [];

      marcacoes.push({
        data:
          formatarDataBrasileira(
            dataIso
          ),

        entrada1:
          obterValorColuna(
            colunas,
            valores,
            "Entrada 1"
          ),

        saida1:
          obterValorColuna(
            colunas,
            valores,
            "Saída 1"
          ),

        entrada2:
          obterValorColuna(
            colunas,
            valores,
            "Entrada 2"
          ),

        saida2:
          obterValorColuna(
            colunas,
            valores,
            "Saída 2"
          ),

        entrada3:
          obterValorColuna(
            colunas,
            valores,
            "Entrada 3"
          ),

        saida3:
          obterValorColuna(
            colunas,
            valores,
            "Saída 3"
          ),

        horasNormais:
          obterValorColuna(
            colunas,
            valores,
            "Normais"
          ),

        horasExtras:
          obterValorColuna(
            colunas,
            valores,
            "Extras"
          ),

        faltas:
          obterValorColuna(
            colunas,
            valores,
            "Faltas"
          ),

        dsr:
          obterValorColuna(
            colunas,
            valores,
            "DSR"
          ),

        carga:
          obterValorColuna(
            colunas,
            valores,
            "Carga"
          ),
      });
    }
  }

  const porData = new Map<string, MarcacaoImportada>();
  for (const marcacao of marcacoes) {
    const data = normalizarDataSecullum(marcacao.data)!;
    const fora = !contratoValidoNaData(funcionarioId, data);
    const possuiEvidencia = [marcacao.entrada1,marcacao.saida1,marcacao.entrada2,marcacao.saida2,marcacao.entrada3,marcacao.saida3]
      .some(valor=>/^\d{2}:\d{2}$/.test(valor || ""))
      || [marcacao.horasNormais,marcacao.horasExtras].some(valor=>valor && /^\d+:\d{2}$/.test(valor) && valor !== "00:00");
    if (!fora || possuiEvidencia) porData.set(data, marcacao);
  }
  if (!porData.size) throw new FalhaSecullum("CARTAO_INDISPONIVEL", "Nenhuma marcação válida foi retornada. Registros locais preservados; revisão manual necessária.");

  const nome =
    normalizarTexto(
      funcionarioSecullum.Nome
    ) ??
    funcionarioLocal.nome;

  const admissao =
    funcionarioLocal.admissao
      ? formatarDataBrasileira(
          funcionarioLocal.admissao
        )
      : null;

  /*
   * A sincronização do cartão não deve
   * alterar os dados cadastrais locais.
   */
  const funcao =
    funcionarioLocal.funcao;

  const departamento =
    funcionarioLocal.departamento;

  const periodoTexto =
    `${formatarDataBrasileira(
      periodoInicio
    )} a ${formatarDataBrasileira(
      periodoFim
    )}`;

  const resultado =
    salvarImportacao({
      preservarMarcacoes: true,
      arquivo:
        `SECULLUM_API_${ano}_${mesFormatado}`,

      periodo:
        periodoTexto,

      funcionario: {
        nome,
        numeroFolha:
          funcionarioLocal.numeroFolha,
        admissao,
        funcao,
        departamento,
      },

      marcacoes: [...porData.values()],
    });

  return {
    funcionarioId:
      resultado.funcionarioId,

    funcionarioNome:
      nome,

    numeroFolha:
      funcionarioLocal.numeroFolha,

    banco:
      banco.nome,

    periodoInicio,
    periodoFim,

    marcacoesSincronizadas:
      resultado.marcacoesSalvas,

    cartaoId:
      resultado.cartaoId,
    regraVinculo,
    evidenciasForaContrato: listarEvidenciasContratoPendentes(funcionarioId, periodoInicio, periodoFim),
  };
}

async function prepararContextoSincronizacao(ano: number, mes: number): Promise<ContextoSincronizacaoSecullum> {
  try {
    const { token, banco } = await obterContextoSecullum();
    const funcionariosSecullum = await consultarFuncionarios(token, banco);
    const contexto = { token, banco, funcionariosSecullum, periodo: periodoCompetencia(ano, mes) };
    await sincronizarCadastrosAtivosSecullum(contexto);
    return contexto;
  } catch (error) {
    if (error instanceof FalhaSecullum && error.codigo === "BANCO_AMBIGUO") throw error;
    throw new FalhaSecullum("ATUALIZACAO_CADASTRAL_FALHOU", `Atualização cadastral obrigatória falhou. Nenhum cartão foi consultado. ${mensagemSeguraSecullum(error)}`);
  }
}

async function processarSincronizacaoFuncionariosAtivos(
  ano: number,
  mes: number
): Promise<{
  banco: string;
  ano: number;
  mes: number;
  quantidadeAtivos: number;
  quantidadeSincronizados: number;
  quantidadeIgnorados: number;
  quantidadeErros: number;
  quantidadePendencias: number;
  quantidadeElegiveis: number;
  pendencias: Array<{ funcionarioId: number | null; funcionarioNome: string; motivo: string }>;
  sincronizados: Array<{
    funcionarioId: number;
    funcionarioNome: string;
    numeroFolha: string;
    marcacoesSincronizadas: number;
    regraVinculo: string;
  }>;
  ignorados: Array<{
    funcionarioId: number;
    funcionarioNome: string;
    motivo: string;
  }>;
  erros: Array<{
    funcionarioId: number;
    funcionarioNome: string;
    erro: string;
  }>;
}> {
  if (
    !Number.isInteger(ano) ||
    ano < 2000 ||
    ano > 2100
  ) {
    throw new Error(
      "Ano inválido."
    );
  }

  if (
    !Number.isInteger(mes) ||
    mes < 1 ||
    mes > 12
  ) {
    throw new Error(
      "Mês inválido."
    );
  }

  let contexto: ContextoSincronizacaoSecullum;
  try { contexto = await prepararContextoSincronizacao(ano, mes); }
  catch (error) {
    if (!(error instanceof FalhaSecullum && error.codigo === "BANCO_AMBIGUO")) throw error;
    return { banco: "Banco não selecionado", ano, mes, quantidadeAtivos: 0, quantidadeElegiveis: 0,
      quantidadeSincronizados: 0, quantidadeIgnorados: 0, quantidadeErros: 0, quantidadePendencias: 1,
      pendencias: [{ funcionarioId: null, funcionarioNome: "Integração Secullum", motivo: error.message }],
      sincronizados: [], ignorados: [], erros: [] };
  }
  const { periodoInicio, periodoFim } = obterFaixasCompetenciaSecullum(ano, mes);
  const funcionariosAtivos =
    database
      .prepare(`
        SELECT
          id,
          nome,
          numero_folha AS numeroFolha, desligamento, ativo
        FROM funcionarios
        WHERE EXISTS(SELECT 1 FROM contratos_funcionario contrato WHERE contrato.funcionario_id=funcionarios.id AND (contrato.admissao IS NULL OR contrato.admissao<=?) AND (contrato.desligamento IS NULL OR contrato.desligamento>=?))
          OR desligamento < ?
        ORDER BY nome
      `)
      .all(periodoFim, periodoInicio, periodoInicio) as unknown as Array<{
        id: number;
        nome: string;
        numeroFolha: string;
        desligamento: string | null;
        ativo: number;
      }>;

  const { banco } = contexto;
  const pendencias: Array<{funcionarioId: number | null; funcionarioNome: string; motivo: string}> = [];
  // Cadastros com a mesma folha e mais de um vínculo elegível não são gravados
  // por tentativa. Mesmo sem funcionário local devem aparecer como revisão.
  const folhas = new Set(contexto.funcionariosSecullum.map(f => String(f.NumeroFolha ?? "").trim()));
  for (const folha of folhas) {
    if (!folha || funcionariosAtivos.some(f => f.numeroFolha === folha)) continue;
    try { resolverVinculoPeriodo(contexto.funcionariosSecullum, folha, periodoInicio, periodoFim); }
    catch (error) {
      if (error instanceof FalhaSecullum && error.codigo === "IDENTIFICACAO_AMBIGUA") {
        pendencias.push({ funcionarioId: null, funcionarioNome: "Cadastro externo com vínculos ambíguos", motivo: error.message });
      }
    }
  }

  const sincronizados: Array<{
    funcionarioId: number;
    funcionarioNome: string;
    numeroFolha: string;
    marcacoesSincronizadas: number;
    regraVinculo: string;
  }> = [];

  const ignorados: Array<{
    funcionarioId: number;
    funcionarioNome: string;
    motivo: string;
  }> = [];

  const erros: Array<{
    funcionarioId: number;
    funcionarioNome: string;
    erro: string;
  }> = [];

  for (
    const funcionario of
    funcionariosAtivos
  ) {
    const fechamentoExistente =
      database
        .prepare(`
          SELECT id
          FROM fechamentos_mensais
          WHERE funcionario_id = ?
            AND ano = ?
            AND mes = ?
        `)
        .get(
          funcionario.id,
          ano,
          mes
        );

    if (fechamentoExistente) {
      ignorados.push({
        funcionarioId:
          funcionario.id,

        funcionarioNome:
          funcionario.nome,

        motivo:
          "Competência já fechada.",
      });

      continue;
    }

    try {
      const dispensa = dispensaPorDesligamento(funcionario.id, ano, mes);
      if (dispensa) {
        ignorados.push({ funcionarioId: funcionario.id, funcionarioNome: funcionario.nome, motivo: dispensa.aviso });
        if (dispensa.evidenciasForaContrato.length) pendencias.push({ funcionarioId: funcionario.id, funcionarioNome: funcionario.nome,
          motivo: 'Evidências locais fora do contrato aguardam conferência do RH; horas preservadas fora da folha.' });
        continue;
      }
      if (!funcionario.ativo && !funcionario.desligamento) {
        pendencias.push({funcionarioId:funcionario.id,funcionarioNome:funcionario.nome,motivo:"Cadastro inativo sem data de desligamento. Confira o vínculo antes de consultar o cartão."});
        continue;
      }
      const resultado =
        await sincronizarCompetenciaSecullum(
          funcionario.id,
          ano,
          mes,
          contexto
        );

      if (resultado.cartaoExternoIndisponivel) {
        ignorados.push({ funcionarioId: funcionario.id, funcionarioNome: funcionario.nome, motivo: resultado.aviso! });
      } else sincronizados.push({
        funcionarioId:
          resultado.funcionarioId,

        funcionarioNome:
          resultado.funcionarioNome,

        numeroFolha:
          resultado.numeroFolha,

        marcacoesSincronizadas:
          resultado.marcacoesSincronizadas,
        regraVinculo: resultado.regraVinculo,
      });
      if (resultado.evidenciasForaContrato.length) pendencias.push({funcionarioId:funcionario.id,funcionarioNome:funcionario.nome,
        motivo:`${resultado.aviso ? resultado.aviso + " " : ""}Marcações fora do contrato em ${resultado.evidenciasForaContrato.map(item=>item.data).join(", ")}. Evidências preservadas; horas excluídas da folha. Conferência do RH necessária.`});
    } catch (error) {
      const revisao = error instanceof FalhaSecullum && ["FUNCIONARIO_NAO_ENCONTRADO","IDENTIFICACAO_INVALIDA","IDENTIFICACAO_AMBIGUA","CARTAO_INDISPONIVEL"].includes(error.codigo)
        || Boolean(funcionario.desligamento && error instanceof FalhaSecullum && error.httpStatus === 400);
      if (revisao) {
        pendencias.push({funcionarioId:funcionario.id,funcionarioNome:funcionario.nome,motivo:mensagemSeguraSecullum(error)});
        continue;
      }
      erros.push({
        funcionarioId:
          funcionario.id,

        funcionarioNome:
          funcionario.nome,

        erro:
          mensagemSeguraSecullum(error),
      });
    }
  }

  return {
    banco:
      banco.nome,

    ano,
    mes,

    quantidadeAtivos:
      funcionariosAtivos.length,

    quantidadeSincronizados:
      sincronizados.length,

    quantidadeIgnorados:
      ignorados.length,

    quantidadeErros:
      erros.length,
    quantidadeElegiveis: funcionariosAtivos.length - ignorados.filter(i => i.motivo.startsWith('Funcionário desligado em ')).length,
    quantidadePendencias: pendencias.length,
    pendencias,

    sincronizados,
    ignorados,
    erros,
  };
}

export async function sincronizarFuncionariosAtivosSecullum(
  ano: number,
  mes: number,
  tipo:
    TipoSincronizacaoSecullum =
      "LOTE"
) {
  /*
   * A validação ocorre antes da criação
   * do histórico para não registrar
   * solicitações claramente inválidas.
   */
  if (
    !Number.isInteger(ano) ||
    ano < 2000 ||
    ano > 2100
  ) {
    throw new Error(
      "Ano inválido."
    );
  }

  if (
    !Number.isInteger(mes) ||
    mes < 1 ||
    mes > 12
  ) {
    throw new Error(
      "Mês inválido."
    );
  }

  const sincronizacaoId =
    iniciarSincronizacaoSecullum(
      tipo,
      ano,
      mes
    );

  try {
    const resultado =
      await processarSincronizacaoFuncionariosAtivos(
        ano,
        mes
      );

    for (
      const funcionario of
      resultado.sincronizados
    ) {
      salvarItemSincronizacaoSecullum(
        sincronizacaoId,
        {
          funcionarioId:
            funcionario.funcionarioId,

          funcionarioNome:
            funcionario.funcionarioNome,

          numeroFolha:
            funcionario.numeroFolha,

          status:
            "SINCRONIZADO",

          marcacoesSincronizadas:
            funcionario
              .marcacoesSincronizadas,

          motivo:
            funcionario.regraVinculo,
        }
      );
    }

    for (
      const funcionario of
      resultado.ignorados
    ) {
      salvarItemSincronizacaoSecullum(
        sincronizacaoId,
        {
          funcionarioId:
            funcionario.funcionarioId,

          funcionarioNome:
            funcionario.funcionarioNome,

          numeroFolha:
            null,

          status:
            "IGNORADO",

          marcacoesSincronizadas:
            0,

          motivo:
            funcionario.motivo,
        }
      );
    }

    for (
      const funcionario of
      resultado.erros
    ) {
      salvarItemSincronizacaoSecullum(
        sincronizacaoId,
        {
          funcionarioId:
            funcionario.funcionarioId,

          funcionarioNome:
            funcionario.funcionarioNome,

          numeroFolha:
            null,

          status:
            "ERRO",

          marcacoesSincronizadas:
            0,

          motivo:
            funcionario.erro,
        }
      );
    }

    for (const pendencia of resultado.pendencias) salvarItemSincronizacaoSecullum(sincronizacaoId, {
      funcionarioId: pendencia.funcionarioId, funcionarioNome: pendencia.funcionarioNome, numeroFolha:null,
      status:"IGNORADO", motivo:`REVISAR: ${pendencia.motivo}`,
    });
    const status =
      resultado.quantidadeErros === 0 && resultado.quantidadePendencias === 0
        && !resultado.ignorados.some(i => i.motivo.startsWith("Cartão externo indisponível após desligamento"))
        ? "SUCESSO"
        : resultado.quantidadeSincronizados > 0 || resultado.quantidadePendencias > 0 || resultado.quantidadeIgnorados > 0
          ? "PARCIAL"
          : "ERRO";

    finalizarSincronizacaoSecullum(
      sincronizacaoId,
      {
        status,

        quantidadeAtivos:
          resultado.quantidadeAtivos,

        quantidadeSincronizados:
          resultado
            .quantidadeSincronizados,

        quantidadeIgnorados:
          resultado
            .quantidadeIgnorados,

        quantidadeErros:
          resultado.quantidadeErros,

        erroGeral:
          null,
      }
    );

    return {
      sincronizacaoId,
      status,
      quantidadeIgnoradosDesligamento: resultado.ignorados.filter(i => i.motivo.startsWith('Funcionário desligado em ')).length,
      ...resultado,
    };
  } catch (error) {
    const mensagem =
      mensagemSeguraSecullum(error);

    finalizarSincronizacaoSecullum(
      sincronizacaoId,
      {
        status:
          "ERRO",

        quantidadeAtivos:
          0,

        quantidadeSincronizados:
          0,

        quantidadeIgnorados:
          0,

        quantidadeErros:
          1,

        erroGeral:
          mensagem,
      }
    );

    throw new FalhaSecullum(error instanceof FalhaSecullum ? error.codigo : "FALHA_TECNICA", mensagem);
  }
}
