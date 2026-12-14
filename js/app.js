/* Shekinah Studio — app de agendamento (front-end).
   Todas as regras que importam (horário livre, permissões, cancelamento até 2h antes)
   são conferidas no banco; este arquivo só mostra e envia pedidos. */
(() => {
'use strict';

/* =============== Configuração =============== */
const CFG = window.SHEKINAH_CONFIG || {};
const SALAO = {
  nome: 'Shekinah Studio',
  dona: 'Flávia Silva',
  endereco: 'Av. Euclides da Cunha, lote 1, quadra 40, esquina com a Rua Vassouras, São João de Meriti, RJ',
  whatsapp: '5521983757276',
  telefone: '(21) 98375-7276',
  instagram: '7sheknah_studio',
  funcionamento: 'Segunda a sábado, das 8h às 18h'
};
const TZ = 'America/Sao_Paulo';
const SERVICOS_PADRAO = [
  ['Mão simples', 25], ['Pé simples', 25], ['Plástica dos pés', 35], ['Pé e mão (promoção)', 40], ['Unha postiça', 40]
];

const configurado = !!(CFG.SUPABASE_URL && CFG.SUPABASE_ANON_KEY &&
  !/SEU-PROJETO|COLE_AQUI/.test(CFG.SUPABASE_URL + CFG.SUPABASE_ANON_KEY));
const sb = (configurado && window.supabase)
  ? window.supabase.createClient(CFG.SUPABASE_URL, CFG.SUPABASE_ANON_KEY, {
      auth: { flowType: 'pkce', persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
    })
  : null;

const S = { user: null, perfil: null, servicos: [], config: null };
const app = document.getElementById('app');

/* =============== Utilidades =============== */
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => Array.from(el.querySelectorAll(s));
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const brl = (n) => Number(n).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const hhmm = (t) => String(t).slice(0, 5);

const DIAS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
const DIAS_LONGO = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado'];
const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const MESES_CURTO = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

function agoraSP() {
  const p = new Intl.DateTimeFormat('en-CA', {
    timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false
  }).formatToParts(new Date());
  const g = (t) => p.find((x) => x.type === t).value;
  let h = g('hour'); if (h === '24') h = '00';
  return { data: `${g('year')}-${g('month')}-${g('day')}`, hora: `${h}:${g('minute')}` };
}
const hojeISO = () => agoraSP().data;
const partes = (iso) => iso.split('-').map(Number);
function addDias(iso, n) { const [y, m, d] = partes(iso); return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10); }
function diaSemana(iso) { const [y, m, d] = partes(iso); return new Date(Date.UTC(y, m - 1, d)).getUTCDay(); } // 0 = domingo
const isoDow = (iso) => { const w = diaSemana(iso); return w === 0 ? 7 : w; };
function fmtData(iso) { const [, m, d] = partes(iso); return `${DIAS_LONGO[diaSemana(iso)]}, ${d} de ${MESES[m - 1]}`; }
function fmtDataCurta(iso) { const [, m, d] = partes(iso); return `${DIAS[diaSemana(iso)]}, ${String(d).padStart(2, '0')}/${String(m).padStart(2, '0')}`; }
const paraMin = (d, h) => { const [y, m, dd] = partes(d); const [hh, mm] = h.split(':').map(Number); return Date.UTC(y, m - 1, dd, hh, mm) / 60000; };
function minutosAte(d, h) { const a = agoraSP(); return paraMin(d, hhmm(h)) - paraMin(a.data, a.hora); }
function inicioSemana(iso) { const w = isoDow(iso); return addDias(iso, -(w - 1)); }

const emailOk = (e) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e);
function limparFone(v) { let d = String(v || '').replace(/\D/g, ''); if ((d.length === 12 || d.length === 13) && d.startsWith('55')) d = d.slice(2); return d; }
const foneOk = (d) => /^[1-9]{2}(9\d{8}|[2-5]\d{7})$/.test(d);
function fmtFone(d) {
  d = limparFone(d);
  if (d.length === 11) return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
  if (d.length === 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return d;
}
function mascaraFone(input) {
  input.addEventListener('input', () => {
    const d = input.value.replace(/\D/g, '').slice(0, 11);
    let r = d;
    if (d.length > 6) r = `(${d.slice(0, 2)}) ${d.slice(2, d.length > 10 ? 7 : 6)}-${d.slice(d.length > 10 ? 7 : 6)}`;
    else if (d.length > 2) r = `(${d.slice(0, 2)}) ${d.slice(2)}`;
    input.value = r;
  });
}
const linkZap = (fone, msg) => `https://wa.me/55${limparFone(fone)}${msg ? '?text=' + encodeURIComponent(msg) : ''}`;

function toast(msg, tipo = 'ok') {
  const t = document.createElement('div');
  t.className = 'toast ' + tipo; t.setAttribute('role', 'status'); t.textContent = msg;
  document.body.appendChild(t);
  setTimeout(() => t.classList.add('show'), 10);
  setTimeout(() => { t.classList.remove('show'); setTimeout(() => t.remove(), 300); }, 4200);
}

let aoFecharModal = null;
function abrirModal(html) {
  fecharModal();
  const w = document.createElement('div');
  w.className = 'modal-fundo';
  w.innerHTML = `<div class="modal" role="dialog" aria-modal="true">${html}</div>`;
  w.addEventListener('click', (e) => { if (e.target === w) fecharModal(); });
  document.body.appendChild(w);
  document.body.classList.add('sem-rolagem');
  return w.firstElementChild;
}
function fecharModal() {
  const w = document.querySelector('.modal-fundo');
  if (w) w.remove();
  document.body.classList.remove('sem-rolagem');
  if (aoFecharModal) { const f = aoFecharModal; aoFecharModal = null; f(); }
}
function confirmar(titulo, texto, sim = 'Sim', nao = 'Voltar') {
  return new Promise((res) => {
    const m = abrirModal(`<h3>${esc(titulo)}</h3><p>${esc(texto)}</p>
      <div class="linha-botoes"><button class="btn btn-sec" data-r="0">${esc(nao)}</button><button class="btn" data-r="1">${esc(sim)}</button></div>`);
    aoFecharModal = () => res(false);
    $$('[data-r]', m).forEach((b) => b.addEventListener('click', () => { aoFecharModal = null; fecharModal(); res(b.dataset.r === '1'); }));
  });
}

function msgErro(e) {
  const m = (e && (e.message || e.error_description)) || String(e || '');
  if (m.includes('horario_indisponivel')) return 'Esse horário acabou de ser reservado, escolha outro.';
  if (m.includes('fora_do_prazo')) return 'Só é possível remarcar ou cancelar até 2 horas antes do horário.';
  if (m.includes('agendamento_nao_editavel')) return 'Este agendamento não pode mais ser alterado.';
  if (m.includes('agendamento_nao_encontrado')) return 'Agendamento não encontrado.';
  if (m.includes('nao_autenticado')) return 'Sua sessão expirou. Entre novamente.';
  if (m.includes('sem_permissao')) return 'Você não tem permissão para isso.';
  if (m.includes('servico_invalido')) return 'Esse serviço não está disponível.';
  if (/invalid login/i.test(m)) return 'E-mail ou senha incorretos.';
  if (/already registered|already been registered/i.test(m)) return 'Este e-mail já tem cadastro. Tente entrar.';
  if (/email not confirmed/i.test(m)) return 'Confirme seu e-mail pelo link que enviamos e tente de novo.';
  if (/rate limit|too many/i.test(m)) return 'Muitas tentativas. Aguarde alguns minutos.';
  if (/password should be|weak/i.test(m)) return 'Use uma senha mais forte (mínimo 8 caracteres).';
  if (/failed to fetch|network/i.test(m)) return 'Sem conexão com a internet. Tente de novo.';
  return 'Algo deu errado. Tente novamente.';
}

const carregando = () => '<p class="carregando">Carregando…</p>';

/* =============== Sessão =============== */
async function aplicarSessao(session) {
  const novo = session?.user?.id || null;
  const antigo = S.user?.id || null;
  S.user = session?.user || null;
  if (!novo) { S.perfil = null; return novo !== antigo; }
  if (novo !== antigo || !S.perfil) {
    const { data } = await sb.from('usuarios').select('*').eq('id', novo).maybeSingle();
    S.perfil = data;
  }
  return novo !== antigo;
}
async function iniciarSessao() {
  const { data: { session } } = await sb.auth.getSession();
  await aplicarSessao(session);
  const q = new URLSearchParams(location.search);
  if (q.has('recuperar') && session) {
    history.replaceState(null, '', location.pathname + '#/nova-senha');
  }
  sb.auth.onAuthStateChange((evt, sess) => {
    // Sem await aqui dentro (evita travar o cliente do Supabase)
    setTimeout(async () => {
      if (evt === 'PASSWORD_RECOVERY') { await aplicarSessao(sess); location.hash = '#/nova-senha'; return; }
      const mudou = await aplicarSessao(sess);
      if (mudou && (evt === 'SIGNED_IN' || evt === 'SIGNED_OUT')) render();
    }, 0);
  });
}

async function carregarPublico() {
  const [s, c] = await Promise.all([
    sb.from('servicos').select('*').eq('ativo', true).order('preco').order('nome'),
    sb.from('configuracoes').select('*').eq('id', 1).maybeSingle()
  ]);
  S.servicos = s.data || [];
  S.config = c.data || null;
}

/* =============== Lembrete por notificação =============== */
const urlPush = () => `${window.SHEKINAH_CONFIG.SUPABASE_URL}/functions/v1/lembrete-push`;
const ehIOS = () => /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const temPush = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

async function salvarInscricao(sub) {
  const j = sub.toJSON();
  const { error } = await sb.rpc('salvar_inscricao_push', { p_endpoint: j.endpoint, p_p256dh: j.keys.p256dh, p_auth: j.keys.auth });
  if (error) throw error;
}
async function inscricaoAtual() {
  const reg = await navigator.serviceWorker.getRegistration();
  return reg ? reg.pushManager.getSubscription() : null;
}
async function ativarLembrete() {
  if ((await Notification.requestPermission()) !== 'granted') return false;
  await navigator.serviceWorker.register('sw.js');
  const reg = await navigator.serviceWorker.ready;
  const resp = await fetch(urlPush());
  if (!resp.ok) throw new Error('chave indisponível');
  const { publicKey } = await resp.json();
  const chave = Uint8Array.from(atob(publicKey.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
  const sub = await reg.pushManager.getSubscription() || await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: chave });
  await salvarInscricao(sub);
  // notificação de teste, para a cliente ver que funcionou
  const { data: { session } } = await sb.auth.getSession();
  fetch(urlPush(), { method: 'POST', headers: { Authorization: `Bearer ${session.access_token}` } }).catch(() => {});
  return true;
}
// Ao sair da conta, este aparelho deixa de receber os lembretes dela
async function desativarLembrete() {
  if (!temPush()) return;
  const sub = await inscricaoAtual();
  if (!sub) return;
  await sb.rpc('remover_inscricao_push', { p_endpoint: sub.endpoint });
  await sub.unsubscribe();
}
async function mostrarCartaoLembrete() {
  const cont = $('#lembrete');
  if (!cont || S.perfil?.papel === 'admin') return;
  const cartao = (texto, botao) => {
    cont.innerHTML = `<div class="aviso-hoje"><b>🔔 Lembrete no celular</b><div style="margin-top:4px">${texto}</div>${botao ? '<div style="margin-top:8px"><button type="button" class="btn btn-mini" id="btnLembrete">Permitir avisos</button></div>' : ''}</div>`;
  };
  if (!temPush()) {
    const instalado = window.matchMedia('(display-mode: standalone)').matches || navigator.standalone;
    if (ehIOS() && !instalado) cartao('No iPhone: toque em <b>Compartilhar</b> e em <b>Adicionar à Tela de Início</b>. Depois abra o app pelo ícone novo, entre na sua conta e permita os avisos.');
    return;
  }
  if (Notification.permission === 'denied') { cartao('Os avisos estão bloqueados. Libere as notificações deste site nas configurações do navegador.'); return; }
  try {
    const sub = Notification.permission === 'granted' ? await inscricaoAtual() : null;
    if (sub) { await salvarInscricao(sub); cartao('Ativado neste aparelho ✓'); return; }
  } catch (e) { console.error(e); }
  cartao('Receba um aviso antes do seu horário.', true);
  $('#btnLembrete').addEventListener('click', async (ev) => {
    ev.target.disabled = true;
    try { if (await ativarLembrete()) toast('Avisos ativados!'); }
    catch (e) { console.error(e); toast('Não foi possível ativar os avisos. Tente de novo.', 'erro'); }
    mostrarCartaoLembrete();
  });
}

/* =============== Casca e roteador =============== */
function desenharCasca(path) {
  const adm = S.perfil?.papel === 'admin';
  const item = (href, icone, rotulo, ativo) => `<a href="${href}" class="${ativo ? 'ativo' : ''}"><span>${icone}</span>${rotulo}</a>`;
  let nav = '';
  if (S.user && adm) {
    nav = `<nav class="nav-baixo" aria-label="Painel">
      ${item('#/admin', '📅', 'Agenda', path === '/admin')}
      ${item('#/admin/horarios', '⏰', 'Horários', path === '/admin/horarios')}
      ${item('#/admin/servicos', '💅', 'Serviços', path === '/admin/servicos')}
      ${item('#/admin/financas', '💰', 'Finanças', path === '/admin/financas')}
      ${item('#/', '🏠', 'Início', path === '/')}
    </nav>`;
  } else if (S.user) {
    nav = `<nav class="nav-baixo" aria-label="Principal">
      ${item('#/', '🏠', 'Início', path === '/')}
      ${item('#/agendar', '✨', 'Agendar', path === '/agendar')}
      ${item('#/meus', '📋', 'Meus horários', path === '/meus')}
    </nav>`;
  }
  const lateral = S.user
    ? '<button id="btnSair" class="link-sair" type="button">Sair</button>'
    : '<a class="link-entrar" href="#/entrar">Entrar</a>';
  app.innerHTML = `<header class="topo">
      <a href="#/" class="marca" aria-label="Shekinah Studio — início"><b>Shekinah <i>✦</i></b><small>Studio · Flávia Silva</small></a>${lateral}
    </header><main id="conteudo" class="conteudo"></main>${nav}`;
  document.body.classList.toggle('com-barra', path === '/agendar');
  const sair = $('#btnSair');
  if (sair) sair.addEventListener('click', async () => {
    try { await desativarLembrete(); } catch (e) { console.error(e); }
    await sb.auth.signOut();
    S.user = null; S.perfil = null;
    location.hash = '#/';
    render();
  });
}

const ROTAS = {
  '/': viewInicio, '/entrar': viewEntrar, '/cadastro': viewCadastro, '/esqueci': viewEsqueci, '/nova-senha': viewNovaSenha,
  '/agendar': viewAgendar, '/meus': viewMeus,
  '/admin': viewAdminAgenda, '/admin/horarios': viewAdminHorarios, '/admin/servicos': viewAdminServicos, '/admin/financas': viewAdminFinancas
};
let renderId = 0;
async function render() {
  fecharModal();
  const raw = (location.hash || '#/').slice(1);
  const path = raw.split('?')[0] || '/';
  let view; let param = null;
  if (path.startsWith('/confirmado/')) { view = viewConfirmado; param = path.split('/')[2]; }
  else view = ROTAS[path] || viewInicio;

  const exigeLogin = ['/agendar', '/meus', '/nova-senha'].includes(path) || path.startsWith('/confirmado/') || path.startsWith('/admin');
  if (exigeLogin && !S.user) {
    if (path !== '/nova-senha') sessionStorage.setItem('destino', '#' + raw);
    location.hash = '#/entrar';
    return;
  }
  if (path.startsWith('/admin') && S.perfil?.papel !== 'admin') {
    toast('Essa área é só para a Flávia.', 'erro');
    location.hash = '#/';
    return;
  }
  if (S.user && ['/entrar', '/cadastro', '/esqueci'].includes(path)) {
    location.hash = S.perfil?.papel === 'admin' ? '#/admin' : '#/';
    return;
  }
  const meu = ++renderId;
  desenharCasca(path);
  window.scrollTo(0, 0);
  $('#conteudo').innerHTML = carregando();
  try {
    await view(param, () => meu === renderId);
  } catch (e) {
    console.error(e);
    if (meu === renderId) $('#conteudo').innerHTML = `<div class="vazio">${esc(msgErro(e))}<br><br><button class="btn btn-sec" onclick="location.reload()">Tentar de novo</button></div>`;
  }
}

/* =============== Início =============== */
async function viewInicio() {
  await carregarPublico();
  const lista = S.servicos.length
    ? S.servicos.map((s) => [s.nome, Number(s.preco)])
    : SERVICOS_PADRAO;
  const mapa = 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(SALAO.endereco);
  const adm = S.perfil?.papel === 'admin';
  const botao = adm
    ? '<a class="btn" href="#/admin">Abrir painel da Flávia</a>'
    : '<a class="btn" href="#/agendar">Agendar meu horário</a>';
  $('#conteudo').innerHTML = `
    <section class="hero">
      <div class="selo">Nail Studio</div>
      <h1>Unhas cuidadas,<br><em>com delicadeza</em></h1>
      <div class="filete"></div>
      <p>Agende seu horário com a Flávia em poucos toques.</p>
      ${botao}
    </section>

    <section class="galeria3d">
      <h3 class="centro">Nossos trabalhos</h3>
      <p class="muted centro">Deslize para ver</p>
      <div class="carrossel3d" id="carrossel3d">
        ${FOTOS.map(([f, t]) => `<figure class="slide3d"><img src="img/${f}" alt="${esc(t)}" loading="lazy" draggable="false"><figcaption>${esc(t)}</figcaption></figure>`).join('')}
      </div>
    </section>

    <section class="cartao inclina">
      <h3>Serviços e preços</h3>
      <ul class="lista-preco">
        ${lista.map(([n, p]) => `<li><b>${esc(n)}${/promo/i.test(n) ? '<span class="tag">promoção</span>' : ''}</b><span class="preco">${brl(p)}</span></li>`).join('')}
      </ul>
    </section>

    <section class="cartao inclina">
      <h3>Onde estamos</h3>
      <p>${esc(SALAO.endereco)}</p>
      <a class="btn btn-sec" href="${mapa}" target="_blank" rel="noopener">📍 Ver no mapa</a>
    </section>

    <section class="cartao inclina">
      <h3>Atendimento</h3>
      <p>${esc(SALAO.funcionamento)}</p>
      <div class="coluna-botoes">
        <a class="btn btn-zap" href="${linkZap(SALAO.telefone)}" target="_blank" rel="noopener">WhatsApp ${esc(SALAO.telefone)}</a>
        <a class="btn btn-sec" href="https://www.instagram.com/${encodeURIComponent(SALAO.instagram)}/" target="_blank" rel="noopener">Instagram @${esc(SALAO.instagram)}</a>
      </div>
    </section>
    <p class="rodape">Shekinah Studio · ${esc(SALAO.dona)}</p>`;
  ativarEfeitos3D();
}

const FOTOS = [
  ['unha-azul.jpg', 'Esmaltação azul petróleo'],
  ['unha-vinho.jpg', 'Esmaltação vinho'],
  ['unha-azul2.jpg', 'Azul petróleo com detalhe dourado'],
  ['unha-vinho2.jpg', 'Vinho brilhante'],
  ['unha-branca-pe.jpg', 'Pé com esmalte branco'],
  ['unha-branca-pes.jpg', 'Pés com esmalte branco'],
];

/* Efeitos 3D: carrossel coverflow + cartões que endireitam ao rolar */
function ativarEfeitos3D() {
  const reduz = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const car = document.getElementById('carrossel3d');
  if (car) {
    const slides = [...car.children];
    const desenhar = () => {
      const c = car.getBoundingClientRect(); const meio = c.left + c.width / 2;
      slides.forEach((el) => {
        const r = el.getBoundingClientRect();
        const d = Math.max(-1.6, Math.min(1.6, (r.left + r.width / 2 - meio) / r.width)); // 0 = centro
        const a = Math.abs(d);
        el.style.transform = reduz ? '' : `rotateY(${(-d * 48).toFixed(1)}deg) scale(${(1 - a * 0.14).toFixed(3)}) translateZ(${(-a * 60).toFixed(0)}px)`;
        el.style.opacity = String(Math.max(0.45, 1 - a * 0.35).toFixed(2));
        el.style.zIndex = String(10 - Math.round(a * 4));
      });
    };
    let t = 0;
    car.addEventListener('scroll', () => { cancelAnimationFrame(t); t = requestAnimationFrame(desenhar); }, { passive: true });
    window.addEventListener('resize', desenhar);
    // começa com a 1ª foto centralizada
    requestAnimationFrame(() => { car.scrollLeft = 0; desenhar(); });
  }
  const cartoes = [...document.querySelectorAll('.inclina')];
  if (reduz || !('IntersectionObserver' in window)) { cartoes.forEach((c) => c.classList.add('reta')); return; }
  const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('reta'); io.unobserve(e.target); } }), { threshold: 0.15 });
  cartoes.forEach((c) => io.observe(c));
}

