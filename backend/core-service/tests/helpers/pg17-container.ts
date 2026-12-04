import { execFile } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { promisify } from 'node:util';
import { Client } from 'pg';

const execFileAsync = promisify(execFile);

const DEFAULT_IMAGE = 'postgres:17-alpine';
const DEFAULT_USER = 'cinema_test';
const DEFAULT_DATABASE = 'postgres';
const READY_TIMEOUT_MS = 30_000;
const READY_POLL_INTERVAL_MS = 250;

export interface DisposablePg17Options {
  image?: string;
  user?: string;
  password?: string;
  database?: string;
  readyTimeoutMs?: number;
}

export interface DisposablePg17Container {
  containerId: string;
  containerName: string;
  port: number;
  user: string;
  password: string;
  database: string;
  adminUrl: string;
  buildDatabaseUrl: (databaseName: string) => string;
  stop: () => Promise<void>;
}

async function runDocker(args: string[]): Promise<{ stdout: string; stderr: string }> {
  const result = await execFileAsync('docker', args, {
    encoding: 'utf8',
    windowsHide: true,
  });
  return {
    stdout: result.stdout.trim(),
    stderr: result.stderr.trim(),
  };
}

function buildPgUrl(user: string, password: string, port: number, databaseName: string): string {
  return `postgresql://${encodeURIComponent(user)}:${encodeURIComponent(password)}@127.0.0.1:${port}/${encodeURIComponent(databaseName)}`;
}

async function resolveMappedPort(containerName: string): Promise<number> {
  const { stdout } = await runDocker(['port', containerName, '5432/tcp']);
  const firstLine = stdout.split(/\r?\n/)[0]?.trim() ?? '';
  const lastColonIdx = firstLine.lastIndexOf(':');
  if (lastColonIdx === -1) {
    throw new Error(`Unable to parse mapped port from docker port output: "${stdout}"`);
  }
  const port = Number.parseInt(firstLine.slice(lastColonIdx + 1), 10);
  if (!Number.isInteger(port) || port <= 0 || port === 5432) {
    throw new Error(`Invalid ephemeral port resolved for ${containerName}: ${port}`);
  }
  return port;
}

async function waitForPostgresReady(adminUrl: string, timeoutMs: number): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  let lastError: unknown;

  while (Date.now() < deadline) {
    const client = new Client({ connectionString: adminUrl, connectionTimeoutMillis: 1500 });
    try {
      await client.connect();
      await client.query('SELECT 1');
      return;
    } catch (err) {
      lastError = err;
    } finally {
      await client.end().catch(() => undefined);
    }

    await new Promise<void>((resolve) => {
      setTimeout(resolve, READY_POLL_INTERVAL_MS);
    });
  }

  const message = lastError instanceof Error ? lastError.message : String(lastError);
  throw new Error(`Disposable PostgreSQL 17 container did not become ready within ${timeoutMs}ms: ${message}`);
}

export async function initCinemaSchemasAndExtensions(connectionUrl: string): Promise<void> {
  const client = new Client({ connectionString: connectionUrl });
  await client.connect();
  try {
    await client.query(`
      CREATE SCHEMA IF NOT EXISTS core;
      CREATE SCHEMA IF NOT EXISTS payment;
      CREATE SCHEMA IF NOT EXISTS notification;
      CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
      CREATE EXTENSION IF NOT EXISTS "btree_gist";
    `);
  } finally {
    await client.end();
  }
}

export async function startDisposablePg17(
  options: DisposablePg17Options = {},
): Promise<DisposablePg17Container> {
  const image = options.image ?? DEFAULT_IMAGE;
  const user = options.user ?? DEFAULT_USER;
  const password = options.password ?? randomBytes(12).toString('hex');
  const database = options.database ?? DEFAULT_DATABASE;
  const readyTimeoutMs = options.readyTimeoutMs ?? READY_TIMEOUT_MS;
  const containerName = `cinema-pg17-test-${randomBytes(4).toString('hex')}`;

  let containerId = '';
  let stopped = false;

  const stop = async (): Promise<void> => {
    if (stopped) {
      return;
    }
    stopped = true;
    try {
      await runDocker(['rm', '-f', containerName]);
    } catch {
      // Container may already have exited and been auto-removed via --rm
    }
  };

  try {
    const runResult = await runDocker([
      'run',
      '-d',
      '--rm',
      '--name',
      containerName,
      '-e',
      `POSTGRES_USER=${user}`,
      '-e',
      `POSTGRES_PASSWORD=${password}`,
      '-e',
      `POSTGRES_DB=${database}`,
      '-e',
      'TZ=UTC',
      '-p',
      '127.0.0.1:0:5432',
      image,
    ]);
    containerId = runResult.stdout;

    const port = await resolveMappedPort(containerName);
    const adminUrl = buildPgUrl(user, password, port, database);

    await waitForPostgresReady(adminUrl, readyTimeoutMs);

    return {
      containerId,
      containerName,
      port,
      user,
      password,
      database,
      adminUrl,
      buildDatabaseUrl: (databaseName: string) => buildPgUrl(user, password, port, databaseName),
      stop,
    };
  } catch (err) {
    let logsSnippet = '';
    try {
      const logs = await runDocker(['logs', '--tail', '30', containerName]);
      logsSnippet = logs.stdout.replaceAll(password, '[REDACTED]');
    } catch {
      // Ignore if container failed before creation
    }
    await stop();
    const baseMessage = err instanceof Error ? err.message : String(err);
    throw new Error(
      logsSnippet
        ? `${baseMessage}\nDocker logs (${containerName}):\n${logsSnippet}`
        : baseMessage,
    );
  }
}

export async function withDisposablePg17<T>(
  fn: (container: DisposablePg17Container) => Promise<T>,
  options: DisposablePg17Options = {},
): Promise<T> {
  const container = await startDisposablePg17(options);
  try {
    return await fn(container);
  } finally {
    await container.stop();
  }
}
