// Bola 8 (regras da WPA, simplificadas: sem cantar caçapa). O anfitrião roda isto; os convidados só mandam ações.
import { simular, arrumar, W, H, R, CABECA, PE, CACAPAS } from './fisica.js';

export const grupoDe = (n) => (n === 0 || n === 8 ? null : n < 8 ? 'lisas' : 'listradas');
export const timeDe = (seat) => seat % 2; // 2 jogadores: 0 x 1; duplas: 0 e 2 x 1 e 3
const outro = (g) => (g === 'lisas' ? 'listradas' : 'lisas');

export function novo(n) {
  return {
    n, partida: Math.random().toString(36).slice(2, 8), vez: 0, fase: 'mira', grupos: [null, null], divida: [0, 0], bolas: arrumar(), abertura: true,
    bolaNaMao: true, cozinha: true, vencedor: null, ultima: null, id: 0,
    msg: 'Saída: arraste a branca atrás da linha, se quiser, e quebre.',
  };
}

export const quem = (s) => (s.fase === 'fim' ? null : s.vez);

export function livre(s, x, y) {
  if (!(x >= R && x <= W - R && y >= R && y <= H - R)) return false;
  if (s.cozinha && x > CABECA) return false;
  return s.bolas.every((b) => b.n === 0 || b.fora || (b.x - x) ** 2 + (b.y - y) ** 2 >= 4 * R * R);
}

// Quantas bolas do grupo ainda estão na mesa.
export const restam = (bolas, g) => bolas.filter((b) => grupoDe(b.n) === g && !b.fora).length;

const num = (v) => typeof v === 'number' && Number.isFinite(v);

export function agir(s, seat, a, nomes = []) {
  if (s.fase !== 'mira') return 'A partida acabou.';
  if (seat !== s.vez) return 'Não é a sua vez.';
  const branca = s.bolas[0];
  if (a?.t === 'colocar') {
    if (!s.bolaNaMao) return 'Você não está com a bola na mão.';
    if (!num(a.x) || !num(a.y) || !livre(s, a.x, a.y)) return s.cozinha ? 'Coloque a branca atrás da linha, sem encostar em outra bola.' : 'Coloque a branca num lugar livre da mesa.';
    Object.assign(branca, { x: a.x, y: a.y, fora: false });
    return;
  }
  if (a?.t !== 'tacar') return 'Ação desconhecida.';
  if (branca.fora) return 'Posicione a branca primeiro.';
  if (![a.dx, a.dy, a.forca, a.ex, a.ey].every(num)) return 'Tacada inválida.';
  const len = Math.sqrt(a.dx * a.dx + a.dy * a.dy);
  if (len < 1e-6) return 'Tacada inválida.';
  let ex = a.ex;
  let ey = a.ey;
  const e = Math.sqrt(ex * ex + ey * ey);
  if (e > 0.8) { ex *= 0.8 / e; ey *= 0.8 / e; } // efeito fora do centro demais vira tacada em falso
  const tacada = { dx: a.dx / len, dy: a.dy / len, forca: Math.min(1, Math.max(0.03, a.forca)), ex, ey };
  const antes = s.bolas;
  const res = simular(antes, tacada);
  s.bolas = res.bolas;
  s.ultima = { id: ++s.id, antes, tacada, ms: res.ms };
  julgar(s, seat, antes, res.ev, nomes);
}

