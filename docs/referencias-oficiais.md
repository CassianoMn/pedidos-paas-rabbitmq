# Referências Oficiais — Seminário 2 (PaaS · RabbitMQ)

Todas as explicações teóricas e escolhas arquiteturais deste seminário seguem diretamente as documentações oficiais abaixo:

## 1. Definição Oficial de PaaS (NIST)
- **NIST Special Publication 800-145 — The NIST Definition of Cloud Computing** (seção Platform as a Service):
  https://csrc.nist.gov/pubs/sp/800/145/final

## 2. Documentação Oficial do RabbitMQ
- **AMQP 0-9-1 Model Explained** (Producers, Exchanges, Bindings, Queues, Consumers, Connections, Channels e Vhosts):
  https://www.rabbitmq.com/tutorials/amqp-concepts
- **Connections & Channels** (Multiplexação sobre TCP e boas práticas contra abertura excessiva de conexões):
  https://www.rabbitmq.com/docs/connections
  https://www.rabbitmq.com/docs/channels
- **Virtual Hosts (vhosts)** (Isolamento lógico multi-tenant):
  https://www.rabbitmq.com/docs/vhosts
- **Tutorials Oficiais (Work Queues, Publish/Subscribe, Routing, Topics)**:
  https://www.rabbitmq.com/tutorials
- **Reliability Guide & Publisher Confirms** (Durabilidade, mensagens persistentes e confirmações):
  https://www.rabbitmq.com/docs/reliability
  https://www.rabbitmq.com/docs/confirms
- **Consumer Acknowledgements and Publisher Confirms** (`auto-ack` vs `manual ack`, `basic.ack`, `basic.nack`, `basic.reject`):
  https://www.rabbitmq.com/docs/confirms#consumer-acknowledgements
- **Consumer Prefetch (QoS)** (Controle de fluxo e distribuição justa entre Workers):
  https://www.rabbitmq.com/docs/consumer-prefetch
- **Dead Letter Exchanges (DLX / DLQ)** (Roteamento de mensagens rejeitadas ou expiradas):
  https://www.rabbitmq.com/docs/dlx
- **TLS Support (`amqps://`)**:
  https://www.rabbitmq.com/docs/ssl

## 3. RabbitMQ como PaaS (CloudAMQP & Render)
- **CloudAMQP Documentation (Planos, Limites do Plano Gratuito Little Lemur, URLs `amqps://` e Boas Práticas)**:
  https://www.cloudamqp.com/docs/index.html
  https://www.cloudamqp.com/docs/nodejs.html
  https://www.cloudamqp.com/plans.html
- **Render Blueprints & Web Services (Deploy PaaS)**:
  https://render.com/docs/blueprint-spec

## 4. Biblioteca Cliente AMQP 0-9-1 (Node.js)
- **amqplib (API Reference — Connection, ConfirmChannel, `assertQueue`, `prefetch`, `ack`, `nack`)**:
  https://amqp-node.github.io/amqplib/channel_api.html
