// Mesa: desenho no canvas, mira, força, efeito, bola na mão e animação das tacadas.
import { W, H, R, F, CACAPAS, TABELAS, CABECA, PE, simular } from './fisica.js';
import { grupoDe, timeDe, restam } from './regras.js';
import * as som from './som.js';

const B = 58; // tabela + madeira ao redor da área de jogo
const CW = W + 2 * B;
const CH = H + 2 * B;
const ESCALA = 2; // canvas em 2x para ficar nítido
const CORES = { 1: '#f2c12e', 2: '#1f4fb5', 3: '#c8302a', 4: '#5b2d84', 5: '#e5722a', 6: '#1d7a45', 7: '#7d2422', 8: '#151515' };
const cor = (n) => CORES[n > 8 ? n - 8 : n];
const MARFIM = '#f4efe2';

let el = null;
let v = null;
let seat = 0;
let nomes = [];
let agir = () => {};
let mirar = () => {};
let mira = { dx: 1, dy: 0 };
let forca = 0;
let efeito = { x: 0, y: 0 };
let remota = null; // mira de quem está jogando, vista por quem assiste
let anim = null;
let animChave;
let previa = null; // branca sendo arrastada (bola na mão)
let arrastando = false;
const PUXE_MAX = 220; // px puxados na mesa para a força máxima
let puxe = null; // ponto onde começou o clique-e-puxa
let travada = false; // clique trava a mira: ir até a barra de força não tira a mira do lugar
let minhaVezAntes = false;
let fundo = null;
let esperando = false; // tacada enviada, aguardando o anfitrião

export function montar(raiz, fns) {
  ({ agir, mirar } = fns);
  raiz.innerHTML = `
    <div class="placar-sinuca"><div class="time" data-t="0"></div><p class="vez" aria-live="polite"></p><div class="time" data-t="1"></div></div>
    <div class="area">
      <canvas class="pano" width="${CW * ESCALA}" height="${CH * ESCALA}" aria-label="Mesa de sinuca"></canvas>
      <div class="controles">
        <div class="forca" role="slider" tabindex="0" aria-label="Força da tacada: puxe para baixo e solte" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0">
          <div class="trilho"><div class="puxado"></div></div><span>0%</span>
        </div>
        <div class="efeito-box"><button class="efeito" aria-label="Efeito na branca: toque onde o taco bate"><i></i></button><small>Efeito</small></div>
      </div>
    </div>
    <p class="msg" aria-live="polite"></p>`;
  el = {
    canvas: raiz.querySelector('canvas'), forca: raiz.querySelector('.forca'), puxado: raiz.querySelector('.puxado'),
    pct: raiz.querySelector('.forca span'), efeito: raiz.querySelector('.efeito'), ponto: raiz.querySelector('.efeito i'),
    times: raiz.querySelectorAll('.time'), vez: raiz.querySelector('.vez'), msg: raiz.querySelector('.msg'),
  };
  el.ctx = el.canvas.getContext('2d');
  if (!fundo) {
    fundo = desenharFundo();
    document.fonts?.ready.then(() => (fundo = desenharFundo())); // plaquinha com a fonte certa
  }
  ligarEntrada();
  requestAnimationFrame(quadro);
}

export function resetar() {
  v = null; el = null; anim = null; esperando = false; puxe = null; animChave = undefined; previa = null; remota = null; forca = 0; minhaVezAntes = false;
}

export function atualizar(nv, meuSeat, ns) {
  const chave = nv.ultima ? nv.partida + ':' + nv.ultima.id : nv.partida;
  if (animChave === undefined) animChave = chave; // acabou de entrar: não anima tacada velha
  else if (chave !== animChave) {
    animChave = chave;
    if (nv.ultima) {
      const r = simular(nv.ultima.antes, nv.ultima.tacada, true);
      anim = { quadros: r.quadros, sons: r.sons, t0: performance.now(), tocados: 0 };
      som.somTaco(nv.ultima.tacada.forca);
    } else anim = null;
  }
  v = nv; seat = meuSeat; nomes = ns; previa = null; remota = null; esperando = false; travada = false;
  if (!anim) hud();
}

// Anfitrião recusou a ação: devolve o controle.
export function liberar() { esperando = false; previa = null; }

