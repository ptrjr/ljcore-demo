// Encerra apenas a prévia temporária dos testes; evita teardown preso no Windows.
export default async function encerrarPrevia() {
  await fetch('http://127.0.0.1:3207/__teste/encerrar', { method: 'POST', signal: AbortSignal.timeout(5000) });
}
