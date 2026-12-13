import assert from 'node:assert/strict';
import test from 'node:test';
import { TOPOLOGY, assertTopology } from '../src/config/topology.js';

test('assertTopology declara exchanges, filas duráveis, argumentos DLX e bindings corretos', async () => {
  const calls = {
    exchanges: [],
    queues: [],
    bindings: []
  };

  const mockChannel = {
    async assertExchange(name, type, options) {
      calls.exchanges.push({ name, type, options });
    },
    async assertQueue(name, options) {
      calls.queues.push({ name, options });
    },
    async bindQueue(queue, exchange, routingKey) {
      calls.bindings.push({ queue, exchange, routingKey });
    }
  };

  const result = await assertTopology(mockChannel);
  assert.deepEqual(result, TOPOLOGY);

  assert.deepEqual(calls.exchanges, [
    { name: 'pedidos.dlx', type: 'direct', options: { durable: true } },
    { name: 'pedidos.exchange', type: 'direct', options: { durable: true } }
  ]);

  assert.deepEqual(calls.queues, [
    { name: 'pedidos.dlq', options: { durable: true } },
    {
      name: 'pedidos.processamento.queue',
      options: {
        durable: true,
        arguments: {
          'x-dead-letter-exchange': 'pedidos.dlx',
          'x-dead-letter-routing-key': 'pedido.falha'
        }
      }
    }
  ]);

  assert.deepEqual(calls.bindings, [
    { queue: 'pedidos.dlq', exchange: 'pedidos.dlx', routingKey: 'pedido.falha' },
    { queue: 'pedidos.processamento.queue', exchange: 'pedidos.exchange', routingKey: 'pedido.criado' }
  ]);
});
