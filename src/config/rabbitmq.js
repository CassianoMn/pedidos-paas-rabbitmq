import amqplib from 'amqplib';
import { maskAmqpUrl } from './env.js';
import { TOPOLOGY, assertTopology } from './topology.js';

/**
 * Adiciona o parâmetro heartbeat à URL AMQP caso ainda não exista.
 * @param {string} rawUrl
 * @param {number} heartbeat
 * @returns {string}
 */
function withHeartbeat(rawUrl, heartbeat) {
  try {
    const parsed = new URL(rawUrl);
    if (!parsed.searchParams.has('heartbeat')) {
      parsed.searchParams.set('heartbeat', String(heartbeat));
    }
    return parsed.toString();
  } catch {
    return rawUrl;
  }
}

/**
 * Gerenciador singleton de conexão e canal AMQP com reconexão automática e backoff exponencial.
 * Mantém uma única Connection TCP multiplexada por processo, conforme boas práticas do RabbitMQ.
 */
export class RabbitMQManager {
  /**
   * @param {object} options
   * @param {string} options.amqpUrl
   * @param {number} [options.heartbeat]
   * @param {number} [options.reconnectBaseMs]
   * @param {number} [options.reconnectMaxMs]
   * @param {Console} [options.logger]
   * @param {(channel: import('amqplib').ConfirmChannel) => Promise<void>} [options.onChannelReady]
   */
  constructor({
    amqpUrl,
    heartbeat = 60,
    reconnectBaseMs = 1500,
    reconnectMaxMs = 15000,
    logger = console,
    onChannelReady = null
  }) {
    this.amqpUrl = amqpUrl;
    this.heartbeat = heartbeat;
    this.reconnectBaseMs = reconnectBaseMs;
    this.reconnectMaxMs = reconnectMaxMs;
    this.logger = logger;
    this.onChannelReady = onChannelReady;

    this.connection = null;
    this.channel = null;
    this.connected = false;
    this.connecting = false;
    this.closing = false;
    this.lastError = null;
    this.lastConnectedAt = null;
    this.reconnectAttempts = 0;
    this.reconnectTimer = null;
  }

  /**
   * Inicia conexão com o RabbitMQ sem derrubar o servidor HTTP em caso de indisponibilidade inicial.
   * @returns {Promise<boolean>}
   */
  async connect() {
    if (this.closing) return false;

    if (!this.amqpUrl) {
      this.lastError =
        'Variável AMQP_URL não configurada. Defina a URL do CloudAMQP ou RabbitMQ local no arquivo .env.';
      this.logger.warn(`[RabbitMQ] ${this.lastError}`);
      return false;
    }

    if (this.connected && this.channel) {
      return true;
    }

    if (this.connecting) {
      return false;
    }

    this.connecting = true;
    const masked = maskAmqpUrl(this.amqpUrl);

    try {
      const targetUrl = withHeartbeat(this.amqpUrl, this.heartbeat);
      this.logger.info(`[RabbitMQ] Conectando ao broker em ${masked}...`);

      const conn = await amqplib.connect(targetUrl);
      this.connection = conn;

      conn.on('error', (err) => {
        this.lastError = err.message;
        this.logger.error(`[RabbitMQ] Erro na conexão: ${err.message}`);
      });

      conn.on('close', () => {
        const wasConnected = this.connected;
        this.connected = false;
        this.channel = null;
        this.connection = null;

        if (!this.closing) {
          if (wasConnected) {
            this.logger.warn('[RabbitMQ] Conexão encerrada inesperadamente. Agendando reconexão...');
          }
          this.#scheduleReconnect();
        }
      });

      const ch = await conn.createConfirmChannel();
      ch.on('error', (err) => {
        this.lastError = err.message;
        this.logger.error(`[RabbitMQ] Erro no canal: ${err.message}`);
      });

      ch.on('close', () => {
        this.channel = null;
      });

      await assertTopology(ch);
      this.channel = ch;

      if (typeof this.onChannelReady === 'function') {
        await this.onChannelReady(ch);
      }

      this.connected = true;
      this.connecting = false;
      this.reconnectAttempts = 0;
      this.lastError = null;
      this.lastConnectedAt = new Date().toISOString();

      this.logger.info(`[RabbitMQ] Conectado e topologia verificada com sucesso (${masked}).`);
      return true;
    } catch (err) {
      this.connected = false;
      this.connecting = false;
      this.lastError = err.message;
      this.logger.error(`[RabbitMQ] Falha ao conectar (${masked}): ${err.message}`);
      await this.#safeResetConnection();
      this.#scheduleReconnect();
      return false;
    }
  }

