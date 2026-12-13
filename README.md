# Pedidos PaaS · RabbitMQ (Seminário 2)

Aplicação prática dos conceitos oficiais de **Platform as a Service (PaaS)** e **mensageria AMQP 0-9-1 com RabbitMQ** na nuvem (**CloudAMQP** + **Render**), resolvendo o problema de lentidão e acoplamento síncrono no processamento de pedidos de e-commerce.

> **Arquivo original de planejamento:** [Seminario2_PaaS_RabbitMQ_Divisao_Trabalho.pdf](Seminario2_PaaS_RabbitMQ_Divisao_Trabalho.pdf)  
> **Slides congelados (29 slides):** [docs/slides.pdf](docs/slides.pdf) · **Divisão dos slides:** [docs/divisao-slides.txt](docs/divisao-slides.txt)

---

## Integrantes e Divisão de Apresentação

| Integrante | Bloco na Apresentação | Slides | Tempo | Responsabilidade Principal |
| :--- | :--- | :---: | :---: | :--- |
| **Eduardo de Jesus Santos** | Abertura, Agenda e Teoria 1: PaaS e Core AMQP 0-9-1 | 1 a 6 | ~8 min | Diagrama teórico, guia visual e consolidação das referências oficiais |
| **Luan de Santana Costa** | Teoria 2: Exchanges, Roteamento e Padrões | 7 a 11 | ~8 min | Validação de roteamento, `divisao-slides.txt` e cronometragem do ensaio |
| **Paulo Arthur Ribeiro Santos** | Teoria 3: Confiabilidade, Prefetch, DLQ e Segurança | 12 a 16 | ~8 min | Estruturação do `README.md`, passos reproduzíveis, prints e erros reais |
| **Cassiano Menezes Silva Santos** | Projeto Real 1: Problema, Arquitetura e Infra PaaS | 17 a 20 | ~7 min | Estrutura do repositório, diagrama do projeto, CloudAMQP e deploy PaaS |
| **Luidy Vitor dos Santos** | Projeto Real 2: Implementação do Producer (API) | 21 a 24 | ~7 min | API Express + Publisher persistente (`202 Accepted`) e scripts de carga |
| **Luiz Augusto Farias Hora** | Projeto Real 3: Consumer (Worker), DLQ e Erros Reais | 25 a 29 | ~8 min | Worker com `manual ack`, `prefetch`, DLQ, observabilidade e chamada da Demo |

---

## 1. Visão Geral do Problema e Arquitetura

### O problema resolvido
Em um fluxo tradicional síncrono, ao receber um pedido (`POST /api/pedidos/sincrono`), a API bloqueava o cliente HTTP por ~2 segundos enquanto gerava o comprovante fiscal e enviava o e-mail de confirmação. Sob picos de tráfego ou instabilidade no serviço de e-mail, a API acumulava conexões abertas, sofria timeouts e perdia solicitações.

### Arquitetura Teórica Core AMQP 0-9-1 (Diagrama de Eduardo)

```mermaid
flowchart LR
    subgraph AppProducer["Aplicação Producer"]
        P["Producer (1 Connection TCP + Channels)"]
    end
    subgraph Broker["RabbitMQ Broker (PaaS / CloudAMQP)"]
        subgraph Vhost["Virtual Host (/vhost)"]
            EX["Exchange"]
            BD["Binding"]
            Q["Queue"]
            EX -->|Binding Key| BD --> Q
        end
    end
    subgraph AppConsumer["Aplicação Consumer"]
        C["Consumer / Worker"]
    end
    P -->|"Routing Key (nunca direto na fila)"| EX
    Q -->|"Prefetch (QoS)"| C
    C -.->|"basic.ack / basic.nack"| Q
```

### Arquitetura do Projeto Real: Antes vs. Depois (Diagrama de Cassiano)

