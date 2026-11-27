import { database } from "./database.js";

export type TipoPendenciaPonto =
  | "SEM_CARTAO"
  | "BATIDAS_INCOMPLETAS";

export type BatidaProvavelAusente =
  | "ENTRADA_1"
  | "SAIDA_1"
  | "ENTRADA_2"
  | "SAIDA_2"
  | "INDETERMINADA";

export type StatusPendenciaPonto =
  | "ABERTA"
  | "RESOLVIDA"
  | "IGNORADA";

export type TipoEnvioNotificacao =
  | "MANUAL"
  | "AUTOMATICO";

export type StatusEnvioNotificacao =
  | "PENDENTE"
  | "ENVIADO"
  | "ERRO"
  | "CANCELADO";

export interface SugestaoRastreadorPendencia {
  entrada1: string | null;
  saida1: string | null;
  entrada2: string | null;
  saida2: string | null;
}

export interface DadosPendenciaPonto {
  funcionarioId: number;
  data: string;
  tipo: TipoPendenciaPonto;
  batidaProvavelAusente:
    | BatidaProvavelAusente
    | null;
  horariosEncontrados: string[];
  sugestaoRastreador:
    | SugestaoRastreadorPendencia
    | null;
  mensagem: string;
}

export interface PendenciaPontoControle {
  id: number;
  funcionarioId: number;
  funcionarioNome: string;
  numeroFolha: string | null;
  data: string;
  tipo: TipoPendenciaPonto;
  batidaProvavelAusente:
    | BatidaProvavelAusente
    | null;
  horariosEncontrados: string[];
  sugestaoRastreador:
    | SugestaoRastreadorPendencia
    | null;
  mensagem: string;
  status: StatusPendenciaPonto;
  detectadaEm: string;
  ultimaVerificacaoEm: string;
  resolvidaEm: string | null;
  ignoradaEm: string | null;
  observacao: string | null;
}

export interface FiltrosPendenciasPonto {
  status?: StatusPendenciaPonto;
  dataInicio?: string;
  dataFim?: string;
  funcionarioId?: number;
}

export interface ResultadoSincronizacaoPendencias {
  quantidadeRecebida: number;
  quantidadeAbertas: number;
  quantidadeResolvidas: number;
  quantidadeIgnoradas: number;
}

export interface DadosEnvioNotificacao {
  pendenciaId: number;
  tipoEnvio: TipoEnvioNotificacao;
  chaveExecucao?: string | null;
  remetente?: string | null;
  destino?: string | null;
  mensagem: string;
}

export interface EnvioNotificacaoPonto {
  id: number;
  pendenciaId: number;
  tipoEnvio: TipoEnvioNotificacao;
  chaveExecucao: string | null;
  remetente: string | null;
  destino: string | null;
  mensagem: string;
  status: StatusEnvioNotificacao;
  erro: string | null;
  criadoEm: string;
  enviadoEm: string | null;
}

export interface EnvioNotificacaoPontoDetalhado
  extends EnvioNotificacaoPonto {
  funcionarioId: number;
  funcionarioNome: string;
  numeroFolha: string | null;
  dataPendencia: string;
  tipoPendencia: TipoPendenciaPonto;
  statusPendencia: StatusPendenciaPonto;
}

function validarDataIso(
  data: string
): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(
    data
  );
}

function converterJson<T>(
  valor: string | null,
  valorPadrao: T
): T {
  if (!valor) {
    return valorPadrao;
  }

  try {
    return JSON.parse(valor) as T;
  } catch {
    return valorPadrao;
  }
}

interface RegistroPendencia {
  id: number;
  funcionarioId: number;
  funcionarioNome: string;
  numeroFolha: string | null;
  data: string;
  tipo: TipoPendenciaPonto;
  batidaProvavelAusente:
    | BatidaProvavelAusente
    | null;
  horariosEncontradosJson: string;
  sugestaoRastreadorJson: string | null;
  mensagem: string;
  status: StatusPendenciaPonto;
  detectadaEm: string;
  ultimaVerificacaoEm: string;
  resolvidaEm: string | null;
  ignoradaEm: string | null;
  observacao: string | null;
}

