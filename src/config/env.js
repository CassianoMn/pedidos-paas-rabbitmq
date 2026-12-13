import dotenv from 'dotenv';

dotenv.config();

/**
 * Mascara usuário e senha da URL AMQP para exibição segura em logs e endpoints de saúde.
 * @param {string} rawUrl
 * @returns {string}
 */
export function maskAmqpUrl(rawUrl) {
  if (!rawUrl) return 'não configurada';
  try {
    const parsed = new URL(rawUrl);
    const protocol = parsed.protocol;
    const user = parsed.username ? `${parsed.username}` : '';
    const auth = user ? `${user}:***@` : '';
    const vhost = parsed.pathname && parsed.pathname !== '/' ? parsed.pathname : '';
    return `${protocol}//${auth}${parsed.host}${vhost}`;
  } catch {
    return rawUrl.replace(/\/\/([^:@/]+):([^@/]+)@/, '//$1:***@');
  }
}

/**
 * Analisa string inteira de variável de ambiente com valor padrão seguro.
 * @param {unknown} value
 * @param {number} fallback
 * @param {number} min
 * @returns {number}
 */
function parseIntEnv(value, fallback, min = 0) {
  if (value === undefined || value === null || value === '') return fallback;
  const parsed = Number.parseInt(String(value), 10);
  if (Number.isNaN(parsed) || parsed < min) return fallback;
  return parsed;
}

/**
 * Carrega e valida as configurações do projeto a partir de variáveis de ambiente.
 * @param {Record<string, unknown>} overrides
 */
export function loadConfig(overrides = {}) {
  const amqpUrl = String(overrides.amqpUrl ?? process.env.AMQP_URL ?? '').trim();
  const port = parseIntEnv(overrides.port ?? process.env.PORT, 3000, 1);
  const prefetchCount = parseIntEnv(overrides.prefetchCount ?? process.env.PREFETCH_COUNT, 1, 1);
  const workerProcessingMs = parseIntEnv(
    overrides.workerProcessingMs ?? process.env.WORKER_PROCESSING_MS,
    2000,
    0
  );
  const syncProcessingMs = parseIntEnv(
    overrides.syncProcessingMs ?? process.env.SYNC_PROCESSING_MS,
    2000,
    0
  );

  const rawWorkerPort =
    overrides.workerHealthPort ??
    process.env.WORKER_HEALTH_PORT ??
    (process.env.RENDER ? process.env.PORT : '');
  const workerHealthPort =
    rawWorkerPort !== undefined && rawWorkerPort !== null && String(rawWorkerPort).trim() !== ''
      ? parseIntEnv(rawWorkerPort, 3001, 1)
      : null;

  const apiBaseUrl = String(
    overrides.apiBaseUrl ?? process.env.API_BASE_URL ?? `http://localhost:${port}`
  ).trim();

  const isTls = amqpUrl.toLowerCase().startsWith('amqps://');
  let tlsWarning = null;
  if (
    amqpUrl &&
    !isTls &&
    (amqpUrl.includes('cloudamqp.com') || amqpUrl.includes('.rmq.'))
  ) {
    tlsWarning =
      'A URL aponta para um broker gerenciado (CloudAMQP), mas usa amqp:// sem TLS. Altere o protocolo para amqps://.';
  }

  return Object.freeze({
    amqpUrl,
    port,
    prefetchCount,
    workerProcessingMs,
    syncProcessingMs,
    workerHealthPort,
    apiBaseUrl,
    isTls,
    tlsWarning,
    maskedAmqpUrl: maskAmqpUrl(amqpUrl)
  });
}
