// Lanza el Shopify CLI en modo SOLO LECTURA.
// El hook del proyecto no ve los comandos que lanza este script, así que las
// barreras se repiten aquí (spec 7.9): nada de mutations, nada de --allow-mutations.
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawn } from 'node:child_process';

const THEME_WRITE_RE = /theme(Files(Upsert|Copy|Delete)|Create|Delete|Duplicate|Publish|Update)([^A-Za-z0-9_]|$)/;

export class CliError extends Error {
  constructor(kind, message) {
    super(message);
    this.kind = kind; // 'sin_permiso' | 'error'
  }
}

export function assertReadOnlyQuery(text, name) {
  const code = text
    .split('\n')
    .filter((l) => !/^\s*#/.test(l))
    .join('\n');
  if (/\bmutation\b/.test(code)) throw new Error(`${name}: contiene una mutation; la foto es solo lectura.`);
  if (THEME_WRITE_RE.test(code)) throw new Error(`${name}: contiene una mutation de tema; el tema no se toca.`);
}

function quote(arg) {
  return `"${String(arg).replace(/"/g, '\\"')}"`;
}

// Junta los trozos como bytes y decodifica al final: una letra acentuada puede llegar partida.
export function collectText(stream) {
  return new Promise((resolve) => {
    const chunks = [];
    stream.on('data', (d) => chunks.push(Buffer.isBuffer(d) ? d : Buffer.from(d)));
    stream.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    stream.on('error', () => resolve(Buffer.concat(chunks).toString('utf8')));
  });
}

// shopify es un .cmd en Windows y Node 24 exige shell: true para lanzarlo.
// stdin cerrado: el CLI nunca puede quedarse esperando una respuesta.
export function realExec(cmd, args) {
  return new Promise((resolve) => {
    const child = spawn(cmd, args.map(quote), { shell: true, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    const out = collectText(child.stdout);
    const err = collectText(child.stderr);
    child.on('error', async (e) => resolve({ code: -1, stdout: await out, stderr: (await err) + e.message }));
    child.on('close', async (code) => resolve({ code, stdout: await out, stderr: await err }));
  });
}

// El CLI con --json escribe un objeto: {data} o {error} en store execute, {status, operation…}
// en store bulk execute. Puede haber líneas de eventos antes.
function parseOutput(stdout) {
  const candidates = [stdout.trim(), ...stdout.split('\n').map((l) => l.trim()).reverse()];
  for (const c of candidates) {
    if (!c.startsWith('{')) continue;
    try {
      const obj = JSON.parse(c);
      if (obj && typeof obj === 'object' && ('data' in obj || 'error' in obj || 'operation' in obj)) return obj;
    } catch {
      /* siguiente candidato */
    }
  }
  return null;
}

function classify(text) {
  return /access denied|access_denied|scope/i.test(text) ? 'sin_permiso' : 'error';
}

export function makeCli({ domain, apiVersion, exec = realExec }) {
  const versionArgs = apiVersion ? ['--version', apiVersion] : [];

  async function run(args) {
    const res = await exec('shopify', args);
    const out = parseOutput(res.stdout || '');
    if (out && out.error) {
      // Los errores GraphQL (p. ej. ACCESS_DENIED) pueden venir solo en details.
      const details = (out.error.details?.errors || []).map((e) => e.message).filter(Boolean);
      const msg = [out.error.message, out.error.code, ...details].filter(Boolean).join(' · ');
      throw new CliError(classify(JSON.stringify(out.error) + ' ' + (res.stderr || '')), msg);
    }
    if (res.code !== 0) {
      const msg = (res.stderr || res.stdout || `código de salida ${res.code}`).trim();
      throw new CliError(classify(msg), msg);
    }
    return out;
  }

  return {
    async execute(queryFile, variables) {
      assertReadOnlyQuery(readFileSync(queryFile, 'utf8'), queryFile);
      const args = ['store', 'execute', '-s', domain, '--query-file', queryFile, '--json', '--no-input'];
      // Variables en fichero: pasar JSON por la línea de cmd.exe rompe las comillas.
      let varDir = null;
      if (variables) {
        varDir = mkdtempSync(join(tmpdir(), 'ficha-vars-'));
        const varFile = join(varDir, 'vars.json');
        writeFileSync(varFile, JSON.stringify(variables));
        args.push('--variable-file', varFile);
      }
      args.push(...versionArgs);
      let out;
      try {
        out = await run(args);
      } finally {
        if (varDir) rmSync(varDir, { recursive: true, force: true });
      }
      if (!out) throw new CliError('error', 'El CLI no devolvió JSON reconocible.');
      return out.data;
    },

    async bulk(queryFile, outputFile) {
      assertReadOnlyQuery(readFileSync(queryFile, 'utf8'), queryFile);
      const args = ['store', 'bulk', 'execute', '-s', domain, '--query-file', queryFile, '--watch', '--output-file', outputFile, '--json', '--no-input', ...versionArgs];
      return run(args);
    },

    async version() {
      const res = await exec('shopify', ['version']);
      return (res.stdout || '').trim().split('\n').pop() || null;
    },
  };
}
