const elements = {
  brokerInline: document.getElementById('broker-status-inline'),
  tlsBanner: document.getElementById('tls-warning-banner'),
  metricBroker: document.getElementById('metric-broker'),
  metricBrokerSub: document.getElementById('metric-broker-sub'),
  metricMainQueue: document.getElementById('metric-main-queue'),
  metricLatency: document.getElementById('metric-latency'),
  metricLatencySub: document.getElementById('metric-latency-sub'),
  metricDlq: document.getElementById('metric-dlq'),
  flowCaption: document.getElementById('flow-caption'),
  lastHttpStatus: document.getElementById('last-http-status'),
  lastResponseJson: document.getElementById('last-response-json'),
  activityFeed: document.getElementById('activity-feed'),
  sseState: document.getElementById('sse-state'),
  dlqList: document.getElementById('dlq-list'),
  compareSyncMs: document.getElementById('compare-sync-ms'),
  compareAsyncMs: document.getElementById('compare-async-ms'),
  barSync: document.getElementById('bar-sync'),
  barAsync: document.getElementById('bar-async'),
  compareSummary: document.getElementById('compare-summary')
};

const latencyState = {
  lastAsyncMs: null,
  lastSyncMs: null
};

function updateLatencyCard() {
  if (latencyState.lastAsyncMs !== null && latencyState.lastSyncMs !== null) {
    elements.metricLatency.textContent = `${latencyState.lastAsyncMs} ms vs. ${latencyState.lastSyncMs} ms`;
    const ratio = latencyState.lastAsyncMs > 0
      ? (latencyState.lastSyncMs / latencyState.lastAsyncMs).toFixed(1)
      : '100+';
    elements.metricLatencySub.textContent = `Assíncrono ${ratio}x mais rápido na resposta HTTP`;
  } else if (latencyState.lastAsyncMs !== null) {
    elements.metricLatency.textContent = `${latencyState.lastAsyncMs} ms (202)`;
    elements.metricLatencySub.textContent = 'Execute o comparativo para medir o fluxo síncrono';
  } else if (latencyState.lastSyncMs !== null) {
    elements.metricLatency.textContent = `${latencyState.lastSyncMs} ms (201)`;
    elements.metricLatencySub.textContent = 'Envie um pedido 202 para comparar';
  }
}

function clearFlowHighlights() {
  document.querySelectorAll('.flow-node').forEach((el) => {
    el.classList.remove('active-orange', 'active-green', 'active-red');
  });
  document.querySelectorAll('.flow-edge').forEach((el) => {
    el.classList.remove('active-orange', 'active-red');
    el.setAttribute('marker-end', 'url(#arrow-neutral)');
  });
}

function animateFlow(mode, caption) {
  clearFlowHighlights();
  elements.flowCaption.textContent = caption;

  if (mode === 'async') {
    ['node-producer', 'node-exchange', 'node-queue'].forEach((id) => {
      document.getElementById(id)?.classList.add('active-orange');
    });
    document.getElementById('node-worker')?.classList.add('active-green');
    ['edge-producer-exchange', 'edge-exchange-queue', 'edge-queue-worker'].forEach((id) => {
      const edge = document.getElementById(id);
      edge?.classList.add('active-orange');
      edge?.setAttribute('marker-end', 'url(#arrow-orange)');
    });
  } else if (mode === 'dlq') {
    ['node-producer', 'node-exchange', 'node-queue'].forEach((id) => {
      document.getElementById(id)?.classList.add('active-orange');
    });
    ['node-worker', 'node-dlx', 'node-dlq'].forEach((id) => {
      document.getElementById(id)?.classList.add('active-red');
    });
    ['edge-worker-dlx', 'edge-dlx-dlq'].forEach((id) => {
      const edge = document.getElementById(id);
      edge?.classList.add('active-red');
      edge?.setAttribute('marker-end', 'url(#arrow-red)');
    });
  } else if (mode === 'sync') {
    document.getElementById('node-producer')?.classList.add('active-red');
  }
}

