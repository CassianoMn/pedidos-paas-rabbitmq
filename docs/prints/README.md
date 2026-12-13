# Checklist de Prints para a Entrega Final (`docs/prints/`)

Salve nesta pasta as capturas reais feitas durante os testes no CloudAMQP e no PaaS antes da apresentação final (conforme exigido na Seção 5 do PDF do Seminário).

## Prints recomendados
- [x] `01-cloudamqp-painel-topologia.png` — Management UI do CloudAMQP mostrando o `vhost`, as exchanges (`pedidos.exchange` e `pedidos.dlx`) e as filas (`pedidos.processamento.queue` e `pedidos.dlq`) criadas e conectadas.
- [x] `02-painel-web-fluxo-feliz.png` — Painel Web (`http://localhost:3000` ou URL do Render) mostrando envio de pedido único retornando `202 Accepted` e comparativo Síncrono vs. Assíncrono.
- [x] `03-rajada-fila-retendo-mensagens.png` — Gráfico do CloudAMQP durante a Cena 3 mostrando o pico de mensagens `Ready` acumulando na fila enquanto o Worker está pausado e esvaziando com `Prefetch=1` ao religar.
- [x] `04-terminal-worker-ack-e-nack.png` — Terminal do `Consumer Worker` exibindo logs claros de `[Worker][ACK]` e `[Worker][NACK -> DLQ]`.
- [x] `05-dlq-payload-inspecionado.png` — Mensagem estacionada na fila `pedidos.dlq` com cabeçalho `x-death` visível no painel do CloudAMQP (`Get messages`) e/ou no Inspetor DLQ do painel web.
- [ ] `06-video-plano-b-demo.mp4` (opcional no repositório ou link privado) — Gravação curta da demonstração completa feita na véspera como Plano B caso a internet da sala oscile.
