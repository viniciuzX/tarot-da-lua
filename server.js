// Tarot da Lua — servidor standalone (Node.js, sem dependências externas)
// Rode:  node server.js   (veja README.md e .env.example)
// Banco: JSON em ./data/db.json (troque por Postgres/SQLite em produção).
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { buildDeck, drawCards } = require('./tarot-data');

const PORT = process.env.PORT || 3000;
const PUBLIC_SITE_URL = (process.env.PUBLIC_SITE_URL || `http://localhost:${PORT}`).replace(/\/$/, '');
const STRIPE_SECRET_KEY = process.env.STRIPE_SECRET_KEY || '';
const STRIPE_PUBLISHABLE_KEY = process.env.STRIPE_PUBLISHABLE_KEY || '';
const OWNER_EMAIL = (process.env.OWNER_EMAIL || '').toLowerCase();
const DB_PATH = path.join(__dirname, 'data', 'db.json');
const DECK = buildDeck();
if (DECK.length !== 78) throw new Error('Baralho incompleto: ' + DECK.length);

// Serviços — matriz aprovada (versão do Muse, com o "toque"):
// escada por carta: R$ 2,50/1 · R$ 4,99/3 (R$ 1,66) · R$ 7,90/5 (R$ 1,58) · R$ 15,00/10 (R$ 1,50).
// kind 'paid' = leitura entregue após confirmação do Stripe. kind 'plan' = Clube da Lua.
const SERVICES = {
  free:    { id: 'free',    name: 'Primeira Pergunta Grátis', tagline: 'Sua primeira pergunta, por conta da casa', priceNote: 'Grátis de verdade, sem cartão: é o convite da casa para você conhecer as cartas. Uma por conta.', priceCents: 0,    cards: 1,  kind: 'free', positions: ['A resposta'], purchasable: true },
  single:  { id: 'single',  name: 'Mais uma Pergunta',        tagline: 'Uma carta, uma resposta clara', priceNote: 'Menos que um cafezinho (R$ 2,50): o preço de entrada para uma resposta direta, sem compromisso.', priceCents: 250,  cards: 1,  kind: 'paid', positions: ['A resposta'], purchasable: true },
  pack3:   { id: 'pack3',   name: 'Pacote de 3 Perguntas',    tagline: 'Três cartas, três ângulos da sua questão', priceNote: 'A conta fecha: 3 cartas por R$ 4,99 sai a R$ 1,66 por carta — bem menos que os R$ 2,50 da carta avulsa.', priceCents: 499,  cards: 3,  kind: 'paid', positions: ['O que ficou para trás', 'O momento presente', 'O que vem a seguir'], purchasable: true },
  caminho: { id: 'caminho', name: 'Tiragem do Caminho',       tagline: 'Cinco cartas, o mapa da sua questão', priceNote: '5 cartas por R$ 7,90 = R$ 1,58 por carta: fica entre o pacote de 3 (R$ 4,99) e a completa (R$ 15,00), e o preço por carta continua caindo conforme a tiragem aprofunda.', priceCents: 790, cards: 5, kind: 'paid', positions: ['A situação', 'O obstáculo', 'O que ficou para trás', 'Sua força', 'O conselho das cartas'], purchasable: false },
  celtic:  { id: 'celtic',  name: 'Tiragem Completa — Cruz Celta', tagline: 'Dez cartas, a leitura mais profunda', priceNote: '10 cartas por R$ 15,00 = R$ 1,50 por carta, o menor preço por carta do site — é a leitura mais profunda e a mais econômica por carta.', priceCents: 1500, cards: 10, kind: 'paid', positions: ['A situação', 'O desafio', 'A base', 'O passado recente', 'O objetivo', 'O futuro próximo', 'Você', 'O ambiente', 'Esperanças e receios', 'O desfecho'], purchasable: true },
  clube:   { id: 'clube',   name: 'Clube da Lua',             tagline: 'Para quem consulta as cartas toda semana', priceNote: 'A conta é simples: 8 leituras de uma pergunta, avulsas, custariam R$ 20,00 (8 × R$ 2,50). No Clube da Lua, as mesmas 8 leituras saem por R$ 14,90 no mês — você economiza R$ 5,10, cerca de 25%.', priceCents: 1490, cards: 0, kind: 'plan', positions: [], purchasable: true },
};
// Clube da Lua: cada mensalidade confirmada libera 30 dias e cota de 8 leituras
// "Mais uma Pergunta" por mês corrido (fuso America/Fortaleza). Sem renovação
// automática; a cota não acumula e não combina com crédito de indicação nem
// com o desconto de primeira compra.
const PLAN = { id: 'clube', name: 'Clube da Lua', priceCents: 1490, monthlyQuota: 8, periodDays: 30 };
const REFERRAL_CYCLE_DAYS = 15;
const REFERRAL_FRIENDS_PER_CREDIT = 3;
const ADULT_WORDS = ['sexo explícito','pornô','porno','erótico','erotico','nudez','nu explícito','conteúdo adulto','conteudo adulto','sexo oral','sexo anal','masturbação','masturbacao','fetiche','escort','garota de programa','porn','xxx','erotic','nude explicit'];
const FREE_QUESTION_LIMIT = 1;