export function miraRemota(m) {
  if (v && m.seat === v.vez && m.seat !== seat) remota = m;
}

const podeJogar = () => v && v.fase === 'mira' && v.vez === seat && !anim && !esperando;
const branca = () => previa ?? v.bolas[0];

// ---------- placar ----------
function nomeTime(t) {
  return v.n === 4 ? `${nomes[t]} e ${nomes[t + 2]}` : nomes[t];
}
function hud() {
  if (!el || !v) return;
  el.times.forEach((div, t) => {
    const g = v.grupos[t];
    const nums = g ? v.bolas.filter((b) => grupoDe(b.n) === g && !b.fora).map((b) => b.n) : [];
    if (g && !nums.length && !v.bolas.find((b) => b.n === 8).fora) nums.push(8);
    const bolas = nums.map((n) => `<i class="mini-bola${n > 8 ? ' listrada' : ''}" style="--c:${cor(n)}">${n}</i>`).join('');
    div.className = 'time' + (v.fase === 'mira' && timeDe(v.vez) === t ? ' ativo' : '') + (v.vencedor === t ? ' venceu' : '') + (timeDe(seat) === t ? ' meu' : '');
    div.innerHTML = `<b>${esc(nomeTime(t))}</b><small>${g ? (g === 'lisas' ? 'Lisas' : 'Listradas') : 'Mesa aberta'}${v.divida?.[t] ? `, deve ${v.divida[t]} bola${v.divida[t] > 1 ? 's' : ''}` : ''}</small><span class="restantes">${bolas}</span>`;
  });
  el.vez.textContent = v.fase === 'fim' ? `${nomeTime(v.vencedor)} ${v.n === 4 ? 'venceram' : 'venceu'}!`
    : v.vez === seat ? (v.bolaNaMao ? 'Sua vez, com bola na mão' : 'Sua vez') : `Vez de ${nomes[v.vez]}`;
  el.msg.textContent = v.msg;
  const minha = podeJogar();
  if (minha && !minhaVezAntes) som.sininho();
  minhaVezAntes = minha;
  el.canvas.classList.toggle('minha-vez', minha);
}
const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// ---------- entrada ----------
function pos(e) {
  const r = el.canvas.getBoundingClientRect();
  return { x: ((e.clientX - r.left) / r.width) * CW - B, y: ((e.clientY - r.top) / r.height) * CH - B };
}
function apontar(p) {
  const c = branca();
  const dx = p.x - c.x;
  const dy = p.y - c.y;
  const d = Math.hypot(dx, dy);
  if (d < 2) return;
  mira = { dx: dx / d, dy: dy / d };
  avisarMira();
}
let miraTimer = null;
function avisarMira() {
  if (miraTimer) return;
  miraTimer = setTimeout(() => {
    miraTimer = null;
    if (podeJogar()) mirar({ dx: mira.dx, dy: mira.dy, forca, x: branca().x, y: branca().y });
  }, 60);
}
function lugarDaBranca(p) {
  const maxX = v.cozinha ? CABECA : W - R;
  return { x: Math.min(maxX, Math.max(R, p.x)), y: Math.min(H - R, Math.max(R, p.y)), fora: false, n: 0 };
}
function girar(graus) {
  const a = (graus * Math.PI) / 180;
  const c = Math.cos(a);
  const s = Math.sin(a);
  mira = { dx: mira.dx * c - mira.dy * s, dy: mira.dx * s + mira.dy * c };
  avisarMira();
}
function mudarForca(f) {
  forca = Math.min(1, Math.max(0, f));
  el.puxado.style.height = forca * 100 + '%';
  el.forca.style.setProperty('--puxa', forca); // o taco da barra desce junto
  const pct = Math.round(forca * 100);
  el.pct.textContent = pct + '%';
  el.forca.setAttribute('aria-valuenow', pct);
  avisarMira();
}
function tacar() {
  if (!podeJogar() || v.bolas[0].fora || forca < 0.02) return mudarForca(0);
  esperando = true;
  agir({ t: 'tacar', dx: mira.dx, dy: mira.dy, forca, ex: efeito.x, ey: efeito.y });
  mudarForca(0);
}

