import { validarDataJornadaNaFormacao } from "../database/rastreador.repository.js";
import {
  listarEventosKhronos,
  type EventoKhronosSalvo,
} from "../database/khronos.repository.js";

import {
  obterContextoRastreadorNaData,
  type LocalContextoRastreador,
} from "../database/contexto-rastreador.repository.js";

import {
  buscarFormacaoPorId,
} from "../database/formacao.repository.js";
import { veiculoTransferidoNaData } from "../database/troca-escalacao.repository.js";

import {
  salvarSugestaoAutomaticaJornada,
  type ResultadoSugestaoAutomatica,
} from "../database/rastreador.repository.js";

export type StatusAnaliseJornada =
  | "CONFIAVEL"
  | "REVISAR"
  | "SEM_DADOS";

export type PeriodoTrabalhado =
  | "INTEGRAL"
  | "SOMENTE_MANHA"
  | "SOMENTE_TARDE"
  | "INDETERMINADO";

export interface AnaliseJornadaRastreador {
  formacaoId: number;
  data: string;
  equipeNome: string;
  veiculoPlaca: string;
  tipoJornada: "NORMAL" | "VIAGEM";
  periodoTrabalhado: PeriodoTrabalhado;

  entrada1: string | null;
  saida1: string | null;
  entrada2: string | null;
  saida2: string | null;

  origemEntrada1: string | null;
  origemSaida1: string | null;
  origemEntrada2: string | null;
  origemSaida2: string | null;

  status: StatusAnaliseJornada;
  confianca: number;
  motivo: string;

  quantidadeEventos: number;
  quantidadeEventosValidos: number;
}

export interface ResultadoAnaliseSalva {
  analise: AnaliseJornadaRastreador;
  salvamento: ResultadoSugestaoAutomatica;
}

interface EventoAnalisado {
  evento: EventoKhronosSalvo;
  data: Date;
  horario: string;
  minutosDia: number;
  deslocando: boolean;
}

interface ParadaDetectada {
  inicio: EventoAnalisado;
  fim: EventoAnalisado;
  duracaoMinutos: number;
}

interface DeteccaoPernoite {
  chegada: EventoAnalisado;
  confirmadoPeloInicioDoDia: boolean;
  confirmadoPeloDiaSeguinte: boolean;
  houveSaidaPosterior: boolean;
}

const RAIO_PERNOITE_METROS = 250;
const DISTANCIA_MINIMA_VIAGEM_METROS = 5000;
const DURACAO_MINIMA_PERNOITE_ANTES_SAIDA = 30;
const INICIO_MINIMO_TARDE_MINUTOS = 12 * 60 + 30;
const FIM_MAXIMO_MANHA_MINUTOS = 13 * 60 + 30;

function validarDataIso(data: string): void {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(data)) {
    throw new Error(
      "A data deve estar no formato AAAA-MM-DD."
    );
  }
}

function obterDiaSeguinte(dataIso: string): string {
  const data = new Date(`${dataIso}T12:00:00.000Z`);
  data.setUTCDate(data.getUTCDate() + 1);
  return data.toISOString().slice(0, 10);
}

function obterPartesHorarioBrasil(
  data: Date
): {
  hora: number;
  minuto: number;
  horario: string;
} {
  const partes = new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Sao_Paulo",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(data);

  const obterParte = (
    tipo: Intl.DateTimeFormatPartTypes
  ): string =>
    partes.find((parte) => parte.type === tipo)?.value ?? "00";

  const hora = Number(obterParte("hour"));
  const minuto = Number(obterParte("minute"));

  return {
    hora,
    minuto,
    horario: `${String(hora).padStart(2, "0")}:${String(
      minuto
    ).padStart(2, "0")}`,
  };
}

function horarioParaMinutos(horario: string): number {
  const [hora, minuto] = horario.split(":").map(Number);
  return hora * 60 + minuto;
}