function converterRegistroPendencia(
  registro: RegistroPendencia
): PendenciaPontoControle {
  return {
    id: registro.id,
    funcionarioId:
      registro.funcionarioId,
    funcionarioNome:
      registro.funcionarioNome,
    numeroFolha:
      registro.numeroFolha,
    data: registro.data,
    tipo: registro.tipo,
    batidaProvavelAusente:
      registro.batidaProvavelAusente,
    horariosEncontrados:
      converterJson<string[]>(
        registro.horariosEncontradosJson,
        []
      ),
    sugestaoRastreador:
      converterJson<
        SugestaoRastreadorPendencia | null
      >(
        registro.sugestaoRastreadorJson,
        null
      ),
    mensagem: registro.mensagem,
    status: registro.status,
    detectadaEm: registro.detectadaEm,
    ultimaVerificacaoEm:
      registro.ultimaVerificacaoEm,
    resolvidaEm: registro.resolvidaEm,
    ignoradaEm: registro.ignoradaEm,
    observacao: registro.observacao,
  };
}

const selecaoPendencia = `
  SELECT
    pendencia.id,
    pendencia.funcionario_id
      AS funcionarioId,
    funcionario.nome
      AS funcionarioNome,
    funcionario.numero_folha
      AS numeroFolha,
    pendencia.data_pendencia
      AS data,
    pendencia.tipo,
    pendencia.batida_provavel_ausente
      AS batidaProvavelAusente,
    pendencia.horarios_encontrados_json
      AS horariosEncontradosJson,
    pendencia.sugestao_rastreador_json
      AS sugestaoRastreadorJson,
    pendencia.mensagem,
    pendencia.status,
    pendencia.detectada_em
      AS detectadaEm,
    pendencia.ultima_verificacao_em
      AS ultimaVerificacaoEm,
    pendencia.resolvida_em
      AS resolvidaEm,
    pendencia.ignorada_em
      AS ignoradaEm,
    pendencia.observacao

  FROM pendencias_ponto_controle pendencia

  INNER JOIN funcionarios funcionario
    ON funcionario.id =
      pendencia.funcionario_id
`;

export function buscarPendenciaPontoPorId(
  id: number
): PendenciaPontoControle | undefined {
  if (
    !Number.isInteger(id) ||
    id <= 0
  ) {
    throw new Error(
      "A pendência informada é inválida."
    );
  }

  const registro = database
    .prepare(`
      ${selecaoPendencia}
      WHERE pendencia.id = ?
    `)
    .get(id) as
      | RegistroPendencia
      | undefined;

  return registro
    ? converterRegistroPendencia(
        registro
      )
    : undefined;
}

export function listarPendenciasPontoControle(
  filtros: FiltrosPendenciasPonto = {}
): PendenciaPontoControle[] {
  const condicoes: string[] = [];
  const parametros: (
    | string
    | number
  )[] = [];

  if (filtros.status) {
    condicoes.push(
      "pendencia.status = ?"
    );

    parametros.push(
      filtros.status
    );
  }

  if (filtros.dataInicio) {
    if (
      !validarDataIso(
        filtros.dataInicio
      )
    ) {
      throw new Error(
        "A data inicial é inválida."
      );
    }

    condicoes.push(
      "pendencia.data_pendencia >= ?"
    );

    parametros.push(
      filtros.dataInicio
    );
  }

  if (filtros.dataFim) {
    if (
      !validarDataIso(
        filtros.dataFim
      )
    ) {
      throw new Error(
        "A data final é inválida."
      );
    }

    condicoes.push(
      "pendencia.data_pendencia <= ?"
    );

    parametros.push(
      filtros.dataFim
    );
  }

  if (
    filtros.funcionarioId !==
    undefined
  ) {
    if (
      !Number.isInteger(
        filtros.funcionarioId
      ) ||
      filtros.funcionarioId <= 0
    ) {
      throw new Error(
        "O funcionário informado é inválido."
      );
    }

    condicoes.push(
      "pendencia.funcionario_id = ?"
    );

    parametros.push(
      filtros.funcionarioId
    );
  }

  const where =
    condicoes.length > 0
      ? `WHERE ${condicoes.join(
          " AND "
        )}`
      : "";

  const registros = database
    .prepare(`
      ${selecaoPendencia}

      ${where}

      ORDER BY
        pendencia.data_pendencia,
        funcionario.nome
    `)
    .all(
      ...parametros
    ) as unknown as RegistroPendencia[];

  return registros.map(
    converterRegistroPendencia
  );
}