function ligarEntrada() {
  const cv = el.canvas;
  cv.addEventListener('pointerdown', (e) => {
    if (!podeJogar()) return;
    const p = pos(e);
    const c = v.bolas[0];
    if (v.bolaNaMao && (c.fora || Math.hypot(p.x - branca().x, p.y - branca().y) < R * 2.5)) {
      arrastando = true;
      previa = lugarDaBranca(p);
      cv.setPointerCapture(e.pointerId);
      return;
    }
    if (c.fora) return;
    // clicar e arrastar para trás: o clique mira, a distância puxada é a força
    if (Math.hypot(p.x - c.x, p.y - c.y) > R * 2) apontar(p);
    travada = true;
    puxe = { ...p, id: e.pointerId }; // outro dedo/ponteiro não mexe na força
    cv.setPointerCapture(e.pointerId);
  });
  cv.addEventListener('pointermove', (e) => {
    if (!v) return;
    const p = pos(e);
    if (arrastando) { previa = lugarDaBranca(p); return; }
    if (puxe) { if (e.pointerId !== puxe.id) return; mudarForca(-((p.x - puxe.x) * mira.dx + (p.y - puxe.y) * mira.dy) / PUXE_MAX); return; }
    if (podeJogar() && !v.bolas[0].fora && (e.buttons || (e.pointerType === 'mouse' && !travada))) apontar(p);
  });
  const soltar = (e) => {
    if (puxe) {
      if (e.pointerId !== puxe.id) return;
      puxe = null;
      if (e.type === 'pointerup' && forca >= 0.02) tacar();
      else { mudarForca(0); travada = false; } // desistiu: a mira volta a seguir o mouse
      return;
    }
    if (!arrastando) return;
    arrastando = false;
    if (podeJogar()) agir({ t: 'colocar', x: previa.x, y: previa.y });
  };
  cv.addEventListener('pointerup', soltar);
  cv.addEventListener('pointercancel', soltar);

  // Força: puxa o taco para baixo e solta.
  let y0 = null;
  el.forca.addEventListener('pointerdown', (e) => {
    if (!podeJogar()) return;
    y0 = e.clientY;
    el.forca.setPointerCapture(e.pointerId);
  });
  el.forca.addEventListener('pointermove', (e) => {
    if (y0 === null) return;
    mudarForca((e.clientY - y0) / el.forca.querySelector('.trilho').clientHeight);
  });
  el.forca.addEventListener('pointerup', () => { if (y0 !== null) { y0 = null; tacar(); } });
  el.forca.addEventListener('pointercancel', () => { y0 = null; mudarForca(0); });
  el.forca.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown') mudarForca(forca + 0.05);
    else if (e.key === 'ArrowUp') mudarForca(forca - 0.05);
    else if (e.key === 'Enter' || e.key === ' ') tacar();
    else return;
    e.preventDefault();
  });
  el.efeito.addEventListener('click', (e) => {
    const r = el.efeito.getBoundingClientRect();
    let x = ((e.clientX - r.left) / r.width) * 2 - 1;
    let y = ((e.clientY - r.top) / r.height) * 2 - 1;
    if (!e.clientX && !e.clientY) x = y = 0; // ativado pelo teclado: volta ao centro
    const d = Math.hypot(x, y);
    if (d > 0.8) { x *= 0.8 / d; y *= 0.8 / d; }
    if (d < 0.15) x = y = 0;
    efeito = { x, y: -y }; // em cima = segue (+), embaixo = puxa (−)
    el.ponto.style.left = 50 + x * 50 + '%';
    el.ponto.style.top = 50 + y * 50 + '%';
  });
}
document.addEventListener('keydown', (e) => {
  if (!el || !podeJogar() || e.target.closest?.('input, select, dialog')) return;
  if (e.key === 'Escape' && puxe) { puxe = null; mudarForca(0); travada = false; return; } // desiste da tacada
  if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
    girar((e.key === 'ArrowLeft' ? -1 : 1) * (e.shiftKey ? 2 : 0.25));
    e.preventDefault();
  }
});