/* =============== Login, cadastro, senha =============== */
function irParaDestino() {
  const d = sessionStorage.getItem('destino');
  sessionStorage.removeItem('destino');
  location.hash = d || (S.perfil?.papel === 'admin' ? '#/admin' : '#/agendar');
}

async function viewEntrar() {
  $('#conteudo').innerHTML = `
    <section class="cartao"><h2>Entrar</h2><p class="muted">Acesse para agendar e ver seus horários.</p>
      <form id="f" novalidate>
        <label class="campo">E-mail<input type="email" name="email" autocomplete="email" inputmode="email" required></label>
        <label class="campo">Senha<input type="password" name="senha" autocomplete="current-password" required></label>
        <div class="campo-erro" id="erro" role="alert"></div>
        <button class="btn" type="submit">Entrar</button>
      </form>
      <p class="centro" style="margin-top:14px"><a href="#/esqueci">Esqueci minha senha</a></p>
      <p class="centro">Ainda não tem conta? <a href="#/cadastro"><b>Criar conta</b></a></p>
    </section>`;
  $('#f').addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = e.target; const erro = $('#erro'); erro.textContent = '';
    const email = f.email.value.trim().toLowerCase(); const senha = f.senha.value;
    if (!emailOk(email)) { erro.textContent = 'Digite um e-mail válido.'; return; }
    if (!senha) { erro.textContent = 'Digite sua senha.'; return; }
    const b = $('button[type=submit]', f); b.disabled = true;
    const { data, error } = await sb.auth.signInWithPassword({ email, password: senha });
    b.disabled = false;
    if (error) { erro.textContent = msgErro(error); return; }
    await aplicarSessao(data.session);
    irParaDestino();
  });
}