function julgar(s, seat, antes, ev, nomes) {
  const t = timeDe(seat);
  const quemJoga = nomes[seat] ?? `Jogador ${seat + 1}`;
  const nomeTime = (tt) => (s.n === 4 ? `${nomes[tt] ?? 'Jogador ' + (tt + 1)} e ${nomes[tt + 2] ?? 'Jogador ' + (tt + 3)}` : nomes[tt] ?? `Jogador ${tt + 1}`);
  const meu = s.grupos[t];
  const restavam = meu ? restam(antes, meu) : null;
  const caidas = ev.cacapadas.filter((n) => n !== 0 && n !== 8);
  let falta = null;
  if (ev.cacapadas.includes(0)) falta = 'a branca caiu';
  else if (ev.primeiro === null) falta = 'a branca não tocou em nenhuma bola';
  else if (!s.abertura) {
    const alvo = meu ? (restavam === 0 ? 'oito' : meu) : 'aberta';
    const g = ev.primeiro === 8 ? 'oito' : grupoDe(ev.primeiro);
    if (alvo === 'aberta' ? g === 'oito' : g !== alvo) falta = 'a branca tocou primeiro na bola errada';
    else if (!ev.cacapadas.length && !ev.tabela) falta = 'nenhuma bola bateu na tabela depois do toque';
  }

  if (ev.cacapadas.includes(8)) {
    if (s.abertura) recolocar(s, 8);
    else {
      const ganhou = !falta && meu && restavam === 0;
      s.fase = 'fim';
      s.vencedor = ganhou ? t : 1 - t;
      s.msg = ganhou ? `${quemJoga} matou a 8 e fechou a partida!`
        : `${quemJoga} derrubou a 8 ${!meu || restavam > 0 ? 'antes da hora' : 'com falta (' + falta + ')'} e perdeu.`;
      return;
    }
  }

  if (!falta && !s.abertura && !meu && caidas.length) {
    s.grupos[t] = grupoDe(caidas[0]);
    s.grupos[1 - t] = outro(s.grupos[t]);
  }
  const g = s.grupos[t];
  const acertou = !falta && caidas.some((n) => s.abertura || !g || grupoDe(n) === g);
  const ditas = caidas.length ? `Caiu: ${caidas.join(', ')}. ` : '';
  const proximo = (s.vez + 1) % s.n;
  const proxNome = nomes[proximo] ?? `Jogador ${proximo + 1}`;
  // Castigo (regra da mesa do usuário): cada falta paga uma bola ao adversário, que tem encaçapada
  // a bola de menor número do grupo dele. Mesa aberta (adversário sem grupo): fica devendo até os grupos saírem.
  if (falta) s.divida[t] += 1;
  let castigo = '';
  for (const devedor of [t, 1 - t]) {
    const g2 = s.grupos[1 - devedor];
    const pagas = [];
    while (s.divida[devedor] > 0 && g2) {
      const b = s.bolas.filter((x) => !x.fora && grupoDe(x.n) === g2).sort((a, c) => a.n - c.n)[0];
      if (!b) break; // adversário já limpou o grupo: não há o que pagar
      b.fora = true;
      pagas.push(b.n);
      s.divida[devedor] -= 1;
    }
    if (g2 && !restam(s.bolas, g2)) s.divida[devedor] = 0; // adversário limpou o grupo: dívida some
    const quem = devedor === t ? quemJoga : nomeTime(devedor);
    if (pagas.length) castigo += ` ${quem} pagou: a ${pagas.join(' e a ')} saiu da mesa.`;
    if (s.divida[devedor] && devedor === t) castigo += ` ${quem} fica devendo ${s.divida[devedor]} bola${s.divida[devedor] > 1 ? 's' : ''}.`;
  }
  if (falta) {
    s.cozinha = s.abertura; // falta na saída: bola na mão atrás da linha
    s.vez = proximo;
    s.bolaNaMao = true;
    if (ev.cacapadas.includes(0)) s.bolas[0].fora = true;
    s.msg = `${ditas}Falta de ${quemJoga}: ${falta}.${castigo} Bola na mão para ${proxNome}.`;
  } else {
    s.cozinha = false;
    s.bolaNaMao = false;
    if (acertou) s.msg = `${ditas}${quemJoga} continua.`;
    else { s.vez = proximo; s.msg = `${ditas}Vez de ${proxNome}.`; }
    if (g && !meu) s.msg = `${quemJoga} fica com as ${g}. ` + s.msg;
    s.msg += castigo;
  }
  if (s.abertura && ev.cacapadas.includes(8)) s.msg = 'A 8 caiu na saída e voltou para a marca. ' + s.msg;
  s.abertura = false;
}

