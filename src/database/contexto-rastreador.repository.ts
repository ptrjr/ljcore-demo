import { database } from "./database.js";

export type TipoContextoRastreador =
  | "NORMAL"
  | "VIAGEM";

export interface LocalContextoRastreador {
  id: number;
  nome: string;
  tipo: string;
  endereco: string | null;
  latitude: number;
  longitude: number;
  raioMetros: number;
}

export interface ContextoRastreador {
  id: number | null;
  formacaoId: number;
  tipoJornada: TipoContextoRastreador;
  dataInicio: string;
  dataFim: string | null;
  horarioMinimo: string | null;
  margemEncerramentoMinutos: number;
  observacao: string | null;
  localInicio: LocalContextoRastreador;
  localEncerramento: LocalContextoRastreador;
}

interface ContextoBanco {
  id: number;
  formacaoId: number;
  tipoJornada: TipoContextoRastreador;
  dataInicio: string;
  dataFim: string | null;
  horarioMinimo: string | null;
  margemEncerramentoMinutos: number;
  observacao: string | null;

  localInicioId: number;
  localInicioNome: string;
  localInicioTipo: string;
  localInicioEndereco: string | null;
  localInicioLatitude: number;
  localInicioLongitude: number;
  localInicioRaioMetros: number;

  localEncerramentoId: number;
  localEncerramentoNome: string;
  localEncerramentoTipo: string;
  localEncerramentoEndereco: string | null;
  localEncerramentoLatitude: number;
  localEncerramentoLongitude: number;
  localEncerramentoRaioMetros: number;
}

function dataIsoValida(
  data: string
): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(
    data
  );
}

function montarContexto(
  registro: ContextoBanco
): ContextoRastreador {
  return {
    id:
      registro.id,

    formacaoId:
      registro.formacaoId,

    tipoJornada:
      registro.tipoJornada,

    dataInicio:
      registro.dataInicio,

    dataFim:
      registro.dataFim,

    horarioMinimo:
      registro.horarioMinimo,

    margemEncerramentoMinutos:
      registro
        .margemEncerramentoMinutos,

    observacao:
      registro.observacao,

    localInicio: {
      id:
        registro.localInicioId,

      nome:
        registro.localInicioNome,

      tipo:
        registro.localInicioTipo,

      endereco:
        registro
          .localInicioEndereco,

      latitude:
        registro
          .localInicioLatitude,

      longitude:
        registro
          .localInicioLongitude,

      raioMetros:
        registro
          .localInicioRaioMetros,
    },

    localEncerramento: {
      id:
        registro.localEncerramentoId,

      nome:
        registro
          .localEncerramentoNome,

      tipo:
        registro
          .localEncerramentoTipo,

      endereco:
        registro
          .localEncerramentoEndereco,

      latitude:
        registro
          .localEncerramentoLatitude,

      longitude:
        registro
          .localEncerramentoLongitude,

      raioMetros:
        registro
          .localEncerramentoRaioMetros,
    },
  };
}

export function obterContextoRastreadorNaData(
  formacaoId: number,
  data: string
): ContextoRastreador {
  if (
    !Number.isInteger(formacaoId) ||
    formacaoId <= 0
  ) {
    throw new Error(
      "A formação é inválida."
    );
  }

  if (!dataIsoValida(data)) {
    throw new Error(
      "A data deve estar no formato AAAA-MM-DD."
    );
  }

  const contexto = database
    .prepare(`
      SELECT
        contexto.id,

        contexto.formacao_id
          AS formacaoId,

        contexto.tipo_jornada
          AS tipoJornada,

        contexto.data_inicio
          AS dataInicio,

        contexto.data_fim
          AS dataFim,

        contexto.horario_minimo
          AS horarioMinimo,

        contexto.margem_encerramento_minutos
          AS margemEncerramentoMinutos,

        contexto.observacao,

        inicio.id
          AS localInicioId,

        inicio.nome
          AS localInicioNome,

        inicio.tipo
          AS localInicioTipo,

        inicio.endereco
          AS localInicioEndereco,

        inicio.latitude
          AS localInicioLatitude,

        inicio.longitude
          AS localInicioLongitude,

        inicio.raio_metros
          AS localInicioRaioMetros,

        encerramento.id
          AS localEncerramentoId,

        encerramento.nome
          AS localEncerramentoNome,

        encerramento.tipo
          AS localEncerramentoTipo,

        encerramento.endereco
          AS localEncerramentoEndereco,

        encerramento.latitude
          AS localEncerramentoLatitude,

        encerramento.longitude
          AS localEncerramentoLongitude,

        encerramento.raio_metros
          AS localEncerramentoRaioMetros

      FROM contextos_rastreador contexto

      INNER JOIN locais_referencia inicio
        ON inicio.id =
          contexto.local_inicio_id

      INNER JOIN locais_referencia encerramento
        ON encerramento.id =
          contexto.local_encerramento_id

      WHERE contexto.formacao_id = ?
        AND contexto.data_inicio <= ?
        AND COALESCE(
          contexto.data_fim,
          '9999-12-31'
        ) >= ?

      ORDER BY
        contexto.data_inicio DESC,
        contexto.id DESC

      LIMIT 1
    `)
    .get(
      formacaoId,
      data,
      data
    ) as ContextoBanco | undefined;

  if (contexto) {
    return montarContexto(
      contexto
    );
  }

  /*
   * Sem configuração específica, considera
   * jornada normal iniciando e encerrando
   * na sede da empresa.
   */
  const empresa = database
    .prepare(`
      SELECT
        id,
        nome,
        tipo,
        endereco,
        latitude,
        longitude,
        raio_metros AS raioMetros
      FROM locais_referencia
      WHERE tipo = 'EMPRESA'
      ORDER BY id
      LIMIT 1
    `)
    .get() as
      LocalContextoRastreador |
      undefined;

  if (!empresa) {
    throw new Error(
      "O local da empresa não está configurado."
    );
  }

  return {
    id: null,
    formacaoId,
    tipoJornada: "NORMAL",
    dataInicio: data,
    dataFim: null,
    horarioMinimo: "07:30",
    margemEncerramentoMinutos: 15,
    observacao: null,
    localInicio: empresa,
    localEncerramento: empresa,
  };
}