// ---------- desenho ----------
function quadro(agora) {
  if (!el) return;
  requestAnimationFrame(quadro);
  if (!v || !el.canvas.isConnected) return;
  const ctx = el.ctx;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.drawImage(fundo, 0, 0);
  ctx.setTransform(ESCALA, 0, 0, ESCALA, ESCALA * B, ESCALA * B);

  let bolas = v.bolas;
  if (anim) {
    const i = Math.floor((agora - anim.t0) / (1000 / 60));
    while (anim.tocados < anim.sons.length && anim.sons[anim.tocados].q <= i) {
      const s = anim.sons[anim.tocados++];
      if (s.k === 'b') som.somBola(s.v); else if (s.k === 't') som.somTabela(s.v); else som.somCacapa();
    }
    if (i >= anim.quadros.length) { anim = null; hud(); }
    else bolas = anim.quadros[i].map(([x, y, fora], k) => ({ n: v.ultima.antes[k].n, x, y, fora }));
  }
  const minha = podeJogar();
  if (minha && v.bolaNaMao && v.cozinha) {
    ctx.fillStyle = 'rgba(255,255,255,.05)';
    ctx.save(); // sem pintar por cima dos buracos das caçapas
    ctx.beginPath();
    ctx.rect(-B, -B, CW, CH);
    for (const c of CACAPAS) { ctx.moveTo(c.x + c.e + 4, c.y); ctx.arc(c.x, c.y, c.e + 4, 0, Math.PI * 2); }
    ctx.clip('evenodd');
    ctx.fillRect(0, 0, CABECA, H);
    ctx.restore();
  }
  for (const b of bolas) if (!b.fora && b.n !== 0) bola(ctx, b.x, b.y, b.n);
  const c = anim ? bolas[0] : branca();
  if (!c.fora || (minha && previa)) bola(ctx, c.x, c.y, 0);
  if (minha && v.bolaNaMao) {
    ctx.setLineDash([4, 4]);
    ctx.strokeStyle = 'rgba(244,239,226,.7)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(c.x, c.y, R + 6, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    if (c.fora) { // sem branca: mostra onde arrastar
      ctx.fillStyle = 'rgba(244,239,226,.8)';
      ctx.font = '600 15px Figtree, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('Toque na mesa para colocar a branca', v.cozinha ? CABECA / 2 : W / 2, H / 2);
    }
  }
  if (minha && !arrastando && !c.fora) {
    guia(ctx, c, mira, bolas);
    taco(ctx, c, mira, forca);
  } else if (!anim && remota && v.fase === 'mira') {
    const rc = { x: remota.x, y: remota.y };
    guia(ctx, rc, remota, bolas, 0.35);
    taco(ctx, rc, remota, remota.forca);
  }
}

