# Tarot da Lua 🌙

Site de leituras de tarot online, reconstruído como projeto standalone,
pronto para hospedar fora do Muse. Primeira pergunta grátis; depois,
leituras pagas via **Stripe Checkout** (Pix, crédito e débito).

## O que tem

- **Cadastro obrigatório** para qualquer leitura (sem tiragem avulsa).
  Login com e-mail/senha, “Esqueci minha senha” com código de 6 dígitos
  por e-mail (válido 30 min; envio configurável — veja `.env.example`).
- **Preços (BRL) — escada por carta:** 1ª pergunta grátis (1 carta,
  1 por conta) · R$ 2,50 por 1 carta · R$ 4,99 por 3 cartas
  (R$ 1,66/carta) · R$ 7,90 pela Tiragem do Caminho, 5 cartas
  (R$ 1,58/carta) · R$ 15,00 pela Cruz Celta completa, 10 cartas
  (R$ 1,50/carta). Cada cartão mostra a conta do seu preço.
- **Guia de cartas:** as 78 cartas com busca, filtro por naipe/Arcano
  Maior e significados normal e invertido (`GET /api/deck`).
- **Carta do dia:** 1 carta grátis por dia por conta, determinística
  (mesma carta o dia inteiro, fuso America/Fortaleza), guardada no
  servidor (`GET /api/card-of-day`).
- **Clube da Lua:** R$ 14,90 por 30 dias, com cota de 8 leituras
  “Mais uma Pergunta” por mês corrido (não acumula, sem renovação
  automática; ativa só após confirmação do Stripe).
- **Baralho completo de 78 cartas** (Rider-Waite, sorteio aleatório),
  cartas aesthetic: moldura dourada dupla, selo “Invertida” (arte girada),
  animação de revelação 3D, brilho dourado.
- **“Baixar a leitura em imagem”**: gera um pôster PNG (1080 px) com as
  cartas e a leitura completa.
- **WhatsApp:** campo opcional no pedido + botão que abre `wa.me` com o
  texto completo da leitura.
- **Postar no X:** botão que abre `twitter.com/intent/tweet` com carta,
  pergunta, código de indicação e a URL pública do site
  (`PUBLIC_SITE_URL` — configure-a, senão o post sai só com o código).
- **Indicação:** cada conta tem um código `LUA-XXXXXX`. O amigo cria
  conta com o código **e** faz a primeira leitura grátis para qualificar.
  A cada 3 amigos qualificados, quem indicou ganha **1 crédito de
  leitura grátis, 1 vez a cada 15 dias** — créditos extras ficam
  guardados e liberam automaticamente após 15 dias.
- **CTA pós-leitura grátis:** convite para nova tiragem paga; ao clicar
  em “Agora não”, a conta ganha **15% de desconto na primeira compra**,
  aplicado automaticamente no primeiro pedido pago (ex.: R$ 2,50 → R$ 2,13,
  também no valor enviado ao Stripe).
- **Políticas e regras** (página no site): base das tiragens (78 cartas,
  Rider-Waite, sorteio aleatório), aviso de que **tarot não é uma
  ciência**, proibição de conteúdo adulto (bloqueado no servidor, antes
  de qualquer cobrança) e política de reembolso completa.
- **Tela inicial “Início”**, fluida, otimizada para mobile (navegação
  inferior no celular, botões e campos grandes).
- **“Minhas tiragens”** para o cliente e **Painel do dono** com pedidos,
  receita e status (só o e-mail de `OWNER_EMAIL`).

## Rodar localmente

```bash
cd tarot-da-lua
cp .env.example .env   # edite com suas chaves (veja abaixo)
node server.js         # sem dependências — Node 18+
# abra http://localhost:3000
```

Sem `STRIPE_SECRET_KEY`, o site abre normalmente, a leitura grátis
funciona, e o pagamento pago retorna erro explicando que o Stripe não
está configurado — nada é cobrado.

## Variáveis de ambiente