// ---------- banco JSON ----------
function loadDb() {
  try { return JSON.parse(fs.readFileSync(DB_PATH, 'utf8')); }
  catch { return { users: [], orders: [], sessions: [], resets: [] }; }
}
let db = loadDb();
function saveDb() { fs.mkdirSync(path.dirname(DB_PATH), { recursive: true }); fs.writeFileSync(DB_PATH, JSON.stringify(db, null, 2)); }
function uid(prefix) { return prefix + '-' + crypto.randomBytes(3).toString('hex').toUpperCase(); }
function newReferralCode() { return 'LUA-' + crypto.randomBytes(3).toString('hex').toUpperCase(); }

// ---------- auth ----------
function hashPassword(pw, salt = crypto.randomBytes(16).toString('hex')) {
  const h = crypto.scryptSync(pw, salt, 64).toString('hex');
  return `scrypt:${salt}:${h}`;
}
function checkPassword(pw, stored) {
  try { const [, salt, h] = stored.split(':'); return crypto.timingSafeEqual(Buffer.from(crypto.scryptSync(pw, salt, 64).toString('hex')), Buffer.from(h)); }
  catch { return false; }
}
function getSession(req) {
  const m = (req.headers.cookie || '').match(/session=([^;]+)/);
  if (!m) return null;
  const s = db.sessions.find(x => x.token === m[1] && new Date(x.expiresAt) > new Date());
  if (!s) return null;
  return db.users.find(u => u.id === s.userId) || null;
}
function createSession(userId) {
  const token = crypto.randomBytes(32).toString('hex');
  const expiresAt = new Date(Date.now() + 30 * 24 * 3600 * 1000).toISOString();
  db.sessions.push({ token, userId, expiresAt }); saveDb(); return token;
}

// ---------- e-mail (configurável, sem credencial hardcoded) ----------
// Ordem: Resend (RESEND_API_KEY) -> webhook genérico (EMAIL_WEBHOOK_URL)
// -> log no console (modo dev). Nunca envie senha/código por outro canal.
async function sendEmail(to, subject, text) {
  if (process.env.RESEND_API_KEY) {
    const r = await fetch('https://api.resend.com/emails', { method: 'POST',
      headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: process.env.EMAIL_FROM || 'Tarot da Lua <contato@tarotdalua.com.br>', to: [to], subject, text }) });
    if (!r.ok) throw new Error('Resend falhou: ' + r.status);
    return { sent: true, via: 'resend' };
  }
  if (process.env.EMAIL_WEBHOOK_URL) {
    const r = await fetch(process.env.EMAIL_WEBHOOK_URL, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ to, subject, text }) });
    if (!r.ok) throw new Error('Webhook de e-mail falhou: ' + r.status);
    return { sent: true, via: 'webhook' };
  }
  console.log(`[EMAIL-DEV] Para: ${to} | Assunto: ${subject} | ${text}`);
  return { sent: false, via: 'log', note: 'Nenhum provedor de e-mail configurado (RESEND_API_KEY ou EMAIL_WEBHOOK_URL). Código registrado no log do servidor.' };
}

