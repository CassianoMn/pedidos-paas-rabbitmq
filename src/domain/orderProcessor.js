export class OrderProcessingError extends Error {
  constructor(message, code = 'ORDER_PROCESSING_ERROR') {
    super(message);
    this.name = 'OrderProcessingError';
    this.code = code;
  }
}

function defaultSleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function processOrderHeavyWork(
  order,
  { delayMs = 2000, sleepFn = defaultSleep } = {}
) {
  const startedAt = Date.now();

  if (!order || typeof order !== 'object' || !order.pedidoId) {
    throw new OrderProcessingError(
      'Payload de pedido inválido ou sem identificador pedidoId.',
      'INVALID_PAYLOAD'
    );
  }

  if (delayMs > 0) {
    await sleepFn(delayMs);
  }

  if (order.simularFalha === true) {
    throw new OrderProcessingError(
      order.motivoFalha ||
        'Falha controlada solicitada para demonstração de roteamento para Dead Letter Queue (DLQ).',
      'CONTROLLED_FAILURE'
    );
  }

  const email = String(order.cliente?.email ?? '').trim();
  if (!email || !email.includes('@') || email.toLowerCase().endsWith('@erro.local')) {
    throw new OrderProcessingError(
      `Falha ao enviar notificação: endereço de e-mail inválido ou rejeitado (${email || 'vazio'}).`,
      'INVALID_EMAIL'
    );
  }

  if (typeof order.valorTotal !== 'number' || Number.isNaN(order.valorTotal) || order.valorTotal <= 0) {
    throw new OrderProcessingError(
      `Não é possível emitir comprovante para valor total zerado ou negativo (R$ ${order.valorTotal}).`,
      'INVALID_AMOUNT'
    );
  }

  const comprovanteCodigo = `CMP-${String(order.pedidoId).replace(/^PED-/, '')}`;

  return {
    pedidoId: order.pedidoId,
    comprovanteCodigo,
    notificacaoEnviadaPara: email,
    valorTotal: order.valorTotal,
    processadoEm: new Date().toISOString(),
    duracaoMs: Date.now() - startedAt
  };
}