function showHttpResponse(status, body) {
  elements.lastHttpStatus.textContent = `HTTP ${status}`;
  elements.lastResponseJson.textContent = JSON.stringify(body, null, 2);
}

function escapeHtml(text) {
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function renderActivityItem(item) {
  const empty = elements.activityFeed.querySelector('.feed-empty');
  if (empty) empty.remove();

  const li = document.createElement('li');
  li.className = 'feed-item';

  let typeClass = 'feed-type-async';
  if (item.tipo === 'SINCRONO_201') typeClass = 'feed-type-sync';
  if (item.tipo?.includes('ERRO') || item.tipo?.includes('FALHA') || item.detalhes?.simularFalha) {
    typeClass = 'feed-type-error';
  }

  const timeStr = new Date(item.timestamp).toLocaleTimeString('pt-BR');
  li.innerHTML = `
    <div class="feed-top">
      <span class="${typeClass}">${escapeHtml(item.tipo)} · ${escapeHtml(item.status)}</span>
      <span class="mono tabular-nums">${escapeHtml(item.tempoRespostaMs ?? 0)} ms</span>
    </div>
    <div class="feed-meta mono">${escapeHtml(item.pedidoId || 'N/A')} · ${escapeHtml(timeStr)}</div>
  `;

  elements.activityFeed.prepend(li);
  while (elements.activityFeed.children.length > 30) {
    elements.activityFeed.lastElementChild.remove();
  }
}

async function refreshHealth() {
  try {
    const res = await fetch('/api/health');
    const data = await res.json();
    const broker = data.broker || {};

    if (broker.connected) {
      elements.brokerInline.textContent = broker.isTls ? 'CloudAMQP conectado (TLS)' : 'RabbitMQ conectado';
      elements.brokerInline.className = 'status-indicator status-ok';
      elements.metricBroker.textContent = broker.isTls ? 'Conectado (AMQPS)' : 'Conectado (AMQP)';
      elements.metricBrokerSub.textContent = broker.maskedUrl || 'ativo';
    } else {
      elements.brokerInline.textContent = 'Broker desconectado';
      elements.brokerInline.className = 'status-indicator status-offline';
      elements.metricBroker.textContent = 'Desconectado';
      elements.metricBrokerSub.textContent = broker.lastError || 'configure AMQP_URL no .env';
    }

    if (data.tlsWarning) {
      elements.tlsBanner.textContent = data.tlsWarning;
      elements.tlsBanner.hidden = false;
    } else {
      elements.tlsBanner.hidden = true;
    }

    if (data.queues) {
      const mainQ = data.queues.mainQueue;
      const dlqQ = data.queues.dlqQueue;
      elements.metricMainQueue.textContent = `${mainQ.messageCount} / ${mainQ.consumerCount}`;
      elements.metricDlq.textContent = `${dlqQ.messageCount} mensagens`;
    }
  } catch (err) {
    elements.brokerInline.textContent = 'Erro na API local';
    elements.brokerInline.className = 'status-indicator status-offline';
    elements.metricBrokerSub.textContent = err.message;
  }
}

// Navegação por abas segmentadas
document.querySelectorAll('.tab-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    const target = btn.dataset.tab;
    document.querySelectorAll('.tab-btn').forEach((other) => {
      const isActive = other === btn;
      other.classList.toggle('active', isActive);
      other.setAttribute('aria-selected', String(isActive));
    });
    document.querySelectorAll('.tab-panel').forEach((panel) => {
      const match = panel.id === `panel-${target}`;
      panel.hidden = !match;
      panel.classList.toggle('active', match);
    });
  });
});

document.getElementById('btn-refresh-health').addEventListener('click', () => {
  void refreshHealth();
});

