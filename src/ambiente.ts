import { config } from "dotenv";
import { existsSync, lstatSync, mkdirSync } from "node:fs";
import { join, resolve } from "node:path";

export const modoDemo = process.env.LJCORE_MODO === "DEMO";
if (modoDemo) {
  // Não ler .env nem manter credenciais herdadas de outro terminal.
  for (const chave of Object.keys(process.env)) {
    if (/KHRONOS|SECULLUM|BACKUP_DESTINO_EXTERNO/i.test(chave)) delete process.env[chave];
  }
  globalThis.fetch = async () => { throw new Error("Integrações externas desativadas no ambiente demonstrativo."); };
} else config({ quiet: true });

export const pastaDemo = resolve(process.cwd(), ".demo");
export const bancoDemo = join(pastaDemo, "controle-ponto-demo.db");

export function validarPastaDemo(): void {
  if (existsSync(pastaDemo) && (!lstatSync(pastaDemo).isDirectory() || lstatSync(pastaDemo).isSymbolicLink())) {
    throw new Error("A pasta .demo deve ser local e não pode ser um link.");
  }
  mkdirSync(pastaDemo, { recursive: true });
  for (const nome of ["controle-ponto-demo.db", "controle-ponto-demo.db-wal", "controle-ponto-demo.db-shm", "servidor.lock"]) {
    const caminho = join(pastaDemo, nome);
    try {
      const info = lstatSync(caminho);
      if (!info.isFile() || info.isSymbolicLink() || info.nlink !== 1) throw new Error(`Arquivo demonstrativo inseguro: ${nome}. Links não são permitidos.`);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    }
  }
}

export function caminhoBanco(): string {
  if (modoDemo) { validarPastaDemo(); return bancoDemo; }
  const pasta = join(process.cwd(), "data");
  mkdirSync(pasta, { recursive: true });
  return join(pasta, "controle-ponto.db");
}