function adicionarMinutosAoEvento(
  evento: EventoAnalisado,
  minutos: number
): string {
  const data = new Date(
    evento.data.getTime() + minutos * 60 * 1000
  );

  return obterPartesHorarioBrasil(data).horario;
}

function grausParaRadianos(graus: number): number {
  return (graus * Math.PI) / 180;
}

function calcularDistanciaMetros(
  latitude1: number,
  longitude1: number,
  latitude2: number,
  longitude2: number
): number {
  const raioTerra = 6371000;
  const diferencaLatitude = grausParaRadianos(
    latitude2 - latitude1
  );
  const diferencaLongitude = grausParaRadianos(
    longitude2 - longitude1
  );
  const latitudeInicial = grausParaRadianos(latitude1);
  const latitudeFinal = grausParaRadianos(latitude2);

  const calculo =
    Math.sin(diferencaLatitude / 2) ** 2 +
    Math.cos(latitudeInicial) *
      Math.cos(latitudeFinal) *
      Math.sin(diferencaLongitude / 2) ** 2;

  const angulo =
    2 *
    Math.atan2(
      Math.sqrt(calculo),
      Math.sqrt(1 - calculo)
    );

  return raioTerra * angulo;
}

function eventoPossuiCoordenadas(
  evento: EventoKhronosSalvo
): evento is EventoKhronosSalvo & {
  latitude: number;
  longitude: number;
} {
  return (
    typeof evento.latitude === "number" &&
    typeof evento.longitude === "number" &&
    Number.isFinite(evento.latitude) &&
    Number.isFinite(evento.longitude)
  );
}

function distanciaEntreEventos(
  primeiro: EventoKhronosSalvo,
  segundo: EventoKhronosSalvo
): number | null {
  if (
    !eventoPossuiCoordenadas(primeiro) ||
    !eventoPossuiCoordenadas(segundo)
  ) {
    return null;
  }

  return calcularDistanciaMetros(
    primeiro.latitude,
    primeiro.longitude,
    segundo.latitude,
    segundo.longitude
  );
}

function distanciaEventoLocal(
  evento: EventoKhronosSalvo,
  local: LocalContextoRastreador
): number | null {
  if (!eventoPossuiCoordenadas(evento)) {
    return null;
  }

  return calcularDistanciaMetros(
    evento.latitude,
    evento.longitude,
    local.latitude,
    local.longitude
  );
}

function eventoEstaNoLocal(
  evento: EventoKhronosSalvo,
  local: LocalContextoRastreador
): boolean {
  const distancia = distanciaEventoLocal(evento, local);
  return distancia !== null && distancia <= local.raioMetros;
}

function eventoEstaProximoDeEvento(
  evento: EventoKhronosSalvo,
  referencia: EventoKhronosSalvo,
  raioMetros: number
): boolean {
  const distancia = distanciaEntreEventos(evento, referencia);
  return distancia !== null && distancia <= raioMetros;
}

function nomeEventoContem(
  evento: EventoAnalisado,
  trecho: string
): boolean {
  return String(evento.evento.nomeEvento ?? "")
    .toLocaleLowerCase("pt-BR")
    .includes(trecho.toLocaleLowerCase("pt-BR"));
}

function prepararEventos(
  eventos: EventoKhronosSalvo[]
): EventoAnalisado[] {
  return eventos
    .map((evento) => {
      const data = new Date(evento.dataEventoUtc);

      if (Number.isNaN(data.getTime())) {
        return null;
      }

      const horario = obterPartesHorarioBrasil(data);
      const velocidade = evento.velocidade ?? 0;

      return {
        evento,
        data,
        horario: horario.horario,
        minutosDia: horario.hora * 60 + horario.minuto,

        // Ignição ligada com velocidade zero não significa trabalho.
        // Para início e retomada, usamos deslocamento real do veículo.
        deslocando: velocidade > 3,
      };
    })
    .filter(
      (evento): evento is EventoAnalisado => evento !== null
    )
    .sort(
      (primeiro, segundo) =>
        primeiro.data.getTime() - segundo.data.getTime()
    );
}

