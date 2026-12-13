# Guia Visual de Padronização dos Slides (Pedidos PaaS · RabbitMQ)

Este guia consolida as 6 diretrizes visuais e pedagógicas aplicadas aos 29 slides do seminário:

1. **Identidade Clara e Fixa**:
   - Nome oficial do projeto (**Pedidos PaaS · RabbitMQ**) em destaque na Capa (Slide 1) e fixo no rodapé esquerdo de todos os 29 slides.

2. **Agenda na Abertura (Slide 2)**:
   - Roteiro completo apresentado logo após a capa, organizando a jornada em 4 blocos visuais (Base PaaS/AMQP, Rotas/Segurança, Projeto Real e Demo ao Vivo), sem minutagem nos slides.

3. **Estética Sóbria com Destaque Laranja RabbitMQ (`#FF6600`)**:
   - Capa e encerramento em azul-ardósia profundo (`#0B1220`); conteúdo em fundo limpo (`#FFFFFF` / `#F8FAFC`) com bastante respiro visual.
   - Estados semânticos contidos: Verde (`#15803D`) para `ACK` / `202` e Vermelho (`#B91C1C`) para `NACK` / `DLQ` / fluxo síncrono lento.

4. **Alta Legibilidade para Projetor**:
   - Títulos entre `36px` e `44px` (`38px` padrão), tópicos e cards entre `22px` e `26px`, e blocos de código enxutos entre `18px` e `20px` (`18.5px` padrão em `JetBrains Mono`).

5. **Síntese Rigorosa**:
   - Máximo de **3 a 4 bullets curtos por slide** sem paredes de texto; o detalhamento completo fica reservado aos roteiros de fala (`docs/roteiros-fala.md`).

6. **Arquitetura Intuitiva (Infográficos SVG)**:
   - Nada de diagramas UML densos nos slides: uso de infográficos e metáforas visuais em SVG (envelopes/correios, túnel TCP, apartamentos multi-tenant, portões de roteamento, escudos de durabilidade e esteira com baia DLQ), mantendo os diagramas Mermaid técnicos no `README.md`.