export function sincronizarPendenciasPonto(
  pendencias: DadosPendenciaPonto[],
  dataInicio: string,
  dataFim: string
): ResultadoSincronizacaoPendencias {
  if (
    !validarDataIso(dataInicio) ||
    !validarDataIso(dataFim)
  ) {
    throw new Error(
      "O período de sincronização é inválido."
    );
  }

  if (dataFim < dataInicio) {
    throw new Error(
      "A data final não pode ser anterior à data inicial."
    );
  }

  const pendenciasUnicas =
    new Map<
      string,
      DadosPendenciaPonto
    >();

  for (const pendencia of pendencias) {
    if (
      !Number.isInteger(
        pendencia.funcionarioId
      ) ||
      pendencia.funcionarioId <= 0
    ) {
      throw new Error(
        "Existe uma pendência com funcionário inválido."
      );
    }

    if (
      !validarDataIso(
        pendencia.data
      )
    ) {
      throw new Error(
        "Existe uma pendência com data inválida."
      );
    }

    const chave =
      `${pendencia.funcionarioId}` +
      `:${pendencia.data}` +
      `:${pendencia.tipo}`;

    pendenciasUnicas.set(
      chave,
      pendencia
    );
  }

  const resolverPendenciasAusentes =
    database.prepare(`
      UPDATE pendencias_ponto_controle
      SET
        status = 'RESOLVIDA',
        resolvida_em =
          CURRENT_TIMESTAMP,
        ultima_verificacao_em =
          CURRENT_TIMESTAMP

      WHERE status = 'ABERTA'
        AND data_pendencia
          BETWEEN ? AND ?
    `);

  const salvarPendencia =
    database.prepare(`
      INSERT INTO
        pendencias_ponto_controle (
          funcionario_id,
          data_pendencia,
          tipo,
          batida_provavel_ausente,
          horarios_encontrados_json,
          sugestao_rastreador_json,
          mensagem,
          status,
          ultima_verificacao_em
        )

      VALUES (
        ?,
        ?,
        ?,
        ?,
        ?,
        ?,
        ?,
        'ABERTA',
        CURRENT_TIMESTAMP
      )

      ON CONFLICT (
        funcionario_id,
        data_pendencia,
        tipo
      )
      DO UPDATE SET
        batida_provavel_ausente =
          excluded.batida_provavel_ausente,

        horarios_encontrados_json =
          excluded.horarios_encontrados_json,

        sugestao_rastreador_json =
          excluded.sugestao_rastreador_json,

        mensagem =
          excluded.mensagem,

        status =
          CASE
            WHEN
              pendencias_ponto_controle
                .status = 'IGNORADA'
            THEN 'IGNORADA'
            ELSE 'ABERTA'
          END,

        resolvida_em =
          CASE
            WHEN
              pendencias_ponto_controle
                .status = 'IGNORADA'
            THEN
              pendencias_ponto_controle
                .resolvida_em
            ELSE NULL
          END,

        ultima_verificacao_em =
          CURRENT_TIMESTAMP
    `);

  database.exec("BEGIN");

  try {
    resolverPendenciasAusentes.run(
      dataInicio,
      dataFim
    );

    for (
      const pendencia of
      pendenciasUnicas.values()
    ) {
      salvarPendencia.run(
        pendencia.funcionarioId,
        pendencia.data,
        pendencia.tipo,
        pendencia
          .batidaProvavelAusente,
        JSON.stringify(
          pendencia.horariosEncontrados
        ),
        pendencia.sugestaoRastreador
          ? JSON.stringify(
              pendencia
                .sugestaoRastreador
            )
          : null,
        pendencia.mensagem
      );
    }

    database.exec("COMMIT");
  } catch (error) {
    database.exec("ROLLBACK");
    throw error;
  }

  const quantidades = database
    .prepare(`
      SELECT
        SUM(
          CASE
            WHEN status = 'ABERTA'
            THEN 1
            ELSE 0
          END
        ) AS quantidadeAbertas,

        SUM(
          CASE
            WHEN status = 'RESOLVIDA'
            THEN 1
            ELSE 0
          END
        ) AS quantidadeResolvidas,

        SUM(
          CASE
            WHEN status = 'IGNORADA'
            THEN 1
            ELSE 0
          END
        ) AS quantidadeIgnoradas

      FROM pendencias_ponto_controle

      WHERE data_pendencia
        BETWEEN ? AND ?
    `)
    .get(
      dataInicio,
      dataFim
    ) as {
      quantidadeAbertas:
        number | null;
      quantidadeResolvidas:
        number | null;
      quantidadeIgnoradas:
        number | null;
    };

  return {
    quantidadeRecebida:
      pendenciasUnicas.size,

    quantidadeAbertas:
      quantidades
        .quantidadeAbertas ?? 0,

    quantidadeResolvidas:
      quantidades
        .quantidadeResolvidas ?? 0,

    quantidadeIgnoradas:
      quantidades
        .quantidadeIgnoradas ?? 0,
  };
}

