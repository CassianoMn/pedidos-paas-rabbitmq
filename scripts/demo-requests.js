import { loadConfig } from '../src/config/env.js';

const config = loadConfig();
const baseUrl = config.apiBaseUrl.replace(/\/$/, '');
const [, , mode = 'single', arg = '25'] = process.argv;

async function postJson(path, body) {
  const res = await fetch(`${baseUrl}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });
  const data = await res.json();
  return { status: res.status, data };
}

async function getJson(path) {
  const res = await fetch(`${baseUrl}${path}`);
  const data = await res.json();
  return { status: res.status, data };
}

async function runSingle() {
  console.log(`\n[Demo - Cena 2] Enviando 1 pedido assíncrono para ${baseUrl}/api/pedidos ...`);
  const { status, data } = await postJson('/api/pedidos', {
    cliente: { nome: 'Luidy Vitor', email: 'luidy@pedidos-demo.dev' },
    itens: [{ produto: 'Monitor UltraWide 29"', quantidade: 1, precoUnitario: 1299.9 }]
  });

  console.log(`HTTP ${status} | Status=${data.status} | Pedido=${data.pedidoId} | Tempo=${data.tempoRespostaMs}ms`);
  console.log(JSON.stringify(data, null, 2));
}

async function runCompare() {
  const payload = {
    cliente: { nome: 'Eduardo Santos', email: 'eduardo@pedidos-demo.dev' },
    itens: [{ produto: 'Headset USB-C', quantidade: 1, precoUnitario: 249.9 }]
  };

  console.log(`\n[Comparativo - Slide 24] Executando fluxo SÍNCRONO vs ASSÍNCRONO em ${baseUrl}...`);
  const syncRes = await postJson('/api/pedidos/sincrono', payload);
  const asyncRes = await postJson('/api/pedidos', payload);

  console.log(`1) Síncrono   -> HTTP ${syncRes.status} | ${syncRes.data.tempoRespostaMs} ms`);
  console.log(`2) Assíncrono -> HTTP ${asyncRes.status} | ${asyncRes.data.tempoRespostaMs} ms`);

  if (syncRes.status === 201 && asyncRes.status === 202 && asyncRes.data.tempoRespostaMs > 0) {
    const fator = (syncRes.data.tempoRespostaMs / asyncRes.data.tempoRespostaMs).toFixed(1);
    console.log(`Ganho na resposta ao usuário: ${fator}x mais rápido com RabbitMQ!`);
  }
}

async function runBurst() {
  const quantidade = Number.parseInt(arg, 10) || 25;
  console.log(`\n[Demo - Cena 3] Disparando rajada de ${quantidade} pedidos para ${baseUrl}/api/pedidos/lote ...`);
  const { status, data } = await postJson('/api/pedidos/lote', {
    quantidade,
    incluirFalhas: 0,
    produto: 'Mouse Sem Fio Pro',
    valorTotal: 159.9
  });

  console.log(
    `HTTP ${status} | Enviados=${data.totalEnviados} | Tempo total=${data.tempoTotalMs}ms | Média=${data.mediaPorMensagemMs}ms/msg`
  );
}

async function runFail() {
  console.log(`\n[Demo - Cena 4] Enviando pedido programado para falhar (NACK -> DLQ)...`);
  const { status, data } = await postJson('/api/pedidos', {
    cliente: { nome: 'Luiz Augusto (Teste DLQ)', email: 'luiz@pedidos-demo.dev' },
    itens: [{ produto: 'Pedido Falha Controlada', quantidade: 1, precoUnitario: 89.9 }],
    simularFalha: true,
    motivoFalha: 'Erro simulado via CLI para demonstrar roteamento NACK -> DLQ.'
  });

  console.log(`HTTP ${status} | Pedido=${data.pedidoId} | Tempo=${data.tempoRespostaMs}ms`);
  console.log('Aguardando 2,5s para o Worker processar e enviar à DLQ...');
  await new Promise((resolve) => setTimeout(resolve, 2500));

  const dlq = await getJson('/api/dlq/peek?limit=5');
  console.log(`Inspeção DLQ (HTTP ${dlq.status}):`);
  console.log(JSON.stringify(dlq.data, null, 2));
}

try {
  if (mode === 'single') await runSingle();
  else if (mode === 'compare') await runCompare();
  else if (mode === 'burst') await runBurst();
  else if (mode === 'fail') await runFail();
  else {
    console.error('Uso: node scripts/demo-requests.js [single | compare | burst <N> | fail]');
    process.exit(1);
  }
} catch (err) {
  console.error(`[Erro na CLI Demo] Falha ao chamar ${baseUrl}: ${err.message}`);
  process.exit(1);
}