function detectarParadasPorIgnicao(
  eventos: EventoAnalisado[]
): ParadaDetectada[] {
  const paradas: ParadaDetectada[] = [];
  let inicioParada: EventoAnalisado | null = null;

  for (const evento of eventos) {
    if (nomeEventoContem(evento, "ignição desligada")) {
      inicioParada = evento;
      continue;
    }

    if (
      inicioParada &&
      nomeEventoContem(evento, "ignição ligada")
    ) {
      const duracaoMinutos = Math.round(
        (evento.data.getTime() - inicioParada.data.getTime()) /
          60000
      );

      if (duracaoMinutos >= 10) {
        paradas.push({
          inicio: inicioParada,
          fim: evento,
          duracaoMinutos,
        });
      }

      inicioParada = null;
    }
  }

  return paradas;
}

function encontrarIntervalo(
  eventos: EventoAnalisado[]
): ParadaDetectada | null {
  const inicioJanela = horarioParaMinutos("10:00");
  const fimJanela = horarioParaMinutos("14:30");

  const candidatas = detectarParadasPorIgnicao(eventos)
    .filter(
      (parada) =>
        parada.inicio.minutosDia >= inicioJanela &&
        parada.inicio.minutosDia <= fimJanela &&
        parada.duracaoMinutos >= 30 &&
        parada.duracaoMinutos <= 120
    )
    .sort((primeira, segunda) => {
      const diferencaPrimeira = Math.abs(
        primeira.duracaoMinutos - 60
      );
      const diferencaSegunda = Math.abs(
        segunda.duracaoMinutos - 60
      );

      if (diferencaPrimeira !== diferencaSegunda) {
        return diferencaPrimeira - diferencaSegunda;
      }

      return (
        primeira.inicio.data.getTime() -
        segunda.inicio.data.getTime()
      );
    });

  return candidatas[0] ?? null;
}

function encontrarPrimeiroMovimento(
  eventos: EventoAnalisado[],
  horarioMinimo: string
): EventoAnalisado | null {
  const minimo = horarioParaMinutos(horarioMinimo);
    return (
    eventos.find(
      (evento) =>
        evento.deslocando && evento.minutosDia >= minimo
    ) ?? null
  );
}

function encontrarUltimoMovimento(
  eventos: EventoAnalisado[]
): EventoAnalisado | null {
  for (
    let indice = eventos.length - 1;
    indice >= 0;
    indice -= 1
  ) {
    if (eventos[indice].deslocando) {
      return eventos[indice];
    }
  }

  return null;
}

/*
 * Depois do último movimento, o Khronos normalmente
 * ainda registra a chegada e o desligamento da ignição.
 * Consideramos esses eventos por até 30 minutos para não
 * encerrar a jornada no meio do último deslocamento.
 */
function encontrarEncerramentoAtividade(
  eventos: EventoAnalisado[]
): EventoAnalisado | null {
  const ultimoMovimento =
    encontrarUltimoMovimento(eventos);

  if (!ultimoMovimento) {
    return null;
  }

  const indiceUltimoMovimento =
    eventos.indexOf(ultimoMovimento);

  let encerramento = ultimoMovimento;

  for (
    let indice = indiceUltimoMovimento + 1;
    indice < eventos.length;
    indice += 1
  ) {
    const evento = eventos[indice];
    const diferencaMinutos = Math.round(
      (evento.data.getTime() -
        ultimoMovimento.data.getTime()) /
        60000
    );

    if (diferencaMinutos > 30) {
      break;
    }

    if (
      eventoPossuiCoordenadas(evento.evento) ||
      nomeEventoContem(evento, "ignição desligada")
    ) {
      encerramento = evento;
    }
  }

  return encerramento;
}

