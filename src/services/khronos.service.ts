import { coletarKhronosComCobertura } from "./coleta-khronos.service.js";
import { fetchKhronosComTimeout } from "./http-khronos.service.js";
import {
  importarEventosKhronos,
  listarUnidadesKhronos,
  salvarUnidadesKhronos,
  type EventoKhronosRecebido,
  type UnidadeKhronosRecebida,
} from "../database/khronos.repository.js";

import {
  finalizarSincronizacaoKhronos,
  iniciarSincronizacaoKhronos,
  registrarErroSincronizacaoKhronos,
  type TipoSincronizacaoKhronos,
} from "../database/sincronizacao-khronos.repository.js";

interface SessaoKhronos {
  cookies: Map<string, string>;
  htmlOperacional: string;
  tokenOperacional: string | null;
  usuarioSessao: string | null;
}

let sessaoKhronosEmCache:
  SessaoKhronos | null = null;

let sessaoKhronosCriadaEm = 0;

async function obterSessaoKhronos():
  Promise<SessaoKhronos> {
  const agora =
    Date.now();

  const dezMinutos =
    10 * 60 * 1000;

  if (
    sessaoKhronosEmCache &&
    agora -
      sessaoKhronosCriadaEm <
      dezMinutos
  ) {
    return sessaoKhronosEmCache;
  }

  sessaoKhronosEmCache =
    await criarSessaoKhronos();

  sessaoKhronosCriadaEm =
    agora;

  return sessaoKhronosEmCache;
}

interface ResultadoTesteKhronos {
  conectado: boolean;
  paginaOperacionalCarregada: boolean;
  tokenOperacionalEncontrado: boolean;
  usuarioSessaoEncontrado: boolean;
}

function obterConfiguracao(
  nome: string
): string {
  const valor =
    process.env[nome]?.trim();

  if (!valor) {
    throw new Error(
      `A configuração ${nome} não foi informada no arquivo .env.`
    );
  }

  return valor;
}

function obterUrlBase(): string {
  return (
    process.env.KHRONOS_URL?.trim() ||
    "https://tracking.systemsatx.com.br"
  ).replace(/\/+$/, "");
}

function decodificarHtml(
  valor: string
): string {
  return valor
    .replaceAll("&amp;", "&")
    .replaceAll("&quot;", '"')
    .replaceAll("&#39;", "'")
    .replaceAll("&#x2F;", "/")
    .replaceAll("&#x2B;", "+")
    .replaceAll("&#x3D;", "=")
    .replace(
      /&#x([0-9a-f]+);/gi,
      (_texto, codigo) =>
        String.fromCodePoint(
          Number.parseInt(
            codigo,
            16
          )
        )
    )
    .replace(
      /&#(\d+);/g,
      (_texto, codigo) =>
        String.fromCodePoint(
          Number(codigo)
        )
    );
}

function obterAtributo(
  elemento: string,
  nome: string
): string | null {
  const expressao =
    new RegExp(
      `${nome}\\s*=\\s*["']([^"']*)["']`,
      "i"
    );

  const resultado =
    elemento.match(expressao);

  return resultado
    ? decodificarHtml(
        resultado[1]
      )
    : null;
}

function obterValorInput(
  html: string,
  nome: string
): string | null {
  const inputs =
    html.match(
      /<input\b[^>]*>/gi
    ) ?? [];

  for (const input of inputs) {
    if (
      obterAtributo(
        input,
        "name"
      ) === nome
    ) {
      return (
        obterAtributo(
          input,
          "value"
        ) ?? ""
      );
    }
  }

  return null;
}

function adicionarCookies(
  cookies: Map<string, string>,
  resposta: Response
): void {
  const cabecalhos =
    resposta.headers as Headers & {
      getSetCookie?: () => string[];
    };

  let cookiesRecebidos: string[] =
    [];

  if (
    typeof cabecalhos.getSetCookie ===
    "function"
  ) {
    cookiesRecebidos =
      cabecalhos.getSetCookie();
  } else {
    const setCookie =
      resposta.headers.get(
        "set-cookie"
      );

    if (setCookie) {
      cookiesRecebidos =
        setCookie.split(
          /,(?=\s*[^;,]+=)/
        );
    }
  }

  for (
    const cookieCompleto of
    cookiesRecebidos
  ) {
    const primeiraParte =
      cookieCompleto
        .split(";")[0]
        ?.trim();

    if (!primeiraParte) {
      continue;
    }

    const separador =
      primeiraParte.indexOf("=");

    if (separador <= 0) {
      continue;
    }

    const nome =
      primeiraParte
        .slice(0, separador)
        .trim();

    const valor =
      primeiraParte
        .slice(separador + 1)
        .trim();

    if (!valor) {
      cookies.delete(nome);
    } else {
      cookies.set(
        nome,
        valor
      );
    }
  }
}

