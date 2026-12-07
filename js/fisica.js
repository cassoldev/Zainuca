// Física da mesa. A simulação usa só + - * / e sqrt (sem sin/cos) para sair igual em todo navegador:
// o anfitrião calcula o resultado e os convidados refazem a mesma tacada só para animar.
export const W = 1000; // área de jogo (nariz da tabela a nariz da tabela)
export const H = 500;
export const R = 11; // raio da bola (57 mm numa mesa de 2,54 m)
export const VMAX = 2600; // px/s com força máxima
export const DT = 1 / 240;
export const QUADRO = 4; // 4 passos por quadro = 60 quadros/s
export const F = 18; // profundidade da tabela
// 1 m = 394 px (mesa de 2,54 m). g = 3865 px/s².
const DESLIZA = 0.2 * 3865; // atrito de deslizar (pano x bola)
const ROLA = 200; // desaceleração rolando (mais que o real para a partida não arrastar)
const GIRO_Z = 25; // perda do efeito lateral (rad/s²)
const E_BOLA = 0.95;
const E_TABELA = 0.74;
const E_FERRO = 0.55; // bocas das caçapas: a bola chacoalha e perde força
const ATRITO_TABELA = 0.2;
const FUNDO_BOCA = 3; // px além da linha da tabela em que a bola já caiu
const C = 30; // a tabela termina a 30 px do canto: boca de 42 px (quase 2 bolas)
const S = 22; // meia boca da caçapa do meio

// Caçapa: buraco (borda e) e onde a bola cai (r, com a bola já por cima do buraco).
// As bocas inclinadas vão do fim da tabela até a borda do buraco; a garganta é mais estreita que a boca.
function canto(sx, sy) {
  const K = 2;
  const e = 19;
  const sen = 0.71; // garganta = e * 2 * sen
  const cos = Math.sqrt(1 - sen * sen);
  const u = Math.sqrt(0.5);
  const cx = sx < 0 ? -K : W + K;
  const cy = sy < 0 ? -K : H + K;
  const ux = -sx * u; // para dentro da mesa
  const uy = -sy * u;
  return {
    x: cx, y: cy, e, r: e - 2,
    // ponta da boca do lado da tabela horizontal e da vertical
    bocaV: [cx + e * (cos * ux + sen * -uy * sx * sy), cy + e * (cos * uy + sen * ux * sx * sy)],
    bocaH: [cx + e * (cos * ux - sen * -uy * sx * sy), cy + e * (cos * uy - sen * ux * sx * sy)],
  };
}
const MEIO_E = 18;
const MEIO_SEN = 0.78;
const MEIO_FUNDO = 16; // buraco do meio mais fundo: a boca desce inclinada, como numa mesa de verdade
function meio(sy) {
  const e = MEIO_E;
  const sen = MEIO_SEN; // garganta = e * 2 * sen
  const cy = sy < 0 ? -MEIO_FUNDO : H + MEIO_FUNDO;
  const dy = -sy * e * Math.sqrt(1 - sen * sen);
  return { x: W / 2, y: cy, e, r: e - 3, esq: [W / 2 - e * sen, cy + dy], dir: [W / 2 + e * sen, cy + dy] };
}
const [ce, cd, be, bd] = [canto(-1, -1), canto(1, -1), canto(-1, 1), canto(1, 1)];
const [mc, mb] = [meio(-1), meio(1)];
export const CACAPAS = [ce, mc, cd, be, mb, bd];

// Tabelas como polígonos: [boca, nariz, nariz, boca, fundo, fundo]. Física: nariz e as duas bocas.
const cushion = (bA, n0, n1, bB, eixo) => {
  const p = [bA, n0, n1, bB];
  if (eixo === 'h') p.push([bB[0], n0[1] < H / 2 ? -F : H + F], [bA[0], n0[1] < H / 2 ? -F : H + F]);
  else p.push([n0[0] < W / 2 ? -F : W + F, bB[1]], [n0[0] < W / 2 ? -F : W + F, bA[1]]);
  return p;
};
export const TABELAS = [
  cushion(ce.bocaH, [C, 0], [W / 2 - S, 0], mc.esq, 'h'),
  cushion(mc.dir, [W / 2 + S, 0], [W - C, 0], cd.bocaH, 'h'),
  cushion(be.bocaH, [C, H], [W / 2 - S, H], mb.esq, 'h'),
  cushion(mb.dir, [W / 2 + S, H], [W - C, H], bd.bocaH, 'h'),
  cushion(ce.bocaV, [0, C], [0, H - C], be.bocaV, 'v'),
  cushion(cd.bocaV, [W, C], [W, H - C], bd.bocaV, 'v'),
];
// [início, fim, restituição, ponta]: ponta = qual extremidade fica na borda do buraco (0 ou 1, -1 nenhuma).
// Essa ponta não conta como obstáculo: lá a boca já desceu para dentro do buraco, e bater nela expulsava a bola.
const SEGMENTOS = TABELAS.flatMap((p) => [[p[0], p[1], E_FERRO, 0], [p[1], p[2], E_TABELA, -1], [p[2], p[3], E_FERRO, 1]]);