function identificarPeriodoTrabalhado(
  primeiroMovimento: EventoAnalisado | null,
  encerramentoAtividade: EventoAnalisado | null
): PeriodoTrabalhado {
  if (!primeiroMovimento || !encerramentoAtividade) {
    return "INDETERMINADO";
  }

  if (
    primeiroMovimento.minutosDia >=
    INICIO_MINIMO_TARDE_MINUTOS
  ) {
    return "SOMENTE_TARDE";
  }

  if (
    encerramentoAtividade.minutosDia <=
    FIM_MAXIMO_MANHA_MINUTOS
  ) {
    return "SOMENTE_MANHA";
  }

  return "INTEGRAL";
}

function horariosEstaoEmOrdem(
  periodo: PeriodoTrabalhado,
  entrada1: string | null,
  saida1: string | null,
  entrada2: string | null,
  saida2: string | null
): boolean {
  if (
    periodo === "SOMENTE_MANHA" &&
    entrada1 &&
    saida1
  ) {
    return (
      horarioParaMinutos(entrada1) <
      horarioParaMinutos(saida1)
    );
  }

  if (
    periodo === "SOMENTE_TARDE" &&
    entrada2 &&
    saida2
  ) {
    return (
      horarioParaMinutos(entrada2) <
      horarioParaMinutos(saida2)
    );
  }

  if (
    periodo === "INTEGRAL" &&
    entrada1 &&
    saida1 &&
    entrada2 &&
    saida2
  ) {
    return (
      horarioParaMinutos(entrada1) <
        horarioParaMinutos(saida1) &&
      horarioParaMinutos(saida1) <
        horarioParaMinutos(entrada2) &&
      horarioParaMinutos(entrada2) <
        horarioParaMinutos(saida2)
    );
  }

  return false;
}

function encontrarUltimaChegada(
  eventos: EventoAnalisado[],
  local: LocalContextoRastreador
): EventoAnalisado | null {
  let ultimaChegada: EventoAnalisado | null = null;
  let estavaNoLocal =
    eventos.length > 0
      ? eventoEstaNoLocal(eventos[0].evento, local)
      : false;

  for (let indice = 1; indice < eventos.length; indice += 1) {
    const evento = eventos[indice];
    const estaNoLocal = eventoEstaNoLocal(evento.evento, local);

    if (!estavaNoLocal && estaNoLocal) {
      ultimaChegada = evento;
    }

    estavaNoLocal = estaNoLocal;
  }

  return ultimaChegada;
}

function encontrarDesligamentoNoIntervalo(
  eventos: EventoAnalisado[],
  inicioIndice: number,
  fimIndiceExclusivo: number,
  referencia: EventoAnalisado
): EventoAnalisado | null {
  for (
    let indice = inicioIndice;
    indice < fimIndiceExclusivo;
    indice += 1
  ) {
    const evento = eventos[indice];

    if (
      nomeEventoContem(evento, "ignição desligada") &&
      eventoEstaProximoDeEvento(
        evento.evento,
        referencia.evento,
        RAIO_PERNOITE_METROS
      )
    ) {
      return evento;
    }
  }

  return null;
}

