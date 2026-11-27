import { database } from "./database.js";

import {
  garantirVeiculoPorPlaca,
} from "./veiculo.repository.js";

export interface EventoKhronosRecebido {
  IdPosicao: number;
  IdRastreadorUnidadeRastreada?:
    number | null;
  IdUnidadeRastreada?: number | null;
  DataEvento: string;
  Latitude?: number | null;
  Longitude?: number | null;
  Endereco?: string | null;
  NomeEvento?: string | null;
  UnidadeRastreada?: string | null;
  Placa?: string | null;
  Ignicao?: boolean | null;
  GPSValido?: boolean | null;
  Velocidade?: number | null;
}

export interface EventoKhronosSalvo {
  idPosicao: number;
  veiculoId: number | null;
  placa: string;
  dataEventoUtc: string;
  nomeEvento: string | null;
  ignicao: number | null;
  velocidade: number | null;
  latitude: number | null;
  longitude: number | null;
  endereco: string | null;
  gpsValido: number | null;
}

interface ResultadoImportacaoKhronos {
  quantidadeRecebida: number;
  quantidadeInserida: number;
  quantidadeAtualizada: number;
  quantidadeIgnorada: number;
  placas: string[];
}

function normalizarPlaca(
  placa: string | null | undefined
): string {
  return String(placa ?? "")
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "");
}

function dataEventoValida(
  dataEvento: string
): boolean {
  if (!dataEvento) {
    return false;
  }

  const data = new Date(dataEvento);

  return !Number.isNaN(
    data.getTime()
  );
}

function obterDiaSeguinte(
  dataIso: string
): string {
  const data = new Date(
    `${dataIso}T00:00:00.000Z`
  );

  data.setUTCDate(
    data.getUTCDate() + 1
  );

  return data
    .toISOString()
    .slice(0, 10);
}

function buscarVeiculoPorPlaca(
  placa: string
): number | null {
  const veiculo = database
    .prepare(`
      SELECT id
      FROM veiculos

      WHERE REPLACE(
        REPLACE(
          UPPER(placa),
          '-',
          ''
        ),
        ' ',
        ''
      ) = ?

      LIMIT 1
    `)
    .get(placa) as {
      id: number;
    } | undefined;

  return veiculo?.id ?? null;
}

export function importarEventosKhronos(
  eventos: EventoKhronosRecebido[]
): ResultadoImportacaoKhronos {
  if (!Array.isArray(eventos)) {
    throw new Error(
      "A lista de eventos do Khronos é inválida."
    );
  }

  const buscarEventoExistente =
    database.prepare(`
      SELECT id_posicao
      FROM eventos_khronos
      WHERE id_posicao = ?
    `);

  const salvarEvento =
    database.prepare(`
      INSERT INTO eventos_khronos (
        id_posicao,
        veiculo_id,
        id_unidade_rastreada,
        id_rastreador_unidade,
        placa,
        data_evento_utc,
        nome_evento,
        ignicao,
        velocidade,
        latitude,
        longitude,
        endereco,
        gps_valido,
        dados_json
      )
      VALUES (
        ?, ?, ?, ?, ?, ?, ?,
        ?, ?, ?, ?, ?, ?, ?
      )

      ON CONFLICT(id_posicao)
      DO UPDATE SET
        veiculo_id =
          excluded.veiculo_id,

        id_unidade_rastreada =
          excluded.id_unidade_rastreada,

        id_rastreador_unidade =
          excluded.id_rastreador_unidade,

        placa =
          excluded.placa,

        data_evento_utc =
          excluded.data_evento_utc,

        nome_evento =
          excluded.nome_evento,

        ignicao =
          excluded.ignicao,

        velocidade =
          excluded.velocidade,

        latitude =
          excluded.latitude,

        longitude =
          excluded.longitude,

        endereco =
          excluded.endereco,

        gps_valido =
          excluded.gps_valido,

        dados_json =
          excluded.dados_json
    `);

  let quantidadeInserida = 0;
  let quantidadeAtualizada = 0;
  let quantidadeIgnorada = 0;

  const placas =
    new Set<string>();

  database.exec("BEGIN");

  try {
    for (const evento of eventos) {
      if (
        !Number.isSafeInteger(
          evento.IdPosicao
        ) ||
        evento.IdPosicao <= 0
      ) {
        quantidadeIgnorada += 1;
        continue;
      }

      const placa =
        normalizarPlaca(
          evento.Placa ||
          evento.UnidadeRastreada
        );

      if (
        placa.length !== 7 ||
        !dataEventoValida(
          evento.DataEvento
        )
      ) {
        quantidadeIgnorada += 1;
        continue;
      }

      placas.add(placa);

      const existente =
        buscarEventoExistente.get(
          evento.IdPosicao
        );

      const veiculoId =
        buscarVeiculoPorPlaca(
          placa
        );

      salvarEvento.run(
        evento.IdPosicao,
        veiculoId,
        evento.IdUnidadeRastreada ??
          null,

        evento
          .IdRastreadorUnidadeRastreada ??
          null,

        placa,
        evento.DataEvento,
        evento.NomeEvento ?? null,

        typeof evento.Ignicao ===
        "boolean"
          ? evento.Ignicao
            ? 1
            : 0
          : null,

        typeof evento.Velocidade ===
        "number"
          ? evento.Velocidade
          : null,

        typeof evento.Latitude ===
        "number"
          ? evento.Latitude
          : null,

        typeof evento.Longitude ===
        "number"
          ? evento.Longitude
          : null,

        evento.Endereco?.trim() ||
          null,

        typeof evento.GPSValido ===
        "boolean"
          ? evento.GPSValido
            ? 1
            : 0
          : null,

        JSON.stringify(evento)
      );

      if (existente) {
        quantidadeAtualizada += 1;
      } else {
        quantidadeInserida += 1;
      }
    }

    database.exec("COMMIT");
  } catch (error) {
    database.exec("ROLLBACK");
    throw error;
  }

  return {
    quantidadeRecebida:
      eventos.length,

    quantidadeInserida,
    quantidadeAtualizada,
    quantidadeIgnorada,

    placas:
      Array.from(placas).sort(),
  };
}