async function viewCadastro() {
  $('#conteudo').innerHTML = `
    <section class="cartao"><h2>Criar conta</h2><p class="muted">Leva menos de um minuto.</p>
      <form id="f" novalidate>
        <label class="campo">Nome completo<input name="nome" autocomplete="name" required minlength="2"></label>
        <label class="campo">WhatsApp (com DDD)<input name="whatsapp" inputmode="tel" autocomplete="tel" placeholder="(21) 99999-9999" required></label>
        <label class="campo">E-mail<input type="email" name="email" autocomplete="email" inputmode="email" required></label>
        <label class="campo">Senha (mínimo 8 caracteres)<input type="password" name="senha" autocomplete="new-password" minlength="8" required></label>
        <div class="campo-erro" id="erro" role="alert"></div>
        <button class="btn" type="submit">Criar minha conta</button>
      </form>
      <p class="centro" style="margin-top:14px">Já tem conta? <a href="#/entrar"><b>Entrar</b></a></p>
    </section>`;
  mascaraFone($('input[name=whatsapp]'));
  $('#f').addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = e.target; const erro = $('#erro'); erro.textContent = '';
    const nome = f.nome.value.trim().replace(/\s+/g, ' ');
    const whatsapp = limparFone(f.whatsapp.value);
    const email = f.email.value.trim().toLowerCase();
    const senha = f.senha.value;
    if (nome.length < 2) { erro.textContent = 'Digite seu nome.'; return; }
    if (!foneOk(whatsapp)) { erro.textContent = 'WhatsApp inválido. Use DDD + número, ex.: (21) 98375-7276.'; return; }
    if (!emailOk(email)) { erro.textContent = 'Digite um e-mail válido.'; return; }
    if (senha.length < 8) { erro.textContent = 'A senha precisa ter pelo menos 8 caracteres.'; return; }
    const b = $('button[type=submit]', f); b.disabled = true;
    const { data, error } = await sb.auth.signUp({
      email, password: senha,
      options: { data: { nome, whatsapp }, emailRedirectTo: location.origin + location.pathname }
    });
    b.disabled = false;
    if (error) { erro.textContent = msgErro(error); return; }
    if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
      erro.textContent = 'Este e-mail já tem cadastro. Tente entrar.'; return;
    }
    if (data.session) { await aplicarSessao(data.session); toast('Conta criada! Bem-vinda 💛'); irParaDestino(); return; }
    $('#conteudo').innerHTML = `<section class="cartao sucesso"><div class="check-grande">✉</div><h2>Confirme seu e-mail</h2>
      <p>Enviamos um link para <b>${esc(email)}</b>. Abra o e-mail, confirme e depois entre no app.</p>
      <a class="btn" href="#/entrar">Ir para o login</a></section>`;
  });
}

async function viewEsqueci() {
  $('#conteudo').innerHTML = `
    <section class="cartao"><h2>Esqueci minha senha</h2><p class="muted">Enviaremos um link para você criar uma nova senha.</p>
      <form id="f" novalidate>
        <label class="campo">E-mail<input type="email" name="email" autocomplete="email" inputmode="email" required></label>
        <div class="campo-erro" id="erro" role="alert"></div>
        <button class="btn" type="submit">Enviar link</button>
      </form>
      <p class="centro" style="margin-top:14px"><a href="#/entrar">Voltar</a></p>
    </section>`;
  $('#f').addEventListener('submit', async (e) => {
    e.preventDefault();
    const email = e.target.email.value.trim().toLowerCase();
    if (!emailOk(email)) { $('#erro').textContent = 'Digite um e-mail válido.'; return; }
    const b = $('button[type=submit]', e.target); b.disabled = true;
    const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo: location.origin + location.pathname + '?recuperar=1' });
    b.disabled = false;
    if (error && /rate|many/i.test(error.message)) { $('#erro').textContent = msgErro(error); return; }
    $('#conteudo').innerHTML = `<section class="cartao sucesso"><div class="check-grande">✉</div><h2>Pronto!</h2>
      <p>Se esse e-mail tiver cadastro, você receberá o link em instantes. Olhe também o spam.</p>
      <a class="btn" href="#/entrar">Voltar ao login</a></section>`;
  });
}

