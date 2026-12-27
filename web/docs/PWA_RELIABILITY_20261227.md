# Cartaralho — PWA e resiliência (27/12/2026)

A atualização mantém o jogo v1.5.3 e a linhagem existente, com o identificador
de build `pwa-reliability-20261227` em `/api/version`. Não muda as regras,
a economia, o baralho ou o schema.

- PWA instalável em modo standalone, ícones Android e Apple, fallback offline
  com tentativa de reconexão. O service worker não armazena HTML do jogo, API,
  mão do jogador ou scripts antigos: partidas continuam exclusivamente online.
- Erros transitórios não apagam o token; apenas sessão rejeitada (401/403).
- Inicialização do Pusher tem retry e recuperação após falha. Quando a conexão em tempo real não está inscrita, um snapshot HTTP autenticado sincroniza jogadores, rodadas e resultados, sem cache nem exposição das mãos; a consulta para assim que o Pusher volta.
- Ações de jogo e sala usam a identidade autenticada; próximas rodadas
  respeitam o período de resultado, com proteção de concorrência já existente.
- Fontes Outfit e Inter hospedadas no próprio app (licenças OFL incluídas);
  botão Fechar do Mercado Paralelo acessível mesmo com atraso de fonte.

## Testes
`npm test` (web), suites de browser acceptance e multiplayer simulado
e teste dedicado do PWA em viewport de celular. O teste real multiplayer
usa apenas o ambiente QA isolado; a produção não permite contas QA.