function bola(ctx, x, y, n) {
  ctx.fillStyle = 'rgba(0,0,0,.35)';
  ctx.beginPath();
  ctx.ellipse(x + 2.5, y + 3.5, R, R * 0.9, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.save();
  ctx.beginPath();
  ctx.arc(x, y, R, 0, Math.PI * 2);
  ctx.clip();
  ctx.fillStyle = n === 0 || n > 8 ? MARFIM : cor(n);
  ctx.fillRect(x - R, y - R, 2 * R, 2 * R);
  if (n > 8) { ctx.fillStyle = cor(n); ctx.fillRect(x - R, y - R * 0.56, 2 * R, R * 1.12); }
  if (n > 0) {
    ctx.fillStyle = MARFIM;
    ctx.beginPath();
    ctx.arc(x, y, R * 0.47, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#161616';
    ctx.font = `700 ${n > 9 ? 7.5 : 9}px Figtree, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(n, x, y + 0.5);
  }
  const brilho = ctx.createRadialGradient(x - R * 0.35, y - R * 0.4, 0, x, y, R);
  brilho.addColorStop(0, 'rgba(255,255,255,.55)');
  brilho.addColorStop(0.35, 'rgba(255,255,255,0)');
  brilho.addColorStop(0.8, 'rgba(0,0,0,0)');
  brilho.addColorStop(1, 'rgba(0,0,0,.4)');
  ctx.fillStyle = brilho;
  ctx.fillRect(x - R, y - R, 2 * R, 2 * R);
  ctx.restore();
}

// Linha de mira até o primeiro toque, bola fantasma e para onde cada bola sai.
function guia(ctx, c, d, bolas, alfa = 0.6) {
  let tMin = Infinity;
  let alvo = null;
  for (const b of bolas) {
    if (b.fora || b.n === 0) continue;
    const mx = c.x - b.x;
    const my = c.y - b.y;
    const bb = mx * d.dx + my * d.dy;
    const disc = bb * bb - (mx * mx + my * my - 4 * R * R);
    if (disc < 0) continue;
    const t = -bb - Math.sqrt(disc);
    if (t > 0 && t < tMin) { tMin = t; alvo = b; }
  }
  const tx = d.dx > 0 ? (W - R - c.x) / d.dx : d.dx < 0 ? (R - c.x) / d.dx : Infinity;
  const ty = d.dy > 0 ? (H - R - c.y) / d.dy : d.dy < 0 ? (R - c.y) / d.dy : Infinity;
  if (Math.min(tx, ty) < tMin) { tMin = Math.max(0, Math.min(tx, ty)); alvo = null; }
  const g = { x: c.x + d.dx * tMin, y: c.y + d.dy * tMin };
  const ok = !alvo || alvoValido(alvo.n);
  const linha = (a, b2, cor2, w = 1.5) => { ctx.strokeStyle = cor2; ctx.lineWidth = w; ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b2.x, b2.y); ctx.stroke(); };
  ctx.setLineDash([6, 5]);
  linha(c, g, `rgba(244,239,226,${alfa})`);
  ctx.setLineDash([]);
  ctx.strokeStyle = ok ? `rgba(244,239,226,${alfa + 0.2})` : 'rgba(232,90,70,.9)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(g.x, g.y, R, 0, Math.PI * 2);
  ctx.stroke();
  if (alvo) {
    const nx = (alvo.x - g.x) / (2 * R);
    const ny = (alvo.y - g.y) / (2 * R);
    linha(alvo, { x: alvo.x + nx * 110, y: alvo.y + ny * 110 }, ok ? `rgba(244,239,226,${alfa + 0.3})` : 'rgba(232,90,70,.8)', 2);
    const dn = d.dx * nx + d.dy * ny;
    const tvx = d.dx - nx * dn;
    const tvy = d.dy - ny * dn;
    linha(g, { x: g.x + tvx * 70, y: g.y + tvy * 70 }, `rgba(244,239,226,${alfa * 0.5})`);
  } else {
    const rx = tx < ty ? -d.dx : d.dx;
    const ry = tx < ty ? d.dy : -d.dy;
    linha(g, { x: g.x + rx * 60, y: g.y + ry * 60 }, `rgba(244,239,226,${alfa * 0.5})`);
  }
}

function alvoValido(n) {
  if (v.abertura) return true;
  const g = v.grupos[timeDe(seat)];
  if (!g) return n !== 8;
  return restam(v.bolas, g) ? grupoDe(n) === g : n === 8;
}

function taco(ctx, c, d, puxa) {
  const ini = R + 5 + puxa * 110;
  const partes = [[0, 6, '#3f7fc4'], [6, 16, '#efe8d6'], [16, 290, '#d8b57c'], [290, 296, '#f5c518'], [296, 470, '#3b2416']];
  const larg = (s) => 2.6 + (s / 470) * 3.4;
  const px = -d.dy;
  const py = d.dx;
  for (const sombra of [true, false]) {
    for (const [a, b2, cor2] of partes) {
      const ax = c.x - d.dx * (ini + a) + (sombra ? 5 : 0);
      const ay = c.y - d.dy * (ini + a) + (sombra ? 7 : 0);
      const bx = c.x - d.dx * (ini + b2) + (sombra ? 5 : 0);
      const by = c.y - d.dy * (ini + b2) + (sombra ? 7 : 0);
      ctx.fillStyle = sombra ? 'rgba(0,0,0,.25)' : cor2;
      ctx.beginPath();
      ctx.moveTo(ax + px * larg(a), ay + py * larg(a));
      ctx.lineTo(bx + px * larg(b2), by + py * larg(b2));
      ctx.lineTo(bx - px * larg(b2), by - py * larg(b2));
      ctx.lineTo(ax - px * larg(a), ay - py * larg(a));
      ctx.fill();
    }
  }
}

// Mesa parada (madeira, pano, caçapas, tabelas) desenhada uma vez só.
function desenharFundo() {
  const cv = document.createElement('canvas');
  cv.width = CW * ESCALA;
  cv.height = CH * ESCALA;
  const ctx = cv.getContext('2d');
  ctx.scale(ESCALA, ESCALA);
  const madeira = ctx.createLinearGradient(0, 0, 0, CH);
  madeira.addColorStop(0, '#7a4a2a');
  madeira.addColorStop(0.5, '#5a3420');
  madeira.addColorStop(1, '#43261a');
  ctx.fillStyle = madeira;
  ctx.beginPath();
  ctx.roundRect(0, 0, CW, CH, 28);
  ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,.12)';
  for (let i = 0; i < 70; i++) { // veios da madeira
    const y = Math.random() * CH;
    ctx.lineWidth = Math.random() * 1.5;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.bezierCurveTo(CW * 0.3, y + Math.random() * 8 - 4, CW * 0.7, y + Math.random() * 8 - 4, CW, y);
    ctx.stroke();
  }
  ctx.translate(B, B);
  // marcas de mira (diamantes)
  ctx.fillStyle = '#e9dfc6';
  const losango = (x, y) => { ctx.beginPath(); ctx.moveTo(x, y - 4); ctx.lineTo(x + 3, y); ctx.lineTo(x, y + 4); ctx.lineTo(x - 3, y); ctx.fill(); };
  const m = -18 - (B - 18) / 2;
  for (let k = 1; k < 8; k++) if (k !== 4) { losango((W * k) / 8, m); losango((W * k) / 8, H - m); }
  for (let k = 1; k < 4; k++) { losango(m, (H * k) / 4); losango(W - m, (H * k) / 4); }
  // plaquinha
  ctx.fillStyle = '#1a120c';
  ctx.beginPath();
  ctx.roundRect(W * 0.3125 - 44, H + 28, 88, 18, 4); // entre dois diamantes, longe da caçapa do meio
  ctx.fill();
  ctx.font = '400 12px "Alfa Slab One", Georgia, serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  const zai = ctx.measureText('ZAI').width;
  const x0 = W * 0.3125 - (zai + ctx.measureText('NUCA').width) / 2;
  ctx.fillStyle = '#f5c518';
  ctx.fillText('ZAI', x0, H + 37.5);
  ctx.fillStyle = '#f6f1e4';
  ctx.fillText('NUCA', x0 + zai, H + 37.5);
  // pano (entra pelas bocas das caçapas até o buraco)
  const pano = ctx.createRadialGradient(W / 2, H / 2, 40, W / 2, H / 2, W * 0.62);
  pano.addColorStop(0, '#24805a');
  pano.addColorStop(1, '#19603f');
  ctx.fillStyle = pano;
  ctx.fillRect(-F, -F, W + 2 * F, H + 2 * F);
  // tabelas: sombra no pano, borracha e o brilho do nariz
  for (const p of TABELAS) {
    const caminho = () => { ctx.beginPath(); p.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.closePath(); };
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,.45)';
    ctx.shadowBlur = 6;
    ctx.fillStyle = '#17593b';
    caminho();
    ctx.fill();
    ctx.restore();
    ctx.strokeStyle = 'rgba(255,255,255,.12)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(...p[1]);
    ctx.lineTo(...p[2]);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(0,0,0,.25)';
    for (const [a, b] of [[p[0], p[1]], [p[2], p[3]]]) { ctx.beginPath(); ctx.moveTo(...a); ctx.lineTo(...b); ctx.stroke(); }
  }
  // caçapas: aro de couro e o buraco fundo
  for (const c of CACAPAS) {
    ctx.fillStyle = '#2b1a10';
    ctx.beginPath();
    ctx.arc(c.x, c.y, c.e + 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,.07)';
    ctx.lineWidth = 1;
    ctx.stroke();
    const g = ctx.createRadialGradient(c.x, c.y, 0, c.x, c.y, c.e);
    g.addColorStop(0, '#000');
    g.addColorStop(0.7, '#050505');
    g.addColorStop(1, '#1c1c1c');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(c.x, c.y, c.e, 0, Math.PI * 2);
    ctx.fill();
  }
  // linha de saída e marca do pé
  ctx.strokeStyle = 'rgba(255,255,255,.13)';
  ctx.setLineDash([3, 6]);
  ctx.beginPath();
  ctx.moveTo(CABECA, 0);
  ctx.lineTo(CABECA, H);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.fillStyle = 'rgba(255,255,255,.25)';
  ctx.beginPath();
  ctx.arc(PE.x, PE.y, 2.5, 0, Math.PI * 2);
  ctx.fill();
  return cv;
}
