# Roteiros de Fala Cronometrados — Pedidos PaaS · RabbitMQ

**Meta de apresentação dos slides:** ~46 minutos (6 integrantes × 7 a 8 min) + ~14 minutos de Demonstração ao Vivo = **~60 minutos totais**.

---

## 1. Eduardo de Jesus Santos — Slides 1 a 6 (~8 min)
*Tema: Capa, Agenda, PaaS, RabbitMQ como PaaS e Core AMQP 0-9-1*

- **Slide 1 (Capa — ~30s):**
  > "Boa noite, pessoal. Nós somos o grupo de PaaS apresentando o projeto **Pedidos PaaS · RabbitMQ**. Hoje vamos conectar a teoria oficial do protocolo AMQP 0-9-1 com um sistema real de pedidos em nuvem rodando ao vivo."
- **Slide 2 (Agenda do Seminário — ~45s):**
  > "Para guiar nossa apresentação, dividimos o seminário em 4 etapas: primeiro fechamos a base PaaS e o núcleo do RabbitMQ; em seguida vemos roteamento, confiabilidade e DLQ; depois entramos no projeto real de pedidos; e encerramos com uma demonstração ao vivo em 4 cenas."
- **Slide 3 (PaaS e RabbitMQ Gerenciado — ~2m):**
  > "Segundo o NIST (SP 800-145), enquanto em IaaS você administra máquina virtual, sistema operacional e patches, e em SaaS você consome o produto pronto, no PaaS você foca nas filas e no código sem gerenciar servidor."
  > "Usando RabbitMQ como PaaS no CloudAMQP, ganhamos TLS pronto e painel web em minutos, mas assumimos trade-offs reais: limite de 20 conexões no free tier e atenção a vendor lock-in."
- **Slide 4 (Modelo AMQP 0-9-1 — ~1m45s):**
  > "Imagine uma agência dos correios: o Producer envia o envelope; a **Exchange** faz a triagem; o **Binding** é a regra que encaminha para a caixa postal certa (**Queue**); e o **Consumer** entrega o resultado. Regra de ouro oficial: o Producer nunca publica direto na fila."
- **Slide 5 (Connections vs. Channels — ~1m45s):**
  > "Abrir uma conexão TCP com TLS a cada requisição HTTP é como construir uma rodovia exclusiva para cada carro — caro e esgota o plano gratuito. No AMQP abrimos um único túnel TCP longo por processo e passamos várias faixas leves chamadas **Channels** por dentro."
- **Slide 6 (Virtual Hosts / vhosts e Gancho — ~1m15s):**
  > "Os **Virtual Hosts** funcionam como apartamentos isolados no mesmo prédio do CloudAMQP: separam usuários, exchanges e filas sem colisão de nomes. Agora que sabemos como a infraestrutura se organiza, o **Luan** mostra como a Exchange decide para qual fila vai cada mensagem."

---

## 2. Luan de Santana Costa — Slides 7 a 11 (~8 min)
*Tema: Exchanges, Roteamento e Padrões de Mensageria*

- **Slide 7 (Mecanismo de Roteamento — ~1m30s):**
  > "Obrigado, Eduardo. O Producer carimba a mensagem com uma **Routing Key**. A Exchange compara essa etiqueta com a **Binding Key** de cada fila ligada a ela. Se combinar, o portão abre e a mensagem entra; se nenhuma combinar, a mensagem é descartada."
- **Slide 8 (Exchanges Direct e Fanout — ~1m45s):**
  > "A **Direct Exchange** funciona como chave exata: `pedido.criado` entra apenas na fila principal e `pedido.falha` vai direto para a DLQ. Já a **Fanout Exchange** age como um megafone: ignora a chave e copia a mensagem para todas as filas conectadas — é a mais rápida do RabbitMQ."
- **Slide 9 (Exchanges Topic e Headers — ~2m):**
  > "Na **Topic Exchange**, usamos chaves hierárquicas separadas por ponto como `pedido.criado.sp` e dois curingas: `*` casa exatamente uma palavra e `#` casa zero ou mais palavras. Já a **Headers Exchange** ignora a chave e olha atributos do cabeçalho com `x-match: all` ou `any`."
