export const TOPOLOGY = Object.freeze({
  MAIN_EXCHANGE: 'pedidos.exchange',
  MAIN_EXCHANGE_TYPE: 'direct',
  MAIN_ROUTING_KEY: 'pedido.criado',
  MAIN_QUEUE: 'pedidos.processamento.queue',
  DLX_EXCHANGE: 'pedidos.dlx',
  DLX_EXCHANGE_TYPE: 'direct',
  DLX_ROUTING_KEY: 'pedido.falha',
  DLQ_QUEUE: 'pedidos.dlq'
});

export async function assertTopology(channel) {
  await channel.assertExchange(TOPOLOGY.DLX_EXCHANGE, TOPOLOGY.DLX_EXCHANGE_TYPE, {
    durable: true
  });

  await channel.assertQueue(TOPOLOGY.DLQ_QUEUE, {
    durable: true
  });

  await channel.bindQueue(
    TOPOLOGY.DLQ_QUEUE,
    TOPOLOGY.DLX_EXCHANGE,
    TOPOLOGY.DLX_ROUTING_KEY
  );

  await channel.assertExchange(TOPOLOGY.MAIN_EXCHANGE, TOPOLOGY.MAIN_EXCHANGE_TYPE, {
    durable: true
  });

  await channel.assertQueue(TOPOLOGY.MAIN_QUEUE, {
    durable: true,
    arguments: {
      'x-dead-letter-exchange': TOPOLOGY.DLX_EXCHANGE,
      'x-dead-letter-routing-key': TOPOLOGY.DLX_ROUTING_KEY
    }
  });

  await channel.bindQueue(
    TOPOLOGY.MAIN_QUEUE,
    TOPOLOGY.MAIN_EXCHANGE,
    TOPOLOGY.MAIN_ROUTING_KEY
  );

  return TOPOLOGY;
}