// Volta a bola para a marca do pé; ocupada, desliza na linha até achar lugar.
function recolocar(s, n) {
  const bola = s.bolas.find((b) => b.n === n);
  const ocupado = (x) => s.bolas.some((b) => b.n !== n && !b.fora && (b.x - x) ** 2 + (b.y - PE.y) ** 2 < 4 * R * R);
  let x = PE.x;
  while (ocupado(x) && x < W - R) x += 1;
  if (ocupado(x)) for (x = PE.x; ocupado(x) && x > R; x -= 1);
  Object.assign(bola, { x, y: PE.y, fora: false });
}

// ---------- bot ----------
// Testa as tacadas de "bola fantasma" (cada bola do grupo x cada caçapa) e escolhe a melhor; depois erra um pouco.
const MIRAS = CACAPAS.map((c) => ({ x: Math.min(W, Math.max(0, c.x)), y: Math.min(H, Math.max(0, c.y)) }));

export function bot(s, seat) {
  const branca = s.bolas[0];
  if (s.bolaNaMao && branca.fora) {
    for (let i = 0; i < 200; i++) {
      const x = i === 0 ? CABECA : R + Math.random() * ((s.cozinha ? CABECA : W) - 2 * R);
      const y = i === 0 ? H / 2 : R + Math.random() * (H - 2 * R);
      if (livre(s, x, y)) return { t: 'colocar', x, y };
    }
  }
  const t = timeDe(seat);
  const g = s.grupos[t];
  if (s.abertura) {
    const um = s.bolas.find((b) => b.n === 1);
    return errar(rumo(branca, um), 1, 0.004);
  }
  const alvos = s.bolas.filter((b) => !b.fora && b.n !== 0 && (g ? (restam(s.bolas, g) ? grupoDe(b.n) === g : b.n === 8) : b.n !== 8));
  const linhas = [];
  for (const b of alvos) {
    for (const m of MIRAS) {
      const pb = rumo(b, m);
      const fantasma = { x: b.x - pb.dx * 2 * R, y: b.y - pb.dy * 2 * R };
      const dir = rumo(branca, fantasma);
      const corte = dir.dx * pb.dx + dir.dy * pb.dy;
      if (corte < 0.3) continue; // corte fino demais
      linhas.push({ dir, facil: corte / (Math.hypot(fantasma.x - branca.x, fantasma.y - branca.y) + Math.hypot(m.x - b.x, m.y - b.y)) });
    }
  }
  // só simula as 10 linhas mais fáceis: com a mesa aberta seriam ~180 simulações (segundos travando o anfitrião)
  linhas.sort((p, q) => q.facil - p.facil);
  let melhor = null;
  for (const { dir } of linhas.slice(0, 10)) {
    for (const forca of [0.4, 0.7]) {
      const nota = avaliar(s, seat, { t: 'tacar', ...dir, forca, ex: 0, ey: 0 });
      if (!melhor || nota > melhor.nota) melhor = { nota, dir, forca };
    }
  }
  if (!melhor && alvos.length) melhor = { dir: rumo(branca, alvos[0]), forca: 0.5 };
  if (!melhor) melhor = { dir: { dx: 1, dy: 0 }, forca: 0.5 };
  return errar(melhor.dir, melhor.forca, 0.012);
}

function avaliar(s, seat, a) {
  const c = structuredClone(s);
  agir(c, seat, a);
  const t = timeDe(seat);
  if (c.vencedor === t) return 1000;
  if (c.vencedor !== null) return -1000;
  if (timeDe(c.vez) === t) return 100 + Math.random();
  return (c.bolaNaMao ? -50 : 0) + Math.random();
}

function rumo(de, para) {
  const dx = para.x - de.x;
  const dy = para.y - de.y;
  const d = Math.sqrt(dx * dx + dy * dy) || 1;
  return { dx: dx / d, dy: dy / d };
}

function errar({ dx, dy }, forca, erro) {
  const a = (Math.random() - 0.5) * erro;
  const c = Math.cos(a);
  const sn = Math.sin(a);
  return { t: 'tacar', dx: dx * c - dy * sn, dy: dx * sn + dy * c, forca: forca * (0.95 + Math.random() * 0.1), ex: 0, ey: 0 };
}
