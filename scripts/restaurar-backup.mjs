import { resolve,dirname } from 'node:path';
import { existsSync } from 'node:fs';
import { copiarSnapshot } from '../dist/services/snapshot-sqlite.service.js';
const [origem,destino]=process.argv.slice(2);
if(!origem||!destino)throw Error('Uso: node scripts/restaurar-backup.mjs snapshot.db pasta-separada/restaurado.db');
if(dirname(resolve(destino))===resolve('data') || existsSync(destino) || existsSync(origem+'-wal'))throw Error('Restaure um snapshot concluído para arquivo novo fora da pasta do banco ativo.');
copiarSnapshot(resolve(origem),resolve(destino));
console.log('Cópia restaurada e validada em pasta separada. O banco ativo não foi substituído.');
