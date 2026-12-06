// Tarot da Lua — frontend (sem dependências)
let CONFIG = { services: [], publicSiteUrl: '', stripePublishableKey: '' };
let ME = null, REFERRAL = null, LAST_ORDER = null, AUTH_MODE = 'login';
const $ = s => document.querySelector(s);
const fmt = c => 'R$ ' + (c / 100).toFixed(2).replace('.', ',');

function showView(v) {
  document.querySelectorAll('.view').forEach(x => x.classList.remove('on'));
  const el = document.getElementById('view-' + v); if (el) el.classList.add('on');
  document.querySelectorAll('[data-view]').forEach(b => b.classList.toggle('active', b.dataset.view === v));
  window.scrollTo({ top: 0, behavior: 'smooth' });
  if (v === 'minhas') loadMine();
  if (v === 'painel') loadAdmin();
  if (v === 'guia') loadGuia();
  if (v === 'carta-dia') loadDaily();
  if (v === 'clube') loadPlan();
}
document.querySelectorAll('[data-view]').forEach(b => b.addEventListener('click', () => showView(b.dataset.view)));

async function api(path, opts = {}) {
  const r = await fetch(path, { headers: { 'Content-Type': 'application/json' }, ...opts });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error || ('Erro ' + r.status));
  return d;
}
async function loadConfig() {
  CONFIG = await api('/api/config');
  $('#services').innerHTML = CONFIG.services.map(s => `
    <div class="service"><h3>${s.name}</h3><div class="price">${s.priceCents ? fmt(s.priceCents) : 'Grátis'}</div>
    <p><strong>${s.tagline || ''}</strong></p>
    <p>${s.cards} carta${s.cards > 1 ? 's' : ''}${s.positions?.length > 1 ? ' · ' + s.positions.join(' · ') : ''}</p>
    <p class="small">💡 Por que esse preço? ${s.priceNote || ''}</p>
    ${s.purchasable === false && s.priceCents > 0
      ? '<button class="btn" disabled>Em breve</button>'
      : `<button class="btn" onclick="pickService('${s.id}')">Escolher</button>`}</div>`).join('');
  renderClubeHome();
  $('#serviceId').innerHTML = CONFIG.services.map(s => `<option value="${s.id}">${s.name} — ${s.priceCents ? fmt(s.priceCents) : 'Grátis'}</option>`).join('');
}
function pickService(id) { $('#serviceId').value = id; showView('leitura'); }
async function loadMe() {
  const d = await api('/api/me'); ME = d.user; REFERRAL = d.referral;
  $('#authArea').innerHTML = ME
    ? `<span class="small">Olá, ${ME.name.split(' ')[0]} · <a href="#" onclick="logout();return false">Sair</a></span>`
    : `<button onclick="openAuth()">Entrar / Criar conta</button>`;
  $('#authNeeded').style.display = ME ? 'none' : 'block';
}
function openAuth() { $('#authModal').style.display = 'block'; }
function closeAuth() { $('#authModal').style.display = 'none'; }
function toggleAuthMode() {
  AUTH_MODE = AUTH_MODE === 'login' ? 'register' : 'login';
  $('#authTitle').textContent = AUTH_MODE === 'login' ? 'Entrar' : 'Criar conta';
  $('#authSubmit').textContent = AUTH_MODE === 'login' ? 'Entrar' : 'Criar conta';
  $('#authToggle').textContent = AUTH_MODE === 'login' ? 'Não tenho conta — criar conta' : 'Já tenho conta — entrar';
  $('#nameField').style.display = AUTH_MODE === 'register' ? 'block' : 'none';
  $('#refField').style.display = AUTH_MODE === 'register' ? 'block' : 'none';
}
function showForgot() { $('#forgotBox').style.display = 'block'; }
async function doAuth(e) {
  e.preventDefault();
  try {
    const body = { email: $('#authEmail').value, password: $('#authPass').value };
    if (AUTH_MODE === 'register') { body.name = $('#authName').value; body.referralCode = $('#authRef').value; }
    await api(AUTH_MODE === 'login' ? '/api/login' : '/api/register', { method: 'POST', body: JSON.stringify(body) });
    closeAuth(); await loadMe(); showView('leitura');
  } catch (err) { $('#authMsg').innerHTML = `<div class="error">${err.message}</div>`; }
}
async function logout() { await api('/api/logout', { method: 'POST', body: '{}' }); ME = null; await loadMe(); showView('inicio'); }
async function doForgot() {
  try { const d = await api('/api/forgot-password', { method: 'POST', body: JSON.stringify({ email: $('#forgotEmail').value || $('#authEmail').value }) }); $('#forgotMsg').textContent = d.message; }
  catch (err) { $('#forgotMsg').textContent = err.message; }
}
async function doReset() {
  try { const d = await api('/api/reset-password', { method: 'POST', body: JSON.stringify({ email: $('#forgotEmail').value || $('#authEmail').value, code: $('#resetCode').value, newPassword: $('#resetPass').value }) }); $('#resetMsg').textContent = d.message; }
  catch (err) { $('#resetMsg').textContent = err.message; }
}