export const CABECA = W * 0.25; // linha de saída
export const PE = { x: W * 0.75, y: H / 2 };

// Triângulo: 1 na ponta, 8 no meio, um canto de cada grupo; o resto sorteado.
export function arrumar(rand = Math.random) {
  const resto = [2, 3, 4, 5, 6, 7, 9, 10, 11, 12, 13, 14, 15];
  const tirar = (n) => resto.splice(resto.indexOf(n), 1)[0];
  const lisa = tirar(2 + Math.floor(rand() * 6));
  const listrada = tirar(9 + Math.floor(rand() * 7));
  for (let i = resto.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [resto[i], resto[j]] = [resto[j], resto[i]];
  }
  const cantos = rand() < 0.5 ? [lisa, listrada] : [listrada, lisa];
  const ordem = [];
  let k = 0;
  for (let i = 0; i < 5; i++) {
    for (let j = 0; j <= i; j++, k++) {
      const n = k === 0 ? 1 : k === 4 ? 8 : k === 10 ? cantos[0] : k === 14 ? cantos[1] : resto.pop();
      ordem.push({ n, x: PE.x + i * (R * Math.sqrt(3) + 0.3), y: PE.y + (j - i / 2) * (2 * R + 0.3), fora: false });
    }
  }
  return [{ n: 0, x: CABECA, y: H / 2, fora: false }, ...ordem];
}