```mermaid
flowchart TB
    subgraph Antes["ANTES: Fluxo Síncrono Acoplado"]
        direction LR
        U1["Cliente HTTP"] -->|"POST /api/pedidos/sincrono"| A1["API Monolítica (~2000ms bloqueada)"]
        A1 -->|"201 Created"| U1
    end

    subgraph Depois["DEPOIS: Fluxo Assíncrono com RabbitMQ em PaaS"]
        direction LR
        U2["Cliente / Painel Web"] -->|"POST /api/pedidos"| API["Producer API (Express)<br/>202 Accepted (~15ms)"]
        API -->|"amqps:// TLS · deliveryMode: 2"| EX["pedidos.exchange<br/>(direct · durable)"]
        EX -->|"pedido.criado"| Q["pedidos.processamento.queue<br/>(durable · DLX)"]
        Q -->|"prefetch=1 · noAck=false"| W["Consumer Worker<br/>(Node.js)"]
        W -->|"Sucesso: basic.ack"| OK["Comprovante + Notificação"]
        W -->|"Erro: basic.nack (requeue=false)"| DLX["pedidos.dlx"]
        DLX -->|"pedido.falha"| DLQ["pedidos.dlq"]
    end
```

### Topologia Oficial e Escolha de Exchange

| Componente AMQP | Nome no Projeto | Configuração | Papel |
| :--- | :--- | :--- | :--- |
| Exchange Principal | `pedidos.exchange` | `type: direct`, `durable: true` | Roteamento determinístico por Routing Key exata |
| Routing Key Principal | `pedido.criado` | — | Liga `pedidos.exchange` à fila principal |
| Fila Principal | `pedidos.processamento.queue` | `durable: true`, `x-dead-letter-exchange: pedidos.dlx`, `x-dead-letter-routing-key: pedido.falha` | Retém pedidos aguardando o Worker |
| Dead Letter Exchange | `pedidos.dlx` | `type: direct`, `durable: true` | Recebe automaticamente mensagens rejeitadas ou expiradas |
| Dead Letter Routing Key | `pedido.falha` | — | Liga `pedidos.dlx` à DLQ |
| Dead Letter Queue | `pedidos.dlq` | `durable: true` | Armazena pedidos com falha para auditoria/reprocessamento |

#### Tabela Comparativa dos Tipos de Exchange (Luan)

| Tipo de Exchange | Critério de Roteamento | Caso de Uso Típico | Adotado no Projeto? |
| :--- | :--- | :--- | :---: |
| **`direct`** | Igualdade exata entre `Routing Key` e `Binding Key` | Filas de processamento dedicadas e DLX | **Sim** (`pedidos.exchange` e `pedidos.dlx`) |
| **`fanout`** | Ignora `Routing Key`; copia para todas as filas ligadas | Broadcast / Pub/Sub para múltiplos interessados | Não |
| **`topic`** | Padrões hierárquicos com wildcards `*` (1 palavra) e `#` (0 ou mais) | Eventos segmentados por região/domínio (`pedido.*.sp`) | Não |
| **`headers`** | Combinação de atributos no cabeçalho (`x-match: all` ou `any`) | Roteamento complexo por metadados não textuais | Não |

---

## 2. Pré-requisitos

- **Node.js 20+** (testado em `v24.19.0`) e **npm 10+**
- **Conta gratuita no CloudAMQP** (plano *Little Lemur*) **ou** **Docker / Docker Compose** para rodar o RabbitMQ localmente
- Navegador moderno para abrir o Painel Web da Demo ao Vivo (`http://localhost:3000`)

---

## 3. Passo a Passo Reproduzível (Máquina Limpa)

### Opção A — Rodar Localmente Conectado ao CloudAMQP (PaaS Recomendado)

1. **Clone o repositório e instale as dependências:**
   ```bash
   git clone https://github.com/CassianoMn/pedidos-paas-rabbitmq.git
   cd pedidos-paas-rabbitmq
   npm install
   ```