async function viewNovaSenha() {
  $('#conteudo').innerHTML = `
    <section class="cartao"><h2>Nova senha</h2>
      <form id="f" novalidate>
        <label class="campo">Nova senha (mínimo 8 caracteres)<input type="password" name="s1" autocomplete="new-password" minlength="8" required></label>
        <label class="campo">Repita a senha<input type="password" name="s2" autocomplete="new-password" required></label>
        <div class="campo-erro" id="erro" role="alert"></div>
        <button class="btn" type="submit">Salvar nova senha</button>
      </form>
    </section>`;
  $('#f').addEventListener('submit', async (e) => {
    e.preventDefault();
    const { s1, s2 } = e.target;
    if (s1.value.length < 8) { $('#erro').textContent = 'A senha precisa ter pelo menos 8 caracteres.'; return; }
    if (s1.value !== s2.value) { $('#erro').textContent = 'As senhas não são iguais.'; return; }
    const b = $('button[type=submit]', e.target); b.disabled = true;
    const { error } = await sb.auth.updateUser({ password: s1.value });
    b.disabled = false;
    if (error) { $('#erro').textContent = msgErro(error); return; }
    toast('Senha alterada com sucesso!');
    location.hash = S.perfil?.papel === 'admin' ? '#/admin' : '#/';
  });
}

/* =============== Seletor de dia e horário (reutilizado) =============== */
function montarSeletor(cont, { servicoId = null, ignorarId = null, aoEscolher = () => {} }) {
  const dias = S.config?.dias_atendimento || [1, 2, 3, 4, 5, 6];
  const hoje = hojeISO();
  const lista = Array.from({ length: 45 }, (_, i) => addDias(hoje, i));
  let dataSel = null; let horaSel = null; let ticket = 0; let servico = servicoId;

  cont.innerHTML = `
    <div class="dias" role="listbox" aria-label="Escolha o dia">
      ${lista.map((d) => {
        const ok = dias.includes(isoDow(d)); const [, m, dd] = partes(d);
        return `<button type="button" class="dia ${ok ? '' : 'off'}" data-d="${d}" ${ok ? '' : 'disabled'} aria-label="${esc(fmtData(d))}">
          <span>${DIAS[diaSemana(d)]}</span><strong>${dd}</strong><small>${MESES_CURTO[m - 1]}</small></button>`;
      }).join('')}
    </div>
    <p class="dica" id="dicaHoras"></p>
    <div class="horas" id="horas" role="listbox" aria-label="Horários livres"></div>`;
  const elDica = $('#dicaHoras', cont); const elHoras = $('#horas', cont);

  async function carregarHoras() {
    horaSel = null; aoEscolher(null);
    elHoras.innerHTML = '';
    if (!servico) { elDica.textContent = 'Escolha o serviço primeiro.'; return; }
    if (!dataSel) { elDica.textContent = 'Escolha um dia para ver os horários.'; return; }
    elDica.textContent = 'Buscando horários livres…';
    const meu = ++ticket;
    const { data, error } = await sb.rpc('horarios_disponiveis', { p_data: dataSel, p_servico_id: servico, p_ignorar_agendamento: ignorarId });
    if (meu !== ticket) return;
    if (error) { elDica.textContent = msgErro(error); return; }
    const horas = (data || []).map((r) => hhmm(typeof r === 'string' ? r : r.hora));
    if (!horas.length) { elDica.textContent = 'Sem horários livres neste dia. Tente outro dia.'; return; }
    elDica.textContent = fmtData(dataSel);
    elHoras.innerHTML = horas.map((h) => `<button type="button" class="hora" data-h="${h}">${h}</button>`).join('');
  }

  cont.addEventListener('click', (e) => {
    const bd = e.target.closest('.dia'); const bh = e.target.closest('.hora');
    if (bd && !bd.disabled) {
      $$('.dia', cont).forEach((x) => x.classList.toggle('sel', x === bd));
      dataSel = bd.dataset.d; carregarHoras();
    } else if (bh) {
      $$('.hora', cont).forEach((x) => x.classList.toggle('sel', x === bh));
      horaSel = bh.dataset.h; aoEscolher({ data: dataSel, hora: horaSel });
    }
  });
  carregarHoras();
  return {
    setServico(id) { servico = id; carregarHoras(); },
    recarregar: carregarHoras,
    valor: () => (dataSel && horaSel ? { data: dataSel, hora: horaSel } : null)
  };
}

/* =============== Agendar =============== */
async function viewAgendar() {
  await carregarPublico();
  if (!S.servicos.length) { $('#conteudo').innerHTML = '<div class="vazio">Nenhum serviço disponível no momento.</div>'; return; }
  const q = new URLSearchParams((location.hash.split('?')[1]) || '');
  let servicoId = q.get('servico') && S.servicos.some((s) => s.id === q.get('servico')) ? q.get('servico') : null;
  let escolha = null;

  $('#conteudo').innerHTML = `
    <section class="passo"><h2><span class="num">1</span> Escolha o serviço</h2>
      <div class="servicos-escolha">
        ${S.servicos.map((s) => `<label class="cartao-op"><input type="radio" name="serv" value="${s.id}" ${s.id === servicoId ? 'checked' : ''}>
          <span class="op-corpo"><strong>${esc(s.nome)}</strong><small>aprox. ${s.duracao_minutos} min</small></span><span class="op-preco">${brl(s.preco)}</span></label>`).join('')}
      </div>
    </section>
    <section class="passo"><h2><span class="num">2</span> Dia e horário</h2><div id="seletor"></div></section>
    <div class="barra-confirmar">
      <div class="resumo" id="resumo">Escolha serviço, dia e horário</div>
      <button class="btn" id="btnConf" type="button" disabled>Confirmar agendamento</button>
    </div>`;

  const atualizar = () => {
    const s = S.servicos.find((x) => x.id === servicoId);
    $('#btnConf').disabled = !(s && escolha);
    $('#resumo').innerHTML = s && escolha
      ? `<b>${esc(s.nome)}</b> · ${esc(fmtDataCurta(escolha.data))} às <b>${esc(escolha.hora)}</b> · ${brl(s.preco)}`
      : 'Escolha serviço, dia e horário';
  };
  const sel = montarSeletor($('#seletor'), { servicoId, aoEscolher: (v) => { escolha = v; atualizar(); } });
  $$('input[name=serv]').forEach((r) => r.addEventListener('change', () => { servicoId = r.value; escolha = null; sel.setServico(servicoId); atualizar(); }));

  $('#btnConf').addEventListener('click', async () => {
    if (!servicoId || !escolha) return;
    const b = $('#btnConf'); b.disabled = true; b.textContent = 'Reservando…';
    const { data, error } = await sb.rpc('criar_agendamento', { p_servico_id: servicoId, p_data: escolha.data, p_hora: escolha.hora });
    if (error) {
      toast(msgErro(error), 'erro');
      b.textContent = 'Confirmar agendamento';
      if (String(error.message).includes('horario_indisponivel')) { escolha = null; await sel.recarregar(); }
      atualizar();
      return;
    }
    location.hash = '#/confirmado/' + data.id;
  });
}

async function viewConfirmado(id) {
  const { data: ag, error } = await sb.from('agendamentos').select('*, servicos(nome, preco)').eq('id', id).maybeSingle();
  if (error || !ag) { $('#conteudo').innerHTML = '<div class="vazio">Agendamento não encontrado.</div>'; return; }
  const nome = S.perfil?.nome || '';
  const msg = `Olá, Flávia! Acabei de agendar pelo app: ${ag.servicos.nome}, ${fmtData(ag.data)} às ${hhmm(ag.hora_inicio)}. Meu nome é ${nome}.`;
  $('#conteudo').innerHTML = `
    <section class="cartao sucesso">
      <div class="check-grande">✓</div>
      <h2>Horário confirmado!</h2>
      <p class="muted">Te esperamos no Shekinah Studio 💛</p>
      <div class="resumo-ag">
        <div><span>Serviço</span><b>${esc(ag.servicos.nome)}</b></div>
        <div><span>Dia</span><b>${esc(fmtData(ag.data))}</b></div>
        <div><span>Horário</span><b>${hhmm(ag.hora_inicio)} – ${hhmm(ag.hora_fim)}</b></div>
        <div><span>Valor</span><b>${brl(ag.servicos.preco)}</b></div>
        <div><span>Local</span><b style="text-align:right;max-width:60%">${esc(SALAO.endereco)}</b></div>
      </div>
      <div id="lembrete" style="margin-top:12px"></div>
      <div class="coluna-botoes">
        <a class="btn btn-zap" target="_blank" rel="noopener" href="${linkZap(SALAO.telefone, msg)}">Avisar a Flávia no WhatsApp</a>
        <a class="btn btn-sec" href="#/meus">Ver meus agendamentos</a>
      </div>
      <p class="dica" style="margin-top:12px">Você pode remarcar ou cancelar até 2 horas antes.</p>
    </section>`;
  mostrarCartaoLembrete();
}