export function ignorarPendenciaPonto(
  id: number,
  observacao?: string | null
): PendenciaPontoControle {
  const resultado = database
    .prepare(`
      UPDATE pendencias_ponto_controle
      SET
        status = 'IGNORADA',
        ignorada_em =
          CURRENT_TIMESTAMP,
        resolvida_em = NULL,
        observacao = ?

      WHERE id = ?
    `)
    .run(
      observacao?.trim() || null,
      id
    );

  if (resultado.changes === 0) {
    throw new Error(
      "Pendência não encontrada."
    );
  }

  return buscarPendenciaPontoPorId(
    id
  )!;
}

export function reabrirPendenciaPonto(
  id: number
): PendenciaPontoControle {
  const resultado = database
    .prepare(`
      UPDATE pendencias_ponto_controle
      SET
        status = 'ABERTA',
        resolvida_em = NULL,
        ignorada_em = NULL

      WHERE id = ?
    `)
    .run(id);

  if (resultado.changes === 0) {
    throw new Error(
      "Pendência não encontrada."
    );
  }

  return buscarPendenciaPontoPorId(
    id
  )!;
}

export function registrarEnvioNotificacao(
  dados: DadosEnvioNotificacao
): EnvioNotificacaoPonto {
  if (
    !Number.isInteger(
      dados.pendenciaId
    ) ||
    dados.pendenciaId <= 0
  ) {
    throw new Error(
      "A pendência informada é inválida."
    );
  }

  if (
    !dados.mensagem.trim()
  ) {
    throw new Error(
      "A mensagem da notificação é obrigatória."
    );
  }

  const resultado = database
    .prepare(`
      INSERT INTO
        envios_notificacao_ponto (
          pendencia_id,
          tipo_envio,
          chave_execucao,
          remetente,
          destino,
          mensagem
        )

      VALUES (?, ?, ?, ?, ?, ?)
    `)
    .run(
      dados.pendenciaId,
      dados.tipoEnvio,
      dados.chaveExecucao?.trim() ||
        null,
      dados.remetente?.trim() ||
        null,
      dados.destino?.trim() ||
        null,
      dados.mensagem.trim()
    );

  return buscarEnvioNotificacaoPorId(
    Number(
      resultado.lastInsertRowid
    )
  )!;
}

export function buscarEnvioNotificacaoPorId(
  id: number
): EnvioNotificacaoPonto | undefined {
  return database
    .prepare(`
      SELECT
        id,
        pendencia_id AS pendenciaId,
        tipo_envio AS tipoEnvio,
        chave_execucao AS chaveExecucao,
        remetente,
        destino,
        mensagem,
        status,
        erro,
        criado_em AS criadoEm,
        enviado_em AS enviadoEm

      FROM envios_notificacao_ponto

      WHERE id = ?
    `)
    .get(id) as
      | EnvioNotificacaoPonto
      | undefined;
}

export function marcarEnvioNotificacaoComoEnviado(
  id: number
): EnvioNotificacaoPonto {
  const resultado = database
    .prepare(`
      UPDATE envios_notificacao_ponto
      SET
        status = 'ENVIADO',
        erro = NULL,
        enviado_em =
          CURRENT_TIMESTAMP

      WHERE id = ?
    `)
    .run(id);

  if (resultado.changes === 0) {
    throw new Error(
      "Registro de envio não encontrado."
    );
  }

  return buscarEnvioNotificacaoPorId(
    id
  )!;
}

export function marcarErroEnvioNotificacao(
  id: number,
  erro: string
): EnvioNotificacaoPonto {
  const resultado = database
    .prepare(`
      UPDATE envios_notificacao_ponto
      SET
        status = 'ERRO',
        erro = ?,
        enviado_em = NULL

      WHERE id = ?
    `)
    .run(
      erro.trim() ||
        "Erro não informado.",
      id
    );

  if (resultado.changes === 0) {
    throw new Error(
      "Registro de envio não encontrado."
    );
  }

  return buscarEnvioNotificacaoPorId(
    id
  )!;
}

