// Física da mesa. A simulação usa só + - * / e sqrt (sem sin/cos) para sair igual em todo navegador:
// o anfitrião calcula o resultado e os convidados refazem a mesma tacada só para animar.
export const W = 1000; // área de jogo (nariz da tabela a nariz da tabela)
export const H = 500;
export const R = 11; // raio da bola (57 mm numa mesa de 2,54 m)
export const VMAX = 2300; // px/s com força máxima
export const DT = 1 / 240;
export const QUADRO = 4; // 4 passos por quadro = 60 quadros/s
const ATRITO = 250; // desaceleração rolando (px/s²)
const E_BOLA = 0.95;
const E_TABELA = 0.74;
const C = 32; // a tabela para a 32 px do canto
const S = 24; // meia boca da caçapa do meio
const F = 18; // profundidade da tabela

export const CACAPAS = [
  { x: -8, y: -8, r: 24 }, { x: W / 2, y: -14, r: 20 }, { x: W + 8, y: -8, r: 24 },
  { x: -8, y: H + 8, r: 24 }, { x: W / 2, y: H + 14, r: 20 }, { x: W + 8, y: H + 8, r: 24 },
];

// Tabelas como polígonos (o primeiro lado é o nariz, os dois inclinados são as bocas das caçapas).
const cima = [[[C, 0], [W / 2 - S, 0], [W / 2 - S + 4, -F], [C - 10, -F]], [[W / 2 + S, 0], [W - C, 0], [W - C + 10, -F], [W / 2 + S - 4, -F]]];
const espelhaY = (p) => p.map(([x, y]) => [x, H - y]);
const lado = [[0, C], [0, H - C], [-F, H - C + 10], [-F, C - 10]];
export const TABELAS = [...cima, ...cima.map(espelhaY), lado, lado.map(([x, y]) => [W - x, y])];
const SEGMENTOS = TABELAS.flatMap((p) => [[p[3], p[0]], [p[0], p[1]], [p[1], p[2]]]);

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
export function simular(bolas0, { dx, dy, forca, ex = 0, ey = 0 }, comQuadros = false) {
  const b = bolas0.map((o) => ({ n: o.n, x: o.x, y: o.y, fora: o.fora, vx: 0, vy: 0 }));
  const branca = b.find((o) => o.n === 0);
  branca.vx = dx * forca * VMAX;
  branca.vy = dy * forca * VMAX;
  let giro = ex; // efeito lateral: muda o ângulo nas primeiras tabelas
  let frente = ey; // aplicado no primeiro toque
  const ev = { primeiro: null, cacapadas: [], tabela: false };
  const quadros = [];
  const sons = [];
  const som = (k, v) => comQuadros && sons.push({ q: quadros.length, k, v: Math.min(1, v / VMAX) });
  const foto = () => quadros.push(b.map((o) => [o.x, o.y, o.fora]));
  const maxPassos = 40 / DT;
  let passo = 0;
  for (; passo < maxPassos; passo++) {
    if (comQuadros && passo % QUADRO === 0) foto();
    for (const o of b) if (!o.fora) { o.x += o.vx * DT; o.y += o.vy * DT; }
    // bola com bola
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
        const vAntes = Math.sqrt(branca.vx * branca.vx + branca.vy * branca.vy);
        const imp = ((1 + E_BOLA) / 2) * vrel;
        p.vx -= imp * nx; p.vy -= imp * ny;
        q.vx += imp * nx; q.vy += imp * ny;
        som('b', vrel);
        if (p.n === 0 || q.n === 0) {
          if (ev.primeiro === null) {
            ev.primeiro = p.n === 0 ? q.n : p.n;
            // segue (+) ou puxa (−): soma velocidade na direção da tacada
            branca.vx += dx * frente * vAntes * 0.55;
            branca.vy += dy * frente * vAntes * 0.55;
            frente = 0;
          }
        }
      }
    }
    // tabelas (bola longe da borda não encosta em nenhuma)
    for (const o of b) {
      if (o.fora || (o.x > R && o.x < W - R && o.y > R && o.y < H - R)) continue;
      for (const [[ax, ay], [bx, by]] of SEGMENTOS) {
        const sx = bx - ax;
        const sy = by - ay;
        let t = ((o.x - ax) * sx + (o.y - ay) * sy) / (sx * sx + sy * sy);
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
        o.vx -= (1 + E_TABELA) * vn * nx;
        o.vy -= (1 + E_TABELA) * vn * ny;
        if (o.n === 0 && giro !== 0) {
          o.vx += -ny * giro * -vn * 0.35;
          o.vy += nx * giro * -vn * 0.35;
          giro *= 0.5;
        }
        if (ev.primeiro !== null) ev.tabela = true;
        som('t', -vn);
      }
    }
    // caçapas (e rede de segurança para bola que escapou da mesa)
    for (const o of b) {
      if (o.fora || (o.x > 2 * R && o.x < W - 2 * R && o.y > 2 * R && o.y < H - 2 * R)) continue;
      const fugiu = o.x < -2 * R || o.x > W + 2 * R || o.y < -2 * R || o.y > H + 2 * R;
      for (const c of CACAPAS) {
        const cx = o.x - c.x;
        const cy = o.y - c.y;
        if (fugiu || cx * cx + cy * cy < c.r * c.r) {
          som('c', Math.sqrt(o.vx * o.vx + o.vy * o.vy) + 600);
          Object.assign(o, { fora: true, vx: 0, vy: 0, x: c.x, y: c.y });
          ev.cacapadas.push(o.n);
          break;
        }
      }
    }
    // atrito
    let parado = true;
    for (const o of b) {
      if (o.fora) continue;
      const v = Math.sqrt(o.vx * o.vx + o.vy * o.vy);
      if (v <= ATRITO * DT) { o.vx = 0; o.vy = 0; continue; }
      const k = (v - ATRITO * DT) / v;
      o.vx *= k; o.vy *= k;
      parado = false;
    }
    if (parado) break;
  }
  if (comQuadros) foto();
  return { bolas: b.map(({ n, x, y, fora }) => ({ n, x, y, fora })), ev, quadros, sons, ms: Math.round(passo * DT * 1000) };
}
