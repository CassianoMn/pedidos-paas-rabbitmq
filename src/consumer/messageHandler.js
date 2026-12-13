import { TOPOLOGY } from '../config/topology.js';
import { processOrderHeavyWork } from '../domain/orderProcessor.js';

/**
 * Cria o handler de mensagens do Consumer/Worker com ACK manual e roteamento de falhas para a DLQ.
 *
 * @param {object} [options]
 * @param {typeof processOrderHeavyWork} [options.processOrderFn]
 * @param {number} [options.delayMs]
 * @param {Console} [options.logger]
 */
export function createMessageHandler({
  processOrderFn = processOrderHeavyWork,
  delayMs = 2000,
  logger = console
} = {}) {
  return async function handleMessage(channel, msg) {
    if (!msg) return { status: 'CANCELLED' };

    const deliveryTag = msg.fields?.deliveryTag ?? '?';
    const redelivered = Boolean(msg.fields?.redelivered);
    const rawContent = msg.content.toString('utf8');

    let order;
    try {
      order = JSON.parse(rawContent);
    } catch (parseErr) {
      logger.error(
        `[Worker][NACK -> DLQ] deliveryTag=${deliveryTag} JSON inválido: ${parseErr.message}. Enviando para ${TOPOLOGY.DLQ_QUEUE} (requeue=false).`
      );
      channel.nack(msg, false, false);
      return { status: 'NACK_DLQ', reason: 'INVALID_JSON' };
    }

    const pedidoId = order?.pedidoId || 'SEM_ID';
    logger.info(
      `[Worker] Recebido pedido=${pedidoId} (deliveryTag=${deliveryTag}, redelivered=${redelivered}). Iniciando processamento pesado (${delayMs}ms)...`
    );

    try {
      const result = await processOrderFn(order, { delayMs });
      channel.ack(msg);
      logger.info(
        `[Worker][ACK] pedido=${result.pedidoId} concluído em ${result.duracaoMs}ms | comprovante=${result.comprovanteCodigo} | email=${result.notificacaoEnviadaPara}`
      );
      return { status: 'ACK', result };
    } catch (err) {
      logger.error(
        `[Worker][NACK -> DLQ] pedido=${pedidoId} falhou (${err.code || 'ERROR'}): ${err.message} | Enviando para ${TOPOLOGY.DLQ_QUEUE} (requeue=false)`
      );
      channel.nack(msg, false, false);
      return { status: 'NACK_DLQ', pedidoId, reason: err.message };
    }
  };
}
