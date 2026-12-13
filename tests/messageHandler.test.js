import assert from 'node:assert/strict';
import test from 'node:test';
import { createMessageHandler } from '../src/consumer/messageHandler.js';

function createSilentLogger() {
  return {
    info() {},
    warn() {},
    error() {}
  };
}

function createFakeMessage(payloadObj) {
  const raw = typeof payloadObj === 'string' ? payloadObj : JSON.stringify(payloadObj);
  return {
    fields: { deliveryTag: 7, redelivered: false },
    content: Buffer.from(raw, 'utf8')
  };
}

test('messageHandler executa ACK em pedido válido', async () => {
  const acked = [];
  const nacked = [];
  const channel = {
    ack(msg) {
      acked.push(msg);
    },
    nack(msg, allUpTo, requeue) {
      nacked.push({ msg, allUpTo, requeue });
    }
  };

  const handler = createMessageHandler({ delayMs: 0, logger: createSilentLogger() });
  const msg = createFakeMessage({
    pedidoId: 'PED-2026-OK0001',
    cliente: { nome: 'Luiz Augusto', email: 'luiz@pedidos-demo.dev' },
    valorTotal: 199.9,
    simularFalha: false
  });

  const outcome = await handler(channel, msg);
  assert.equal(outcome.status, 'ACK');
  assert.equal(acked.length, 1);
  assert.equal(nacked.length, 0);
});

test('messageHandler envia para DLQ com nack(msg, false, false) quando simularFalha=true', async () => {
  const acked = [];
  const nacked = [];
  const channel = {
    ack(msg) {
      acked.push(msg);
    },
    nack(msg, allUpTo, requeue) {
      nacked.push({ msg, allUpTo, requeue });
    }
  };

  const handler = createMessageHandler({ delayMs: 0, logger: createSilentLogger() });
  const msg = createFakeMessage({
    pedidoId: 'PED-2026-FAIL01',
    cliente: { nome: 'Teste DLQ', email: 'teste@pedidos-demo.dev' },
    valorTotal: 50,
    simularFalha: true,
    motivoFalha: 'Falha simulada'
  });

  const outcome = await handler(channel, msg);
  assert.equal(outcome.status, 'NACK_DLQ');
  assert.equal(acked.length, 0);
  assert.equal(nacked.length, 1);
  assert.equal(nacked[0].allUpTo, false);
  assert.equal(nacked[0].requeue, false);
});

test('messageHandler envia para DLQ sem loop infinito quando e-mail é @erro.local ou JSON é corrompido', async () => {
  const nacked = [];
  const channel = {
    ack() {
      assert.fail('Não deveria chamar ack em mensagens inválidas');
    },
    nack(msg, allUpTo, requeue) {
      nacked.push({ msg, allUpTo, requeue });
    }
  };

  const handler = createMessageHandler({ delayMs: 0, logger: createSilentLogger() });

  const badEmailMsg = createFakeMessage({
    pedidoId: 'PED-2026-EMAIL1',
    cliente: { nome: 'Erro Email', email: 'cliente@erro.local' },
    valorTotal: 80
  });
  const badEmailRes = await handler(channel, badEmailMsg);
  assert.equal(badEmailRes.status, 'NACK_DLQ');

  const brokenJsonMsg = createFakeMessage('{payload_corrompido');
  const brokenJsonRes = await handler(channel, brokenJsonMsg);
  assert.equal(brokenJsonRes.status, 'NACK_DLQ');
  assert.equal(brokenJsonRes.reason, 'INVALID_JSON');

  assert.equal(nacked.length, 2);
  assert.equal(nacked[0].requeue, false);
  assert.equal(nacked[1].requeue, false);
});