// ---------- leitura ----------
function containsAdult(text) {
  const t = (text || '').toLowerCase();
  return ADULT_WORDS.some(w => t.includes(w));
}
function buildReading(user, question, theme, cards, orderServiceId) {
  const names = cards.map(c => `${c.name}${c.inverted ? ' (invertida)' : ''}`).join(', ');
  const intro = `${user.name || 'Você'}, sua pergunta sobre ${theme || 'sua vida'} abre um caminho de reflexão. As cartas sorteadas foram: ${names}. Lembre-se: o tarot é uma ferramenta simbólica de autoconhecimento — não é uma ciência e não substitui orientação profissional, médica, jurídica ou financeira.`;
  const positions = (SERVICES[orderServiceId]?.positions) || [];
  const interpretations = cards.map((c, i) => ({ position: i + 1, positionLabel: positions[i] || '', card: c.name, inverted: !!c.inverted, keywords: c.keywords, text: c.meaning }));
  const synthesis = `Em síntese, a leitura aponta para um movimento de ${cards[0].keywords}. O conjunto das cartas convida você a olhar para dentro antes de decidir, confiando na sua intuição e no tempo das coisas.`;
  const advice = 'Conselho: respire, anote o que ressoou em você e dê um pequeno passo concreto nesta semana — mesmo que seja só uma conversa, uma organização ou um cuidado com você.';
  return { intro, interpretations, synthesis, advice };
}
function deliverOrder(order) {
  const user = db.users.find(u => u.id === order.userId);
  const cards = drawCards(DECK, SERVICES[order.serviceId].cards);
  order.cards = cards;
  order.reading = buildReading(user || { name: order.name }, order.question, order.theme, cards, order.serviceId);
  order.status = 'paid'; order.deliveredAt = new Date().toISOString();
}

// ---------- indicação ----------
function releaseBankedCredits(user) {
  if (!user.bankedCredits) user.bankedCredits = 0;
  if (!user.referralCredits) user.referralCredits = 0;
  if (user.bankedCredits > 0 && user.nextBonusAt && new Date() >= new Date(user.nextBonusAt)) {
    user.bankedCredits -= 1; user.referralCredits += 1;
    user.nextBonusAt = new Date(Date.now() + REFERRAL_CYCLE_DAYS * 86400000).toISOString();
  }
}
function referralInfo(user) {
  releaseBankedCredits(user); saveDb();
  const friends = db.users.filter(u => u.referredBy === user.referralCode);
  return {
    code: user.referralCode, credits: user.referralCredits || 0,
    bankedCredits: user.bankedCredits || 0, nextBonusAt: user.nextBonusAt || null,
    cycleQualified: user.cycleQualified || 0, friendsNeeded: REFERRAL_FRIENDS_PER_CREDIT,
    cycleDays: REFERRAL_CYCLE_DAYS,
    friends: friends.map(f => ({ name: f.name, qualified: !!f.freeReadingDone, createdAt: f.createdAt })),
  };
}
function onFriendQualified(friend) {
  const ref = db.users.find(u => u.referralCode === friend.referredBy);
  if (!ref || friend.referralCounted) return;
  friend.referralCounted = true;
  ref.cycleQualified = (ref.cycleQualified || 0) + 1;
  if (ref.cycleQualified >= REFERRAL_FRIENDS_PER_CREDIT) {
    ref.cycleQualified -= REFERRAL_FRIENDS_PER_CREDIT;
    const canGrant = !ref.nextBonusAt || new Date() >= new Date(ref.nextBonusAt);
    if (canGrant) {
      ref.referralCredits = (ref.referralCredits || 0) + 1;
      ref.nextBonusAt = new Date(Date.now() + REFERRAL_CYCLE_DAYS * 86400000).toISOString();
    } else {
      ref.bankedCredits = (ref.bankedCredits || 0) + 1;
    }
  }
  saveDb();
}

// ---------- Clube da Lua (plano mensal) ----------
function fortalezaDate(d = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Fortaleza', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
}
function currentMonthKey() { return fortalezaDate().slice(0, 7); }
function planInfo(user) {
  if (!user) return { active: false, remaining: 0, quota: PLAN.monthlyQuota, priceCents: PLAN.priceCents, periodDays: PLAN.periodDays, activeUntil: null, monthKey: currentMonthKey(), usedThisMonth: 0 };
  const month = currentMonthKey();
  if (user.planMonth !== month) { user.planMonth = month; user.planUsed = 0; }
  const active = !!user.planActiveUntil && new Date(user.planActiveUntil) > new Date();
  const used = user.planUsed || 0;
  return { active, remaining: active ? Math.max(0, PLAN.monthlyQuota - used) : 0, quota: PLAN.monthlyQuota, priceCents: PLAN.priceCents, periodDays: PLAN.periodDays, activeUntil: user.planActiveUntil || null, monthKey: month, usedThisMonth: used };
}
function activatePlan(user) {
  user.planActiveUntil = new Date(Date.now() + PLAN.periodDays * 86400000).toISOString();
  user.planMonth = currentMonthKey(); user.planUsed = 0;
}
function applyPaidOrder(order, user) {
  const svc = SERVICES[order.serviceId];
  if (svc.kind === 'plan') {
    if (user) activatePlan(user);
    order.status = 'paid'; order.deliveredAt = new Date().toISOString();
    return;
  }
  if (user?.firstPurchaseDiscount?.state === 'offered' && order.discountPercent) user.firstPurchaseDiscount.state = 'used';
  deliverOrder(order);
}