/* =============== Meus agendamentos =============== */
async function viewMeus() {
  await carregarPublico();
  const { data, error } = await sb.from('agendamentos').select('*, servicos(nome, preco)')
    .eq('usuario_id', S.user.id).order('data').order('hora_inicio');
  if (error) throw error;
  const agora = agoraSP(); const lim = (S.config?.cancelamento_antecedencia_horas ?? 2) * 60;
  const futuro = (a) => a.status === 'confirmado' && paraMin(a.data, hhmm(a.hora_fim)) >= paraMin(agora.data, agora.hora);
  const proximos = data.filter(futuro);
  const historico = data.filter((a) => !futuro(a)).reverse();

  const card = (a, acoes) => `<article class="ag ${a.status === 'cancelado' ? 'cancelado' : ''}">
    <div class="hora-ag"><b>${hhmm(a.hora_inicio)}</b><small>${esc(fmtDataCurta(a.data))}</small></div>
    <div class="corpo"><strong>${esc(a.servicos?.nome || 'Serviço')}</strong>
      <span class="muted">${a.servicos ? brl(a.servicos.preco) : ''} · até ${hhmm(a.hora_fim)}</span>
      ${a.status !== 'confirmado' ? `<div><span class="badge ${a.status}">${a.status}</span></div>` : ''}
      ${acoes || ''}</div></article>`;

  $('#conteudo').innerHTML = `
    <h2>Meus agendamentos</h2>
    <div id="lembrete"></div>
    ${proximos.length ? proximos.map((a) => {
      const pode = minutosAte(a.data, a.hora_inicio) >= lim;
      return card(a, pode
        ? `<div class="acoes"><button class="btn btn-sec btn-mini" data-rem="${a.id}">Remarcar</button><button class="btn btn-perigo btn-mini" data-can="${a.id}">Cancelar</button></div>`
        : `<p class="dica">Faltam menos de ${lim / 60} h: para alterar, fale com a Flávia pelo WhatsApp.</p>`);
    }).join('') : '<div class="vazio">Você não tem horários marcados.<br><br><a class="btn" href="#/agendar">Agendar agora</a></div>'}
    ${historico.length ? `<div class="data-titulo">Histórico</div>${historico.map((a) => card(a)).join('')}` : ''}`;

  $$('[data-can]').forEach((b) => b.addEventListener('click', async () => {
    if (!(await confirmar('Cancelar horário?', 'Esse horário ficará livre para outra cliente.', 'Cancelar horário', 'Manter'))) return;
    const { error: e } = await sb.rpc('cancelar_agendamento', { p_agendamento_id: b.dataset.can });
    if (e) { toast(msgErro(e), 'erro'); return; }
    toast('Agendamento cancelado.'); render();
  }));
  mostrarCartaoLembrete();
  $$('[data-rem]').forEach((b) => b.addEventListener('click', () => {
    const ag = data.find((x) => x.id === b.dataset.rem);
    abrirRemarcar(ag, () => render());
  }));
}

function abrirRemarcar(ag, aoConcluir) {
  const m = abrirModal(`<h3>Remarcar horário</h3>
    <p class="muted">${esc(ag.servicos?.nome || '')} · hoje marcado para ${esc(fmtDataCurta(ag.data))} às ${hhmm(ag.hora_inicio)}</p>
    <div id="selRem"></div>
    <div class="linha-botoes"><button class="btn btn-sec" id="remVoltar">Voltar</button><button class="btn" id="remOk" disabled>Confirmar</button></div>`);
  let escolha = null;
  const sel = montarSeletor($('#selRem', m), { servicoId: ag.servico_id, ignorarId: ag.id, aoEscolher: (v) => { escolha = v; $('#remOk', m).disabled = !v; } });
  $('#remVoltar', m).addEventListener('click', fecharModal);
  $('#remOk', m).addEventListener('click', async () => {
    const b = $('#remOk', m); b.disabled = true;
    const { error } = await sb.rpc('remarcar_agendamento', { p_agendamento_id: ag.id, p_data: escolha.data, p_hora: escolha.hora });
    if (error) {
      toast(msgErro(error), 'erro');
      if (String(error.message).includes('horario_indisponivel')) { escolha = null; await sel.recarregar(); }
      else b.disabled = false;
      return;
    }
    fecharModal(); toast('Horário remarcado! ✨'); aoConcluir();
  });
}

/* =============== Painel da Flávia: agenda =============== */
const adminEstado = { modo: 'dia', ref: null, cancelados: false };