export function listarEventosKhronos(
  placaInformada: string,
  data: string
): EventoKhronosSalvo[] {
  const placa =
    normalizarPlaca(
      placaInformada
    );

  if (!placa) {
    throw new Error(
      "A placa é obrigatória."
    );
  }

  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(
      data
    )
  ) {
    throw new Error(
      "A data deve estar no formato AAAA-MM-DD."
    );
  }

  /*
   * Os eventos do Khronos chegam em UTC.
   * Nova Itaberaba está três horas atrás
   * do UTC. Portanto, o dia local começa
   * às 03:00 UTC.
   */
  const dataSeguinte =
    obterDiaSeguinte(data);

  const inicioUtc =
    `${data}T03:00:00`;

  const fimUtc =
    `${dataSeguinte}T03:00:00`;

  return database
    .prepare(`
      SELECT
        id_posicao
          AS idPosicao,

        veiculo_id
          AS veiculoId,

        placa,

        data_evento_utc
          AS dataEventoUtc,

        nome_evento
          AS nomeEvento,

        ignicao,
        velocidade,
        latitude,
        longitude,
        endereco,

        gps_valido
          AS gpsValido

      FROM eventos_khronos

      WHERE placa = ?
        AND data_evento_utc >= ?
        AND data_evento_utc < ?

      ORDER BY data_evento_utc
    `)
    .all(
      placa,
      inicioUtc,
      fimUtc
    ) as unknown as EventoKhronosSalvo[];
}

export interface UnidadeKhronosRecebida {
  idUnidadeRastreada: number;
  idRastreadorUnidade: number | null;
  placa: string;
  nome: string | null;
  ultimaPosicaoEm: string | null;
}

export interface UnidadeKhronosListada {
  idUnidadeRastreada: number;
  veiculoId: number | null;
  idRastreadorUnidade: number | null;
  placa: string;
  nome: string | null;
  ativo: number;
  ultimaPosicaoEm: string | null;
  sincronizadoEm: string;
}

interface ResultadoSincronizacaoUnidades {
  quantidadeRecebida: number;
  quantidadeSalva: number;
  quantidadeVinculada: number;
  quantidadeSemVinculo: number;
  quantidadeIgnorada: number;
}