// ---------- Stripe ----------
async function stripeApi(pathname, method, params) {
  if (!STRIPE_SECRET_KEY) throw new Error('Stripe não configurado: defina STRIPE_SECRET_KEY.');
  const body = params ? new URLSearchParams(params) : undefined;
  const r = await fetch(`https://api.stripe.com${pathname}`, { method, headers: { Authorization: `Basic ${Buffer.from(STRIPE_SECRET_KEY + ':').toString('base64')}`, 'Content-Type': 'application/x-www-form-urlencoded' }, body });
  const data = await r.json();
  if (!r.ok) throw new Error(data.error?.message || `Stripe falhou (${r.status})`);
  return data;
}
function discountedPrice(order, user) {
  const svc = SERVICES[order.serviceId];
  let price = svc.priceCents, discountPercent = 0;
  if (svc.kind !== 'plan' && user.firstPurchaseDiscount?.state === 'offered') { discountPercent = 15; price = Math.round(price * 0.85); }
  return { price, discountPercent };
}

// ---------- HTTP helpers ----------
function sendJson(res, code, obj, extraHeaders = {}) {
  const b = JSON.stringify(obj);
  res.writeHead(code, { 'Content-Type': 'application/json', ...extraHeaders }); res.end(b);
}
function readBody(req) { return new Promise((resolve, reject) => { let d = ''; req.on('data', c => d += c); req.on('end', () => { try { resolve(d ? JSON.parse(d) : {}); } catch { reject(new Error('JSON inválido')); } }); req.on('error', reject); }); }
function readRaw(req) { return new Promise((resolve, reject) => { const chunks = []; req.on('data', c => chunks.push(c)); req.on('end', () => resolve(Buffer.concat(chunks))); req.on('error', reject); }); }
function publicUser(u) { return u ? { id: u.id, name: u.name, email: u.email, referralCode: u.referralCode, questionCredits: u.questionCredits || 0, referralCredits: u.referralCredits || 0, freeReadingDone: !!u.freeReadingDone, firstPurchaseDiscount: u.firstPurchaseDiscount || null, whatsapp: u.whatsapp || '', plan: planInfo(u) } : null; }
function requireAuth(req, res) { const u = getSession(req); if (!u) { sendJson(res, 401, { error: 'É preciso criar conta e entrar para fazer uma leitura.' }); return null; } return u; }