async function viewAdminAgenda() {
  await carregarPublico();
  if (!adminEstado.ref) adminEstado.ref = hojeISO();
  const E = adminEstado; const hoje = hojeISO();
  const ini = E.modo === 'dia' ? E.ref : inicioSemana(E.ref);
  const fim = E.modo === 'dia' ? E.ref : addDias(ini, 6);

  const [ags, blq] = await Promise.all([
    sb.from('agendamentos').select('*, servicos(nome, preco), usuarios(nome, whatsapp)').gte('data', ini).lte('data', fim).order('data').order('hora_inicio'),
    sb.from('bloqueios').select('*').gte('data', ini).lte('data', fim).order('hora_inicio', { nullsFirst: true })
  ]);
  if (ags.error) throw ags.error;
  const lista = (ags.data || []).filter((a) => E.cancelados || a.status !== 'cancelado');
  const bloqueios = blq.data || [];

  const titulo = E.modo === 'dia'
    ? (E.ref === hoje ? 'Hoje' : fmtDataCurta(E.ref))
    : `${fmtDataCurta(ini)} a ${fmtDataCurta(fim)}`;
  const subt = E.modo === 'dia' ? fmtData(E.ref) : 'Semana';

  // Mensagem pronta para a cliente: abre o WhatsApp dela e a Flávia só toca em enviar.
  const msgLembrete = (a, nome) => {
    const quando = a.data === hoje ? 'hoje' : a.data === addDias(hoje, 1) ? 'amanhã' : fmtData(a.data);
    const servico = a.servicos?.nome ? ` (${a.servicos.nome})` : '';
    return `Oi, ${nome.trim().split(/\s+/)[0]}! 💅 Passando para lembrar do seu horário no Shekinah Studio: ${quando} às ${hhmm(a.hora_inicio)}${servico}. Se precisar remarcar, é só me avisar por aqui.`;
  };
  const cartaoAg = (a) => {
    const nome = a.usuarios?.nome || a.cliente_avulso_nome || 'Cliente';
    const fone = a.usuarios?.whatsapp || a.cliente_avulso_whatsapp || '';
    const ativo = a.status === 'confirmado';
    return `<article class="ag ${a.status === 'cancelado' ? 'cancelado' : ''}">
      <div class="hora-ag"><b>${hhmm(a.hora_inicio)}</b><small>até ${hhmm(a.hora_fim)}</small></div>
      <div class="corpo">
        <strong>${esc(nome)}</strong>
        <span class="muted">${esc(a.servicos?.nome || '')}${a.servicos ? ' · ' + brl(a.servicos.preco) : ''}</span>
        ${fone ? `<div><a href="${linkZap(fone)}" target="_blank" rel="noopener">📱 ${esc(fmtFone(fone))}</a></div>` : ''}
        ${!a.usuario_id ? '<div><span class="badge">sem cadastro</span></div>' : ''}
        ${a.status !== 'confirmado' ? `<div><span class="badge ${a.status}">${a.status}</span></div>` : ''}
        ${ativo ? `<div class="acoes">
          ${fone && paraMin(a.data, hhmm(a.hora_inicio)) > paraMin(agoraSP().data, agoraSP().hora) ? `<a class="btn btn-zap btn-mini" href="${esc(linkZap(fone, msgLembrete(a, nome)))}" target="_blank" rel="noopener">💬 Avisar cliente</a>` : ''}
          <button class="btn btn-mini" data-conc="${a.id}">Concluir</button>
          <button class="btn btn-sec btn-mini" data-rem="${a.id}">Remarcar</button>
          <button class="btn btn-perigo btn-mini" data-can="${a.id}">Cancelar</button></div>` : ''}
      </div></article>`;
  };
  const cartaoBlq = (b) => `<article class="ag bloqueio"><div class="hora-ag"><b>${b.hora_inicio ? hhmm(b.hora_inicio) : '—'}</b><small>${b.hora_inicio ? 'até ' + hhmm(b.hora_fim) : 'dia todo'}</small></div>
    <div class="corpo"><strong>Bloqueado</strong><span class="muted">${esc(b.motivo || 'Sem motivo informado')}</span></div></article>`;

  let corpo = '';
  const diasMostrar = E.modo === 'dia' ? [E.ref] : Array.from({ length: 7 }, (_, i) => addDias(ini, i));
  for (const d of diasMostrar) {
    const doDia = [...bloqueios.filter((b) => b.data === d).map((b) => ({ t: b.hora_inicio || '00:00', h: cartaoBlq(b) })),
      ...lista.filter((a) => a.data === d).map((a) => ({ t: a.hora_inicio, h: cartaoAg(a) }))]
      .sort((x, y) => String(x.t).localeCompare(String(y.t)));
    if (E.modo === 'semana') {
      if (!doDia.length && isoDow(d) === 7) continue;
      corpo += `<div class="data-titulo">${esc(fmtDataCurta(d))}${d === hoje ? ' · hoje' : ''}</div>`;
    }
    corpo += doDia.length ? doDia.map((x) => x.h).join('') : '<div class="vazio">Nenhum atendimento.</div>';
  }

  const hojeAtivos = (ags.data || []).filter((a) => a.data === hoje && a.status === 'confirmado');
  const avisoHoje = (E.modo === 'dia' && E.ref === hoje)
    ? `<div class="aviso-hoje"><b>🔔 Lembrete de hoje:</b> ${hojeAtivos.length
        ? `${hojeAtivos.length} atendimento${hojeAtivos.length > 1 ? 's' : ''} — primeiro às ${hhmm(hojeAtivos[0].hora_inicio)}.`
        : 'nenhum atendimento marcado.'}
        ${('Notification' in window && Notification.permission === 'default') ? '<div style="margin-top:8px"><button class="btn btn-sec btn-mini" id="btnNotif">Ativar avisos neste aparelho</button></div>' : ''}</div>`
    : '';

  $('#conteudo').innerHTML = `
    <div class="abas"><button data-modo="dia" class="${E.modo === 'dia' ? 'ativo' : ''}">Dia</button><button data-modo="semana" class="${E.modo === 'semana' ? 'ativo' : ''}">Semana</button></div>
    <div class="nav-data"><button data-nav="-1" aria-label="Anterior">‹</button>
      <div class="meio"><b>${esc(titulo)}</b><span class="muted">${esc(subt)}</span></div>
      <button data-nav="1" aria-label="Próximo">›</button></div>
    <p class="centro"><button class="btn btn-sec btn-mini" id="btnHoje">Ir para hoje</button></p>
    ${avisoHoje}
    <label class="check"><input type="checkbox" id="chkCanc" ${E.cancelados ? 'checked' : ''}> Mostrar cancelados</label>
    ${corpo}
    <button class="btn fab" id="btnNovo" style="width:auto">＋ Novo agendamento</button>`;

  $$('[data-modo]').forEach((b) => b.addEventListener('click', () => { E.modo = b.dataset.modo; render(); }));
  $$('[data-nav]').forEach((b) => b.addEventListener('click', () => { E.ref = addDias(E.ref, Number(b.dataset.nav) * (E.modo === 'dia' ? 1 : 7)); render(); }));
  $('#btnHoje').addEventListener('click', () => { E.ref = hoje; render(); });
  $('#chkCanc').addEventListener('change', (e) => { E.cancelados = e.target.checked; render(); });
  $('#btnNovo').addEventListener('click', () => abrirNovoAgendamento(() => render()));
  const bn = $('#btnNotif');
  if (bn) bn.addEventListener('click', async () => { try { await Notification.requestPermission(); } catch (_) {} render(); });

  // aviso do dia (uma vez por dia, neste aparelho)
  try {
    if (E.modo === 'dia' && E.ref === hoje && 'Notification' in window && Notification.permission === 'granted' && hojeAtivos.length) {
      const chave = 'aviso-' + hoje;
      if (!localStorage.getItem(chave)) {
        localStorage.setItem(chave, '1');
        new Notification('Shekinah Studio', { body: `Hoje você tem ${hojeAtivos.length} atendimento(s). Primeiro às ${hhmm(hojeAtivos[0].hora_inicio)}.` });
      }
    }
  } catch (_) { /* ignora */ }

  const porId = (id) => (ags.data || []).find((a) => a.id === id);
  $$('[data-can]').forEach((b) => b.addEventListener('click', async () => {
    if (!(await confirmar('Cancelar agendamento?', 'O horário ficará livre.', 'Cancelar agendamento', 'Manter'))) return;
    const { error } = await sb.rpc('cancelar_agendamento', { p_agendamento_id: b.dataset.can });
    if (error) { toast(msgErro(error), 'erro'); return; }
    toast('Agendamento cancelado.'); render();
  }));
  $$('[data-conc]').forEach((b) => b.addEventListener('click', async () => {
    const { error } = await sb.from('agendamentos').update({ status: 'concluido' }).eq('id', b.dataset.conc);
    if (error) { toast(msgErro(error), 'erro'); return; }
    toast('Marcado como concluído.'); render();
  }));
  $$('[data-rem]').forEach((b) => b.addEventListener('click', () => abrirRemarcar(porId(b.dataset.rem), () => render())));
}

async function abrirNovoAgendamento(aoConcluir) {
  const { data: clientes } = await sb.from('usuarios').select('id, nome, whatsapp').eq('papel', 'cliente').order('nome');
  const m = abrirModal(`<h3>Novo agendamento</h3>
    <label class="campo">Cliente
      <select id="nvCliente"><option value="">— Cliente sem cadastro —</option>
        ${(clientes || []).map((c) => `<option value="${c.id}">${esc(c.nome)} · ${esc(fmtFone(c.whatsapp))}</option>`).join('')}</select></label>
    <div id="nvAvulso">
      <label class="campo">Nome da cliente<input id="nvNome" autocomplete="off"></label>
      <label class="campo">WhatsApp (opcional)<input id="nvFone" inputmode="tel" placeholder="(21) 99999-9999"></label>
    </div>
    <label class="campo">Serviço
      <select id="nvServ"><option value="">Escolha…</option>${S.servicos.map((s) => `<option value="${s.id}">${esc(s.nome)} · ${brl(s.preco)}</option>`).join('')}</select></label>
    <div id="nvSel"></div>
    <div class="campo-erro" id="nvErro" role="alert"></div>
    <div class="linha-botoes"><button class="btn btn-sec" id="nvVoltar">Voltar</button><button class="btn" id="nvOk" disabled>Salvar</button></div>`);
  mascaraFone($('#nvFone', m));
  let escolha = null;
  const validar = () => { $('#nvOk', m).disabled = !(escolha && $('#nvServ', m).value && ($('#nvCliente', m).value || $('#nvNome', m).value.trim().length >= 2)); };
  const sel = montarSeletor($('#nvSel', m), { aoEscolher: (v) => { escolha = v; validar(); } });
  $('#nvCliente', m).addEventListener('change', () => { $('#nvAvulso', m).style.display = $('#nvCliente', m).value ? 'none' : ''; validar(); });
  $('#nvNome', m).addEventListener('input', validar);
  $('#nvServ', m).addEventListener('change', (e) => { escolha = null; sel.setServico(e.target.value || null); validar(); });
  $('#nvVoltar', m).addEventListener('click', fecharModal);
  $('#nvOk', m).addEventListener('click', async () => {
    const cli = $('#nvCliente', m).value; const err = $('#nvErro', m); err.textContent = '';
    const args = { p_servico_id: $('#nvServ', m).value, p_data: escolha.data, p_hora: escolha.hora };
    if (cli) args.p_usuario_id = cli;
    else {
      const f = limparFone($('#nvFone', m).value);
      if (f && !foneOk(f)) { err.textContent = 'WhatsApp inválido.'; return; }
      args.p_nome_avulso = $('#nvNome', m).value.trim(); args.p_whatsapp_avulso = f || null;
    }
    const b = $('#nvOk', m); b.disabled = true;
    const { error } = await sb.rpc('criar_agendamento', args);
    if (error) {
      err.textContent = msgErro(error);
      if (String(error.message).includes('horario_indisponivel')) { escolha = null; await sel.recarregar(); }
      validar(); return;
    }
    fecharModal(); toast('Agendamento criado!'); aoConcluir();
  });
}