function detectarPernoite(
  eventos: EventoAnalisado[],
  eventosDiaSeguinte: EventoAnalisado[]
): DeteccaoPernoite | null {
  const eventosComCoordenadas = eventos.filter((evento) =>
    eventoPossuiCoordenadas(evento.evento)
  );

  if (eventosComCoordenadas.length === 0) {
    return null;
  }

  const referenciaFinal =
    eventosComCoordenadas[eventosComCoordenadas.length - 1];

  const inicioAnalise = horarioParaMinutos("15:00");
  const visitas: Array<{
    entradaIndice: number;
    saidaIndice: number | null;
  }> = [];

  let dentro = false;
  let entradaIndice: number | null = null;

  for (let indice = 0; indice < eventos.length; indice += 1) {
    const evento = eventos[indice];
    const estaDentro = eventoEstaProximoDeEvento(
      evento.evento,
      referenciaFinal.evento,
      RAIO_PERNOITE_METROS
    );

    if (!dentro && estaDentro && evento.minutosDia >= inicioAnalise) {
      entradaIndice = indice;
    }

    if (dentro && !estaDentro && entradaIndice !== null) {
      visitas.push({
        entradaIndice,
        saidaIndice: indice,
      });
      entradaIndice = null;
    }

    dentro = estaDentro;
  }

  if (entradaIndice !== null) {
    visitas.push({
      entradaIndice,
      saidaIndice: null,
    });
  }

  if (visitas.length === 0) {
    return null;
  }

  const primeiraVisitaEstavel = visitas.find((visita) => {
    if (visita.saidaIndice === null) {
      return true;
    }

    const entrada = eventos[visita.entradaIndice];
    const saida = eventos[visita.saidaIndice];
    const duracao = Math.round(
      (saida.data.getTime() - entrada.data.getTime()) / 60000
    );

    return duracao >= DURACAO_MINIMA_PERNOITE_ANTES_SAIDA;
  });

  const visita =
    primeiraVisitaEstavel ?? visitas[visitas.length - 1];
  const fimIndice = visita.saidaIndice ?? eventos.length;

  const desligamento = encontrarDesligamentoNoIntervalo(
    eventos,
    visita.entradaIndice,
    fimIndice,
    referenciaFinal
  );

  const chegada = desligamento ?? eventos[visita.entradaIndice];

  const primeiroEventoValido = eventosComCoordenadas[0];
  const confirmadoPeloInicioDoDia = eventoEstaProximoDeEvento(
    primeiroEventoValido.evento,
    referenciaFinal.evento,
    RAIO_PERNOITE_METROS
  );

  const primeiroEventoValidoDiaSeguinte = eventosDiaSeguinte.find(
    (evento) => eventoPossuiCoordenadas(evento.evento)
  );

  const confirmadoPeloDiaSeguinte = primeiroEventoValidoDiaSeguinte
    ? eventoEstaProximoDeEvento(
        primeiroEventoValidoDiaSeguinte.evento,
        referenciaFinal.evento,
        RAIO_PERNOITE_METROS
      )
    : false;

  return {
    chegada,
    confirmadoPeloInicioDoDia,
    confirmadoPeloDiaSeguinte,
    houveSaidaPosterior: visita.saidaIndice !== null,
  };
}

function deveInferirViagem(
  eventos: EventoAnalisado[],
  localEmpresa: LocalContextoRastreador
): boolean {
  const validos = eventos.filter((evento) =>
    eventoPossuiCoordenadas(evento.evento)
  );

  if (validos.length === 0) {
    return false;
  }

  const ultimo = validos[validos.length - 1];
  const distanciaFinalEmpresa = distanciaEventoLocal(
    ultimo.evento,
    localEmpresa
  );

  return (
    distanciaFinalEmpresa !== null &&
    distanciaFinalEmpresa >= DISTANCIA_MINIMA_VIAGEM_METROS
  );
}

