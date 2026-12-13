#!/usr/bin/env bash
set -euo pipefail

BASE_URL="${API_BASE_URL:-http://localhost:3000}"

echo "=== CENA 1: Saúde da API e Topologia RabbitMQ ==="
curl -s "$BASE_URL/api/health" | jq . || curl -s "$BASE_URL/api/health"

echo -e "\n\n=== CENA 2: Fluxo Feliz Assíncrono (202 Accepted) ==="
curl -i -s -X POST "$BASE_URL/api/pedidos" \
  -H "Content-Type: application/json" \
  -d '{"cliente":{"nome":"Cassiano Menezes","email":"cassiano@pedidos-demo.dev"},"itens":[{"produto":"Teclado Mecânico","quantidade":1,"precoUnitario":349.90}]}'

echo -e "\n\n=== SLIDE 24: Fluxo Síncrono Bloqueante (201 Created) ==="
curl -i -s -X POST "$BASE_URL/api/pedidos/sincrono" \
  -H "Content-Type: application/json" \
  -d '{"cliente":{"nome":"Luidy Vitor","email":"luidy@pedidos-demo.dev"},"itens":[{"produto":"Headset Studio","quantidade":1,"precoUnitario":249.90}]}'

echo -e "\n\n=== CENA 3: Rajada de 25 pedidos ==="
curl -i -s -X POST "$BASE_URL/api/pedidos/lote" \
  -H "Content-Type: application/json" \
  -d '{"quantidade":25,"incluirFalhas":0}'

echo -e "\n\n=== CENA 4: Falha Controlada (NACK -> DLQ) ==="
curl -i -s -X POST "$BASE_URL/api/pedidos" \
  -H "Content-Type: application/json" \
  -d '{"cliente":{"nome":"Luiz Augusto","email":"luiz@pedidos-demo.dev"},"itens":[{"produto":"Pedido Falha Controlada","quantidade":1,"precoUnitario":89.90}],"simularFalha":true,"motivoFalha":"Falha controlada na Cena 4"}'

echo -e "\n\nAguardando 3 segundos para inspeção da DLQ..."
sleep 3
curl -s "$BASE_URL/api/dlq/peek?limit=5"
echo ""