  /**
   * Retorna o ConfirmChannel ativo ou lança erro amigável caso o broker esteja offline.
   * @returns {import('amqplib').ConfirmChannel}
   */
  ensureChannel() {
    if (!this.connected || !this.channel) {
      throw new Error(
        this.lastError
          ? `Broker RabbitMQ indisponível: ${this.lastError}`
          : 'Broker RabbitMQ ainda não está conectado.'
      );
    }
    return this.channel;
  }

  /**
   * Consulta em tempo real a profundidade e consumidores das filas principais e DLQ.
   */
  async checkQueues() {
    if (!this.connected || !this.channel) {
      return null;
    }

    try {
      const mainQueue = await this.channel.checkQueue(TOPOLOGY.MAIN_QUEUE);
      const dlqQueue = await this.channel.checkQueue(TOPOLOGY.DLQ_QUEUE);
      return {
        mainQueue: {
          name: mainQueue.queue,
          messageCount: mainQueue.messageCount,
          consumerCount: mainQueue.consumerCount
        },
        dlqQueue: {
          name: dlqQueue.queue,
          messageCount: dlqQueue.messageCount,
          consumerCount: dlqQueue.consumerCount
        }
      };
    } catch (err) {
      this.lastError = err.message;
      return null;
    }
  }

  /**
   * Lê até `limit` mensagens da fila especificada (por padrão DLQ) sem removê-las,
   * utilizando um canal temporário na mesma conexão TCP e devolvendo todas com nack(requeue=true).
   * @param {string} [queueName]
   * @param {number} [limit]
   */
  async peekQueue(queueName = TOPOLOGY.DLQ_QUEUE, limit = 10) {
    if (!this.connected || !this.connection) {
      throw new Error('Broker RabbitMQ desconectado para inspeção da fila.');
    }

    const tempChannel = await this.connection.createChannel();
    const collected = [];

    try {
      const stats = await tempChannel.checkQueue(queueName);
      const maxRead = Math.min(Math.max(1, limit), 25);

      for (let i = 0; i < maxRead; i += 1) {
        const msg = await tempChannel.get(queueName, { noAck: false });
        if (!msg) break;
        collected.push(msg);
      }

      const items = collected.map((msg) => {
        const rawContent = msg.content.toString('utf8');
        let parsedPayload = null;
        try {
          parsedPayload = JSON.parse(rawContent);
        } catch {
          parsedPayload = rawContent;
        }

        return {
          messageId: msg.properties?.messageId || null,
          routingKey: msg.fields?.routingKey || null,
          redelivered: Boolean(msg.fields?.redelivered),
          headers: msg.properties?.headers || {},
          xDeath: msg.properties?.headers?.['x-death'] || [],
          payload: parsedPayload
        };
      });

      return {
        queue: queueName,
        totalInQueue: stats.messageCount,
        returnedCount: items.length,
        items
      };
    } finally {
      for (let i = collected.length - 1; i >= 0; i -= 1) {
        try {
          tempChannel.nack(collected[i], false, true);
        } catch {
          // O fechamento do canal também devolve qualquer mensagem não confirmada à fila.
        }
      }
      try {
        await tempChannel.close();
      } catch {
        // Ignora erro ao fechar canal já encerrado.
      }
    }
  }

  /**
   * Retorna resumo sanitizado do estado de conexão para a API de saúde.
   */
  getStatus() {
    return {
      connected: this.connected,
      connecting: this.connecting,
      isTls: this.amqpUrl.toLowerCase().startsWith('amqps://'),
      maskedUrl: maskAmqpUrl(this.amqpUrl),
      lastError: this.lastError,
      lastConnectedAt: this.lastConnectedAt,
      reconnectAttempts: this.reconnectAttempts
    };
  }

  /**
   * Encerra canal e conexão de forma graciosa no desligamento do processo.
   */
  async close() {
    this.closing = true;
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    await this.#safeResetConnection();
    this.connected = false;
  }

  async #safeResetConnection() {
    if (this.channel) {
      try {
        await this.channel.close();
      } catch {
        // Canal pode já estar fechado.
      }
      this.channel = null;
    }

    if (this.connection) {
      try {
        await this.connection.close();
      } catch {
        // Conexão pode já estar fechada.
      }
      this.connection = null;
    }
  }

  #scheduleReconnect() {
    if (this.closing || this.reconnectTimer || !this.amqpUrl) return;

    this.reconnectAttempts += 1;
    const delay = Math.min(
      this.reconnectBaseMs * Math.pow(1.6, Math.min(this.reconnectAttempts - 1, 6)),
      this.reconnectMaxMs
    );

    this.logger.info(
      `[RabbitMQ] Tentativa de reconexão #${this.reconnectAttempts} em ${Math.round(delay)}ms...`
    );

    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      void this.connect();
    }, delay);

    if (typeof this.reconnectTimer.unref === 'function') {
      this.reconnectTimer.unref();
    }
  }
}