export function salvarUnidadesKhronos(
  unidades: UnidadeKhronosRecebida[]
): ResultadoSincronizacaoUnidades {
  if (!Array.isArray(unidades)) {
    throw new Error(
      "A lista de unidades do Khronos é inválida."
    );
  }

  const removerPlacaDuplicada =
    database.prepare(`
      DELETE FROM unidades_khronos
      WHERE placa = ?
        AND id_unidade_rastreada <> ?
    `);

  const salvarUnidade =
    database.prepare(`
      INSERT INTO unidades_khronos (
        id_unidade_rastreada,
        veiculo_id,
        id_rastreador_unidade,
        placa,
        nome,
        ativo,
        ultima_posicao_em,
        sincronizado_em
      )
      VALUES (
        ?, ?, ?, ?, ?, 1,
        ?, CURRENT_TIMESTAMP
      )

      ON CONFLICT(id_unidade_rastreada)
      DO UPDATE SET
        veiculo_id =
          excluded.veiculo_id,

        id_rastreador_unidade =
          excluded.id_rastreador_unidade,

        placa =
          excluded.placa,

        nome =
          excluded.nome,

        ativo = 1,

        ultima_posicao_em =
          excluded.ultima_posicao_em,

        sincronizado_em =
          CURRENT_TIMESTAMP
    `);

  /*
   * Também vincula os eventos históricos
   * importados antes da criação do veículo.
   */
  const vincularEventosExistentes =
    database.prepare(`
      UPDATE eventos_khronos
      SET veiculo_id = ?
      WHERE placa = ?
    `);

  let quantidadeSalva = 0;
  let quantidadeVinculada = 0;
  let quantidadeSemVinculo = 0;
  let quantidadeIgnorada = 0;

  database.exec("BEGIN");

  try {
    /*
     * As unidades que não vierem na nova
     * consulta ficam inativas.
     */
    database.exec(`
      UPDATE unidades_khronos
      SET ativo = 0
    `);

    for (const unidade of unidades) {
      const placa =
        normalizarPlaca(
          unidade.placa
        );

      if (
        !Number.isInteger(
          unidade.idUnidadeRastreada
        ) ||
        unidade.idUnidadeRastreada <= 0 ||
        placa.length !== 7
      ) {
        quantidadeIgnorada += 1;
        continue;
      }

      /*
       * Localiza o veículo pela placa.
       * Se ele ainda não existir, cria-o
       * automaticamente.
       */
      const veiculo =
        garantirVeiculoPorPlaca(
          placa,

          unidade.nome?.trim() ||
            "Importado automaticamente do Khronos"
        );

      const veiculoId =
        veiculo.id;

      /*
       * Caso o Khronos tenha transferido
       * a mesma placa para outro ID de
       * unidade, removemos o vínculo antigo.
       */
      removerPlacaDuplicada.run(
        placa,
        unidade.idUnidadeRastreada
      );

      salvarUnidade.run(
        unidade.idUnidadeRastreada,
        veiculoId,
        unidade.idRastreadorUnidade,
        placa,

        unidade.nome?.trim() ||
          null,

        unidade.ultimaPosicaoEm
      );

      /*
       * Atualiza os eventos que foram
       * importados quando o veículo ainda
       * não existia no cadastro.
       */
      vincularEventosExistentes.run(
        veiculoId,
        placa
      );

      quantidadeSalva += 1;

      if (veiculoId > 0) {
        quantidadeVinculada += 1;
      } else {
        quantidadeSemVinculo += 1;
      }
    }

    database.exec("COMMIT");
  } catch (error) {
    database.exec("ROLLBACK");
    throw error;
  }

  return {
    quantidadeRecebida:
      unidades.length,

    quantidadeSalva,
    quantidadeVinculada,
    quantidadeSemVinculo,
    quantidadeIgnorada,
  };
}

export function listarUnidadesKhronos():
  UnidadeKhronosListada[] {
  return database
    .prepare(`
      SELECT
        unidade.id_unidade_rastreada
          AS idUnidadeRastreada,

        unidade.veiculo_id
          AS veiculoId,

        unidade.id_rastreador_unidade
          AS idRastreadorUnidade,

        unidade.placa,
        unidade.nome,
        unidade.ativo,

        unidade.ultima_posicao_em
          AS ultimaPosicaoEm,

        unidade.sincronizado_em
          AS sincronizadoEm

      FROM unidades_khronos unidade

      ORDER BY
        unidade.ativo DESC,
        unidade.placa
    `)
    .all() as unknown as
      UnidadeKhronosListada[];
}