function montarCabecalhoCookies(
  cookies: Map<string, string>
): string {
  return Array.from(
    cookies.entries()
  )
    .map(
      ([nome, valor]) =>
        `${nome}=${valor}`
    )
    .join("; ");
}

async function requisicaoKhronos(
  url: string,
  cookies: Map<string, string>,
  opcoes: RequestInit = {}
): Promise<Response> {
  const headers =
    new Headers(
      opcoes.headers
    );

  const cabecalhoCookies =
    montarCabecalhoCookies(
      cookies
    );

  if (cabecalhoCookies) {
    headers.set(
      "Cookie",
      cabecalhoCookies
    );
  }

  headers.set(
    "User-Agent",
    "Mozilla/5.0"
  );

  headers.set(
    "Accept-Language",
    "pt-BR,pt;q=0.9"
  );

  const resposta =
    await fetchKhronosComTimeout(url, {
      ...opcoes,
      headers,
      redirect: "manual",
    });

  adicionarCookies(
    cookies,
    resposta
  );

  return resposta;
}

function obterDestinoRedirecionamento(
  resposta: Response,
  urlBase: string
): string | null {
  const local =
    resposta.headers.get(
      "location"
    );

  if (!local) {
    return null;
  }

  return new URL(
    local,
    urlBase
  ).toString();
}

