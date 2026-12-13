import assert from 'node:assert/strict';
import test from 'node:test';
import { validateAndBuildOrder } from '../src/domain/orderSchema.js';

test('validateAndBuildOrder constrói pedido válido e calcula valorTotal corretamente', () => {
  const result = validateAndBuildOrder({
    cliente: {
      nome: 'Cassiano Menezes',
      email: 'cassiano@pedidos-demo.dev'
    },
    itens: [
      { produto: 'Mouse Gamer', quantidade: 2, precoUnitario: 125.5 },
      { produto: 'Mousepad XL', quantidade: 1, precoUnitario: 49.0 }
    ]
  });

  assert.equal(result.ok, true);
  assert.match(result.order.pedidoId, /^PED-\d{4}-[A-F0-9]{6}$/);
  assert.equal(result.order.valorTotal, 300);
  assert.equal(result.order.simularFalha, false);
  assert.equal(result.order.cliente.email, 'cassiano@pedidos-demo.dev');
});

test('validateAndBuildOrder aceita atalho plano para facilitar testes via curl', () => {
  const result = validateAndBuildOrder({
    clienteNome: 'Luidy Vitor',
    clienteEmail: 'luidy@pedidos-demo.dev',
    produto: 'Teclado USB',
    quantidade: 1,
    valorTotal: 199.9
  });

  assert.equal(result.ok, true);
  assert.equal(result.order.itens.length, 1);
  assert.equal(result.order.valorTotal, 199.9);
});

test('validateAndBuildOrder rejeita payload inválido com mensagens em pt-BR', () => {
  const result = validateAndBuildOrder({
    cliente: { nome: 'A', email: 'email-invalido' },
    itens: []
  });

  assert.equal(result.ok, false);
  assert.ok(result.errors.length >= 3);
  assert.ok(result.errors.some((msg) => msg.includes('nome do cliente')));
  assert.ok(result.errors.some((msg) => msg.includes('e-mail válido')));
});
