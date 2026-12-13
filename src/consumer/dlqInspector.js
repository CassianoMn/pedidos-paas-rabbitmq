import { loadConfig } from '../config/env.js';
import { RabbitMQManager } from '../config/rabbitmq.js';
import { TOPOLOGY } from '../config/topology.js';

const shouldReprocess = process.argv.includes('--reprocess');
const config = loadConfig();

async function run() {
  if (!config.amqpUrl) {
    console.error('[DLQ Inspector] Defina AMQP_URL no arquivo .env antes de executar.');
    process.exit(1);
  }

  const broker = new RabbitMQManager({
    amqpUrl: config.amqpUrl,
    logger: console
  });

  const connected = await broker.connect();
  if (!connected) {
    console.error(`[DLQ Inspector] Falha ao conectar ao RabbitMQ: ${broker.lastError}`);
    process.exit(1);
  }

  try {
    if (!shouldReprocess) {
      const snapshot = await broker.peekQueue(TOPOLOGY.DLQ_QUEUE, 25);
      console.log(`\n=== Inspeção da Dead Letter Queue (${snapshot.queue}) ===`);
      console.log(`Total de mensagens na DLQ: ${snapshot.totalInQueue}`);

      if (snapshot.items.length === 0) {
        console.log('Nenhuma mensagem estacionada na DLQ no momento.');
      } else {
        for (const [idx, item] of snapshot.items.entries()) {
          const xDeath = item.xDeath?.[0] || {};
          console.log(`\n#${idx + 1} | messageId=${item.messageId || 'N/A'}`);
          console.log(`  Motivo x-death: ${xDeath.reason || 'rejected'} | Fila original: ${xDeath.queue || 'N/A'}`);
          console.log(`  Payload:`, JSON.stringify(item.payload));
        }
      }
      return;
    }

    const channel = broker.ensureChannel();
    let reprocessedCount = 0;

    console.log(`\n=== Reprocessamento da DLQ (${TOPOLOGY.DLQ_QUEUE} -> ${TOPOLOGY.MAIN_EXCHANGE}) ===`);

    while (true) {
      const msg = await channel.get(TOPOLOGY.DLQ_QUEUE, { noAck: false });
      if (!msg) break;

      const raw = msg.content.toString('utf8');
      let parsed;
      try {
        parsed = JSON.parse(raw);
      } catch {
        console.warn('[DLQ Inspector] Mensagem com JSON inválido ignorada e devolvida à DLQ.');
        channel.nack(msg, false, true);
        break;
      }

      const fixedOrder = {
        ...parsed,
        simularFalha: false,
        motivoFalha: null,
        valorTotal:
          typeof parsed.valorTotal === 'number' && parsed.valorTotal > 0 ? parsed.valorTotal : 99.9,
        cliente: {
          nome: parsed.cliente?.nome || 'Cliente Reprocessado',
          email:
            parsed.cliente?.email && !String(parsed.cliente.email).endsWith('@erro.local')
              ? parsed.cliente.email
              : 'reprocessado@pedidos-demo.dev'
        },
        reprocessadoEm: new Date().toISOString()
      };

      channel.publish(
        TOPOLOGY.MAIN_EXCHANGE,
        TOPOLOGY.MAIN_ROUTING_KEY,
        Buffer.from(JSON.stringify(fixedOrder), 'utf8'),
        {
          persistent: true,
          deliveryMode: 2,
          contentType: 'application/json',
          messageId: fixedOrder.pedidoId,
          headers: {
            'x-reprocessed-from-dlq': true
          }
        }
      );

      await channel.waitForConfirms();
      channel.ack(msg);
      reprocessedCount += 1;
      console.log(`  [Reenviado] pedido=${fixedOrder.pedidoId}`);
    }

    console.log(`Total de mensagens reprocessadas da DLQ: ${reprocessedCount}`);
  } finally {
    await broker.close();
  }
}

void run();