export function listarEnviosNotificacaoPonto(
  limite = 100
): EnvioNotificacaoPontoDetalhado[] {
  if (
    !Number.isInteger(limite) ||
    limite < 1 ||
    limite > 500
  ) {
    throw new Error(
      "O limite deve estar entre 1 e 500."
    );
  }

  return database
    .prepare(`
      SELECT
        envio.id,
        envio.pendencia_id AS pendenciaId,
        envio.tipo_envio AS tipoEnvio,
        envio.chave_execucao AS chaveExecucao,
        envio.remetente,
        envio.destino,
        envio.mensagem,
        envio.status,
        envio.erro,
        envio.criado_em AS criadoEm,
        envio.enviado_em AS enviadoEm,
        pendencia.funcionario_id AS funcionarioId,
        funcionario.nome AS funcionarioNome,
        funcionario.numero_folha AS numeroFolha,
        pendencia.data_pendencia AS dataPendencia,
        pendencia.tipo AS tipoPendencia,
        pendencia.status AS statusPendencia

      FROM envios_notificacao_ponto envio

      INNER JOIN pendencias_ponto_controle pendencia
        ON pendencia.id = envio.pendencia_id

      INNER JOIN funcionarios funcionario
        ON funcionario.id = pendencia.funcionario_id

      ORDER BY envio.id DESC
      LIMIT ?
    `)
    .all(limite) as unknown as
      EnvioNotificacaoPontoDetalhado[];
}

export function listarEnviosPendentesPorChaveBase(
  chaveBase: string
): EnvioNotificacaoPontoDetalhado[] {
  const chaveTratada =
    chaveBase.trim();

  if (!chaveTratada) {
    throw new Error(
      "A chave da remessa é obrigatória."
    );
  }

  if (chaveTratada.length > 150) {
    throw new Error(
      "A chave da remessa é muito longa."
    );
  }

  return database
    .prepare(`
      SELECT
        envio.id,
        envio.pendencia_id AS pendenciaId,
        envio.tipo_envio AS tipoEnvio,
        envio.chave_execucao AS chaveExecucao,
        envio.remetente,
        envio.destino,
        envio.mensagem,
        envio.status,
        envio.erro,
        envio.criado_em AS criadoEm,
        envio.enviado_em AS enviadoEm,
        pendencia.funcionario_id AS funcionarioId,
        funcionario.nome AS funcionarioNome,
        funcionario.numero_folha AS numeroFolha,
        pendencia.data_pendencia AS dataPendencia,
        pendencia.tipo AS tipoPendencia,
        pendencia.status AS statusPendencia

      FROM envios_notificacao_ponto envio

      INNER JOIN pendencias_ponto_controle pendencia
        ON pendencia.id =
          envio.pendencia_id

      INNER JOIN funcionarios funcionario
        ON funcionario.id =
          pendencia.funcionario_id

      WHERE envio.status = 'PENDENTE'
        AND envio.chave_execucao IS NOT NULL
        AND substr(
          envio.chave_execucao,
          1,
          length(?) + 1
        ) = ? || ':'

      ORDER BY envio.id
    `)
    .all(
      chaveTratada,
      chaveTratada
    ) as unknown as
      EnvioNotificacaoPontoDetalhado[];
}

export function marcarRemessaComoEnviada(
  chaveBase: string
): number {
  const chaveTratada =
    chaveBase.trim();

  if (!chaveTratada) {
    throw new Error(
      "A chave da remessa é obrigatória."
    );
  }

  const resultado = database
    .prepare(`
      UPDATE envios_notificacao_ponto

      SET
        status = 'ENVIADO',
        erro = NULL,
        enviado_em =
          CURRENT_TIMESTAMP

      WHERE status = 'PENDENTE'
        AND chave_execucao IS NOT NULL
        AND substr(
          chave_execucao,
          1,
          length(?) + 1
        ) = ? || ':'
    `)
    .run(
      chaveTratada,
      chaveTratada
    );

  if (resultado.changes === 0) {
    throw new Error(
      "Nenhuma mensagem pendente foi encontrada nesta remessa."
    );
  }

  return Number(
  resultado.changes
);
}