| Variável | Para quê |
|---|---|
| `PORT` | Porta do servidor (padrão 3000) |
| `PUBLIC_SITE_URL` | URL pública do site (usada nos links do X/WhatsApp e no retorno do Stripe) |
| `STRIPE_SECRET_KEY` | Chave secreta Stripe (live: `sk_live_…`; teste: `sk_test_…`) |
| `STRIPE_PUBLISHABLE_KEY` | Chave pública Stripe (só informativa por enquanto) |
| `STRIPE_WEBHOOK_SECRET` | Segredo do webhook Stripe (opcional, mas recomendado) |
| `OWNER_EMAIL` | E-mail do dono — único que vê o Painel |
| `RESEND_API_KEY` | Envio do e-mail de recuperação de senha (Resend) |
| `EMAIL_FROM` | Remetente do e-mail de recuperação |
| `EMAIL_WEBHOOK_URL` | Alternativa ao Resend: webhook que recebe `{to,subject,text}` |

**Nunca** coloque chaves no código nem commite o arquivo `.env`.

## Como hospedar (recomendado)

### Opção A — Railway (mais simples para este projeto, com banco em arquivo)
1. Crie uma conta em https://railway.app e um projeto novo a partir
   deste repositório/pasta (deploy via GitHub ou CLI).
2. Em **Variables**, cadastre as variáveis da tabela acima.
3. Em **Settings → Networking**, gere um domínio (`*.up.railway.app`)
   ou ligue seu domínio próprio — esse será o `PUBLIC_SITE_URL`.
4. No Stripe, em **Developers → Webhooks**, crie um endpoint
   `https://SEU-DOMINIO/webhook/stripe` para o evento
   `checkout.session.completed` e copie o segredo para
   `STRIPE_WEBHOOK_SECRET`.
5. Faça um pedido de teste de R$ 2,50 e confirme que a leitura libera
   após o pagamento.

### Opção B — Vercel + banco externo
O servidor é Node puro e usa um arquivo JSON como banco (`data/db.json`),
que **não persiste entre deploys serverless**. Para Vercel, adapte o
`server.js` para um banco externo (ex.: Neon/Supabase Postgres ou
Upstash Redis) antes de subir, ou use a Vercel apenas para o frontend e
hospede o backend na Railway. Não recomendado sem essa adaptação.

> **Atenção:** o banco JSON é adequado para começar/testar. Em
> produção com volume, migre para Postgres/SQLite com persistência.

## Fluxo de pagamento (Stripe)

1. Cliente logado cria o pedido → status `pending`.
2. O servidor cria uma **Checkout Session** no Stripe (Pix + cartão,
   `price_data` em BRL, desconto de 15% já aplicado no `unit_amount`
   quando for a primeira compra).
3. O cliente paga na página segura do Stripe.
4. A leitura só é liberada quando o Stripe confirma o pagamento:
   via webhook (`checkout.session.completed`) ou pela verificação
   ao voltar para o site (`/api/orders/:id/verify`).

## O que ainda falta para colocar no ar

- [ ] Conta de hospedagem (Railway recomendada) + deploy deste projeto.
- [ ] Domínio próprio (opcional, mas recomendado) e `PUBLIC_SITE_URL`
      apontando para ele — sem isso, os posts no X/WhatsApp saem sem
      link clicável, só com o código de indicação.
- [ ] Chaves **live** do Stripe (`STRIPE_SECRET_KEY`,
      `STRIPE_PUBLISHABLE_KEY`) e webhook configurado.
- [ ] Provedor de e-mail (`RESEND_API_KEY`) para a recuperação de
      senha funcionar de verdade — sem ele, o código só vai para o
      log do servidor.
- [ ] Conta Stripe ativada (cobranças e saques liberados) na conta
      que vai receber — no caso do Vinícius, a conta “carcará co.”
      já estava ativada em 2026-12-05.
- [ ] Teste real de ponta a ponta: criar conta, 1ª pergunta grátis,
      pagar R$ 2,50, conferir a liberação da leitura e o reembolso
      de teste, se necessário.

## Estrutura

```
tarot-da-lua/
├── server.js          # backend Node (sem dependências): auth, pedidos, Stripe, indicação, desconto
├── tarot-data.js      # baralho Rider-Waite (78 cartas) + sorteio
├── public/
│   ├── index.html     # SPA: Início, pergunta, Minhas tiragens, Painel, Políticas
│   ├── styles.css     # visual aesthetic (ameixa + dourado), mobile-first
│   └── app.js         # login, pedidos, pôster PNG, WhatsApp, X, indicação
├── data/db.json       # banco JSON (criado na 1ª execução)
├── .env.example
└── README.md
```
