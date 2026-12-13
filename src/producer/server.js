import { EventEmitter } from 'node:events';
import { loadConfig } from '../config/env.js';
import { RabbitMQManager } from '../config/rabbitmq.js';
import { createApp } from './app.js';
import { OrderPublisher } from './publisher.js';

const config = loadConfig();
const eventBus = new EventEmitter();
const broker = new RabbitMQManager({
  amqpUrl: config.amqpUrl,
  logger: console
});

if (config.tlsWarning) {
  console.warn(`[Producer][AVISO TLS] ${config.tlsWarning}`);
}

const publisher = new OrderPublisher(broker);
const app = createApp({ broker, publisher, config, eventBus });

const server = app.listen(config.port, () => {
  console.log(`[Producer] API + Painel Web disponíveis em http://localhost:${config.port}`);
  console.log(`[Producer] Destino RabbitMQ: ${config.maskedAmqpUrl} (TLS: ${config.isTls ? 'sim' : 'não'})`);
  void broker.connect();
});

async function shutdown(signal) {
  console.log(`\n[Producer] Sinal ${signal} recebido. Encerrando servidor e conexão RabbitMQ...`);
  server.close(async () => {
    await broker.close();
    console.log('[Producer] Encerramento concluído com segurança.');
    process.exit(0);
  });

  setTimeout(async () => {
    await broker.close();
    process.exit(0);
  }, 5000).unref();
}

process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));