// ---------- rotas ----------
const routes = {
  'GET /api/config': async (req, res) => sendJson(res, 200, { publicSiteUrl: PUBLIC_SITE_URL, stripePublishableKey: STRIPE_PUBLISHABLE_KEY, stripeConfigured: !!STRIPE_SECRET_KEY, services: Object.values(SERVICES).filter(s => s.kind !== 'plan').map(s => ({ id: s.id, name: s.name, tagline: s.tagline, priceNote: s.priceNote, priceCents: s.priceCents, cards: s.cards, kind: s.kind, positions: s.positions, purchasable: s.purchasable })), plan: { id: PLAN.id, name: PLAN.name, priceCents: PLAN.priceCents, monthlyQuota: PLAN.monthlyQuota, periodDays: PLAN.periodDays, priceNote: SERVICES.clube.priceNote } }),
  'GET /api/deck': async (req, res) => sendJson(res, 200, { cards: DECK.map(c => ({ id: c.id, arcana: c.arcana, name: c.name, roman: c.roman, suit: c.suit, symbol: c.symbol, keywords: c.keywords, upright: c.upright, reversed: c.reversed })) }),
  'GET /api/card-of-day': async (req, res) => {
    const u = requireAuth(req, res); if (!u) return;
    const today = fortalezaDate();
    if (!u.dailyCard || u.dailyCard.date !== today) {
      const h = crypto.createHash('sha256').update(u.id + ':' + today).digest();
      const idx = h.readUInt32BE(0) % DECK.length;
      u.dailyCard = { date: today, cardIndex: idx, inverted: (h[4] % 100) < 30 };
      saveDb();
    }
    const c = DECK[u.dailyCard.cardIndex];
    sendJson(res, 200, { date: today, card: { ...c, inverted: u.dailyCard.inverted, meaning: u.dailyCard.inverted ? c.reversed : c.upright } });
  },
  'GET /api/plan': async (req, res) => { const u = requireAuth(req, res); if (!u) return; const info = planInfo(u); saveDb(); sendJson(res, 200, info); },
  'GET /api/me': async (req, res) => { const u = getSession(req); sendJson(res, 200, { user: publicUser(u), referral: u ? referralInfo(u) : null }); },
  'GET /api/my-orders': async (req, res) => { const u = requireAuth(req, res); if (!u) return; sendJson(res, 200, { orders: db.orders.filter(o => o.userId === u.id).sort((a, b) => b.createdAt.localeCompare(a.createdAt)) }); },
  'GET /api/referral': async (req, res) => { const u = requireAuth(req, res); if (!u) return; sendJson(res, 200, referralInfo(u)); },
  'GET /api/admin/orders': async (req, res) => { const u = requireAuth(req, res); if (!u) return; if (OWNER_EMAIL && u.email.toLowerCase() !== OWNER_EMAIL) return sendJson(res, 403, { error: 'Somente o dono do site (OWNER_EMAIL) vê o painel.' }); const orders = [...db.orders].sort((a, b) => b.createdAt.localeCompare(a.createdAt)); const paid = orders.filter(o => o.status === 'paid'); sendJson(res, 200, { orders, totalOrders: orders.length, paidOrders: paid.length, revenueCents: paid.reduce((s, o) => s + (o.priceCents || 0), 0) }); },

  'POST /api/register': async (req, res, body) => {
    const { name, email, password, referralCode, whatsapp } = body;
    if (!name || !email || !password || password.length < 6) return sendJson(res, 400, { error: 'Informe nome, e-mail válido e senha com ao menos 6 caracteres.' });
    if (db.users.some(u => u.email.toLowerCase() === String(email).toLowerCase())) return sendJson(res, 400, { error: 'Já existe uma conta com esse e-mail. Use "Esqueci minha senha" se for sua.' });
    const user = { id: uid('usr'), name: String(name).trim(), email: String(email).toLowerCase().trim(), passwordHash: hashPassword(password), whatsapp: String(whatsapp || '').replace(/\D/g, ''), referralCode: newReferralCode(), referredBy: (referralCode || '').toUpperCase().trim() || null, freeReadingDone: false, questionCredits: 0, referralCredits: 0, bankedCredits: 0, cycleQualified: 0, nextBonusAt: null, firstPurchaseDiscount: null, planActiveUntil: null, planMonth: currentMonthKey(), planUsed: 0, dailyCard: null, createdAt: new Date().toISOString() };
    if (user.referredBy && !db.users.some(u => u.referralCode === user.referredBy)) user.referredBy = null;
    db.users.push(user); saveDb();
    const token = createSession(user.id);
    sendJson(res, 201, { user: publicUser(user) }, { 'Set-Cookie': `session=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${30 * 24 * 3600}` });
  },
  'POST /api/login': async (req, res, body) => {
    const u = db.users.find(x => x.email.toLowerCase() === String(body.email || '').toLowerCase());
    if (!u || !checkPassword(body.password || '', u.passwordHash)) return sendJson(res, 401, { error: 'E-mail ou senha incorretos.' });
    const token = createSession(u.id);
    sendJson(res, 200, { user: publicUser(u) }, { 'Set-Cookie': `session=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${30 * 24 * 3600}` });
  },
  'POST /api/logout': async (req, res) => { const m = (req.headers.cookie || '').match(/session=([^;]+)/); if (m) { db.sessions = db.sessions.filter(s => s.token !== m[1]); saveDb(); } sendJson(res, 200, { ok: true }, { 'Set-Cookie': 'session=; Path=/; HttpOnly; Max-Age=0' }); },
  'POST /api/forgot-password': async (req, res, body) => {
    const email = String(body.email || '').toLowerCase().trim();
    const u = db.users.find(x => x.email.toLowerCase() === email);
    // Resposta genérica: nunca revela se o e-mail tem conta.
    if (u) {
      const code = String(Math.floor(100000 + Math.random() * 900000));
      db.resets = db.resets.filter(r => r.userId !== u.id);
      db.resets.push({ userId: u.id, codeHash: crypto.createHash('sha256').update(code).digest('hex'), expiresAt: new Date(Date.now() + 30 * 60000).toISOString() }); saveDb();
      try { const r = await sendEmail(u.email, 'Tarot da Lua — código de recuperação de senha', `Seu código de recuperação é: ${code}\nEle vale por 30 minutos. Se não foi você, ignore este e-mail.`); console.log(`[RESET] código enviado para ${u.email} via ${r.via}`); }
      catch (e) { console.error('[RESET] falha ao enviar e-mail:', e.message); return sendJson(res, 500, { error: 'Não consegui enviar o e-mail agora. Tente novamente em alguns minutos.' }); }
    }
    sendJson(res, 200, { ok: true, message: 'Se houver uma conta com esse e-mail, enviamos um código de 6 dígitos. Confira também Spam e Promoções — pode levar de 1 a 5 minutos.' });
  },
  'POST /api/reset-password': async (req, res, body) => {
    const { email, code, newPassword } = body;
    const u = db.users.find(x => x.email.toLowerCase() === String(email || '').toLowerCase());
    const r = u ? db.resets.find(x => x.userId === u.id) : null;
    const hash = crypto.createHash('sha256').update(String(code || '')).digest('hex');
    if (!u || !r || r.codeHash !== hash || new Date(r.expiresAt) < new Date() || !newPassword || newPassword.length < 6) return sendJson(res, 400, { error: 'Código inválido ou vencido.' });
    u.passwordHash = hashPassword(newPassword); db.resets = db.resets.filter(x => x.userId !== u.id); db.sessions = db.sessions.filter(s => s.userId !== u.id); saveDb();
    sendJson(res, 200, { ok: true, message: 'Senha trocada. Entre novamente com a nova senha.' });
  },
  'POST /api/discount/claim': async (req, res) => { const u = requireAuth(req, res); if (!u) return; if (!u.firstPurchaseDiscount) u.firstPurchaseDiscount = { percent: 15, state: 'offered', createdAt: new Date().toISOString() }; saveDb(); sendJson(res, 200, { discount: u.firstPurchaseDiscount }); },

  'POST /api/orders': async (req, res, body) => {
    const u = requireAuth(req, res); if (!u) return;
    const { serviceId, question, theme, whatsapp, useReferralCredit, usePlanCredit } = body;
    const svc = SERVICES[serviceId];
    if (!svc) return sendJson(res, 400, { error: 'Serviço inválido.' });
    if (svc.kind === 'plan') {
      const info = planInfo(u);
      if (info.active) return sendJson(res, 400, { error: 'Seu Clube da Lua já está ativo — aproveite sua cota de leituras deste mês.' });
      const order = { id: uid('ord'), code: uid('LEI'), userId: u.id, name: u.name, email: u.email, serviceId, question: 'Assinatura Clube da Lua', theme: theme || 'Outros', whatsapp: u.whatsapp || '', priceCents: PLAN.priceCents, discountPercent: 0, listPriceCents: PLAN.priceCents, paymentMethod: 'stripe', status: 'pending', createdAt: new Date().toISOString() };
      db.orders.push(order); saveDb();
      return sendJson(res, 201, { order: { ...order, needsPayment: true } });
    }
    if (!svc.purchasable && svc.priceCents > 0) return sendJson(res, 400, { error: 'Esta leitura ainda está em breve.' });
    if (!question || String(question).trim().length < 3) return sendJson(res, 400, { error: 'Escreva sua pergunta.' });
    if (containsAdult(question) || containsAdult(theme)) return sendJson(res, 400, { error: 'Conteúdo adulto não é permitido neste site. Reformule sua pergunta.' });
    if (whatsapp) u.whatsapp = String(whatsapp).replace(/\D/g, '');
    // Grátis: 1 por conta, 1 carta, na hora.
    if (svc.kind === 'free') {
      if (u.freeReadingDone) return sendJson(res, 400, { error: 'Você já usou sua pergunta grátis. Escolha uma leitura paga ou use um crédito de indicação.' });
      const order = { id: uid('ord'), code: uid('LEI'), userId: u.id, name: u.name, email: u.email, serviceId, question: String(question).trim(), theme: theme || 'Outros', whatsapp: u.whatsapp || '', priceCents: 0, discountPercent: 0, paymentMethod: 'gratis', status: 'pending', createdAt: new Date().toISOString() };
      db.orders.push(order); deliverOrder(order); u.freeReadingDone = true; saveDb();
      if (u.referredBy) onFriendQualified(u);
      return sendJson(res, 201, { order });
    }
    // Grátis por crédito de indicação ou cota do Clube: só vale para "Mais uma Pergunta" (1 carta),
    // um por vez, sem combinar com o desconto de primeira compra.
    if (useReferralCredit && usePlanCredit) return sendJson(res, 400, { error: 'Escolha uma forma de leitura grátis por vez: crédito de indicação ou cota do Clube da Lua.' });
    if ((useReferralCredit || usePlanCredit) && svc.id !== 'single') return sendJson(res, 400, { error: usePlanCredit ? 'A cota do Clube da Lua vale para a leitura de uma pergunta (“Mais uma Pergunta”).' : 'O crédito de indicação vale para a leitura de uma pergunta (a de R$ 2,50).' });
    if (usePlanCredit || useReferralCredit) {
      let paymentMethod;
      if (usePlanCredit) {
        const info = planInfo(u);
        if (!info.active) return sendJson(res, 400, { error: 'Seu Clube da Lua não está ativo. Assine o plano para usar a cota mensal de leituras.' });
        if (info.remaining < 1) return sendJson(res, 400, { error: 'Sua cota do Clube da Lua deste mês acabou. Ela renova no mês que vem — ou faça esta leitura pagando o valor normal.' });
        u.planUsed = (u.planUsed || 0) + 1; paymentMethod = 'clube';
      } else {
        releaseBankedCredits(u);
        if ((u.referralCredits || 0) < 1) return sendJson(res, 400, { error: 'Você não tem crédito de indicação disponível.' });
        u.referralCredits -= 1; paymentMethod = 'indicacao';
      }
      const order = { id: uid('ord'), code: uid('LEI'), userId: u.id, name: u.name, email: u.email, serviceId, question: String(question).trim(), theme: theme || 'Outros', whatsapp: u.whatsapp || '', priceCents: 0, discountPercent: 0, paymentMethod, status: 'pending', createdAt: new Date().toISOString() };
      db.orders.push(order); deliverOrder(order); saveDb(); return sendJson(res, 201, { order });
    }
    // Pago via Stripe Checkout.
    const order = { id: uid('ord'), code: uid('LEI'), userId: u.id, name: u.name, email: u.email, serviceId, question: String(question).trim(), theme: theme || 'Outros', whatsapp: u.whatsapp || '', priceCents: 0, discountPercent: 0, paymentMethod: 'stripe', status: 'pending', createdAt: new Date().toISOString() };
    const { price, discountPercent } = discountedPrice(order, u);
    order.priceCents = price; order.discountPercent = discountPercent; order.listPriceCents = svc.priceCents;
    db.orders.push(order); saveDb();
    sendJson(res, 201, { order: { ...order, needsPayment: true, priceCents: price, discountPercent } });
  },
  'POST /api/orders/:id/checkout': async (req, res, body, params) => {
    const u = requireAuth(req, res); if (!u) return;
    const order = db.orders.find(o => o.id === params.id && o.userId === u.id);
    if (!order) return sendJson(res, 404, { error: 'Pedido não encontrado.' });
    if (order.status === 'paid') return sendJson(res, 200, { order });
    try {
      const svc = SERVICES[order.serviceId];
      const session = await stripeApi('/v1/checkout/sessions', 'POST', {
        'payment_method_types[0]': 'card', 'payment_method_types[1]': 'pix',
        mode: 'payment', customer_email: order.email,
        'line_items[0][price_data][currency]': 'brl',
        'line_items[0][price_data][product_data][name]': `Tarot da Lua — ${svc.name}`,
        'line_items[0][price_data][unit_amount]': String(order.priceCents),
        'line_items[0][quantity]': '1',
        success_url: `${PUBLIC_SITE_URL}/?order=${order.code}&paid=1`,
        cancel_url: `${PUBLIC_SITE_URL}/?order=${order.code}&cancelled=1`,
        'metadata[order_id]': order.id, 'metadata[order_code]': order.code,
      });
      order.checkoutSessionId = session.id; order.checkoutUrl = session.url; order.checkoutState = 'ready'; saveDb();
      sendJson(res, 200, { checkoutUrl: session.url, order });
    } catch (e) { order.checkoutState = 'unavailable'; saveDb(); sendJson(res, 500, { error: 'Não consegui criar o pagamento no Stripe: ' + e.message }); }
  },
  'POST /api/orders/:id/verify': async (req, res, body, params) => {
    const u = requireAuth(req, res); if (!u) return;
    const order = db.orders.find(o => o.id === params.id && o.userId === u.id);
    if (!order) return sendJson(res, 404, { error: 'Pedido não encontrado.' });
    if (order.status === 'paid') return sendJson(res, 200, { order });
    if (!order.checkoutSessionId) return sendJson(res, 400, { error: 'Este pedido ainda não tem uma sessão de checkout.' });
    try {
      const s = await stripeApi(`/v1/checkout/sessions/${order.checkoutSessionId}`, 'GET');
      if (s.payment_status === 'paid') {
        applyPaidOrder(order, u);
        order.paymentMethod = 'stripe'; saveDb(); return sendJson(res, 200, { order, paid: true });
      }
      return sendJson(res, 200, { order, paid: false, paymentStatus: s.payment_status });
    } catch (e) { return sendJson(res, 500, { error: 'Falha ao verificar o pagamento: ' + e.message }); }
  },
  'GET /api/orders/:code': async (req, res, body, params) => { const u = requireAuth(req, res); if (!u) return; const o = db.orders.find(x => x.code === params.code && x.userId === u.id); if (!o) return sendJson(res, 404, { error: 'Pedido não encontrado.' }); sendJson(res, 200, { order: o }); },
  'POST /webhook/stripe': async (req, res, _body, _p, raw) => {
    if (process.env.STRIPE_WEBHOOK_SECRET) {
      // Stripe assina com HMAC-SHA256(segredo, `${t}.${corpo bruto}`) e envia
      // o header como `t=<unix>,v1=<hex>` (pode haver mais de um v1 na rotação).
      const header = req.headers['stripe-signature'] || '';
      let ts = null; const sigs = [];
      for (const part of header.split(',')) {
        const i = part.indexOf('=');
        if (i < 0) continue;
        const k = part.slice(0, i).trim(), v = part.slice(i + 1).trim();
        if (k === 't') ts = v;
        else if (k === 'v1') sigs.push(v);
      }
      const tsNum = Number(ts);
      const fresh = Number.isInteger(tsNum) && Math.abs(Date.now() / 1000 - tsNum) <= 300;
      let ok = false;
      if (fresh && sigs.length) {
        const expected = crypto.createHmac('sha256', process.env.STRIPE_WEBHOOK_SECRET)
          .update(`${ts}.`).update(raw).digest();
        ok = sigs.some(s => {
          try {
            const got = Buffer.from(s, 'hex');
            return got.length === expected.length && crypto.timingSafeEqual(got, expected);
          } catch { return false; }
        });
      }
      if (!ok) return sendJson(res, 400, { error: 'Assinatura do webhook inválida.' });
    }
    let ev; try { ev = JSON.parse(raw.toString()); } catch { return sendJson(res, 400, { error: 'Webhook inválido.' }); }
    if (ev.type === 'checkout.session.completed') {
      const s = ev.data.object;
      const order = db.orders.find(o => o.id === s.metadata?.order_id || o.checkoutSessionId === s.id);
      if (order && order.status !== 'paid' && s.payment_status === 'paid') {
        const user = db.users.find(x => x.id === order.userId);
        applyPaidOrder(order, user);
        order.paymentMethod = 'stripe'; saveDb();
      }
    }
    sendJson(res, 200, { received: true });
  },
};

