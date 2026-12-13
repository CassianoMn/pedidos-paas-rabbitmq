# Roteiro da Demonstração ao Vivo, Checklist Pré-Demo e Guia de Ensaio

## 1. Roteiro Técnico da Demonstração ao Vivo (~14 minutos — após os slides)

### Cena 1 — Ambiente no ar em PaaS (~3 min | Cassiano pilota / Eduardo contextualiza)
1. Abrir o **CloudAMQP Management UI** no navegador.
2. Mostrar o `vhost` dedicado do projeto, a lista de **Connections** (apenas 1 do Producer + 1 do Worker, provando reutilização), as **Exchanges** (`pedidos.exchange` e `pedidos.dlx`) e as **Queues** (`pedidos.processamento.queue` com badge `DLX` e `pedidos.dlq`).
3. Abrir o Painel Web de **Pedidos PaaS · RabbitMQ** (`/`) e apontar o indicador verde **CloudAMQP conectado (TLS)** e `Consumers = 1`.
4. Eduardo contextualiza rapidamente como o `vhost` e o modelo AMQP explicados nos Slides 3 a 6 estão materializados ali na nuvem.

### Cena 2 — Fluxo feliz, comparativo e desacoplamento (~4 min | Luidy dispara / Cassiano comenta no painel)
1. No Painel Web, abrir a aba **Síncrono vs. 202** e clicar em **Executar comparativo agora** (ou rodar `npm run demo:compare` no terminal).
2. Destacar que o fluxo síncrono bloqueou por ~2.000 ms (`HTTP 201`), enquanto o fluxo com RabbitMQ respondeu em poucos milissegundos (`HTTP 202 Accepted`).
3. Em seguida, ir na aba **Pedido único (Cena 2)** (ou `npm run demo:single`) e disparar um pedido.
4. Cassiano aponta o gráfico no Management UI mostrando o pico de Publish/Deliver e Luiz Augusto mostra no terminal do Worker o log `[Worker][ACK]`.

### Cena 3 — Pico de carga / Worker offline (~3 min | Luidy dispara lote / Luan comenta)
1. Pausar o Worker:
   - Se estiver rodando localmente no terminal: pressionar `Ctrl + C` na janela do `start:consumer`.
   - Se estiver rodando no Render / com `WORKER_HEALTH_PORT=3001`: executar `Invoke-RestMethod -Method Post http://localhost:3001/control/pause`.
2. Verificar no Painel Web / CloudAMQP que `Consumers = 0`.
3. Na aba **Rajada de carga (Cena 3)**, selecionar **25 pedidos** e clicar em **Disparar rajada para a fila** (ou rodar `npm run demo:burst`).
4. Mostrar que a API respondeu rápido com `HTTP 202` sem cair e que a fila `pedidos.processamento.queue` reteve as **25 mensagens em estado Ready**.
5. Religar o Worker (`npm run start:consumer` ou `POST /control/resume`) e observar o esvaziamento controlado de 1 em 1 pedido a cada 2 segundos, comprovando o `Prefetch = 1`.

### Cena 4 — Falha controlada e DLQ (~4 min | Luiz Augusto executa / Paulo Arthur comenta)
1. Abrir a aba **Falha e DLQ (Cena 4)**, selecionar **Flag explícita de falha controlada (`simularFalha: true`)** e enviar o pedido (ou rodar `npm run demo:fail`).
2. Mostrar no terminal do Worker a linha `[Worker][NACK -> DLQ]` com `requeue=false` e o Worker seguindo normalmente para os próximos pedidos sem travar a fila principal.
3. Clicar em **Inspecionar DLQ** no Painel Web (e confirmar no CloudAMQP em `Queues -> pedidos.dlq -> Get messages`) exibindo o payload estacionado junto com o cabeçalho `x-death`.
4. Paulo Arthur fecha comentando como o `manual ack` + `DLX/DLQ` protegeu a fila principal e permitiu auditoria ou reprocessamento posterior (`npm run dlq:reprocess`).

---

## 2. Checklist de Verificação Pré-Apresentação (Cassiano)
- [ ] Testar `GET /api/health` na URL pública do PaaS (Render) **15 minutos antes** da apresentação para eliminar o *cold start* do plano gratuito.
- [ ] Confirmar no CloudAMQP que nenhuma fila possui lixo de ensaios antigos (`Purge` em `pedidos.processamento.queue` e `pedidos.dlq` antes de entrar no ar).
- [ ] Conferir que `PREFETCH_COUNT=1` e `WORKER_PROCESSING_MS=2000` estão configurados para que o esvaziamento na Cena 3 fique visível no gráfico ao vivo.
- [ ] Ter o `docker-compose up` testado localmente e um **vídeo curto gravado na véspera** salvo em `docs/prints/` (Plano B obrigatório caso a internet da sala falhe).

---

## 3. Guia de Cronometragem para o Ensaio do Grupo (Luan)
Meta segura definida no planejamento: **55 a 65 minutos** (faixa oficial permitida: 40 min a 1h30).

| Ordem | Integrante | Conteúdo | Slides | Tempo Alvo | Alerta Amarelo | Corte Máximo |
| :---: | :--- | :--- | :---: | :---: | :---: | :---: |
| 1 | Eduardo de Jesus Santos | Capa, Agenda, Teoria 1 (PaaS + Core AMQP) | 1 a 6 | 8 min | 7m30 | 9m00 |
| 2 | Luan de Santana Costa | Teoria 2 (Exchanges + Padrões) | 7 a 11 | 8 min | 7m30 | 9m00 |
| 3 | Paulo Arthur Ribeiro Santos | Teoria 3 (Confiabilidade + Segurança) | 12 a 16 | 8 min | 7m30 | 9m00 |
| 4 | Cassiano Menezes Silva Santos | Projeto Real 1 (Problema + Infra PaaS) | 17 a 20 | 7 min | 6m30 | 8m00 |
| 5 | Luidy Vitor dos Santos | Projeto Real 2 (Producer API) | 21 a 24 | 7 min | 6m30 | 8m00 |
| 6 | Luiz Augusto Farias Hora | Projeto Real 3 (Worker + DLQ + Erros) | 25 a 29 | 8 min | 7m30 | 9m00 |
| 7 | Todos (conforme roteiro) | Demonstração ao Vivo (Cenas 1 a 4) | — | 14 min | 13m00 | 15m00 |
| **Total** | **6 Integrantes** | **Teoria + Projeto + Demo** | **29** | **~60 min** | — | **~67 min** |
