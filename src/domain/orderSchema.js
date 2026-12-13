import crypto from 'node:crypto';

/**
 * Gera um identificador legível e único de pedido no formato PED-YYYY-XXXXXX.
 * @returns {string}
 */
export function generateOrderId() {
  const year = new Date().getFullYear();
  const suffix = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `PED-${year}-${suffix}`;
}

/**
 * Valida e normaliza a entrada de criação de pedido para Producer e fluxo síncrono.
 * Aceita tanto o formato estruturado (`cliente` + `itens`) quanto atalho simples (`clienteNome`, `clienteEmail`, `produto`, `valorTotal`).
 * @param {unknown} rawInput
 * @returns {{ ok: true, order: object } | { ok: false, errors: string[] }}
 */
export function validateAndBuildOrder(rawInput) {
  if (!rawInput || typeof rawInput !== 'object' || Array.isArray(rawInput)) {
    return {
      ok: false,
      errors: ['O corpo da requisição deve ser um objeto JSON válido.']
    };
  }

  const input = /** @type {Record<string, any>} */ (rawInput);
  const errors = [];

  const nome = String(input.cliente?.nome ?? input.clienteNome ?? '').trim();
  const email = String(input.cliente?.email ?? input.clienteEmail ?? '').trim();

  if (nome.length < 2) {
    errors.push('Informe o nome do cliente com pelo menos 2 caracteres (cliente.nome).');
  }

  if (!email || !email.includes('@') || !email.includes('.')) {
    errors.push('Informe um e-mail válido para o cliente (cliente.email).');
  }

  let itens = [];

  if (Array.isArray(input.itens) && input.itens.length > 0) {
    itens = input.itens.map((item, idx) => {
      const produto = String(item?.produto ?? '').trim();
      const quantidade = Number(item?.quantidade ?? 1);
      const precoUnitario = Number(item?.precoUnitario ?? 0);

      if (!produto) {
        errors.push(`Item #${idx + 1}: o nome do produto é obrigatório.`);
      }
      if (!Number.isFinite(quantidade) || quantidade <= 0) {
        errors.push(`Item #${idx + 1}: a quantidade deve ser maior que zero.`);
      }
      if (!Number.isFinite(precoUnitario) || precoUnitario < 0) {
        errors.push(`Item #${idx + 1}: o preço unitário não pode ser negativo.`);
      }

      return {
        produto,
        quantidade,
        precoUnitario: Number(precoUnitario.toFixed(2))
      };
    });
  } else if (typeof input.produto === 'string' && input.produto.trim() !== '') {
    const quantidade = Number(input.quantidade ?? 1);
    const totalInformado =
      input.valorTotal !== undefined ? Number(input.valorTotal) : Number(input.precoUnitario ?? 0) * quantidade;

    if (!Number.isFinite(quantidade) || quantidade <= 0) {
      errors.push('A quantidade informada deve ser maior que zero.');
    }
    if (!Number.isFinite(totalInformado) || totalInformado < 0) {
      errors.push('O valor total não pode ser negativo.');
    }

    const precoUnitario = quantidade > 0 ? totalInformado / quantidade : 0;
    itens = [
      {
        produto: input.produto.trim(),
        quantidade,
        precoUnitario: Number(precoUnitario.toFixed(2))
      }
    ];
  } else {
    errors.push('Informe ao menos um item no pedido (itens[]).');
  }

  if (errors.length > 0) {
    return { ok: false, errors };
  }

  const calculatedTotal = itens.reduce(
    (sum, item) => sum + item.quantidade * item.precoUnitario,
    0
  );

  const valorTotal =
    input.valorTotal !== undefined && Number.isFinite(Number(input.valorTotal))
      ? Number(Number(input.valorTotal).toFixed(2))
      : Number(calculatedTotal.toFixed(2));

  const simularFalha = Boolean(input.simularFalha);
  const motivoFalha =
    typeof input.motivoFalha === 'string' && input.motivoFalha.trim()
      ? input.motivoFalha.trim()
      : null;

  const order = {
    pedidoId:
      typeof input.pedidoId === 'string' && input.pedidoId.trim()
        ? input.pedidoId.trim()
        : generateOrderId(),
    cliente: {
      nome,
      email
    },
    itens,
    valorTotal,
    simularFalha,
    motivoFalha,
    criadoEm: new Date().toISOString()
  };

  return { ok: true, order };
}