const MIME = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml' };
const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://localhost:${PORT}`);
    if (url.pathname === '/webhook/stripe') { const raw = await readRaw(req); return routes['POST /webhook/stripe'](req, res, null, null, raw); }
    if (url.pathname.startsWith('/api/')) {
      const key = `${req.method} ${url.pathname}`;
      let fn = routes[key];
      let params = {};
      if (!fn) {
        for (const [k, v] of Object.entries(routes)) {
          const [m, p] = k.split(' ');
          if (m !== req.method || !p.includes(':')) continue;
          const re = new RegExp('^' + p.replace(/:[^/]+/g, '([^/]+)') + '$');
          const match = url.pathname.match(re);
          if (match) { fn = v; const names = [...p.matchAll(/:([^/]+)/g)].map(x => x[1]); names.forEach((n, i) => params[n] = match[i + 1]); break; }
        }
      }
      if (!fn) return sendJson(res, 404, { error: 'Rota não encontrada.' });
      const body = req.method === 'POST' ? await readBody(req) : {};
      return fn(req, res, body, params);
    }
    // Arquivos estáticos
    let file = url.pathname === '/' ? '/index.html' : url.pathname;
    const fp = path.join(__dirname, 'public', decodeURIComponent(file));
    if (!fp.startsWith(path.join(__dirname, 'public'))) return sendJson(res, 403, { error: 'Acesso negado.' });
    if (!fs.existsSync(fp) || fs.statSync(fp).isDirectory()) return sendJson(res, 404, { error: 'Arquivo não encontrado.' });
    res.writeHead(200, { 'Content-Type': MIME[path.extname(fp)] || 'application/octet-stream' });
    fs.createReadStream(fp).pipe(res);
  } catch (e) { console.error(e); if (!res.headersSent) sendJson(res, 500, { error: e.message }); }
});
server.listen(PORT, () => console.log(`Tarot da Lua no ar em http://localhost:${PORT} — Stripe ${STRIPE_SECRET_KEY ? 'configurado' : 'NÃO configurado (defina STRIPE_SECRET_KEY)'}`));
