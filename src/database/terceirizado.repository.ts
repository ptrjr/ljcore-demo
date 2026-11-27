import { database } from "./database.js";

export interface Terceirizado {
  id: number;
  nome: string;
}

export function listarTerceirizados(): Terceirizado[] {
  return database.prepare("SELECT id, nome FROM terceirizados ORDER BY nome")
    .all() as unknown as Terceirizado[];
}

export function cadastrarTerceirizado(nomeRecebido: unknown): Terceirizado {
  if (typeof nomeRecebido !== "string") throw new Error("Informe o nome do terceirizado.");
  const nome = nomeRecebido.trim().replace(/\s+/g, " ").toLocaleUpperCase("pt-BR");
  if (!nome || nome.length > 150) throw new Error("O nome deve ter entre 1 e 150 caracteres.");
  const existente = database.prepare("SELECT id, nome FROM terceirizados WHERE nome = ? COLLATE NOCASE")
    .get(nome) as Terceirizado | undefined;
  if (existente) return existente;
  const resultado = database.prepare("INSERT INTO terceirizados (nome) VALUES (?)").run(nome);
  return { id: Number(resultado.lastInsertRowid), nome };
}