- **Slide 10 (Work Queues vs. Publish/Subscribe — ~1m30s):**
  > "Na prática usamos dois padrões oficiais: **Work Queues**, onde vários Workers dividem tarefas de uma única fila sem repetir pedidos — padrão do nosso projeto — e **Publish/Subscribe**, onde várias filas recebem cópias independentes do mesmo evento."
- **Slide 11 (Tabela Comparativa e Gancho — ~1m15s):**
  > "Este quadro resume quando usar cada Exchange. No nosso sistema validamos `Direct` para manter previsibilidade entre a fila principal e a DLQ. Mas rotear bem não basta se a mensagem se perder no meio do caminho — quem explica confiabilidade agora é o **Paulo Arthur**."

---

## 3. Paulo Arthur Ribeiro Santos — Slides 12 a 16 (~8 min)
*Tema: Confiabilidade, Resiliência e Segurança em PaaS*

- **Slide 12 (Message Acknowledgments — ~1m45s):**
  > "Valeu, Luan. No modo `auto-ack`, o RabbitMQ apaga o pedido assim que o entrega na rede. Se o Worker cair no meio, o pedido some. Por isso usamos **manual ack (`noAck: false`)**: só damos `basic.ack` após concluir. Se houver erro definitivo, chamamos `basic.nack` com `requeue: false`, evitando loop infinito."
- **Slide 13 (Durabilidade, Persistência e Confirms — ~1m45s):**
  > "Para sobreviver a reinicializações usamos 3 escudos: filas e exchanges com `durable: true`, mensagens gravadas em disco com `deliveryMode: 2` e **Publisher Confirms** (`waitForConfirms()`), garantindo recibo do broker antes da API responder `202`."
- **Slide 14 (Controle de Fluxo com Prefetch / QoS — ~1m30s):**
  > "Sem Prefetch, o broker despeja todos os pedidos de uma rajada no primeiro Worker e deixa os demais ociosos. Com `prefetch(1)`, cada Worker segura apenas um pedido por vez e só recebe o próximo após confirmar o atual."
- **Slide 15 (Dead Letter Exchanges e DLQ — ~1m45s):**
  > "Quando um pedido falha e recebe `NACK` com `requeue: false`, o RabbitMQ desvia essa mensagem da esteira principal para a **Dead Letter Exchange (`pedidos.dlx`)** e a estaciona na **DLQ (`pedidos.dlq`)** com o cabeçalho `x-death`, mantendo os pedidos saudáveis fluindo."
- **Slide 16 (Segurança em PaaS e Gancho — ~1m15s):**
  > "Em nuvem trafegamos pela internet pública, então usamos túnel criptografado **`amqps://`** na porta 5671 e mantemos credenciais apenas em variáveis de ambiente (`AMQP_URL`), nunca hardcoded no GitHub. Agora o **Cassiano** abre a implementação real do projeto."

---

## 4. Cassiano Menezes Silva Santos — Slides 17 a 20 (~7 min)
*Tema: Problema Real, Arquitetura do Sistema de Pedidos e Infraestrutura PaaS*

- **Slide 17 (O Problema Real Antes do RabbitMQ — ~1m45s):**
  > "Obrigado, Paulo. No nosso sistema de **Pedidos de E-commerce**, o checkout tradicional gerava comprovante e enviava e-mail dentro da própria requisição HTTP. O usuário ficava preso por cerca de 2 segundos e qualquer falha externa ou pico de acessos gerava timeouts."
- **Slide 18 (Arquitetura da Solução e Topologia — ~2m):**
  > "Com o RabbitMQ, a API Producer responde `202 Accepted` em poucos milissegundos e publica em `pedidos.exchange` (`direct`) com chave `pedido.criado` rumo a `pedidos.processamento.queue`. Falhas são desviadas pelo `pedidos.dlx` para `pedidos.dlq`, com topologia única definida em `src/config/topology.js`."
- **Slide 19 (Provisionamento PaaS: CloudAMQP + Render — ~1m45s):**
  > "Provisionamos o broker no **CloudAMQP** (plano Little Lemur com TLS) e o blueprint no **Render** (`render.yaml`) separando Producer API e Consumer Worker, além de um `docker-compose.yml` local como Plano B offline."