// Cena 2: Pedido único assíncrono (202 Accepted)
document.getElementById('form-single').addEventListener('submit', async (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  const submitBtn = form.querySelector('button[type="submit"]');
  submitBtn.disabled = true;

  const formData = new FormData(form);
  const payload = {
    cliente: {
      nome: formData.get('nome'),
      email: formData.get('email')
    },
    itens: [
      {
        produto: formData.get('produto'),
        quantidade: 1,
        precoUnitario: Number(formData.get('valorTotal'))
      }
    ]
  };

  try {
    const res = await fetch('/api/pedidos', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const data = await res.json();
    showHttpResponse(res.status, data);

    if (res.ok) {
      latencyState.lastAsyncMs = data.tempoRespostaMs;
      updateLatencyCard();
      animateFlow('async', `Pedido ${data.pedidoId} publicado em ${data.tempoRespostaMs} ms (HTTP 202).`);
    }
    void refreshHealth();
  } finally {
    submitBtn.disabled = false;
  }
});

// Slide 23: Comparativo Síncrono vs Assíncrono
document.getElementById('btn-run-compare').addEventListener('click', async (event) => {
  const btn = event.currentTarget;
  btn.disabled = true;

  const basePayload = {
    cliente: {
      nome: 'Luidy Vitor (Comparativo)',
      email: 'luidy@pedidos-demo.dev'
    },
    itens: [
      {
        produto: 'Fone Bluetooth Studio',
        quantidade: 1,
        precoUnitario: 279.9
      }
    ]
  };

  try {
    elements.compareSummary.textContent = 'Executando requisição síncrona (aguardando trabalho pesado)...';
    const syncRes = await fetch('/api/pedidos/sincrono', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(basePayload)
    });
    const syncData = await syncRes.json();

    elements.compareSummary.textContent = 'Executando requisição assíncrona via RabbitMQ...';
    const asyncRes = await fetch('/api/pedidos', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(basePayload)
    });
    const asyncData = await asyncRes.json();

    const syncMs = Number(syncData.tempoRespostaMs || 0);
    const asyncMs = Number(asyncData.tempoRespostaMs || 0);
    const maxMs = Math.max(syncMs, asyncMs, 1);

    elements.compareSyncMs.textContent = `${syncMs} ms (HTTP ${syncRes.status})`;
    elements.compareAsyncMs.textContent = asyncRes.ok
      ? `${asyncMs} ms (HTTP ${asyncRes.status})`
      : `Erro HTTP ${asyncRes.status}`;

    elements.barSync.style.width = `${Math.max(4, (syncMs / maxMs) * 100)}%`;
    elements.barAsync.style.width = asyncRes.ok
      ? `${Math.max(3, (asyncMs / maxMs) * 100)}%`
      : '0%';

    if (syncRes.ok && asyncRes.ok) {
      latencyState.lastSyncMs = syncMs;
      latencyState.lastAsyncMs = asyncMs;
      updateLatencyCard();
      const ganho = asyncMs > 0 ? (syncMs / asyncMs).toFixed(1) : '100+';
      elements.compareSummary.textContent = `Ganho obtido: resposta ao usuário ${ganho}x mais rápida com desacoplamento via fila.`;
      animateFlow('async', `Comparativo concluído: Síncrono ${syncMs} ms vs. RabbitMQ ${asyncMs} ms.`);
    } else {
      elements.compareSummary.textContent = 'Conecte o RabbitMQ em AMQP_URL para medir o envio assíncrono completo.';
      animateFlow('sync', `Fluxo síncrono bloqueou a resposta por ${syncMs} ms.`);
    }

    showHttpResponse(asyncRes.status, { sincrono: syncData, assincrono: asyncData });
    void refreshHealth();
  } finally {
    btn.disabled = false;
  }
});

