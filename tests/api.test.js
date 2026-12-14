import assert from 'node:assert/strict';
import test from 'node:test';
import { createApp } from '../src/producer/app.js';

function createTestContext({ brokerConnected = true, syncDelayMs = 5 } = {}) {
  const published = [];
  let connected = brokerConnected;

  const broker = {
    getStatus() {
      return {
        connected,
        connecting: false,
        isTls: true,
        maskedUrl: 'amqps://user:***@lemur.rmq.cloudamqp.com/vhost',
        lastError: connected ? null : 'Broker offline para teste',
        lastConnectedAt: connected ? '2026-12-12T20:00:00.000Z' : null,
        reconnectAttempts: 0
      };
    },
    async checkQueues() {
      if (!connected) return null;
      return {
        mainQueue: { name: 'pedidos.processamento.queue', messageCount: published.length, consumerCount: 1 },
        dlqQueue: { name: 'pedidos.dlq', messageCount: 1, consumerCount: 0 }
      };
    },
    async peekQueue() {
      if (!connected) throw new Error('Broker desconectado');
      return {
        queue: 'pedidos.dlq',
        totalInQueue: 1,
        returnedCount: 1,
        items: [
          {
            messageId: 'PED-2026-DLQ999',
            routingKey: 'pedido.falha',
            redelivered: false,
            headers: {},
            xDeath: [{ reason: 'rejected', queue: 'pedidos.processamento.queue' }],
            payload: { pedidoId: 'PED-2026-DLQ999', simularFalha: true }
          }
        ]
      };
    }
  };

  const publisher = {
    async publishOrder(order) {
      if (!connected) {
        throw new Error('Broker desconectado');
      }
      published.push(order);
      return {
        exchange: 'pedidos.exchange',
        routingKey: 'pedido.criado',
        queue: 'pedidos.processamento.queue',
        messageId: order.pedidoId,
        confirmed: true
      };
    }
  };

  const config = {
    port: 0,
    syncProcessingMs: syncDelayMs,
    tlsWarning: null
  };

  const app = createApp({ broker, publisher, config });

  return {
    app,
    published,
    setConnected(val) {
      connected = val;
    }
  };
}

async function withServer(app, fn) {
  const server = await new Promise((resolve) => {
    const s = app.listen(0, () => resolve(s));
  });
  const address = server.address();
  const baseUrl = `http://127.0.0.1:${address.port}`;
  try {
    await fn(baseUrl);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

test('GET /api/health retorna topologia e contagens de fila', async () => {
  const { app } = createTestContext();
  await withServer(app, async (baseUrl) => {
    const res = await fetch(`${baseUrl}/api/health`);
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.ok, true);
    assert.equal(body.topology.MAIN_EXCHANGE, 'pedidos.exchange');
    assert.equal(body.queues.dlqQueue.messageCount, 1);
  });
});

test('POST /api/pedidos retorna 202 Accepted e publica pedido válido', async () => {
  const { app, published } = createTestContext();
  await withServer(app, async (baseUrl) => {
    const res = await fetch(`${baseUrl}/api/pedidos`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        cliente: { nome: 'Cassiano', email: 'cassiano@pedidos-demo.dev' },
        itens: [{ produto: 'Notebook', quantidade: 1, precoUnitario: 3500 }]
      })
    });
    assert.equal(res.status, 202);
    const body = await res.json();
    assert.equal(body.status, 'ENFILEIRADO');
    assert.equal(body.confirmed, true);
    assert.equal(published.length, 1);
  });
});

test('POST /api/pedidos retorna 400 para payload inválido e 503 quando broker está offline', async () => {
  const { app, setConnected } = createTestContext({ brokerConnected: true });
  await withServer(app, async (baseUrl) => {
    const badRes = await fetch(`${baseUrl}/api/pedidos`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ cliente: { nome: '', email: 'x' }, itens: [] })
    });
    assert.equal(badRes.status, 400);

    setConnected(false);
    const offlineRes = await fetch(`${baseUrl}/api/pedidos`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        cliente: { nome: 'Luidy', email: 'luidy@pedidos-demo.dev' },
        itens: [{ produto: 'Mouse', quantidade: 1, precoUnitario: 99 }]
      })
    });
    assert.equal(offlineRes.status, 503);
  });
});

test('POST /api/pedidos/sincrono, POST /api/pedidos/lote e GET /api/dlq/peek respondem conforme contrato', async () => {
  const { app, published } = createTestContext({ syncDelayMs: 10 });
  await withServer(app, async (baseUrl) => {
    const syncRes = await fetch(`${baseUrl}/api/pedidos/sincrono`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        cliente: { nome: 'Cassiano Menezes', email: 'cassiano@pedidos-demo.dev' },
        itens: [{ produto: 'Cadeira', quantidade: 1, precoUnitario: 899 }]
      })
    });
    assert.equal(syncRes.status, 201);
    const syncBody = await syncRes.json();
    assert.equal(syncBody.status, 'PROCESSADO_SINCRONO');

    const burstRes = await fetch(`${baseUrl}/api/pedidos/lote`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ quantidade: 10, incluirFalhas: 2 })
    });
    assert.equal(burstRes.status, 202);
    const burstBody = await burstRes.json();
    assert.equal(burstBody.totalEnviados, 10);
    assert.equal(burstBody.totalFalhasSimuladas, 2);
    assert.equal(published.length, 10);

    const dlqRes = await fetch(`${baseUrl}/api/dlq/peek?limit=5`);
    assert.equal(dlqRes.status, 200);
    const dlqBody = await dlqRes.json();
    assert.equal(dlqBody.queue, 'pedidos.dlq');
    assert.equal(dlqBody.items.length, 1);
  });
});