function procurarUsuarioSessao(
  html: string
): string | null {
  /*
   * O Khronos costuma escrever partes do
   * JavaScript usando entidades HTML.
   * Decodificamos a página antes da busca.
   */
  const htmlDecodificado =
    decodificarHtml(html);

  const valorInput =
    obterValorInput(
      html,
      "paramUserSession"
    ) ??
    obterValorInput(
      html,
      "userSession"
    );

  if (valorInput) {
    return valorInput;
  }

  const expressoes = [
    /["']?paramUserSession["']?\s*[:=]\s*["']([^"']+)["']/i,

    /["']?UserSession["']?\s*[:=]\s*["']([^"']+)["']/i,

    /["']?userSession["']?\s*[:=]\s*["']([^"']+)["']/i,

    /paramUserSession\s*,\s*["']([^"']+)["']/i,

    /UserSession\s*,\s*["']([^"']+)["']/i,
  ];

  for (
    const expressao of
    expressoes
  ) {
    const resultado =
      htmlDecodificado.match(
        expressao
      );

    if (
      resultado?.[1] &&
      resultado[1].length > 20
    ) {
      return resultado[1];
    }
  }

    /*
   * Algumas versões do Khronos inserem a
   * sessão como uma sequência criptografada
   * muito longa, sem o nome da propriedade
   * ao lado.
   */
  const candidatosLongos =
    Array.from(
      htmlDecodificado.matchAll(
        /["']([A-Za-z0-9+/_=-]{500,})["']/g
      )
    )
      .map(
        (resultado) =>
          resultado[1]
      )
      .sort(
        (primeiro, segundo) =>
          segundo.length -
          primeiro.length
      );

  if (
    candidatosLongos.length === 1
  ) {
    return candidatosLongos[0];
  }

  if (
    candidatosLongos.length >= 2 &&
    candidatosLongos[0].length >
      candidatosLongos[1].length * 2
  ) {
    return candidatosLongos[0];
  }

  return null;
}

export async function criarSessaoKhronos():
  Promise<SessaoKhronos> {
  const urlBase =
    obterUrlBase();

  const login =
    obterConfiguracao(
      "KHRONOS_LOGIN"
    );

  const senha =
    obterConfiguracao(
      "KHRONOS_SENHA"
    );

  const cookies =
    new Map<string, string>();

  /*
   * Primeiro acesso: recebe o cookie
   * antifalsificação e os campos ocultos
   * do formulário.
   */
  const respostaPaginaLogin =
    await requisicaoKhronos(
      `${urlBase}/`,
      cookies
    );

  if (
    !respostaPaginaLogin.ok &&
    respostaPaginaLogin.status !==
      302
  ) {
    throw new Error(
      `O Khronos respondeu ${respostaPaginaLogin.status} ao abrir o login.`
    );
  }

  let htmlLogin =
    await respostaPaginaLogin.text();

  const destinoLogin =
    obterDestinoRedirecionamento(
      respostaPaginaLogin,
      urlBase
    );

  if (
    destinoLogin &&
    !htmlLogin
  ) {
    const respostaDestino =
      await requisicaoKhronos(
        destinoLogin,
        cookies
      );

    htmlLogin =
      await respostaDestino.text();
  }

  const tokenLogin =
    obterValorInput(
      htmlLogin,
      "__RequestVerificationToken"
    );

  const hashCode =
    obterValorInput(
      htmlLogin,
      "hashCode"
    ) ?? "";

  if (tokenLogin === null) {
    throw new Error(
      "O token do formulário de login do Khronos não foi encontrado."
    );
  }

  const formulario =
    new URLSearchParams();

  formulario.set(
    "hashCode",
    hashCode
  );

  formulario.set(
    "login",
    login
  );

  formulario.set(
    "senha",
    senha
  );

  formulario.set(
    "__RequestVerificationToken",
    tokenLogin
  );

  const respostaLogin =
    await requisicaoKhronos(
      `${urlBase}/Login/Login`,
      cookies,
      {
        method: "POST",

        headers: {
          "Content-Type":
            "application/x-www-form-urlencoded",

          "Origin":
            urlBase,

          "Referer":
            `${urlBase}/`,
        },

        body:
          formulario.toString(),
      }
    );

  const destinoAposLogin =
    obterDestinoRedirecionamento(
      respostaLogin,
      urlBase
    );

  const htmlRespostaLogin =
    await respostaLogin.text();

  if (
    !destinoAposLogin &&
    htmlRespostaLogin.includes(
      'name="senha"'
    )
  ) {
    throw new Error(
      "O Khronos recusou o login. Confira usuário e senha."
    );
  }

  const urlOperacional =
    destinoAposLogin &&
    destinoAposLogin
      .toLowerCase()
      .includes("operacional")
      ? destinoAposLogin
      : `${urlBase}/Operacional`;

  const respostaOperacional =
    await requisicaoKhronos(
      urlOperacional,
      cookies,
      {
        headers: {
          "Referer":
            `${urlBase}/`,
        },
      }
    );

  if (
    respostaOperacional.status >=
      400
  ) {
    throw new Error(
      `O Khronos respondeu ${respostaOperacional.status} ao abrir o painel operacional.`
    );
  }

  const redirecionamentoOperacional =
    obterDestinoRedirecionamento(
      respostaOperacional,
      urlBase
    );

  if (
    redirecionamentoOperacional
      ?.toLowerCase()
      .includes("/login")
  ) {
    throw new Error(
      "A sessão do Khronos não foi autenticada."
    );
  }

  const htmlOperacional =
    await respostaOperacional.text();

  const tokenOperacional =
    obterValorInput(
      htmlOperacional,
      "__RequestVerificationToken"
    );

  const usuarioSessao =
    procurarUsuarioSessao(
      htmlOperacional
    );

  return {
    cookies,
    htmlOperacional,
    tokenOperacional,
    usuarioSessao,
  };
}

export async function testarConexaoKhronos():
  Promise<ResultadoTesteKhronos> {
  const sessao =
    await criarSessaoKhronos();

  return {
    conectado: true,

    paginaOperacionalCarregada:
      sessao.htmlOperacional
        .toLowerCase()
        .includes("operacional"),

    tokenOperacionalEncontrado:
      Boolean(
        sessao.tokenOperacional
      ),

    usuarioSessaoEncontrado:
      Boolean(
        sessao.usuarioSessao
      ),
  };
}

function resumirEstrutura(
  valor: unknown,
  profundidade = 0
): unknown {
  if (profundidade > 4) {
    return "[limite]";
  }

  if (valor === null) {
    return "null";
  }

  if (Array.isArray(valor)) {
    return {
      tipo: "array",
      quantidade: valor.length,

      primeiroItem:
        valor.length > 0
          ? resumirEstrutura(
              valor[0],
              profundidade + 1
            )
          : null,
    };
  }

  if (
    typeof valor === "object"
  ) {
    const objeto =
      valor as Record<
        string,
        unknown
      >;

    return Object.fromEntries(
      Object.entries(objeto).map(
        ([chave, conteudo]) => [
          chave,
          resumirEstrutura(
            conteudo,
            profundidade + 1
          ),
        ]
      )
    );
  }

  if (typeof valor === "string") {
    return {
      tipo: "texto",
      tamanho: valor.length,
    };
  }

  return {
    tipo: typeof valor,
  };
}

export async function diagnosticarSessaoKhronos() {
  const urlBase =
    obterUrlBase();

  const sessao =
    await criarSessaoKhronos();

  if (!sessao.tokenOperacional) {
    throw new Error(
      "O token operacional do Khronos não foi encontrado."
    );
  }

  const formulario =
    new URLSearchParams();

  formulario.set(
    "__RequestVerificationToken",
    sessao.tokenOperacional
  );

  const resposta =
    await requisicaoKhronos(
      `${urlBase}/Usuario/GetDadosSessionUsuario`,
      sessao.cookies,
      {
        method: "POST",

        headers: {
          "Content-Type":
            "application/x-www-form-urlencoded",

          "X-Requested-With":
            "XMLHttpRequest",

          "Origin":
            urlBase,

          "Referer":
            `${urlBase}/Operacional`,
        },

        body:
          formulario.toString(),
      }
    );

  const texto =
    await resposta.text();

  let estrutura: unknown;

  try {
    const dados =
      JSON.parse(texto);

    estrutura =
      resumirEstrutura(dados);
  } catch {
    estrutura = {
      tipo: "texto_nao_json",
      tamanho: texto.length,

      pareceLogin:
        texto
          .toLowerCase()
          .includes(
            'name="senha"'
          ),
    };
  }

  return {
    statusHttp:
      resposta.status,

    sucessoHttp:
      resposta.ok,

    tipoConteudo:
      resposta.headers.get(
        "content-type"
      ),

    estrutura,
  };
}

interface RespostaHistoricoKhronos {
  MessageCode?: string | null;
  IsValid: boolean;
  PartialSuccess?: boolean;
  Data?: Array<{
    IdPosicao: number;
    DataEvento: string;
    NomeEvento?: string | null;
    UnidadeRastreada?: string | null;
    Placa?: string | null;
    Velocidade?: number | null;
    Latitude?: number | null;
    Longitude?: number | null;
    Endereco?: string | null;
    Ignicao?: boolean | null;
    GPSValido?: boolean | null;
    IdUnidadeRastreada?: number | null;
    IdRastreadorUnidadeRastreada?: number | null;
  }>;
}

function validarDataIso(
  data: string
): void {
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(
      data
    )
  ) {
    throw new Error(
      "A data deve estar no formato AAAA-MM-DD."
    );
  }
}

function obterPeriodoUtcKhronos(
  data: string
): {
  inicio: string;
  fim: string;
} {
  validarDataIso(data);

  const inicio =
    new Date(
      `${data}T03:00:00.000Z`
    );

  const fim =
    new Date(inicio);

  fim.setUTCDate(
    fim.getUTCDate() + 1
  );

  return {
    inicio:
      inicio.toISOString(),

    fim:
      fim.toISOString(),
  };
}

export async function consultarPaginaHistoricoKhronos(
  idUnidadeRastreada: number,
  data: string,
  inicioPagina = 0
) {
  if (
    !Number.isInteger(
      idUnidadeRastreada
    ) ||
    idUnidadeRastreada <= 0
  ) {
    throw new Error(
      "Identificador da unidade rastreada inválido."
    );
  }

  if (
    !Number.isInteger(
      inicioPagina
    ) ||
    inicioPagina < 0
  ) {
    throw new Error(
      "Início da página inválido."
    );
  }

  const clienteId =
    Number(
      obterConfiguracao(
        "KHRONOS_CLIENTE_ID"
      )
    );

  if (
    !Number.isInteger(clienteId) ||
    clienteId <= 0
  ) {
    throw new Error(
      "KHRONOS_CLIENTE_ID inválido."
    );
  }

  const urlBase =
    obterUrlBase();

  const geocodeUrl =
    (
      process.env
        .KHRONOS_GEOCODE_URL
        ?.trim() ||
      "https://geocode.systemsatx.com.br"
    ).replace(/\/+$/, "");

  const periodo =
    obterPeriodoUtcKhronos(
      data
    );

  const sessao =
  await obterSessaoKhronos();

  if (
    !sessao.tokenOperacional ||
    !sessao.usuarioSessao
  ) {
    throw new Error(
      "A sessão operacional do Khronos está incompleta."
    );
  }

  const formulario =
    new URLSearchParams();

  formulario.set(
    "ParamStartRowIndex",
    String(inicioPagina)
  );

  formulario.set(
    "ParamPageSize",
    "200"
  );

  formulario.set(
    "ParamOrderBy",
    JSON.stringify([
      {
        selector:
          "DataEvento",

        desc:
          false,
      },
    ])
  );

  formulario.set(
    "ParamFiltro",
    ""
  );

  formulario.set(
    "paramIsExport",
    "false"
  );

  formulario.set(
    "paramUserSession",
    sessao.usuarioSessao
  );

  formulario.set(
    "paramIdCliente",
    String(clienteId)
  );

  formulario.set(
    "paramDataInicial",
    periodo.inicio
  );

  formulario.set(
    "paramDataFinal",
    periodo.fim
  );

  formulario.set(
    "paramIsExibirHistoricoLBS",
    "false"
  );

  formulario.set(
    "paramIsExibirHistoricoGPS",
    "true"
  );

  formulario.set(
    "paramListRastreadorUnidadeRastreada",
    `0|${idUnidadeRastreada},`
  );

  formulario.set(
    "paramExportacaoGrid",
    "false"
  );

  formulario.set(
    "paramIsReverseRastreamento",
    "true"
  );

  formulario.set(
    "paramIsCalculaDistanciaGeography",
    "false"
  );

  formulario.set(
    "__RequestVerificationToken",
    sessao.tokenOperacional
  );

  const resposta =
    await requisicaoKhronos(
      `${geocodeUrl}/Relatorio/ExportacaoHitoricoPosicao`,
      sessao.cookies,
      {
        method: "POST",

        headers: {
          "Content-Type":
            "application/x-www-form-urlencoded",

          "X-Requested-With":
            "XMLHttpRequest",

          "Origin":
            urlBase,

          "Referer":
            `${urlBase}/Operacional`,
        },

        body:
          formulario.toString(),
      }
    );

  const texto =
    await resposta.text();

  if (!resposta.ok) {
    throw new Error(
      `O Khronos respondeu ${resposta.status} ao consultar o histórico.`
    );
  }

  let dados:
    RespostaHistoricoKhronos;

  try {
    dados =
      JSON.parse(
        texto
      ) as RespostaHistoricoKhronos;
  } catch {
    throw new Error(
      "O Khronos retornou uma resposta inválida ao consultar o histórico."
    );
  }

  if (!dados.IsValid) {
    throw new Error(
      dados.MessageCode ||
      "O Khronos recusou a consulta do histórico."
    );
  }

  const eventos =
    Array.isArray(dados.Data)
      ? dados.Data
      : [];

  return {
    idUnidadeRastreada,
    data,
    inicioPagina,
    tamanhoPagina: 200,
    quantidade: eventos.length,

    primeiraData:
      eventos[0]
        ?.DataEvento ??
      null,

    ultimaData:
      eventos[
        eventos.length - 1
      ]?.DataEvento ??
      null,

    eventos,
  };
}

const consultasHistorico=new Map<string,Promise<Awaited<ReturnType<typeof executarHistoricoKhronos>>>>();
export function sincronizarHistoricoKhronos(unidade:number,data:string){
  const chave=`${unidade}:${data}`;let consulta=consultasHistorico.get(chave);
  if(!consulta){consulta=executarHistoricoKhronos(unidade,data).finally(()=>consultasHistorico.delete(chave));consultasHistorico.set(chave,consulta);}
  return consulta;
}
async function executarHistoricoKhronos(
  idUnidadeRastreada: number,
  data: string
) {
  let inicioPagina = 0;
  let quantidadePaginas = 0;
  let quantidadeEventos = 0;

  let quantidadeInserida = 0;
  let quantidadeAtualizada = 0;
  let quantidadeIgnorada = 0;

  const placas =
    new Set<string>();

  const limitePaginas =
    100;

  while (
    quantidadePaginas <
    limitePaginas
  ) {
    const pagina =
      await consultarPaginaHistoricoKhronos(
        idUnidadeRastreada,
        data,
        inicioPagina
      );

    quantidadePaginas += 1;
    quantidadeEventos +=
      pagina.quantidade;

    const resultadoImportacao =
      importarEventosKhronos(
        pagina.eventos as
          EventoKhronosRecebido[]
      );

    quantidadeInserida +=
      resultadoImportacao
        .quantidadeInserida;

    quantidadeAtualizada +=
      resultadoImportacao
        .quantidadeAtualizada;

    quantidadeIgnorada +=
      resultadoImportacao
        .quantidadeIgnorada;

    for (
      const placa of
      resultadoImportacao.placas
    ) {
      placas.add(placa);
    }

    if (
      pagina.quantidade <
      pagina.tamanhoPagina
    ) {
      return {
        idUnidadeRastreada,
        data,
        quantidadePaginas,
        quantidadeEventos,
        quantidadeInserida,
        quantidadeAtualizada,
        quantidadeIgnorada,

        placas:
          Array.from(placas)
            .sort(),
      };
    }

    inicioPagina +=
      pagina.tamanhoPagina;
  }

  throw new Error(
    "A consulta do Khronos excedeu o limite de 100 páginas."
  );
}
interface ItemUltimaPosicaoKhronos {
  Posicao?: {
    IdRastreadorUnidadeRastreada?:
      number | null;

    DataEvento?:
      string | null;
  } | null;

  UnidadeRastreada?: {
    Id: number;
    UnidadeRastreada?: string | null;
    PlacaVeiculo?: string | null;
  } | null;
}

interface RespostaUnidadesKhronos {
  MessageCode?: string | null;
  IsValid: boolean;
  Data?: ItemUltimaPosicaoKhronos[];
  Total?: number;
}

function obterNumeroAmbiente(
  nome: string
): number {
  const valor =
    Number(
      obterConfiguracao(nome)
    );

  if (
    !Number.isInteger(valor) ||
    valor < 0
  ) {
    throw new Error(
      `A configuração ${nome} é inválida.`
    );
  }

  return valor;
}

export async function sincronizarUnidadesKhronos() {
  const urlBase =
    obterUrlBase();

  const clienteId =
    obterNumeroAmbiente(
      "KHRONOS_CLIENTE_ID"
    );

  const centralId =
    obterNumeroAmbiente(
      "KHRONOS_CENTRAL_ID"
    );

  const usuarioId =
    obterNumeroAmbiente(
      "KHRONOS_USUARIO_ID"
    );

  const tipoExibicao =
    obterNumeroAmbiente(
      "KHRONOS_TIPO_EXIBICAO"
    );

  const sessao =
    await obterSessaoKhronos();

  if (!sessao.tokenOperacional) {
    throw new Error(
      "O token operacional do Khronos não foi encontrado."
    );
  }

  const tamanhoPagina = 250;
  const limitePaginas = 20;

  let inicioPagina = 0;
  let quantidadePaginas = 0;
  let totalInformado:
    number | null = null;

  const unidadesPorId =
    new Map<
      number,
      UnidadeKhronosRecebida
    >();

  while (
    quantidadePaginas <
    limitePaginas
  ) {
    const parametros =
      new URLSearchParams();

    parametros.set(
      "ParamStartRowIndex",
      String(inicioPagina)
    );

    parametros.set(
      "ParamPageSize",
      String(tamanhoPagina)
    );

    parametros.set(
      "ParamOrderBy",
      "[{'selector':'Posicao.DataEvento','desc':true}]"
    );

    parametros.set(
      "ParamFiltro",
      ""
    );

    parametros.set(
      "ParamIsReverseRastreamento",
      "true"
    );

    parametros.set(
      "ParamExportacaoGrid",
      "false"
    );

    parametros.set(
      "paramExibirUnidadeRastreadaCentral",
      "false"
    );

    parametros.set(
      "paramIdCentral",
      String(centralId)
    );

    parametros.set(
      "paramIdCliente",
      String(clienteId)
    );

    parametros.set(
      "paramIdUsuario",
      String(usuarioId)
    );

    parametros.set(
      "paramTipoExibicaoRastreador",
      String(tipoExibicao)
    );

    parametros.set(
      "__RequestVerificationToken",
      sessao.tokenOperacional
    );

    const url =
      `${urlBase}` +
      `/api/lastpositions/GetLastPositionsCliente/` +
      `?${parametros.toString()}`;

    const resposta =
      await requisicaoKhronos(
        url,
        sessao.cookies,
        {
          headers: {
            "Accept":
              "application/json",

            "X-Requested-With":
              "XMLHttpRequest",

            "Referer":
              `${urlBase}/Operacional`,
          },
        }
      );

    const texto =
      await resposta.text();

    if (!resposta.ok) {
      throw new Error(
        `O Khronos respondeu ${resposta.status} ao listar os veículos.`
      );
    }

    let dados:
      RespostaUnidadesKhronos;

    try {
      dados =
        JSON.parse(
          texto
        ) as RespostaUnidadesKhronos;
    } catch {
      throw new Error(
        "O Khronos retornou uma resposta inválida ao listar os veículos."
      );
    }

    if (!dados.IsValid) {
      throw new Error(
        dados.MessageCode ||
        "O Khronos recusou a consulta dos veículos."
      );
    }

    const itens =
      Array.isArray(dados.Data)
        ? dados.Data
        : [];

    if (
      typeof dados.Total ===
      "number"
    ) {
      totalInformado =
        dados.Total;
    }

    for (const item of itens) {
      const unidade =
        item.UnidadeRastreada;

      if (
        !unidade ||
        !Number.isInteger(
          unidade.Id
        )
      ) {
        continue;
      }

      const placa =
        (
          unidade.PlacaVeiculo ||
          unidade.UnidadeRastreada ||
          ""
        )
          .trim()
          .toUpperCase();

      if (!placa) {
        continue;
      }

      unidadesPorId.set(
        unidade.Id,
        {
          idUnidadeRastreada:
            unidade.Id,

          idRastreadorUnidade:
            item.Posicao
              ?.IdRastreadorUnidadeRastreada ??
            null,

          placa,

          nome:
            unidade.UnidadeRastreada ??
            placa,

          ultimaPosicaoEm:
            item.Posicao
              ?.DataEvento ??
            null,
        }
      );
    }

    quantidadePaginas += 1;

    if (
      itens.length <
      tamanhoPagina
    ) {
      break;
    }

    inicioPagina +=
      tamanhoPagina;
  }

  if (
    quantidadePaginas >=
      limitePaginas
  ) {
    throw new Error(
      "A consulta de veículos do Khronos excedeu o limite de páginas."
    );
  }

  const unidades =
    Array.from(
      unidadesPorId.values()
    );

  const resultadoBanco =
    salvarUnidadesKhronos(
      unidades
    );

  return {
    quantidadePaginas,
    totalInformado,
    quantidadeUnidades:
      unidades.length,

    ...resultadoBanco,
  };
}

function obterDataAnteriorBrasil(): string {
  const dataAtualBrasil =
    new Intl.DateTimeFormat(
      "en-CA",
      {
        timeZone:
          "America/Sao_Paulo",

        year: "numeric",
        month: "2-digit",
        day: "2-digit",
      }
    ).format(new Date());

  const data = new Date(
    `${dataAtualBrasil}T00:00:00.000Z`
  );

  data.setUTCDate(
    data.getUTCDate() - 1
  );

  return data
    .toISOString()
    .slice(0, 10);
}

function obterMensagemErro(
  erro: unknown
): string {
  return erro instanceof Error
    ? erro.message
    : "Erro desconhecido ao sincronizar o histórico.";
}

async function executarSincronizacaoHistoricosD1Khronos() {
  return coletarKhronosComCobertura(obterDataAnteriorBrasil(),{atualizarUnidades:sincronizarUnidadesKhronos,listarUnidades:listarUnidadesKhronos,importar:sincronizarHistoricoKhronos});
}

export async function sincronizarHistoricosD1Khronos(
  tipo:
    TipoSincronizacaoKhronos =
      "MANUAL"
) {
  const dataReferencia =
    obterDataAnteriorBrasil();

  const sincronizacaoId =
    iniciarSincronizacaoKhronos(
      dataReferencia,
      tipo
    );

  try {
    const resultado =
      await executarSincronizacaoHistoricosD1Khronos();

    finalizarSincronizacaoKhronos(
      sincronizacaoId,
      resultado,
      resultado
    );

    return {
      sincronizacaoId,
      tipo,
      ...resultado,
    };
  } catch (error) {
    const mensagem =
      obterMensagemErro(error);

    registrarErroSincronizacaoKhronos(
      sincronizacaoId,
      mensagem
    );

    throw error;
  }
}