// Cena 3: Rajada de carga
document.getElementById('form-burst').addEventListener('submit', async (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  const submitBtn = form.querySelector('button[type="submit"]');
  submitBtn.disabled = true;

  const formData = new FormData(form);
  const payload = {
    quantidade: Number(formData.get('quantidade')),
    incluirFalhas: Number(formData.get('incluirFalhas'))
  };

  try {
    const res = await fetch('/api/pedidos/lote', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const data = await res.json();
    showHttpResponse(res.status, data);

    if (res.ok) {
      animateFlow(
        'async',
        `Rajada de ${data.totalEnviados} pedidos enfileirada em ${data.tempoTotalMs} ms (${data.mediaPorMensagemMs} ms/msg).`
      );
    }
    void refreshHealth();
  } finally {
    submitBtn.disabled = false;
  }
});

// Cena 4: Falha controlada e DLQ
document.getElementById('form-dlq').addEventListener('submit', async (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  const submitBtn = form.querySelector('button[type="submit"]');
  submitBtn.disabled = true;

  const cenario = new FormData(form).get('cenario');
  let payload = {
    cliente: { nome: 'Luiz Augusto (Teste DLQ)', email: 'luiz@pedidos-demo.dev' },
    itens: [{ produto: 'Pedido Teste DLQ', quantidade: 1, precoUnitario: 120.0 }],
    simularFalha: true,
    motivoFalha: 'Falha controlada disparada na Cena 4 para validar NACK + DLQ.'
  };

  if (cenario === 'email') {
    payload = {
      cliente: { nome: 'Cliente E-mail Rejeitado', email: 'invalido@erro.local' },
      itens: [{ produto: 'Pedido E-mail Inválido', quantidade: 1, precoUnitario: 89.9 }]
    };
  } else if (cenario === 'valor') {
    payload = {
      cliente: { nome: 'Cliente Valor Zerado', email: 'cliente@pedidos-demo.dev' },
      itens: [{ produto: 'Item Brinde Sem Valor', quantidade: 1, precoUnitario: 0 }]
    };
  }

  try {
    const res = await fetch('/api/pedidos', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const data = await res.json();
    showHttpResponse(res.status, data);

    if (res.ok) {
      animateFlow(
        'dlq',
        `Pedido ${data.pedidoId} publicado para falha controlada. Worker fará NACK (requeue=false) rumo à pedidos.dlq.`
      );
    }
    void refreshHealth();
  } finally {
    submitBtn.disabled = false;
  }
});

document.getElementById('btn-peek-dlq').addEventListener('click', async (event) => {
  const btn = event.currentTarget;
  btn.disabled = true;
  try {
    const res = await fetch('/api/dlq/peek?limit=10');
    const data = await res.json();
    showHttpResponse(res.status, data);

    if (!res.ok) {
      elements.dlqList.innerHTML = `<p class="empty-note">${escapeHtml(data.erro || 'Erro ao consultar DLQ')}</p>`;
      return;
    }

    if (!data.items || data.items.length === 0) {
      elements.dlqList.innerHTML = '<p class="empty-note">A Dead Letter Queue (pedidos.dlq) está vazia no momento.</p>';
      return;
    }

    elements.dlqList.innerHTML = data.items
      .map((item) => {
        const xDeath = item.xDeath?.[0] || {};
        return `
          <div class="dlq-item">
            <strong class="mono">${escapeHtml(item.messageId || 'SEM_ID')}</strong>
            <div>Motivo x-death: <span class="mono">${escapeHtml(xDeath.reason || 'rejected')}</span> · Fila origem: <span class="mono">${escapeHtml(xDeath.queue || 'pedidos.processamento.queue')}</span></div>
            <pre class="mono">${escapeHtml(JSON.stringify(item.payload, null, 2))}</pre>
          </div>
        `;
      })
      .join('');
    void refreshHealth();
  } finally {
    btn.disabled = false;
  }
});

// Conectar SSE em tempo real
function connectSse() {
  const source = new EventSource('/api/events');

  source.addEventListener('connected', (event) => {
    elements.sseState.textContent = 'ativo';
    const payload = JSON.parse(event.data);
    if (Array.isArray(payload.historicoInicial) && payload.historicoInicial.length > 0) {
      elements.activityFeed.innerHTML = '';
      [...payload.historicoInicial].reverse().forEach(renderActivityItem);
    }
  });

  source.addEventListener('activity', (event) => {
    const item = JSON.parse(event.data);
    renderActivityItem(item);
  });

  source.onerror = () => {
    elements.sseState.textContent = 'reconectando';
  };
}

connectSse();
void refreshHealth();
setInterval(() => {
  void refreshHealth();
}, 4000);
