import { copyFileSync, constants, mkdirSync, renameSync, existsSync, unlinkSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { randomUUID } from "node:crypto";
import { modoDemo, pastaDemo } from "../ambiente.js";

export function verificarSnapshot(caminho: string): void {
  const copia = new DatabaseSync(caminho, { readOnly: true });
  try {
    const integridade = copia.prepare("PRAGMA integrity_check").all();
    if (integridade.length !== 1 || integridade[0].integrity_check !== "ok" || copia.prepare("PRAGMA foreign_key_check").all().length) throw new Error("A cópia do banco não passou na verificação de integridade e vínculos.");
  } finally { copia.close(); }
}

export function snapshotSQLite(banco: DatabaseSync, motivo = "automatico", destino = join(process.cwd(), "backups")): string {
  if (modoDemo) destino = join(pastaDemo, "backups");
  mkdirSync(destino, { recursive: true });
  const nome = `controle-ponto-${new Date().toISOString().replace(/[:.]/g, "-")}-${motivo}-${randomUUID()}.db`;
  const caminho = join(destino, nome), temporario = caminho + ".parcial";
  banco.prepare("VACUUM INTO ?").run(temporario);
  verificarSnapshot(temporario);
  renameSync(temporario, caminho);
  if(!modoDemo && motivo==="pre-migracao" && process.env.BACKUP_DESTINO_EXTERNO?.trim())copiarSnapshot(caminho,join(process.env.BACKUP_DESTINO_EXTERNO.trim(),nome));
  return caminho;
}

export function copiarSnapshot(caminho: string, destino: string): string {
  verificarSnapshot(caminho);
  if (resolve(caminho) === resolve(destino) || existsSync(destino)) throw new Error("Escolha um arquivo novo em uma pasta separada para restaurar ou copiar o backup.");
  mkdirSync(dirname(destino), { recursive: true });
  const temporario = destino + `.${randomUUID()}.parcial`;
  try {
    copyFileSync(caminho, temporario, constants.COPYFILE_EXCL);
    verificarSnapshot(temporario);
    copyFileSync(temporario, destino, constants.COPYFILE_EXCL);
    verificarSnapshot(destino);
  } finally {if(existsSync(temporario))unlinkSync(temporario);}
  return destino;
}