export function analisarJornadaRastreador(
  formacaoId: number,
  data: string
): AnaliseJornadaRastreador {
  validarDataJornadaNaFormacao(formacaoId,data);

  const formacao = buscarFormacaoPorId(formacaoId);

  if (!formacao) {
    throw new Error("Formação não encontrada.");
  }
  if (!formacao.rastreamento.aplicavel) throw new Error(formacao.rastreamento.motivo);

  if (
    data < formacao.dataInicio ||
    (formacao.dataFim && data > formacao.dataFim)
  ) {
    throw new Error("A formação não estava ativa nesta data.");
  }

  if (veiculoTransferidoNaData(formacaoId, data)) {
    throw new Error("O veículo foi transferido para uma nova escalação que inicia nesta data. Analise a nova escalação; os registros anteriores foram preservados.");
  }
  const contexto = obterContextoRastreadorNaData(formacaoId, data);
  const eventosRecebidos = listarEventosKhronos(
    formacao.veiculoPlaca,
    data
  );
  const eventos = prepararEventos(eventosRecebidos);

  const quantidadeEventosValidos = eventos.filter((evento) =>
    eventoPossuiCoordenadas(evento.evento)
  ).length;

  if (eventos.length === 0) {
    return {
      formacaoId,
      data,
      equipeNome: formacao.equipeNome,
            veiculoPlaca: formacao.veiculoPlaca,
      tipoJornada: contexto.tipoJornada,
      periodoTrabalhado: "INDETERMINADO",
      entrada1: null,
      saida1: null,
      entrada2: null,
      saida2: null,
      origemEntrada1: null,
      origemSaida1: null,
      origemEntrada2: null,
      origemSaida2: null,
      status: "SEM_DADOS",
      confianca: 0,
      motivo:
        "Nenhum evento do Khronos foi encontrado para o veículo nesta data.",
      quantidadeEventos: eventosRecebidos.length,
      quantidadeEventosValidos,
    };
  }

  const primeiroMovimento = encontrarPrimeiroMovimento(
    eventos,
    contexto.horarioMinimo ?? "04:00"
  ) ?? encontrarPrimeiroMovimento(eventos, "00:00");

  const encerramentoAtividade =
    encontrarEncerramentoAtividade(eventos);

  const periodoTrabalhado =
    identificarPeriodoTrabalhado(
      primeiroMovimento,
      encerramentoAtividade
    );

  const viagemInferida =
    contexto.tipoJornada === "NORMAL" &&
    deveInferirViagem(eventos, contexto.localEncerramento);

  const tipoJornada: "NORMAL" | "VIAGEM" =
    contexto.tipoJornada === "VIAGEM" || viagemInferida
      ? "VIAGEM"
      : "NORMAL";

  const intervalo =
    periodoTrabalhado === "INTEGRAL"
      ? encontrarIntervalo(eventos)
      : null;

  const eventosDiaSeguinte = prepararEventos(
    listarEventosKhronos(
      formacao.veiculoPlaca,
      obterDiaSeguinte(data)
    )
  );

  const pernoite =
    tipoJornada === "VIAGEM"
      ? detectarPernoite(eventos, eventosDiaSeguinte)
      : null;

  const chegadaEmpresa =
    tipoJornada === "NORMAL"
      ? encontrarUltimaChegada(
          eventos,
          contexto.localEncerramento
        )
      : null;

  const eventoEncerramento =
    tipoJornada === "VIAGEM"
      ? pernoite?.chegada ?? encerramentoAtividade
      : encerramentoAtividade ?? chegadaEmpresa;

  const horarioEncerramento = eventoEncerramento
    ? tipoJornada === "VIAGEM" && pernoite
      ? adicionarMinutosAoEvento(
          eventoEncerramento,
          contexto.margemEncerramentoMinutos
        )
      : eventoEncerramento.horario
    : null;

  let entrada1: string | null = null;
  let saida1: string | null = null;
  let entrada2: string | null = null;
  let saida2: string | null = null;

  let origemEntrada1: string | null = null;
  let origemSaida1: string | null = null;
  let origemEntrada2: string | null = null;
  let origemSaida2: string | null = null;

  if (periodoTrabalhado === "SOMENTE_MANHA") {
    entrada1 = primeiroMovimento?.horario ?? null;
    saida1 = horarioEncerramento;
    origemEntrada1 = primeiroMovimento
      ? "PRIMEIRO_MOVIMENTO_GPS"
      : null;
    origemSaida1 = eventoEncerramento
      ? "ULTIMA_ATIVIDADE_GPS"
      : null;
  } else if (periodoTrabalhado === "SOMENTE_TARDE") {
    entrada2 = primeiroMovimento?.horario ?? null;
    saida2 = horarioEncerramento;
    origemEntrada2 = primeiroMovimento
      ? "PRIMEIRO_MOVIMENTO_GPS"
      : null;
    origemSaida2 = eventoEncerramento
      ? tipoJornada === "VIAGEM" && pernoite
        ? "PRIMEIRA_CHEGADA_PERNOITE_MAIS_MARGEM"
        : "ULTIMA_ATIVIDADE_GPS"
      : null;
  } else if (periodoTrabalhado === "INTEGRAL") {
    entrada1 = primeiroMovimento?.horario ?? null;
    saida1 = intervalo?.inicio.horario ?? null;
    entrada2 = intervalo?.fim.horario ?? null;
    saida2 = horarioEncerramento;

    origemEntrada1 = primeiroMovimento
      ? "PRIMEIRO_MOVIMENTO_GPS"
      : null;
    origemSaida1 = intervalo
      ? "PARADA_PROVAVEL_INTERVALO"
      : null;
    origemEntrada2 = intervalo
      ? "RETOMADA_MOVIMENTO_GPS"
      : null;
    origemSaida2 = eventoEncerramento
      ? tipoJornada === "VIAGEM" && pernoite
        ? "PRIMEIRA_CHEGADA_PERNOITE_MAIS_MARGEM"
        : "ULTIMA_ATIVIDADE_GPS"
      : null;
  }

  const motivos: string[] = [];
  let confianca = 100;

  if (viagemInferida) {
    motivos.push(
      "Viagem inferida automaticamente porque o veículo encerrou as atividades longe da empresa."
    );
    confianca -= 10;
  }

  if (!primeiroMovimento) {
    motivos.push("Não foi possível identificar o início da jornada.");
    confianca -= 35;
  }

  if (periodoTrabalhado === "SOMENTE_MANHA") {
    motivos.push(
      "Jornada parcial de manhã sugerida porque a última atividade do veículo ocorreu até 13:30."
    );
    confianca = Math.min(confianca, 75);
  } else if (periodoTrabalhado === "SOMENTE_TARDE") {
    motivos.push(
      "Jornada parcial de tarde sugerida porque o primeiro movimento do veículo ocorreu após 12:30."
    );
    confianca = Math.min(confianca, 75);
  } else if (periodoTrabalhado === "INDETERMINADO") {
    motivos.push(
      "Não foi possível determinar se a jornada foi integral ou parcial."
    );
    confianca -= 40;
  }

  if (periodoTrabalhado === "INTEGRAL") {
    if (!intervalo) {
      motivos.push(
        "Não foi possível identificar com segurança o intervalo."
      );
      confianca -= 25;
    } else {
      motivos.push(
        `Intervalo sugerido pela parada de ${intervalo.duracaoMinutos} minutos mais próxima de uma hora.`
      );
    }
  }

  if (!eventoEncerramento) {
    motivos.push(
      tipoJornada === "VIAGEM"
        ? "Não foi possível identificar com segurança o local de pernoite."
        : "Não foi possível identificar o encerramento das atividades do veículo."
    );
    confianca -= 35;
  }

  if (pernoite) {
    if (pernoite.confirmadoPeloDiaSeguinte) {
      motivos.push(
        "Pernoite confirmado porque o veículo iniciou o dia seguinte na mesma região."
      );
    } else if (pernoite.confirmadoPeloInicioDoDia) {
      motivos.push(
        "Pernoite provável porque o veículo começou e terminou o dia na mesma região."
      );
      confianca -= 5;
    } else {
      motivos.push(
        "Local de pernoite provável identificado pelo último ponto estável do dia."
      );
      confianca -= 15;
    }

    if (pernoite.houveSaidaPosterior) {
      motivos.push(
        "Uma saída posterior foi desconsiderada como possível jantar ou deslocamento pessoal."
      );
      confianca -= 5;
    }
  }

  if (quantidadeEventosValidos === 0) {
    motivos.push(
      "Os eventos encontrados não possuem coordenadas válidas."
    );
    confianca -= 40;
  }

  const ordemValida = horariosEstaoEmOrdem(
    periodoTrabalhado,
    entrada1,
    saida1,
    entrada2,
    saida2
  );

  if (!ordemValida) {
    motivos.push(
      "Os horários encontrados não formam uma sequência válida e precisam de revisão manual."
    );
    confianca = Math.min(confianca, 40);
  }

  confianca = Math.max(0, Math.min(100, confianca));

  const dadosEssenciaisCompletos =
    periodoTrabalhado === "INTEGRAL"
      ? Boolean(
          entrada1 &&
          saida1 &&
          entrada2 &&
          saida2
        )
      : periodoTrabalhado === "SOMENTE_MANHA"
        ? Boolean(entrada1 && saida1)
        : periodoTrabalhado === "SOMENTE_TARDE"
          ? Boolean(entrada2 && saida2)
          : false;

  const status: StatusAnaliseJornada =
    dadosEssenciaisCompletos &&
    ordemValida &&
    periodoTrabalhado === "INTEGRAL" &&
    confianca >= 80 &&
    (!viagemInferida || pernoite?.confirmadoPeloDiaSeguinte)
      ? "CONFIAVEL"
      : "REVISAR";

  if (motivos.length === 0) {
    motivos.push(
      `Jornada sugerida a partir do contexto ${tipoJornada} e dos eventos do Khronos.`
    );
  }

  return {
    formacaoId,
    data,
    equipeNome: formacao.equipeNome,
    veiculoPlaca: formacao.veiculoPlaca,
    tipoJornada,
    periodoTrabalhado,
    entrada1,
    saida1,
    entrada2,
    saida2,
    origemEntrada1,
    origemSaida1,
    origemEntrada2,
    origemSaida2,
    status,
    confianca,
    motivo: motivos.join(" "),
    quantidadeEventos: eventosRecebidos.length,
    quantidadeEventosValidos,
  };
}