/* =============== Painel: horários, intervalos e bloqueios =============== */
async function viewAdminHorarios() {
  await carregarPublico();
  const c = S.config || { dias_atendimento: [1, 2, 3, 4, 5, 6], hora_abertura: '08:00', hora_fechamento: '18:00', passo_minutos: 30, intervalo_minutos: 10, pausa_inicio: null, pausa_fim: null };
  const hoje = hojeISO();
  const { data: blqs } = await sb.from('bloqueios').select('*').gte('data', hoje).order('data').order('hora_inicio', { nullsFirst: true });
  const nomesDias = [[1, 'Seg'], [2, 'Ter'], [3, 'Qua'], [4, 'Qui'], [5, 'Sex'], [6, 'Sáb']];

  $('#conteudo').innerHTML = `
    <h2>Horários de atendimento</h2>
    <form id="fCfg" class="cartao" novalidate>
      <p><b>Dias em que atende</b></p>
      <div class="dias-semana">${nomesDias.map(([n, r]) => `<label class="check"><input type="checkbox" name="dia" value="${n}" ${c.dias_atendimento.includes(n) ? 'checked' : ''}> ${r}</label>`).join('')}</div>
      <div class="linha-2">
        <label class="campo">Abre às<input type="time" name="abre" value="${hhmm(c.hora_abertura)}" required></label>
        <label class="campo">Fecha às<input type="time" name="fecha" value="${hhmm(c.hora_fechamento)}" required></label>
      </div>
      <div class="linha-2">
        <label class="campo">Horários a cada (min)<input type="number" name="passo" min="5" max="240" step="5" value="${c.passo_minutos}" required></label>
        <label class="campo">Intervalo entre clientes (min)<input type="number" name="intervalo" min="0" max="120" step="5" value="${c.intervalo_minutos}" required></label>
      </div>
      <div class="linha-2">
        <label class="campo">Pausa diária — início<input type="time" name="pi" value="${c.pausa_inicio ? hhmm(c.pausa_inicio) : ''}"></label>
        <label class="campo">Pausa diária — fim<input type="time" name="pf" value="${c.pausa_fim ? hhmm(c.pausa_fim) : ''}"></label>
      </div>
      <p class="dica">Pausa é opcional (ex.: almoço). Domingo nunca é oferecido.</p>
      <div class="campo-erro" id="erroCfg" role="alert"></div>
      <button class="btn" type="submit">Salvar horários</button>
    </form>

    <h2>Folgas e dias bloqueados</h2>
    <form id="fBlq" class="cartao" novalidate>
      <label class="campo">Dia<input type="date" name="data" min="${hoje}" required></label>
      <label class="check"><input type="checkbox" name="todo" checked> Bloquear o dia inteiro</label>
      <div class="linha-2" id="faixa" style="display:none">
        <label class="campo">De<input type="time" name="de"></label>
        <label class="campo">Até<input type="time" name="ate"></label>
      </div>
      <label class="campo">Motivo (opcional)<input name="motivo" maxlength="80" placeholder="Folga, consulta, feriado…"></label>
      <div class="campo-erro" id="erroBlq" role="alert"></div>
      <button class="btn" type="submit">Bloquear</button>
    </form>
    <h3>Próximos bloqueios</h3>
    ${(blqs || []).length ? blqs.map((b) => `<article class="ag bloqueio"><div class="hora-ag"><b>${esc(fmtDataCurta(b.data))}</b><small>${b.hora_inicio ? hhmm(b.hora_inicio) + '–' + hhmm(b.hora_fim) : 'dia todo'}</small></div>
      <div class="corpo"><strong>${esc(b.motivo || 'Bloqueio')}</strong><div class="acoes"><button class="btn btn-perigo btn-mini" data-del="${b.id}">Remover</button></div></div></article>`).join('')
      : '<div class="vazio">Nenhum bloqueio futuro.</div>'}`;

  $('#fCfg').addEventListener('submit', async (e) => {
    e.preventDefault(); const f = e.target; const erro = $('#erroCfg'); erro.textContent = '';
    const dias = $$('input[name=dia]:checked', f).map((x) => Number(x.value));
    if (!dias.length) { erro.textContent = 'Marque pelo menos um dia de atendimento.'; return; }
    if (!f.abre.value || !f.fecha.value || f.fecha.value <= f.abre.value) { erro.textContent = 'O horário de fechar precisa ser depois do de abrir.'; return; }
    const pi = f.pi.value || null; const pf = f.pf.value || null;
    if ((pi && !pf) || (!pi && pf) || (pi && pf <= pi)) { erro.textContent = 'Confira a pausa: preencha início e fim (fim depois do início).'; return; }
    const { error } = await sb.from('configuracoes').update({
      dias_atendimento: dias, hora_abertura: f.abre.value, hora_fechamento: f.fecha.value,
      passo_minutos: Number(f.passo.value), intervalo_minutos: Number(f.intervalo.value), pausa_inicio: pi, pausa_fim: pf
    }).eq('id', 1);
    if (error) { erro.textContent = msgErro(error); return; }
    toast('Horários salvos!'); S.config = null;
  });

  const fb = $('#fBlq');
  fb.todo.addEventListener('change', () => { $('#faixa').style.display = fb.todo.checked ? 'none' : ''; });
  fb.addEventListener('submit', async (e) => {
    e.preventDefault(); const erro = $('#erroBlq'); erro.textContent = '';
    if (!fb.data.value) { erro.textContent = 'Escolha o dia.'; return; }
    const reg = { data: fb.data.value, motivo: fb.motivo.value.trim() || null, hora_inicio: null, hora_fim: null };
    if (!fb.todo.checked) {
      if (!fb.de.value || !fb.ate.value || fb.ate.value <= fb.de.value) { erro.textContent = 'Informe a faixa de horas (fim depois do início).'; return; }
      reg.hora_inicio = fb.de.value; reg.hora_fim = fb.ate.value;
    }
    const { error } = await sb.from('bloqueios').insert(reg);
    if (error) { erro.textContent = msgErro(error); return; }
    toast('Dia bloqueado.'); render();
  });
  $$('[data-del]').forEach((b) => b.addEventListener('click', async () => {
    const { error } = await sb.from('bloqueios').delete().eq('id', b.dataset.del);
    if (error) { toast(msgErro(error), 'erro'); return; }
    toast('Bloqueio removido.'); render();
  }));
}

