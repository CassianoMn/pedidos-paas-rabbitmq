import { EventEmitter } from 'node:events';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import cors from 'cors';
import express from 'express';
import { TOPOLOGY } from '../config/topology.js';
import { processOrderHeavyWork } from '../domain/orderProcessor.js';
import { validateAndBuildOrder } from '../domain/orderSchema.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

/**
 * Cria a instância configurada do Express com todas as rotas da API Producer e Painel Web.
 * Recebe dependências por injeção para permitir testes unitários e de integração sem broker real.
 *
 * @param {object} deps
 * @param {object} deps.broker
 * @param {object} deps.publisher
 * @param {object} deps.config
 * @param {EventEmitter} [deps.eventBus]
 * @param {typeof processOrderHeavyWork} [deps.processOrderFn]
 */
export function createApp({
  broker,
  publisher,
  config,
  eventBus = new EventEmitter(),
  processOrderFn = processOrderHeavyWork
}) {
  const app = express();
  const history = [];
  const MAX_HISTORY = 100;

  app.use(cors());
  app.use(express.json({ limit: '256kb' }));

  function recordEvent(entry) {
    const item = {
      id: `${Date.now()}-${Math.random().toString(16).slice(2, 8)}`,
      timestamp: new Date().toISOString(),
      ...entry
    };
    history.unshift(item);
    if (history.length > MAX_HISTORY) {
      history.length = MAX_HISTORY;
    }
    eventBus.emit('activity', item);
    return item;
  }

  app.get('/api/health', async (_req, res) => {
    const queues = await broker.checkQueues();
    res.json({
      ok: true,
      service: 'pedidos-producer-api',
      broker: broker.getStatus(),
      tlsWarning: config.tlsWarning || null,
      topology: TOPOLOGY,
      queues,
      syncProcessingMs: config.syncProcessingMs,
      serverTime: new Date().toISOString()
    });
  });

  app.post('/api/pedidos', async (req, res) => {
    const startedAt = performance.now();
    const validation = validateAndBuildOrder(req.body);

    if (!validation.ok) {
      return res.status(400).json({
        erro: 'Dados do pedido inválidos.',
        detalhes: validation.errors
      });
    }

    const { order } = validation;

    try {
      const pubResult = await publisher.publishOrder(order);
      const tempoRespostaMs = Number((performance.now() - startedAt).toFixed(2));

      recordEvent({
        tipo: 'ASSINCRONO_202',
        status: order.simularFalha ? 'ENFILEIRADO_FALHA_SIMULADA' : 'ENFILEIRADO',
        pedidoId: order.pedidoId,
        tempoRespostaMs,
        detalhes: {
          cliente: order.cliente.nome,
          email: order.cliente.email,
          valorTotal: order.valorTotal,
          simularFalha: order.simularFalha,
          exchange: pubResult.exchange,
          routingKey: pubResult.routingKey
        }
      });

      return res.status(202).json({
        status: 'ENFILEIRADO',
        mensagem:
          'Pedido aceito e publicado na fila para geração de comprovante e notificação assíncrona.',
        pedidoId: order.pedidoId,
        exchange: pubResult.exchange,
        routingKey: pubResult.routingKey,
        queue: pubResult.queue,
        confirmed: pubResult.confirmed,
        tempoRespostaMs,
        pedido: order
      });
    } catch (err) {
      const tempoRespostaMs = Number((performance.now() - startedAt).toFixed(2));
      recordEvent({
        tipo: 'ERRO_PUBLICACAO',
        status: 'BROKER_INDISPONIVEL',
        pedidoId: order.pedidoId,
        tempoRespostaMs,
        detalhes: { erro: err.message }
      });

      return res.status(503).json({
        erro: 'Não foi possível publicar o pedido no RabbitMQ.',
        detalhe: err.message,
        dica: 'Verifique a variável AMQP_URL e a conexão com o CloudAMQP ou Docker local.'
      });
    }
  });

  app.post('/api/pedidos/sincrono', async (req, res) => {
    const startedAt = performance.now();
    const validation = validateAndBuildOrder(req.body);

    if (!validation.ok) {
      return res.status(400).json({
        erro: 'Dados do pedido inválidos.',
        detalhes: validation.errors
      });
    }

    const { order } = validation;

    try {
      const resultado = await processOrderFn(order, {
        delayMs: config.syncProcessingMs
      });
      const tempoRespostaMs = Number((performance.now() - startedAt).toFixed(2));

      recordEvent({
        tipo: 'SINCRONO_201',
        status: 'PROCESSADO_SINCRONO',
        pedidoId: order.pedidoId,
        tempoRespostaMs,
        detalhes: {
          cliente: order.cliente.nome,
          valorTotal: order.valorTotal,
          comprovanteCodigo: resultado.comprovanteCodigo
        }
      });

      return res.status(201).json({
        status: 'PROCESSADO_SINCRONO',
        mensagem:
          'Pedido processado de forma síncrona (API aguardou comprovante e notificação antes de responder).',
        pedidoId: order.pedidoId,
        tempoRespostaMs,
        resultado
      });
    } catch (err) {
      const tempoRespostaMs = Number((performance.now() - startedAt).toFixed(2));
      recordEvent({
        tipo: 'FALHA_SINCRONA',
        status: 'ERRO_PROCESSAMENTO',
        pedidoId: order.pedidoId,
        tempoRespostaMs,
        detalhes: { erro: err.message }
      });

      return res.status(422).json({
        status: 'FALHA_SINCRONA',
        erro: err.message,
        pedidoId: order.pedidoId,
        tempoRespostaMs
      });
    }
  });

  app.post('/api/pedidos/lote', async (req, res) => {
    const startedAt = performance.now();
    const quantidade = Number.parseInt(String(req.body?.quantidade ?? 25), 10);
    const incluirFalhas = Number.parseInt(String(req.body?.incluirFalhas ?? 0), 10);

    if (!Number.isFinite(quantidade) || quantidade < 1 || quantidade > 100) {
      return res.status(400).json({
        erro: 'O campo quantidade deve ser um número inteiro entre 1 e 100.'
      });
    }

    if (!Number.isFinite(incluirFalhas) || incluirFalhas < 0 || incluirFalhas > quantidade) {
      return res.status(400).json({
        erro: 'O campo incluirFalhas deve estar entre 0 e a quantidade total do lote.'
      });
    }

    const baseProduto = String(
      req.body?.produto ?? 'Kit Demonstração PaaS RabbitMQ'
    ).trim();
    const baseValor = Number(req.body?.valorTotal ?? 149.9);
    const pedidosIds = [];

    try {
      for (let i = 0; i < quantidade; i += 1) {
        const shouldFail = i >= quantidade - incluirFalhas;
        const validation = validateAndBuildOrder({
          cliente: {
            nome: `Cliente Lote #${i + 1}`,
            email: shouldFail
              ? `lote-${i + 1}@erro.local`
              : `lote-${i + 1}@pedidos-demo.dev`
          },
          itens: [
            {
              produto: `${baseProduto} (#${i + 1})`,
              quantidade: 1,
              precoUnitario: Number.isFinite(baseValor) && baseValor > 0 ? baseValor : 149.9
            }
          ],
          simularFalha: shouldFail,
          motivoFalha: shouldFail ? `Falha programada no item #${i + 1} da rajada.` : null
        });

        if (!validation.ok) {
          return res.status(400).json({
            erro: 'Falha ao montar pedido do lote.',
            detalhes: validation.errors
          });
        }

        await publisher.publishOrder(validation.order, {
          headers: {
            'x-batch-index': i + 1,
            'x-batch-total': quantidade
          }
        });
        pedidosIds.push(validation.order.pedidoId);
      }

      const tempoTotalMs = Number((performance.now() - startedAt).toFixed(2));
      const mediaPorMensagemMs = Number((tempoTotalMs / quantidade).toFixed(2));

      recordEvent({
        tipo: 'RAJADA_202',
        status: 'LOTE_ENFILEIRADO',
        pedidoId: `${pedidosIds[0]} .. ${pedidosIds[pedidosIds.length - 1]}`,
        tempoRespostaMs: tempoTotalMs,
        detalhes: {
          totalEnviados: quantidade,
          totalFalhasSimuladas: incluirFalhas,
          mediaPorMensagemMs
        }
      });

      return res.status(202).json({
        status: 'LOTE_ENFILEIRADO',
        mensagem: `${quantidade} pedidos enfileirados com sucesso para processamento controlado pelo Prefetch.`,
        totalEnviados: quantidade,
        totalFalhasSimuladas: incluirFalhas,
        tempoTotalMs,
        mediaPorMensagemMs,
        pedidosIds
      });
    } catch (err) {
      return res.status(503).json({
        erro: 'Falha ao publicar rajada de pedidos no RabbitMQ.',
        detalhe: err.message
      });
    }
  });

  app.get('/api/pedidos/historico', (_req, res) => {
    res.json({
      total: history.length,
      items: history
    });
  });

  app.get('/api/dlq/peek', async (req, res) => {
    const limit = Number.parseInt(String(req.query.limit ?? 10), 10);
    const safeLimit = Number.isFinite(limit) && limit > 0 ? Math.min(limit, 25) : 10;

    try {
      const result = await broker.peekQueue(TOPOLOGY.DLQ_QUEUE, safeLimit);
      return res.json(result);
    } catch (err) {
      return res.status(503).json({
        erro: 'Não foi possível inspecionar a Dead Letter Queue (pedidos.dlq).',
        detalhe: err.message
      });
    }
  });

  app.get('/api/events', (req, res) => {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    const sendSse = (eventName, data) => {
      res.write(`event: ${eventName}\ndata: ${JSON.stringify(data)}\n\n`);
    };

    sendSse('connected', {
      status: 'ok',
      historicoInicial: history.slice(0, 15)
    });

    const onActivity = (item) => sendSse('activity', item);
    eventBus.on('activity', onActivity);

    const keepAliveTimer = setInterval(() => {
      res.write(': keepalive\n\n');
    }, 25000);
    if (typeof keepAliveTimer.unref === 'function') {
      keepAliveTimer.unref();
    }

    req.on('close', () => {
      clearInterval(keepAliveTimer);
      eventBus.off('activity', onActivity);
    });
  });

  app.use('/api', (_req, res) => {
    res.status(404).json({
      erro: 'Rota da API não encontrada.'
    });
  });

  const publicDir = path.resolve(__dirname, '../public');
  app.use(express.static(publicDir));

  app.get('*', (_req, res) => {
    res.sendFile(path.join(publicDir, 'index.html'));
  });

  return app;
}
