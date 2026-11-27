import {
  obterConfiguracaoKhronos,
  salvarConfiguracaoKhronos,
} from "../database/sincronizacao-khronos.repository.js";

import {
  prepararRemessaNotificacoesPonto,
} from "./notificacao-ponto.service.js";

let agendadorIniciado = false;
let preparacaoEmAndamento = false;

interface DataHoraBrasil {
  data: string;
  horario: string;
  diaSemana: number;
}

function obterDataHoraBrasil(): DataHoraBrasil {
  const partes = new Intl.DateTimeFormat(
    "en-US",
    {
      timeZone: "America/Sao_Paulo",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      weekday: "short",
      hourCycle: "h23",
    }
  ).formatToParts(new Date());

  const parte = (
    tipo: Intl.DateTimeFormatPartTypes
  ): string =>
    partes.find(
      (item) => item.type === tipo
    )?.value ?? "";

  const diasSemana: Record<string, number> = {
    Sun: 0,
    Mon: 1,
    Tue: 2,
    Wed: 3,
    Thu: 4,
    Fri: 5,
    Sat: 6,
  };

  return {
    data:
      `${parte("year")}-` +
      `${parte("month")}-` +
      `${parte("day")}`,
    horario:
      `${parte("hour")}:` +
      `${parte("minute")}`,
    diaSemana:
      diasSemana[parte("weekday")] ?? -1,
  };
}

function horarioValido(
  horario: string
): boolean {
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(
    horario
  );
}

export function prepararRemessaAutomaticaSeNecessaria():
  boolean {
  if (preparacaoEmAndamento) {
    return false;
  }

  const ativa =
    obterConfiguracaoKhronos(
      "notificacao_ponto_automatica_ativa"
    ) === "1";

  if (!ativa) {
    return false;
  }

  const diaSemana = Number(
    obterConfiguracaoKhronos(
      "notificacao_ponto_dia_semana"
    ) ?? "5"
  );

  const horario =
    obterConfiguracaoKhronos(
      "notificacao_ponto_horario"
    ) ?? "16:00";

  if (
    !Number.isInteger(diaSemana) ||
    diaSemana < 0 ||
    diaSemana > 6 ||
    !horarioValido(horario)
  ) {
    console.error(
      "A configuração automática das notificações de ponto é inválida."
    );

    return false;
  }

  const agora = obterDataHoraBrasil();

  if (
    agora.diaSemana !== diaSemana ||
    agora.horario < horario
  ) {
    return false;
  }

  const ultimaExecucao =
    obterConfiguracaoKhronos(
      "notificacao_ponto_ultima_execucao"
    ) ?? "";

  if (ultimaExecucao === agora.data) {
    return false;
  }

  preparacaoEmAndamento = true;

  try {
    const resultado =
      prepararRemessaNotificacoesPonto(
        "AUTOMATICO",
        `AUTOMATICO-${agora.data}`
      );

    salvarConfiguracaoKhronos(
      "notificacao_ponto_ultima_execucao",
      agora.data
    );

    console.log(
      "Remessa automática de notificações de ponto preparada. " +
        `Pendências: ${resultado.quantidadePendenciasAbertas}. ` +
        `Criadas: ${resultado.quantidadeCriada}. ` +
        `Duplicadas: ${resultado.quantidadeDuplicada}. ` +
        "Nenhuma mensagem foi enviada externamente."
    );

    return true;
  } catch (error) {
    console.error(
      "Erro ao preparar a remessa automática de notificações de ponto:",
      error instanceof Error
        ? error.message
        : error
    );

    return false;
  } finally {
    preparacaoEmAndamento = false;
  }
}

export function iniciarAgendadorNotificacoesPonto():
  void {
  if (agendadorIniciado) {
    return;
  }

  agendadorIniciado = true;

  console.log(
    "Agendador de notificações de ponto iniciado."
  );

  void prepararRemessaAutomaticaSeNecessaria();

  setInterval(
    () => {
      void prepararRemessaAutomaticaSeNecessaria();
    },
    30 * 1000
  );
}