// tacada: { dx, dy (direção unitária), forca 0..1, ex (efeito lateral), ey (+ segue, − puxa) }
export function simular(bolas0, { dx, dy, forca, ex = 0, ey = 0 }, comQuadros = false, maxMs = 40000) {
  // w = giro (rad/s): wx, wy deitados (segue/puxa e rolar), wz em pé (efeito lateral)
  const b = bolas0.map((o) => ({ n: o.n, x: o.x, y: o.y, fora: o.fora, vx: 0, vy: 0, wx: 0, wy: 0, wz: 0 }));
  const branca = b.find((o) => o.n === 0);
  const V = forca * VMAX;
  branca.vx = dx * V;
  branca.vy = dy * V;
  // Taco fora do centro: giro = 5/2 · V · distância / R². ex e ey vêm em fração do raio (até 0,8) e
  // valem até metade do raio na bola (mais que isso seria tacada em falso). Altura 2/5 do raio = rolar puro.
  const topo = (2.5 * V * ey * 0.6) / R;
  branca.wx = -dy * topo;
  branca.wy = dx * topo;
  branca.wz = (-2.5 * V * ex * 0.6) / R;
  const ev = { primeiro: null, cacapadas: [] };
  const quadros = [];
  const sons = [];
  const som = (k, v) => comQuadros && sons.push({ q: quadros.length, k, v: Math.min(1, v / VMAX) });
  const foto = () => quadros.push(b.map((o) => [o.x, o.y, o.fora]));
  const maxPassos = maxMs / 1000 / DT;
  const limiteDeslize = 3.5 * DESLIZA * DT;
  let passo = 0;
  for (; passo < maxPassos; passo++) {
    if (comQuadros && passo % QUADRO === 0) foto();
    // bola rápida anda em passos menores (no máximo 0,4 raio): sem isso um corte fino atravessava a bola
    let v2max = 0;
    for (const o of b) if (!o.fora) { const v2 = o.vx * o.vx + o.vy * o.vy; if (v2 > v2max) v2max = v2; }
    const sub = Math.ceil((Math.sqrt(v2max) * DT) / (R * 0.4)) || 1;
    for (let k = 0; k < sub; k++) {
    for (const o of b) if (!o.fora) { o.x += (o.vx * DT) / sub; o.y += (o.vy * DT) / sub; }
    // bola com bola: troca só a velocidade (bolas lisas); o giro fica, e é ele que faz a branca seguir ou voltar
    for (let i = 0; i < b.length; i++) {
      const p = b[i];
      if (p.fora) continue;
      for (let j = i + 1; j < b.length; j++) {
        const q = b[j];
        if (q.fora) continue;
        const ddx = q.x - p.x;
        const ddy = q.y - p.y;
        const d2 = ddx * ddx + ddy * ddy;
        if (d2 >= 4 * R * R || d2 === 0) continue;
        const d = Math.sqrt(d2);
        const nx = ddx / d;
        const ny = ddy / d;
        const vrel = (p.vx - q.vx) * nx + (p.vy - q.vy) * ny;
        const meio = (2 * R - d) / 2;
        p.x -= nx * meio; p.y -= ny * meio;
        q.x += nx * meio; q.y += ny * meio;
        if (vrel <= 0) continue;
        const imp = ((1 + E_BOLA) / 2) * vrel;
        p.vx -= imp * nx; p.vy -= imp * ny;
        q.vx += imp * nx; q.vy += imp * ny;
        som('b', vrel);
        if ((p.n === 0 || q.n === 0) && ev.primeiro === null) {
          ev.primeiro = p.n === 0 ? q.n : p.n;
          ev.toque = { x: branca.x, y: branca.y }; // onde a branca estava ao bater (a mira desenha a bola fantasma aqui)
        }
      }
    }
    // tabelas (bola longe da borda não encosta em nenhuma)
    for (const o of b) {
      if (o.fora || (o.x > R && o.x < W - R && o.y > R && o.y < H - R)) continue;
      for (const [[ax, ay], [bx, by], e, ponta] of SEGMENTOS) {
        const sx = bx - ax;
        const sy = by - ay;
        let t = ((o.x - ax) * sx + (o.y - ay) * sy) / (sx * sx + sy * sy);
        if ((ponta === 0 && t < 0) || (ponta === 1 && t > 1)) continue;
        t = t < 0 ? 0 : t > 1 ? 1 : t;
        const px = o.x - (ax + sx * t);
        const py = o.y - (ay + sy * t);
        const d2 = px * px + py * py;
        if (d2 >= R * R || d2 === 0) continue;
        const d = Math.sqrt(d2);
        const nx = px / d;
        const ny = py / d;
        o.x += nx * (R - d);
        o.y += ny * (R - d);
        const vn = o.vx * nx + o.vy * ny;
        if (vn >= 0) continue;
        o.vx -= (1 + e) * vn * nx;
        o.vy -= (1 + e) * vn * ny;
        // efeito lateral: o ponto da bola que encosta na tabela escorrega; o atrito muda o ângulo de saída e gasta o giro
        const tx = -ny;
        const ty = nx;
        const escorrega = o.vx * tx + o.vy * ty - R * o.wz;
        const limite = ATRITO_TABELA * (1 + e) * -vn;
        let dvt = (-2 / 7) * escorrega;
        if (dvt > limite) dvt = limite; else if (dvt < -limite) dvt = -limite;
        o.vx += dvt * tx; o.vy += dvt * ty;
        o.wz -= (2.5 * dvt) / R;
        // a tabela bate acima do centro e devolve parte do giro de rolar
        const rn = (o.wy * nx - o.wx * ny) * R;
        o.wy -= (1.5 * rn * nx) / R;
        o.wx += (1.5 * rn * ny) / R;
        // onde a branca bate na tabela antes de tocar em bola (a mira para aqui)
        if (o.n === 0 && ev.primeiro === null && !ev.tabelaBranca) ev.tabelaBranca = { x: o.x, y: o.y };
        som('t', -vn);
      }
    }
    // caçapas: cai quando o centro passa da borda do buraco, ou fundo na boca
    for (const o of b) {
      if (o.fora || (o.x > 2 * R && o.x < W - 2 * R && o.y > 2 * R && o.y < H - 2 * R)) continue;
      // centro passou da linha das tabelas: só dá para chegar aí por uma boca, então já está dentro da caçapa.
      // Sem isso a bola contornava a boca e saía rolando pela madeira antes de sumir.
      const alem = Math.max(-o.x, o.x - W, -o.y, o.y - H);
      let dentro = null;
      if (alem > FUNDO_BOCA) {
        let menor = Infinity;
        for (const c of CACAPAS) { const d2 = (o.x - c.x) ** 2 + (o.y - c.y) ** 2; if (d2 < menor) { menor = d2; dentro = c; } }
      }
      for (const c of CACAPAS) {
        const cx = o.x - c.x;
        const cy = o.y - c.y;
        if (dentro ? c === dentro : cx * cx + cy * cy < c.r * c.r) {
          som('c', Math.sqrt(o.vx * o.vx + o.vy * o.vy) + 600);
          Object.assign(o, { fora: true, vx: 0, vy: 0, x: c.x, y: c.y });
          ev.cacapadas.push(o.n);
          break;
        }
      }
    }
    }
    // pano: desliza (atrito forte, muda o giro) até rolar; rolando, freia devagar
    let parado = true;
    for (const o of b) {
      if (o.fora) continue;
      const ux = o.vx - R * o.wy;
      const uy = o.vy + R * o.wx;
      const us = Math.sqrt(ux * ux + uy * uy);
      if (us > limiteDeslize) {
        const fx = (-DESLIZA * ux) / us;
        const fy = (-DESLIZA * uy) / us;
        o.vx += fx * DT; o.vy += fy * DT;
        o.wx += ((2.5 * fy) / R) * DT;
        o.wy -= ((2.5 * fx) / R) * DT;
        parado = false;
      } else {
        o.vx -= (2 / 7) * ux;
        o.vy -= (2 / 7) * uy;
        const v = Math.sqrt(o.vx * o.vx + o.vy * o.vy);
        if (v <= ROLA * DT) { o.vx = 0; o.vy = 0; } else {
          const k = (v - ROLA * DT) / v;
          o.vx *= k; o.vy *= k;
          parado = false;
        }
        o.wx = -o.vy / R;
        o.wy = o.vx / R;
      }
      if (o.wz > GIRO_Z * DT) o.wz -= GIRO_Z * DT; else if (o.wz < -GIRO_Z * DT) o.wz += GIRO_Z * DT; else o.wz = 0;
    }
    if (parado) break;
  }
  if (comQuadros) foto();
  return { bolas: b.map(({ n, x, y, fora }) => ({ n, x, y, fora })), ev, quadros, sons, ms: Math.round(passo * DT * 1000) };
}
