import { TOPOLOGY } from '../config/topology.js';

/**
 * Publicador de pedidos responsável por enviar mensagens persistentes
 * para a Exchange principal com confirmação do broker (Publisher Confirms).
 */
export class OrderPublisher {
  /**
   * @param {import('../config/rabbitmq.js').RabbitMQManager} broker
   */
  constructor(broker) {
    this.broker = broker;
  }

  /**
   * Publica um pedido serializado em JSON na Exchange configurada.
   * @param {object} order
   * @param {object} [metadata]
   * @param {Record<string, unknown>} [metadata.headers]
   */
  async publishOrder(order, metadata = {}) {
    const channel = this.broker.ensureChannel();
    const payloadBuffer = Buffer.from(JSON.stringify(order), 'utf8');

    const publishOptions = {
      persistent: true,
      deliveryMode: 2,
      contentType: 'application/json',
      contentEncoding: 'utf-8',
      messageId: order.pedidoId,
      timestamp: Math.floor(Date.now() / 1000),
      headers: {
        'x-source': 'pedidos-producer-api',
        ...(metadata.headers || {})
      }
    };

    const written = channel.publish(
      TOPOLOGY.MAIN_EXCHANGE,
      TOPOLOGY.MAIN_ROUTING_KEY,
      payloadBuffer,
      publishOptions
    );

    if (!written) {
      await new Promise((resolve) => channel.once('drain', resolve));
    }

    if (typeof channel.waitForConfirms === 'function') {
      await channel.waitForConfirms();
    }

    return {
      exchange: TOPOLOGY.MAIN_EXCHANGE,
      routingKey: TOPOLOGY.MAIN_ROUTING_KEY,
      queue: TOPOLOGY.MAIN_QUEUE,
      messageId: order.pedidoId,
      confirmed: true
    };
  }
}