2. **Crie a instância no CloudAMQP:**
   - Acesse [cloudamqp.com](https://www.cloudamqp.com/), crie uma instância no plano gratuito **Little Lemur**.
   - Copie a **AMQP URL** no formato `amqps://usuario:senha@host.rmq.cloudamqp.com/vhost`.

3. **Configure as variáveis de ambiente:**
   ```bash
   cp .env.example .env
   ```
   No Windows PowerShell:
   ```powershell
   Copy-Item .env.example .env
   ```
   Edite o `.env` e cole sua URL real em `AMQP_URL=...` (jamais versione o arquivo `.env`).

4. **Execute a suíte de testes unitários e de integração:**
   ```bash
   npm test
   ```

5. **Inicie o Consumer/Worker em um terminal:**
   ```bash
   npm run start:consumer
   ```

6. **Inicie o Producer (API + Painel Web) em um segundo terminal:**
   ```bash
   npm run start:producer
   ```

7. **Acesse o Painel Web da Demo:**
   - Abra `http://localhost:3000` no navegador.

---

### Opção B — Rodar 100% Local com Docker Compose (Plano B Offline)

Se quiser subir RabbitMQ + Producer + Consumer sem depender de internet:

```bash
docker compose up --build
```
- Painel Web / API Producer: `http://localhost:3000`
- Saúde e controle do Worker (`pause`/`resume`): `http://localhost:3001/health`
- RabbitMQ Management UI local: `http://localhost:15672` (usuário `guest` / senha `guest`)

---

### Opção C — Deploy em PaaS (Render + CloudAMQP)

O arquivo [render.yaml](render.yaml) define os dois serviços (`pedidos-producer-api` e `pedidos-consumer-worker`) prontos para *Blueprint* no Render:
1. Conecte o repositório GitHub no Render via **New → Blueprint**.
2. Informe a variável secreta `AMQP_URL` (`amqps://...` do CloudAMQP) para ambos os serviços.
3. No Worker (`pedidos-consumer-worker`), o Render injeta automaticamente `PORT` e ativa `GET /health`, `POST /control/pause` e `POST /control/resume` para pausar o consumo ao vivo durante a Cena 3 sem precisar desligar o container.

---

## 4. Endpoints da API e Scripts da Demonstração ao Vivo

| Método & Rota | Status Esperado | Finalidade |
| :--- | :---: | :--- |
| `GET /api/health` | `200 OK` | Status da conexão AMQPS, avisos TLS, topologia e contagem das filas |
| `POST /api/pedidos` | `202 Accepted` | Enfileira pedido persistente (`deliveryMode: 2`) e responde imediatamente |
| `POST /api/pedidos/sincrono` | `201 Created` | Executa comprovante + e-mail na hora (comparativo de latência do Slide 24) |
| `POST /api/pedidos/lote` | `202 Accepted` | Dispara rajada de `1..100` pedidos para simular pico de carga (Cena 3) |
| `GET /api/dlq/peek?limit=10` | `200 OK` | Lê mensagens estacionadas em `pedidos.dlq` sem removê-las (Cena 4) |
| `GET /api/events` | `200 OK` | Stream SSE em tempo real para o painel web |

### Scripts Prontos (Terminal / Postman)
- **Fluxo feliz (Cena 2):** `npm run demo:single`
- **Comparativo Síncrono vs. Assíncrono (Slide 24):** `npm run demo:compare`
- **Rajada de 25 pedidos (Cena 3):** `npm run demo:burst`
- **Falha controlada e inspeção da DLQ (Cena 4):** `npm run demo:fail`
- **Inspecionar / Reprocessar DLQ via CLI:** `npm run dlq:inspect` e `npm run dlq:reprocess`
- **Coleção Postman:** [scripts/postman-collection.json](scripts/postman-collection.json)
- **Scripts curl / PowerShell:** [scripts/demo-curl.ps1](scripts/demo-curl.ps1) e [scripts/demo-curl.sh](scripts/demo-curl.sh)

Roteiro completo das 4 cenas e guia de ensaio em [docs/roteiro-demo-e-ensaio.md](docs/roteiro-demo-e-ensaio.md).

---

## 5. Estrutura do Repositório

```text
Seminario2_TEES/
├── README.md
├── package.json
├── .env.example
├── .gitignore
├── Dockerfile.producer
├── Dockerfile.consumer
├── docker-compose.yml
├── render.yaml
├── src/
│   ├── config/
│   │   ├── env.js                 # Leitura de .env, mascaramento de senha e alerta TLS
│   │   ├── topology.js            # Exchanges, filas duráveis, DLX e bindings
│   │   └── rabbitmq.js            # Singleton Connection + ConfirmChannel + reconexão
│   ├── domain/
│   │   ├── orderSchema.js         # Validação e construção de pedidos
│   │   └── orderProcessor.js      # Trabalho pesado simulado e regras de falha controlada
│   ├── producer/
│   │   ├── publisher.js           # Publicação persistente com Publisher Confirms
│   │   ├── app.js                 # API REST Express + SSE + arquivos estáticos
│   │   └── server.js              # Entrypoint do Producer
│   ├── consumer/
│   │   ├── messageHandler.js      # Manual ACK, tratamento de erro e NACK (requeue=false)
│   │   ├── worker.js              # Entrypoint do Worker com Prefetch + controle HTTP opcional
│   │   └── dlqInspector.js        # CLI para inspecionar e reprocessar pedidos.dlq
│   └── public/                    # Painel Web interativo da demonstração ao vivo
├── scripts/
│   ├── demo-requests.js           # CLI Node para Cenas 2, 3, 4 e comparativo
│   ├── demo-curl.ps1              # Comandos PowerShell prontos
│   ├── demo-curl.sh               # Comandos bash/curl prontos
│   ├── postman-collection.json    # Coleção Postman v2.1
│   └── export-slides-pdf.ps1      # Exporta docs/slides.html para docs/slides.pdf
├── tests/                         # Suíte automatizada (node:test + assert)
└── docs/
    ├── slides.html                # Apresentação completa (29 slides)
    ├── slides.pdf                 # PDF congelado dos 29 slides
    ├── divisao-slides.txt         # Divisão oficial dos slides por integrante
    ├── guia-visual-slides.md      # Padrão visual dos 29 slides
    ├── referencias-oficiais.md    # Links oficiais RabbitMQ, CloudAMQP e NIST
    ├── roteiros-fala.md           # Roteiro cronometrado dos 6 integrantes
    ├── roteiro-demo-e-ensaio.md   # Roteiro das 4 cenas + tabela de ensaio
    ├── diagramas/                 # Diagramas Mermaid (.mmd)
    └── prints/                    # Capturas reais do painel, logs e DLQ
```

---

## 6. Prints do Sistema Funcionando (`docs/prints/`)

> Checklist de evidências em [docs/prints/README.md](docs/prints/README.md) (incluindo o vídeo opcional do Plano B).

### 6.1. Painel CloudAMQP — Topologia e Filas
Management UI no CloudAMQP exibindo o `vhost`, as exchanges (`pedidos.exchange` e `pedidos.dlx`) e as filas (`pedidos.processamento.queue` e `pedidos.dlq`) configuradas.

![Painel CloudAMQP com topologia e filas](docs/prints/01-cloudamqp-painel-topologia.png)

### 6.2. Painel Web — Fluxo Feliz e Comparativo Síncrono vs. Assíncrono
Painel Web demonstrando a resposta imediata `202 Accepted` no fluxo assíncrono em contraste com o bloqueio `201 Created` do endpoint síncrono.

![Painel Web fluxo feliz e comparativo](docs/prints/02-painel-web-fluxo-feliz.png)

### 6.3. Rajada de Carga — Fila Retendo Mensagens (Cena 3)
Acúmulo de mensagens em estado `Ready` na fila `pedidos.processamento.queue` com o Worker pausado e esvaziamento controlado com `Prefetch=1` ao retomar o consumo.

![Rajada de carga com fila retendo mensagens](docs/prints/03-rajada-fila-retendo-mensagens.png)

### 6.4. Terminal do Consumer Worker — Logs de ACK e NACK
Execução do Worker em tempo real registrando confirmações (`[Worker][ACK]`) e rejeições sem reenfileiramento (`[Worker][NACK -> DLQ]` com `requeue=false`).

![Terminal do Consumer Worker com logs de ACK e NACK](docs/prints/04-terminal-worker-ack-e-nack.png)

### 6.5. Dead Letter Queue (DLQ) — Payload e Cabeçalho `x-death`
Mensagem estacionada em `pedidos.dlq` com metadados de falha e cabeçalho `x-death`, pronta para auditoria ou reprocessamento.

![Inspeção da DLQ com payload e cabeçalho x-death](docs/prints/05-dlq-payload-inspecionado.png)

---

## 7. Erros Encontrados no Caminho e Como Resolvemos

1. **Erro de conexão TLS no CloudAMQP (`amqp://` vs `amqps://`)**
   - **Sintoma:** Timeout ou rejeição de handshake ao tentar conectar no host `.rmq.cloudamqp.com` usando `amqp://`.
   - **Causa:** Instâncias gerenciadas do CloudAMQP exigem conexão criptografada via TLS (`amqps://`, porta 5671).
   - **Solução:** Adicionamos validação preventiva em `src/config/env.js` (`tlsWarning`) alertando quando um host CloudAMQP está sem `amqps://`, e documentamos o protocolo seguro no `.env.example`.

2. **`PRECONDITION_FAILED` (406) ao redeclarar fila com parâmetros divergentes**
   - **Sintoma:** Canal fechado pelo broker ao subir o Consumer depois de testar a fila manualmente no painel sem argumentos de DLX.
   - **Causa:** No RabbitMQ, se a fila já existe como não-durável ou sem `x-dead-letter-exchange`, uma nova chamada `assertQueue` com argumentos diferentes é rejeitada pelo protocolo AMQP.
   - **Solução:** Centralizamos a topologia em um único módulo compartilhado (`src/config/topology.js`) usado tanto pelo Producer quanto pelo Worker, garantindo 100% de consistência.

3. **Risco de atingir o limite de conexões/canais no plano free (*Little Lemur*)**
   - **Sintoma:** Plano gratuito do CloudAMQP limita a **20 conexões simultâneas**; abrir uma conexão por requisição HTTP esgota o broker em segundos durante uma rajada.
   - **Causa:** Antipadrão de instanciar `amqplib.connect()` dentro da rota do Express.
   - **Solução:** Implementamos `RabbitMQManager` como singleton com **1 única Connection TCP** + `ConfirmChannel` reutilizado por processo e `heartbeat=60`.

4. **Loop infinito de reprocessamento ao falhar no Worker (`requeue: true`)**
   - **Sintoma:** Um pedido com erro voltava imediatamente para a cabeça da fila e travava o Consumer com `Prefetch=1` repetindo o mesmo erro indefinidamente.
   - **Causa:** Uso de `channel.nack(msg, false, true)` em erros permanentes de validação/regra de negócio.
   - **Solução:** Configuramos `channel.nack(msg, false, false)` no `messageHandler.js`, roteando a falha definitivamente para `pedidos.dlx` → `pedidos.dlq` sem interromper os próximos pedidos.

5. **Cold start e pausa do Worker em ambiente PaaS gratuito**
   - **Sintoma:** Serviços gratuitos no Render hibernam após inatividade e não permitem SSH direto para dar `Ctrl+C` no Worker na Cena 3.
   - **Causa:** Limite natural de instâncias free tier em PaaS.
   - **Solução:** Incluímos endpoint leve de controle no Worker (`POST /control/pause` e `/control/resume`) para pausar o consumo ao vivo e incluímos aquecimento no checklist pré-apresentação + `docker-compose.yml` como Plano B local.

---

## 8. Referências Oficiais

- Definição de PaaS — **NIST SP 800-145**: https://csrc.nist.gov/pubs/sp/800/145/final
- **RabbitMQ — AMQP 0-9-1 Concepts**: https://www.rabbitmq.com/tutorials/amqp-concepts
- **RabbitMQ — Connections & Channels**: https://www.rabbitmq.com/docs/connections · https://www.rabbitmq.com/docs/channels
- **RabbitMQ — Virtual Hosts**: https://www.rabbitmq.com/docs/vhosts
- **RabbitMQ — Consumer Acknowledgements & Publisher Confirms**: https://www.rabbitmq.com/docs/confirms
- **RabbitMQ — Consumer Prefetch (QoS)**: https://www.rabbitmq.com/docs/consumer-prefetch
- **RabbitMQ — Dead Letter Exchanges (DLX)**: https://www.rabbitmq.com/docs/dlx
- **RabbitMQ — TLS (`amqps://`)**: https://www.rabbitmq.com/docs/ssl
- **CloudAMQP Docs & Node.js Guide**: https://www.cloudamqp.com/docs/nodejs.html
- Lista completa comentada em [docs/referencias-oficiais.md](docs/referencias-oficiais.md).