- **Slide 20 (Desacoplamento e Gancho — ~1m30s):**
  > "A fila funciona como reservatório amortecedor contra picos: mesmo se o Worker reiniciar, a API segue operando e podemos escalar múltiplos Workers sem mexer no checkout. Agora o **Luidy** detalha o código do Producer."

---

## 5. Luidy Vitor dos Santos — Slides 21 a 24 (~7 min)
*Tema: Implementação do Producer (API Express + amqplib)*

- **Slide 21 (Papel do Producer — ~1m30s):**
  > "Valeu, Cassiano. Nossa API em Node.js + Express recebe `POST /api/pedidos`, valida cliente e itens e delega o trabalho pesado para o RabbitMQ. Também criamos rotas de comparação síncrona (`/sincrono`) e de rajada (`/lote`) para a demo ao vivo."
- **Slide 22 (Conexão Segura e Reutilização — ~2m):**
  > "No `RabbitMQManager`, mantemos uma única `Connection` TLS com `heartbeat=60` e um `ConfirmChannel` compartilhado por todo o processo, além de reconexão automática com backoff exponencial caso a conexão caia."
- **Slide 23 (Publicação Persistente e Resposta 202 — ~2m):**
  > "No `OrderPublisher`, publicamos o JSON com `persistent: true`, `deliveryMode: 2` e `await channel.waitForConfirms()`. Assim que o CloudAMQP confirma, respondemos **`202 Accepted`** com o `pedidoId` sem bloquear o usuário."
- **Slide 24 (Comparativo Síncrono vs. Assíncrono e Gancho — ~1m30s):**
  > "Nos testes do projeto, a rota síncrona leva ~2.000 ms enquanto a rota com RabbitMQ responde entre 15 e 40 ms — um ganho de até 100 vezes na percepção do cliente. Agora o **Luiz Augusto** mostra o Worker processando e tratando falhas."

---

## 6. Luiz Augusto Farias Hora — Slides 25 a 29 (~8 min)
*Tema: Consumer/Worker, DLQ, Observabilidade, Erros Reais e Encerramento*

- **Slide 25 (Consumer/Worker com Prefetch e Manual ACK — ~1m45s):**
  > "Obrigado, Luidy. O `Consumer Worker` conecta em processo separado, configura `channel.prefetch(1)` e inicia o consumo com `noAck: false`. Também incluímos rotas `/control/pause` e `/control/resume` para pausar o consumo ao vivo na Cena 3."
- **Slide 26 (Fluxo ACK vs. NACK para DLQ — ~1m45s):**
  > "No `messageHandler`, pedidos válidos recebem `channel.ack(msg)` após gerar comprovante e notificar. Já pedidos com `simularFalha: true`, e-mail `@erro.local`, valor zerado ou JSON corrompido recebem `channel.nack(msg, false, false)` e vão direto para a `pedidos.dlq`."
- **Slide 27 (Observabilidade no Painel — ~1m15s):**
  > "Monitoramos tudo em 3 camadas: gráficos e filas no Management UI do CloudAMQP, nosso Painel Web em tempo real via SSE com inspeção da DLQ, e comandos CLI `dlq:inspect` e `dlq:reprocess`."
- **Slide 28 (Erros Reais Encontrados no Caminho — ~1m45s):**
  > "Documentamos 4 erros reais enfrentados: falha TLS usando `amqp://` em vez de `amqps://`, `PRECONDITION_FAILED` por redeclarar fila sem os mesmos argumentos DLX, cuidado com o teto de 20 conexões do plano gratuito e loop infinito antes de trocar `requeue` para `false`."
- **Slide 29 (Conclusão e Chamada para Demo ao Vivo — ~1m30s):**
  > "Fechando: RabbitMQ em PaaS resolve latência, picos e falhas isoladas com simplicidade, mas não substitui CRUD síncrono direto nem ferramentas de streaming de log longo como Kafka. Vamos agora para a **Demonstração ao Vivo** nas 4 cenas!"
