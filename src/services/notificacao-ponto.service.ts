import { periodoCompetencia } from "./periodo-competencia.service.js";
import {
  listarPendenciasPontoControle,
  registrarEnvioNotificacao,
  type EnvioNotificacaoPonto,
  type PendenciaPontoControle,
  type TipoEnvioNotificacao,
} from "../database/pendencia-ponto.repository.js";

import {
  obterConfiguracaoKhronos,
} from "../database/sincronizacao-khronos.repository.js";

export interface ResultadoPreparacaoRemessa {
  chaveExecucao: string;
  tipoEnvio: TipoEnvioNotificacao;
  quantidadePendenciasAbertas: number;
  quantidadeCriada: number;
  quantidadeDuplicada: number;
  remetente: string;
  destino: string;
  envios: EnvioNotificacaoPonto[];
}

function obterDataHoraBrasil(): {
  data: string;
  horario: string;
} {
  const partes = new Intl.DateTimeFormat(
    "en-CA",
    {
      timeZone: "America/Sao_Paulo",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: false,
    }
  ).formatToParts(new Date());

  const parte = (
    tipo: Intl.DateTimeFormatPartTypes
  ): string =>
    partes.find(
      (item) => item.type === tipo
    )?.value ?? "";

  return {
    data:
      `${parte("year")}-` +
      `${parte("month")}-` +
      `${parte("day")}`,
    horario:
      `${parte("hour")}:` +
      `${parte("minute")}:` +
      `${parte("second")}`,
  };
}

function criarChaveExecucao(
  tipoEnvio: TipoEnvioNotificacao
): string {
  const agora = obterDataHoraBrasil();

  return (
    `${tipoEnvio}-` +
    `${agora.data}-` +
    agora.horario.replaceAll(":", "")
  );
}

function formatarReferenciaKhronos(
  pendencia: PendenciaPontoControle
): string | null {
  if (!pendencia.sugestaoRastreador) {
    return null;
  }

  const horarios = [
    pendencia.sugestaoRastreador.entrada1,
    pendencia.sugestaoRastreador.saida1,
    pendencia.sugestaoRastreador.entrada2,
    pendencia.sugestaoRastreador.saida2,
  ].map((horario) => horario ?? "-");

  return (
    "Referência do Khronos: " +
    horarios.join(" / ") +
    "."
  );
}

function montarMensagem(
  pendencia: PendenciaPontoControle
): string {
  const referencia =
    formatarReferenciaKhronos(pendencia);

  if (!referencia) {
    return pendencia.mensagem.trim();
  }

  return (
    `${pendencia.mensagem.trim()} ` +
    referencia
  );
}

function erroDeChaveDuplicada(
  error: unknown
): boolean {
  if (!(error instanceof Error)) {
    return false;
  }

  const codigo = (
    error as Error & {
      code?: string;
    }
  ).code;

  return (
    codigo ===
      "ERR_SQLITE_CONSTRAINT_UNIQUE" ||
    error.message.includes(
      "envios_notificacao_ponto.chave_execucao"
    )
  );
}

function obterPeriodoDaCompetencia(
  dataAtual: string
): {
  dataInicio: string;
  dataFim: string;
} {
  const [
    ano,
    mes,
    dia,
  ] = dataAtual
    .split("-")
    .map(Number);

  const {periodoInicio} = periodoCompetencia(dia >= 25 ? (mes === 12 ? ano+1 : ano) : ano, dia >= 25 ? (mes === 12 ? 1 : mes+1) : mes);

  const ontem = new Date(
    Date.UTC(
      ano,
      mes - 1,
      dia
    )
  );

  ontem.setUTCDate(
    ontem.getUTCDate() - 1
  );

  const formatarData = (
    data: Date
  ): string =>
    data
      .toISOString()
      .slice(0, 10);

  return {
    dataInicio:
      periodoInicio,
    dataFim:
      formatarData(ontem),
  };
}

export function prepararRemessaNotificacoesPonto(
  tipoEnvio: TipoEnvioNotificacao,
  chaveInformada?: string | null
): ResultadoPreparacaoRemessa {
  const chaveExecucao =
    chaveInformada?.trim() ||
    criarChaveExecucao(tipoEnvio);

  if (chaveExecucao.length > 150) {
    throw new Error(
      "A chave da execução é muito longa."
    );
  }

  const remetente =
    obterConfiguracaoKhronos(
      "notificacao_ponto_remetente"
    ) ?? "";

  const destino =
    obterConfiguracaoKhronos(
      "notificacao_ponto_destino"
    ) ?? "";

  const agora = obterDataHoraBrasil();

const periodo =
  obterPeriodoDaCompetencia(
    agora.data
  );

const pendencias =
  listarPendenciasPontoControle({
    status: "ABERTA",
    dataInicio:
      periodo.dataInicio,
    dataFim:
      periodo.dataFim,
  });

  const envios: EnvioNotificacaoPonto[] = [];
  let quantidadeDuplicada = 0;

  for (const pendencia of pendencias) {
    try {
      const envio = registrarEnvioNotificacao({
        pendenciaId: pendencia.id,
        tipoEnvio,
        chaveExecucao:
          `${chaveExecucao}:${pendencia.id}`,
        remetente,
        destino,
        mensagem: montarMensagem(pendencia),
      });

      envios.push(envio);
    } catch (error) {
      if (erroDeChaveDuplicada(error)) {
        quantidadeDuplicada += 1;
        continue;
      }

      throw error;
    }
  }

  return {
    chaveExecucao,
    tipoEnvio,
    quantidadePendenciasAbertas:
      pendencias.length,
    quantidadeCriada: envios.length,
    quantidadeDuplicada,
    remetente,
    destino,
    envios,
  };
}