function cardHtml(c) {
  return `<div class="tarot-card ${c.inverted ? 'inverted' : ''}">
    <div class="arc">${c.arcana === 'maior' ? 'ARCANO MAIOR' : 'ARCANO MENOR'}${c.inverted ? ' · <span class="badge">Invertida</span>' : ''}</div>
    <div class="art">${c.symbol}</div><div class="name">${c.name}</div>
    <div class="kw">${c.keywords}</div></div>`;
}
function readingText(o) {
  if (!o.reading) return '';
  const parts = [o.reading.intro, '', ...o.reading.interpretations.map(i => `${i.position}${i.positionLabel ? ' · ' + i.positionLabel : ''}. ${i.card}${i.inverted ? ' (invertida)' : ''} — ${i.keywords}\n${i.text}`), '', 'Síntese: ' + o.reading.synthesis, '', 'Conselho: ' + o.reading.advice];
  return parts.join('\n');
}
function renderOrder(o, mount) {
  LAST_ORDER = o;
  const el = mount || $('#readingOut');
  if (!o.reading) {
    el.innerHTML = o.serviceId === 'clube' && o.status === 'paid'
      ? `<div class="notice">🌙 <strong>Clube da Lua ativado!</strong> Sua cota de ${CONFIG.plan?.monthlyQuota || 8} leituras deste mês já está disponível — é só fazer uma pergunta marcando “Usar minha cota do Clube da Lua”.</div>`
      : `<div class="notice">Pedido ${o.code} — aguardando pagamento.</div>`;
    return;
  }
  el.innerHTML = `<h3>Sua leitura — ${o.code}</h3><div class="cards-row">${o.cards.map(cardHtml).join('')}</div>
  <div class="reading">${readingText(o).replace(/\n/g, '<br>')}</div>
  <div style="display:flex;gap:8px;flex-wrap:wrap">
    <button class="btn primary" onclick="downloadPoster()">⬇ Baixar a leitura em imagem</button>
    <button class="btn green" onclick="shareWhatsApp()">💬 Receber no WhatsApp</button>
    <button class="btn dark" onclick="shareX()">𝕏 Postar no X</button>
  </div><div id="ctaBox"></div>`;
  if (o.serviceId === 'free' && o.status === 'paid') showCTA();
}
function showCTA() {
  $('#ctaBox').innerHTML = `<div class="notice"><strong>✨ Gostou da leitura?</strong> Faça uma nova tiragem paga e aprofunde sua pergunta.
  <div style="margin-top:10px;display:flex;gap:8px;flex-wrap:wrap">
  <button class="btn primary" onclick="showView('leitura');document.getElementById('serviceId').value='single'">Fazer nova tiragem — R$ 2,50</button>
  <button class="btn" onclick="claimDiscount()">Agora não</button></div></div>`;
}
async function claimDiscount() {
  try { await api('/api/discount/claim', { method: 'POST', body: '{}' }); $('#ctaBox').innerHTML = `<div class="notice">🎁 <strong>15% de desconto na sua primeira compra!</strong> Ele já está guardado na sua conta e será aplicado automaticamente no seu primeiro pedido pago.</div>`; await loadMe(); }
  catch (err) { $('#ctaBox').innerHTML = `<div class="error">${err.message}</div>`; }
}
async function submitOrder(e) {
  e.preventDefault();
  const msg = $('#orderMsg'); msg.innerHTML = '';
  try {
    if (!ME) { openAuth(); throw new Error('Entre ou crie sua conta para fazer a leitura.'); }
    const body = { serviceId: $('#serviceId').value, question: $('#question').value, theme: $('#theme').value, whatsapp: $('#whatsapp').value, useReferralCredit: $('#useReferralCredit').checked, usePlanCredit: $('#usePlanCredit').checked };
    const { order } = await api('/api/orders', { method: 'POST', body: JSON.stringify(body) });
    if (order.needsPayment) {
      msg.innerHTML = `<div class="notice">Pedido ${order.code} criado — ${fmt(order.priceCents)}${order.discountPercent ? ` (desconto de ${order.discountPercent}% aplicado)` : ''}. Abrindo o pagamento seguro do Stripe…</div>`;
      const c = await api(`/api/orders/${order.id}/checkout`, { method: 'POST', body: '{}' });
      if (c.checkoutUrl) { location.href = c.checkoutUrl; return; }
    }
    renderOrder(order); await loadMe();
  } catch (err) { msg.innerHTML = `<div class="error">${err.message}</div>`; }
}
async function checkPaidReturn() {
  const q = new URLSearchParams(location.search);
  if (q.get('paid') && q.get('order')) {
    try { const { order } = await api(`/api/orders/${q.get('order')}`); if (order.checkoutSessionId) await api(`/api/orders/${order.id}/verify`, { method: 'POST', body: '{}' }); const fresh = await api(`/api/orders/${q.get('order')}`); showView('leitura'); renderOrder(fresh.order); } catch (e) { $('#orderMsg').innerHTML = `<div class="error">${e.message}</div>`; }
  }
}
function shareWhatsApp() {
  if (!LAST_ORDER) return;
  const num = (ME?.whatsapp || LAST_ORDER.whatsapp || '').replace(/\D/g, '');
  const text = `🌙 Tarot da Lua — Leitura ${LAST_ORDER.code}\n\n${readingText(LAST_ORDER)}`;
  window.open(`https://wa.me/${num ? '55' + num : ''}?text=${encodeURIComponent(text)}`, '_blank');
}
function shareX() {
  if (!LAST_ORDER) return;
  const card = LAST_ORDER.cards?.[0];
  const site = CONFIG.publicSiteUrl || '';
  const text = `🌙 Minha carta no Tarot da Lua: ${card ? card.name : ''} — "${LAST_ORDER.question}"\nFaça sua primeira leitura grátis! ${site ? site + ' ' : ''}Código de indicação: ${REFERRAL?.code || ''} #TarotDaLua #Tarot`;
  window.open(`https://twitter.com/intent/tweet?text=${encodeURIComponent(text)}`, '_blank');
}
function wrapText(ctx, text, maxW) {
  const words = text.split(' '); const lines = []; let line = '';
  for (const w of words) { const t = line ? line + ' ' + w : w; if (ctx.measureText(t).width > maxW && line) { lines.push(line); line = w; } else line = t; }
  if (line) lines.push(line); return lines;
}
async function downloadPoster() {
  if (!LAST_ORDER?.reading) return;
  const W = 1080, pad = 60; const cv = document.createElement('canvas'); const ctx = cv.getContext('2d');
  const lines = [];
  const add = (text, size, color, gap = 8) => { ctx.font = `${size}px Georgia`; lines.push({ text, size, color, gap }); };
  ctx.font = '28px Georgia';
  const wrapped = wrapText(ctx, readingText(LAST_ORDER), W - pad * 2);
  const H = 420 + LAST_ORDER.cards.length * 0 + wrapped.length * 34 + 220;
  cv.width = W; cv.height = Math.min(H, 3200);
  const g = ctx.createLinearGradient(0, 0, 0, cv.height); g.addColorStop(0, '#2a1445'); g.addColorStop(1, '#1a0b2e'); ctx.fillStyle = g; ctx.fillRect(0, 0, W, cv.height);
  ctx.fillStyle = '#d4af37'; for (let i = 0; i < 80; i++) { ctx.beginPath(); ctx.arc(Math.random() * W, Math.random() * cv.height, Math.random() * 2 + .5, 0, 7); ctx.fill(); }
  ctx.strokeStyle = '#d4af37'; ctx.lineWidth = 4; ctx.strokeRect(24, 24, W - 48, cv.height - 48);
  ctx.fillStyle = '#f5d76e'; ctx.font = 'bold 44px Georgia'; ctx.textAlign = 'center'; ctx.fillText('🌙 TAROT DA LUA', W / 2, 100);
  ctx.font = '24px Georgia'; ctx.fillStyle = '#f7ead7'; ctx.fillText(`Leitura ${LAST_ORDER.code} — "${LAST_ORDER.question}"`, W / 2, 150);
  let y = 200;
  LAST_ORDER.cards.forEach(c => {
    ctx.fillStyle = '#2a1445'; ctx.strokeStyle = '#d4af37'; ctx.lineWidth = 2;
    ctx.fillRect(W / 2 - 160, y, 320, 130); ctx.strokeRect(W / 2 - 160, y, 320, 130);
    ctx.fillStyle = '#f5d76e'; ctx.font = 'bold 30px Georgia'; ctx.fillText(c.symbol + '  ' + c.name + (c.inverted ? ' (invertida)' : ''), W / 2, y + 55);
    ctx.fillStyle = '#c9b8e0'; ctx.font = '20px Georgia'; ctx.fillText(c.keywords, W / 2, y + 95);
    y += 160;
  });
  ctx.textAlign = 'left'; ctx.fillStyle = '#f3e9ff'; ctx.font = '26px Georgia'; y += 20;
  for (const ln of wrapped) { if (y > cv.height - 60) break; ctx.fillText(ln, pad, y); y += 34; }
  ctx.fillStyle = '#c9b8e0'; ctx.font = '20px Georgia'; ctx.textAlign = 'center'; ctx.fillText('Tarot da Lua — tarot não é uma ciência · entretenimento e autoconhecimento', W / 2, cv.height - 50);
  const a = document.createElement('a'); a.download = `tarot-da-lua-${LAST_ORDER.code}.png`; a.href = cv.toDataURL('image/png');
  if (navigator.share) { try { const blob = await new Promise(r => cv.toBlob(r, 'image/png')); await navigator.share({ files: [new File([blob], a.download, { type: 'image/png' })], title: 'Tarot da Lua' }); return; } catch {} }
  a.click();
}
async function loadMine() {
  if (!ME) { $('#myOrders').innerHTML = '<div class="notice">Entre ou crie sua conta para ver suas tiragens.</div>'; $('#referralBox').innerHTML = ''; return; }
  const { orders } = await api('/api/my-orders');
  $('#myOrders').innerHTML = orders.length ? orders.map(o => `<div class="service"><strong>${o.code}</strong> — ${o.serviceId} · ${o.status === 'paid' ? '✅ Pago' : '⏳ ' + o.status} · ${o.priceCents ? fmt(o.priceCents) : 'Grátis'}<br><span class="small">${o.question}</span><br><button class="btn" onclick="viewOrder('${o.code}')">Ver leitura</button></div>`).join('') : '<p class="small">Você ainda não tem tiragens.</p>';
  const r = await api('/api/referral');
  $('#referralBox').innerHTML = `<div class="service">
    <p>Seu código: <strong>${r.code}</strong> <button class="btn" onclick="navigator.clipboard.writeText('${r.code}');alert('Código copiado!')">Copiar</button></p>
    <p>Progresso: ${r.cycleQualified} de ${r.friendsNeeded} amigos neste ciclo</p>
    <div class="progress"><i style="width:${Math.min(100, r.cycleQualified / r.friendsNeeded * 100)}%"></i></div>
    <p>Créditos disponíveis: <strong>${r.credits}</strong> · Guardados: ${r.bankedCredits}${r.nextBonusAt ? ` · Próxima liberação: ${new Date(r.nextBonusAt).toLocaleDateString('pt-BR')}` : ''}</p>
    <p class="small">${r.friends.map(f => `• ${f.name} — ${f.qualified ? '✅ fez a leitura grátis' : '⏳ ainda não fez'}`).join('<br>') || 'Nenhum amigo indicado ainda.'}</p>
    <button class="btn green" onclick="shareReferral()">💬 Compartilhar no WhatsApp</button></div>`;
}
function shareReferral() {
  const site = CONFIG.publicSiteUrl || '';
  const text = `🌙 Faz uma leitura de tarot grátis comigo no Tarot da Lua! Cria sua conta com meu código ${REFERRAL?.code || ''} e faz sua primeira pergunta grátis. ${site}`;
  window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank');
}
async function viewOrder(code) { const { order } = await api(`/api/orders/${code}`); showView('leitura'); renderOrder(order); }
async function loadAdmin() {
  try { const d = await api('/api/admin/orders'); $('#adminBox').innerHTML = `<p>Pedidos: <strong>${d.totalOrders}</strong> · Pagos: <strong>${d.paidOrders}</strong> · Receita: <strong>${fmt(d.revenueCents)}</strong></p><table><tr><th>Código</th><th>Serviço</th><th>Valor</th><th>Status</th><th>Data</th></tr>${d.orders.map(o => `<tr><td>${o.code}</td><td>${o.serviceId}</td><td>${fmt(o.priceCents || 0)}</td><td>${o.status}</td><td>${new Date(o.createdAt).toLocaleDateString('pt-BR')}</td></tr>`).join('')}</table>`; }
  catch (e) { $('#adminBox').innerHTML = `<div class="error">${e.message}</div>`; }
}
// ---------- Guia de cartas ----------
let DECK_CACHE = null;
async function loadGuia() {
  if (!DECK_CACHE) { try { DECK_CACHE = (await api('/api/deck')).cards; } catch (e) { $('#guiaOut').innerHTML = `<div class="error">${e.message}</div>`; return; } }
  renderGuia();
}
function renderGuia() {
  if (!DECK_CACHE) return;
  const q = ($('#guiaSearch')?.value || '').toLowerCase();
  const f = $('#guiaFilter')?.value || '';
  const list = DECK_CACHE.filter(c => {
    const matchF = !f || (f === 'maior' ? c.arcana === 'maior' : c.suit === f);
    const matchQ = !q || `${c.name} ${c.keywords} ${c.upright} ${c.reversed}`.toLowerCase().includes(q);
    return matchF && matchQ;
  });
  $('#guiaOut').innerHTML = `<p class="small">${list.length} carta${list.length === 1 ? '' : 's'}</p><div class="card-grid">` + list.map(c => `
    <div class="service"><div class="tarot-card"><div class="arc">${c.arcana === 'maior' ? 'ARCANO MAIOR' : (c.suit || '').toUpperCase()}</div>
    <div class="art">${c.symbol}</div><div class="name">${c.name}</div><div class="kw">${c.keywords}</div></div>
    <p class="small"><strong>Normal:</strong> ${c.upright}</p><p class="small"><strong>Invertida:</strong> ${c.reversed}</p></div>`).join('') + '</div>';
}
// ---------- Carta do dia ----------
async function loadDaily() {
  if (!ME) { $('#dailyOut').innerHTML = '<div class="notice">🔐 Entre ou crie sua conta para ver sua carta do dia.</div>'; return; }
  try {
    const d = await api('/api/card-of-day');
    $('#dailyOut').innerHTML = `<div class="notice">☀️ Sua carta de hoje (${new Date(d.date + 'T12:00:00').toLocaleDateString('pt-BR')})</div>
    <div class="cards-row">${cardHtml(d.card)}</div>
    <div class="reading">${d.card.meaning}</div>`;
  } catch (e) { $('#dailyOut').innerHTML = `<div class="error">${e.message}</div>`; }
}
// ---------- Clube da Lua ----------
function planHtml(info) {
  const p = CONFIG.plan || { priceCents: 1490, monthlyQuota: 8, periodDays: 30, priceNote: '' };
  if (!ME) return `<div class="service"><h3>🌙 Clube da Lua — ${fmt(p.priceCents)}/mês</h3><p>8 leituras “Mais uma Pergunta” por mês, sem pagar por leitura.</p><p class="small">💡 ${p.priceNote}</p><button class="btn primary" onclick="openAuth()">Entrar / Criar conta para assinar</button></div>`;
  if (info?.active) return `<div class="service"><h3>🌙 Seu Clube da Lua está ativo</h3>
    <p>Cota deste mês: <strong>${info.remaining} de ${info.quota} leituras restantes</strong> (${info.usedThisMonth} usada${info.usedThisMonth === 1 ? '' : 's'}).</p>
    <p class="small">Ativo até ${new Date(info.activeUntil).toLocaleDateString('pt-BR')}. A cota não acumula para o mês seguinte e não há renovação automática — quando vencer, é só assinar de novo.</p>
    <button class="btn primary" onclick="showView('leitura');document.getElementById('serviceId').value='single';document.getElementById('usePlanCredit').checked=true">Usar minha cota agora</button></div>`;
  return `<div class="service"><h3>🌙 Clube da Lua — ${fmt(p.priceCents)}/mês</h3>
    <p>${p.monthlyQuota} leituras “Mais uma Pergunta” por mês por ${fmt(p.priceCents)} — sem renovação automática, cada mês é um pagamento novo e a assinatura só ativa após a confirmação no Stripe.</p>
    <p class="small">💡 ${p.priceNote}</p>
    <div id="planMsg"></div>
    <button class="btn primary" onclick="subscribePlan()">Assinar o Clube da Lua · ${fmt(p.priceCents)}/mês</button></div>`;
}
function renderClubeHome() {
  const el = $('#clubeHome'); if (!el || !CONFIG.plan) return;
  const p = CONFIG.plan;
  el.innerHTML = `<div class="service"><h3>🌙 Clube da Lua — ${fmt(p.priceCents)}/mês</h3><p>${p.monthlyQuota} leituras por mês, sem pagar por leitura. ${p.priceNote}</p><button class="btn" onclick="showView('clube')">Conhecer o Clube</button></div>`;
}
async function loadPlan() {
  if (!ME) { $('#clubeOut').innerHTML = planHtml(null); return; }
  try { $('#clubeOut').innerHTML = planHtml(await api('/api/plan')); }
  catch (e) { $('#clubeOut').innerHTML = `<div class="error">${e.message}</div>`; }
}
async function subscribePlan() {
  const msg = $('#planMsg');
  try {
    const { order } = await api('/api/orders', { method: 'POST', body: JSON.stringify({ serviceId: 'clube', question: 'Assinatura Clube da Lua' }) });
    if (order.needsPayment) {
      if (msg) msg.innerHTML = `<div class="notice">Pedido ${order.code} criado — abrindo o pagamento seguro do Stripe…</div>`;
      const c = await api(`/api/orders/${order.id}/checkout`, { method: 'POST', body: '{}' });
      if (c.checkoutUrl) { location.href = c.checkoutUrl; return; }
    }
  } catch (e) { if (msg) msg.innerHTML = `<div class="error">${e.message}</div>`; }
}
loadConfig(); loadMe().then(checkPaidReturn);
