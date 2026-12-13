import http from 'node:http';
import { loadConfig } from '../config/env.js';
import { RabbitMQManager } from '../config/rabbitmq.js';
import { TOPOLOGY } from '../config/topology.js';
import { createMessageHandler } from './messageHandler.js';

const config = loadConfig();

const state = {
  paused: false,
  consumerTag: null,
  processedAck: 0,
  routedToDlq: 0,
  lastActivityAt: null
};

const handleMessage = createMessageHandler({
  delayMs: config.workerProcessingMs,
  logger: console
});

async function startConsuming(channel) {
  if (state.paused) {
    console.log('[Worker] Consumo em pausa controlada. Aguardando comando /control/resume.');
    return;
  }

  await channel.prefetch(config.prefetchCount);

  if (state.consumerTag) {
    return;
  }

  const { consumerTag } = await channel.consume(
    TOPOLOGY.MAIN_QUEUE,
    async (msg) => {
      if (!msg) {
        state.consumerTag = null;
        return;
      }

      const outcome = await handleMessage(channel, msg);
      state.lastActivityAt = new Date().toISOString();
      if (outcome.status === 'ACK') {
        state.processedAck += 1;
      } else if (outcome.status === 'NACK_DLQ') {
        state.routedToDlq += 1;
      }
    },
    { noAck: false }
  );

  state.consumerTag = consumerTag;
  console.log(
    `[Worker] Consumindo fila "${TOPOLOGY.MAIN_QUEUE}" | prefetch=${config.prefetchCount} | noAck=false | consumerTag=${consumerTag}`
  );
}

async function pauseConsuming(broker) {
  state.paused = true;
  if (broker.channel && state.consumerTag) {
    try {
      await broker.channel.cancel(state.consumerTag);
      console.log(`[Worker] Consumer pausado (consumerTag=${state.consumerTag}).`);
    } catch (err) {
      console.warn(`[Worker] Aviso ao pausar consumer: ${err.message}`);
    }
    state.consumerTag = null;
  }
}

async function resumeConsuming(broker) {
  state.paused = false;
  if (broker.connected && broker.channel) {
    await startConsuming(broker.channel);
  }
}

const broker = new RabbitMQManager({
  amqpUrl: config.amqpUrl,
  logger: console,
  onChannelReady: async (channel) => {
    state.consumerTag = null;
    await startConsuming(channel);
  }
});

if (config.tlsWarning) {
  console.warn(`[Worker][AVISO TLS] ${config.tlsWarning}`);
}

let healthServer = null;

if (config.workerHealthPort) {
  healthServer = http.createServer(async (req, res) => {
    res.setHeader('Content-Type', 'application/json; charset=utf-8');

    if (req.method === 'GET' && req.url === '/health') {
      const queues = await broker.checkQueues();
      res.statusCode = 200;
      res.end(
        JSON.stringify({
          ok: true,
          service: 'pedidos-consumer-worker',
          prefetchCount: config.prefetchCount,
          workerProcessingMs: config.workerProcessingMs,
          paused: state.paused,
          consumerTag: state.consumerTag,
          metrics: {
            processedAck: state.processedAck,
            routedToDlq: state.routedToDlq,
            lastActivityAt: state.lastActivityAt
          },
          broker: broker.getStatus(),
          queues
        })
      );
      return;
    }

    if (req.method === 'POST' && req.url === '/control/pause') {
      await pauseConsuming(broker);
      res.statusCode = 200;
      res.end(JSON.stringify({ ok: true, paused: true, mensagem: 'Worker pausado com sucesso.' }));
      return;
    }

    if (req.method === 'POST' && req.url === '/control/resume') {
      await resumeConsuming(broker);
      res.statusCode = 200;
      res.end(JSON.stringify({ ok: true, paused: false, mensagem: 'Worker retomado com sucesso.' }));
      return;
    }

    res.statusCode = 404;
    res.end(JSON.stringify({ erro: 'Rota não encontrada no Worker.' }));
  });

  healthServer.listen(config.workerHealthPort, () => {
    console.log(
      `[Worker] Endpoint de saúde/controle ativo em http://localhost:${config.workerHealthPort}/health`
    );
  });
}

console.log(
  `[Worker] Iniciando Consumer | Destino=${config.maskedAmqpUrl} | Prefetch=${config.prefetchCount} | Delay=${config.workerProcessingMs}ms`
);
void broker.connect();

async function shutdown(signal) {
  console.log(`\n[Worker] Sinal ${signal} recebido. Encerrando consumer e conexão RabbitMQ...`);
  if (broker.channel && state.consumerTag) {
    try {
      await broker.channel.cancel(state.consumerTag);
    } catch {
      // Ignora erro caso o canal já esteja fechado.
    }
  }
  if (healthServer) {
    await new Promise((resolve) => healthServer.close(() => resolve()));
  }
  await broker.close();
  console.log('[Worker] Encerrado com segurança.');
  process.exit(0);
}

process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));
