import assert from 'node:assert/strict';
import test from 'node:test';
import { TOPOLOGY } from '../src/config/topology.js';
import { OrderPublisher } from '../src/producer/publisher.js';

test('OrderPublisher serializa JSON, publica como mensagem persistente e aguarda waitForConfirms', async () => {
  const publishedCalls = [];
  let confirmedCount = 0;

  const mockChannel = {
    publish(exchange, routingKey, buffer, options) {
      publishedCalls.push({ exchange, routingKey, buffer, options });
      return true;
    },
    async waitForConfirms() {
      confirmedCount += 1;
    }
  };

  const mockBroker = {
    ensureChannel() {
      return mockChannel;
    }
  };

  const publisher = new OrderPublisher(mockBroker);
  const order = {
    pedidoId: 'PED-2026-ABC123',
    cliente: { nome: 'Luidy', email: 'luidy@pedidos-demo.dev' },
    valorTotal: 150
  };

  const res = await publisher.publishOrder(order);

  assert.equal(res.confirmed, true);
  assert.equal(res.exchange, TOPOLOGY.MAIN_EXCHANGE);
  assert.equal(res.routingKey, TOPOLOGY.MAIN_ROUTING_KEY);
  assert.equal(confirmedCount, 1);
  assert.equal(publishedCalls.length, 1);

  const call = publishedCalls[0];
  assert.equal(call.exchange, 'pedidos.exchange');
  assert.equal(call.routingKey, 'pedido.criado');
  assert.equal(call.options.persistent, true);
  assert.equal(call.options.deliveryMode, 2);
  assert.equal(call.options.contentType, 'application/json');
  assert.equal(call.options.messageId, 'PED-2026-ABC123');
  assert.deepEqual(JSON.parse(call.buffer.toString('utf8')), order);
});