/* =============== Painel: serviços e preços =============== */
/* =============== Finanças (só a Flávia) =============== */
const finEstado = { ano: null, mes: null };
async function viewAdminFinancas() {
  const hoje = hojeISO();
  if (!finEstado.ano) { finEstado.ano = Number(hoje.slice(0, 4)); finEstado.mes = Number(hoje.slice(5, 7)); }
  const { ano, mes } = finEstado;
  const { data, error } = await sb.from('agendamentos').select('data, valor, servicos(nome, preco)')
    .eq('status', 'concluido').gte('data', `${ano}-01-01`).lte('data', `${ano}-12-31`);
  if (error) throw error;
  const reg = (data || []).map((a) => ({ data: a.data, valor: Number(a.valor ?? a.servicos?.preco ?? 0), nome: a.servicos?.nome || 'Serviço' }));
  const soma = (l) => l.reduce((t, r) => t + r.valor, 0);
  const doDia = reg.filter((r) => r.data === hoje);
  const doMes = reg.filter((r) => Number(r.data.slice(5, 7)) === mes);
  const porMes = Array.from({ length: 12 }, (_, i) => { const l = reg.filter((r) => Number(r.data.slice(5, 7)) === i + 1); return { n: l.length, v: soma(l) }; });
  const ultDia = new Date(Date.UTC(ano, mes, 0)).getUTCDate();
  const porDia = Array.from({ length: ultDia }, (_, i) => { const d = `${ano}-${String(mes).padStart(2, '0')}-${String(i + 1).padStart(2, '0')}`; const l = reg.filter((r) => r.data === d); return { n: l.length, v: soma(l) }; });
  const porServ = {};
  doMes.forEach((r) => { porServ[r.nome] = porServ[r.nome] || { n: 0, v: 0 }; porServ[r.nome].n++; porServ[r.nome].v += r.valor; });
  const barras = (arr, rot, atual) => {
    const max = Math.max(1, ...arr.map((x) => x.v));
    return `<div class="grafico">${arr.map((x, i) => `<div class="col ${i === atual ? 'atual' : ''}" title="${esc(rot(i))}: ${brl(x.v)} · ${x.n} atend.">
      <span class="val">${x.v ? Math.round(x.v) : ''}</span><i style="height:${Math.max(x.v ? 4 : 0, (x.v / max) * 100)}%"></i><small>${esc(rot(i))}</small></div>`).join('')}</div>`;
  };
  const card = (t, l) => `<div class="fin-card"><small>${t}</small><b>${brl(soma(l))}</b><span>${l.length} ${l.length === 1 ? 'atendimento' : 'atendimentos'}</span></div>`;
  $('#conteudo').innerHTML = `
    <h2>Finanças</h2>
    <p class="muted">Conta só os atendimentos marcados como <b>Concluir</b> na Agenda.</p>
    <div class="fin-grade">
      ${card('Hoje', doDia)}
      ${card(MESES[mes - 1].charAt(0).toUpperCase() + MESES[mes - 1].slice(1), doMes)}
      ${card('Ano ' + ano, reg)}
    </div>
    <section class="cartao">
      <div class="fin-nav"><button class="btn btn-sec btn-mini" id="finAnt">‹</button><h3>${MESES[mes - 1]} de ${ano}</h3><button class="btn btn-sec btn-mini" id="finProx">›</button></div>
      <p class="muted">Faturamento por dia (R$)</p>
      ${barras(porDia, (i) => ((i + 1) % 5 === 0 || i === 0 ? String(i + 1) : ''), ano === Number(hoje.slice(0, 4)) && mes === Number(hoje.slice(5, 7)) ? Number(hoje.slice(8, 10)) - 1 : -1)}
    </section>
    <section class="cartao">
      <h3>Ano ${ano}, mês a mês</h3>
      <p class="muted">Faturamento por mês (R$)</p>
      ${barras(porMes, (i) => MESES_CURTO[i], mes - 1)}
    </section>
    <section class="cartao">
      <h3>Unhas feitas em ${MESES[mes - 1]}</h3>
      ${Object.keys(porServ).length ? `<ul class="lista-preco">${Object.entries(porServ).sort((a, b) => b[1].v - a[1].v).map(([n, x]) => `<li><b>${esc(n)}</b><span class="preco">${x.n}× · ${brl(x.v)}</span></li>`).join('')}</ul>` : '<p class="muted">Nenhum atendimento concluído neste mês.</p>'}
    </section>
    <section class="cartao">
      <h3>Resumo do dia no WhatsApp</h3>
      <p class="muted">Todo dia às 19h (segunda a sábado) chega o que você fez e quanto ganhou.</p>
      <p class="dica">Ativar (uma vez): abra o <a href="https://www.callmebot.com/?p=4333" target="_blank" rel="noopener">passo a passo do CallMeBot</a>, salve o número que aparece lá e mande para ele <b>I allow callmebot to send me messages</b>. Ele responde com a sua chave (APIKEY). O serviço é gratuito, para uso pessoal, e não é do WhatsApp.</p>
      <form id="fZap">
        <label class="campo">Seu WhatsApp (o que enviou a mensagem)<input name="fone" inputmode="tel" value="${esc(fmtFone(SALAO.telefone.replace(/\D/g, '')))}" required></label>
        <label class="campo">Chave que o robô mandou<input name="chave" inputmode="numeric" autocomplete="off" required></label>
        <button class="btn" type="submit">Salvar chave</button>
      </form>
      <p><button type="button" class="btn btn-sec btn-mini" id="btnResumo">Enviar o resumo de hoje agora</button></p>
    </section>`;
  $('#fZap').addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = e.target;
    const { error: erro } = await sb.rpc('configurar_resumo_zap', { p_fone: f.fone.value, p_chave: f.chave.value });
    if (erro) { toast('Confira o número e a chave.', 'erro'); return; }
    f.chave.value = ''; toast('Chave salva!');
  });
  $('#btnResumo').addEventListener('click', async () => {
    const { data: r, error: erro } = await sb.rpc('testar_resumo_zap');
    if (erro) { toast(msgErro(erro), 'erro'); return; }
    if (r === 'nao_configurado') { toast('Salve a chave primeiro.', 'erro'); return; }
    toast('Pedido enviado. Veja o WhatsApp em alguns minutos.');
  });
  const mover = (d) => { let m = finEstado.mes + d, a = finEstado.ano; if (m < 1) { m = 12; a--; } if (m > 12) { m = 1; a++; } finEstado.mes = m; finEstado.ano = a; render(); };
  $('#finAnt').addEventListener('click', () => mover(-1));
  $('#finProx').addEventListener('click', () => mover(1));
}

async function viewAdminServicos() {
  const { data, error } = await sb.from('servicos').select('*').order('ativo', { ascending: false }).order('nome');
  if (error) throw error;
  $('#conteudo').innerHTML = `
    <h2>Serviços e preços</h2>
    ${(data || []).map((s) => `<article class="ag ${s.ativo ? '' : 'cancelado'}">
      <div class="corpo"><strong>${esc(s.nome)}</strong>
        <span class="muted">${brl(s.preco)} · ${s.duracao_minutos} min ${s.ativo ? '' : '· <span class="badge cancelado">oculto</span>'}</span>
        <div class="acoes"><button class="btn btn-sec btn-mini" data-ed="${s.id}">Editar</button></div></div></article>`).join('')
      || '<div class="vazio">Nenhum serviço cadastrado.</div>'}
    <button class="btn fab" id="btnNovoServ" style="width:auto">＋ Novo serviço</button>`;
  const abrir = (s) => {
    const m = abrirModal(`<h3>${s ? 'Editar serviço' : 'Novo serviço'}</h3>
      <form id="fs" novalidate>
        <label class="campo">Nome<input name="nome" maxlength="60" value="${esc(s?.nome || '')}" required></label>
        <div class="linha-2">
          <label class="campo">Preço (R$)<input name="preco" type="number" min="0" step="0.01" inputmode="decimal" value="${s ? Number(s.preco) : ''}" required></label>
          <label class="campo">Duração (min)<input name="dur" type="number" min="15" max="480" step="5" inputmode="numeric" value="${s ? s.duracao_minutos : 45}" required></label>
        </div>
        <label class="check"><input type="checkbox" name="ativo" ${!s || s.ativo ? 'checked' : ''}> Mostrar para as clientes</label>
        <div class="campo-erro" id="erroS" role="alert"></div>
        <div class="linha-botoes"><button type="button" class="btn btn-sec" id="sVoltar">Voltar</button><button class="btn" type="submit">Salvar</button></div>
      </form>`);
    $('#sVoltar', m).addEventListener('click', fecharModal);
    $('#fs', m).addEventListener('submit', async (e) => {
      e.preventDefault(); const f = e.target; const erro = $('#erroS', m); erro.textContent = '';
      const reg = { nome: f.nome.value.trim(), preco: Number(f.preco.value), duracao_minutos: Number(f.dur.value), ativo: f.ativo.checked };
      if (reg.nome.length < 2) { erro.textContent = 'Digite o nome do serviço.'; return; }
      if (!(reg.preco >= 0) || f.preco.value === '') { erro.textContent = 'Informe um preço válido.'; return; }
      if (!(reg.duracao_minutos >= 15 && reg.duracao_minutos <= 480)) { erro.textContent = 'Duração entre 15 e 480 minutos.'; return; }
      const q = s ? sb.from('servicos').update(reg).eq('id', s.id) : sb.from('servicos').insert(reg);
      const { error: er } = await q;
      if (er) { erro.textContent = msgErro(er); return; }
      fecharModal(); toast('Serviço salvo!'); render();
    });
  };
  $('#btnNovoServ').addEventListener('click', () => abrir(null));
  $$('[data-ed]').forEach((b) => b.addEventListener('click', () => abrir(data.find((x) => x.id === b.dataset.ed))));
}

/* =============== Início do app =============== */
(async function iniciar() {
  if (!sb) {
    desenharCasca('/');
    $('#conteudo').innerHTML = `<div class="aviso-setup"><h3>Falta configurar o banco</h3>
      <p>Abra <code>public/js/config.js</code> e cole a URL do projeto Supabase e a chave <b>anon public</b>. Veja o passo a passo no <code>README.md</code>.</p></div>`;
    return;
  }
  try { await iniciarSessao(); } catch (e) { console.error(e); }
  window.addEventListener('hashchange', render);
  render();
})();
})();

/* =============== Mostrar/ocultar senha (botão de olho) =============== */
const OLHO_ABERTO = '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>';
const OLHO_FECHADO = '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 3l18 18"/><path d="M10.6 5.1A10.8 10.8 0 0 1 12 5c6.4 0 10 7 10 7a17.6 17.6 0 0 1-3.1 4M6.6 6.6C3.8 8.4 2 12 2 12s3.6 7 10 7c1.9 0 3.6-.6 5-1.5"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/></svg>';
function prepararOlhos(raiz = document) {
  raiz.querySelectorAll('input[type="password"]:not([data-olho])').forEach((inp) => {
    inp.dataset.olho = '1';
    const caixa = document.createElement('span');
    caixa.className = 'senha-caixa';
    inp.parentNode.insertBefore(caixa, inp);
    caixa.appendChild(inp);
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'olho';
    b.innerHTML = OLHO_FECHADO;
    b.setAttribute('aria-label', 'Mostrar senha');
    b.addEventListener('click', (e) => {
      e.preventDefault();
      const mostrar = inp.type === 'password';
      inp.type = mostrar ? 'text' : 'password';
      b.innerHTML = mostrar ? OLHO_ABERTO : OLHO_FECHADO;
      b.setAttribute('aria-label', mostrar ? 'Ocultar senha' : 'Mostrar senha');
      inp.focus();
    });
    caixa.appendChild(b);
  });
}
new MutationObserver(() => prepararOlhos()).observe(document.body, { childList: true, subtree: true });
prepararOlhos();