/*
 * Analisa os eventos do Khronos e salva a sugestão
 * somente quando os horários necessários para o período
 * identificado foram encontrados em ordem válida.
 *
 * O repository impede que uma jornada já conferida
 * seja sobrescrita pela automação.
 */
export function analisarESalvarJornadaRastreador(
  formacaoId: number,
  data: string
): ResultadoAnaliseSalva {
  const analise = analisarJornadaRastreador(
    formacaoId,
    data
  );

  if (analise.status === "SEM_DADOS") {
    throw new Error(
      "Não foi possível salvar a jornada: nenhum evento do Khronos foi encontrado."
    );
  }

  const periodoCompleto =
    analise.periodoTrabalhado === "INTEGRAL"
      ? Boolean(
          analise.entrada1 &&
          analise.saida1 &&
          analise.entrada2 &&
          analise.saida2
        )
      : analise.periodoTrabalhado === "SOMENTE_MANHA"
        ? Boolean(
            analise.entrada1 &&
            analise.saida1
          )
        : analise.periodoTrabalhado === "SOMENTE_TARDE"
          ? Boolean(
              analise.entrada2 &&
              analise.saida2
            )
          : false;

  const ordemValida = horariosEstaoEmOrdem(
    analise.periodoTrabalhado,
    analise.entrada1,
    analise.saida1,
    analise.entrada2,
    analise.saida2
  );

  if (!periodoCompleto || !ordemValida) {
    throw new Error(
      "A análise está incompleta e precisa ser revisada antes de ser salva."
    );
  }

  const observacao = [
    "Sugestão automática gerada pelo Khronos.",
    `Tipo de jornada: ${analise.tipoJornada}.`,
    `Período trabalhado: ${analise.periodoTrabalhado}.`,
    `Status da análise: ${analise.status}.`,
    `Confiança: ${analise.confianca}%.`,
    analise.motivo,
  ].join(" ");

  const salvamento =
    salvarSugestaoAutomaticaJornada({
      formacaoId,
      data,
      entrada1: analise.entrada1,
      saida1: analise.saida1,
      entrada2: analise.entrada2,
      saida2: analise.saida2,
      observacao,
      conferido: false,
    });

  return {
    analise,
    salvamento,
  };
}
