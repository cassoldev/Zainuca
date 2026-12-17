import { test } from 'node:test';
import assert from 'node:assert/strict';
import { simular, arrumar, R, W, H } from '../js/fisica.js';
import { novo, agir, bot, timeDe } from '../js/regras.js';

const bola = (n, x, y) => ({ n, x, y, fora: false });

test('triângulo tem 15 bolas sem encostar e a 8 no meio', () => {
  const b = arrumar();
  assert.equal(b.length, 16);
  assert.deepEqual(b.map((o) => o.n).sort((a, c) => a - c), [...Array(16).keys()]);
  for (let i = 0; i < 16; i++) for (let j = i + 1; j < 16; j++) {
    assert.ok(Math.hypot(b[i].x - b[j].x, b[i].y - b[j].y) >= 2 * R);
  }
  assert.equal(b[5].n, 8);
});

test('quebra para, espalha as bolas e dá o mesmo resultado duas vezes', () => {
  const b = arrumar();
  const tac = { dx: 1, dy: 0.001 / Math.sqrt(1 + 1e-6), forca: 1 };
  const r1 = simular(b, tac, true);
  const r2 = simular(b, tac);
  assert.deepEqual(r1.bolas, r2.bolas);
  assert.equal(r1.ev.primeiro, 1);
  assert.ok(r1.ms > 1000 && r1.ms < 40000, 'ms ' + r1.ms);
  for (const o of r1.bolas) if (!o.fora) assert.ok(o.x >= R - 1 && o.x <= W - R + 1 && o.y >= R - 1 && o.y <= H - R + 1, JSON.stringify(o));
});

test('bola reta na caçapa do canto cai', () => {
  const alvo = { x: 900, y: 450 };
  const ux = (W - alvo.x), uy = (H - alvo.y);
  const d = Math.hypot(ux, uy);
  const r2 = simular([bola(0, alvo.x - ux / d * 200, alvo.y - uy / d * 200), bola(3, alvo.x, alvo.y)], { dx: ux / d, dy: uy / d, forca: 0.5 });
  assert.ok(r2.ev.cacapadas.includes(3), JSON.stringify(r2.ev));
});

function estado(bolas, extra = {}) {
  return { ...novo(2), bolas, abertura: false, bolaNaMao: false, cozinha: false, ...extra };
}

test('branca na caçapa é falta e dá bola na mão ao outro', () => {
  const s = estado([bola(0, 950, 450), bola(3, 500, 100), bola(8, 500, 300)]);
  agir(s, 0, { t: 'tacar', dx: 0.7071, dy: 0.7071, forca: 0.5, ex: 0, ey: 0 });
  assert.equal(s.vez, 1);
  assert.ok(s.bolaNaMao);
  assert.ok(s.bolas[0].fora);
  assert.match(s.msg, /branca caiu/);
  assert.equal(agir(s, 1, { t: 'colocar', x: 500, y: 300 }), 'Coloque a branca num lugar livre da mesa.');
  assert.equal(agir(s, 1, { t: 'colocar', x: 200, y: 200 }), undefined);
  assert.equal(s.bolas[0].fora, false);
});

test('derrubar a 8 com a mesa aberta perde a partida', () => {
  const s = estado([bola(0, 750, 375), bola(8, 900, 450), bola(3, 100, 100)]);
  const d = Math.hypot(250, 125);
  agir(s, 0, { t: 'tacar', dx: 250 / d, dy: 125 / d, forca: 0.5, ex: 0, ey: 0 });
  assert.equal(s.fase, 'fim');
  assert.equal(s.vencedor, 1);
});

test('primeira bola encaçapada define o grupo e o jogador continua', () => {
  const s = estado([bola(0, 750, 375), bola(3, 900, 450), bola(12, 100, 100), bola(8, 500, 100)]);
  const d = Math.hypot(250, 125);
  agir(s, 0, { t: 'tacar', dx: 250 / d, dy: 125 / d, forca: 0.5, ex: 0, ey: 0 });
  assert.deepEqual(s.grupos, ['lisas', 'listradas']);
  assert.equal(s.vez, 0);
});

test('duplas: a vez alterna entre os times', () => {
  assert.deepEqual([0, 1, 2, 3].map(timeDe), [0, 1, 0, 1]);
});

test('bot joga uma partida inteira sem travar', () => {
  const s = novo(4);
  let jogadas = 0;
  while (s.fase !== 'fim' && jogadas < 400) {
    const erro = agir(s, s.vez, bot(s, s.vez));
    assert.equal(erro, undefined);
    jogadas++;
  }
  assert.equal(s.fase, 'fim', 'não terminou em 400 jogadas');
});

test('falta paga uma bola: a de menor número do adversário sai da mesa', () => {
  const s = estado([bola(0, 950, 450), bola(3, 500, 100), bola(8, 300, 300), bola(12, 100, 400), bola(10, 200, 50)], { grupos: ['lisas', 'listradas'] });
  agir(s, 0, { t: 'tacar', dx: 0.7071, dy: 0.7071, forca: 0.5, ex: 0, ey: 0 });
  assert.equal(s.vez, 1);
  assert.equal(s.bolas.find((b) => b.n === 10).fora, true);
  assert.equal(s.bolas.find((b) => b.n === 12).fora, false);
  assert.equal(s.divida[0], 0);
  assert.match(s.msg, /a 10 saiu da mesa/);
});

test('mesa aberta: fica devendo e paga quando os grupos saem', () => {
  const s = estado([bola(0, 950, 450), bola(3, 900, 100), bola(5, 200, 100), bola(8, 300, 300), bola(12, 100, 400), bola(9, 150, 60)]);
  agir(s, 0, { t: 'tacar', dx: 0.7071, dy: 0.7071, forca: 0.5, ex: 0, ey: 0 });
  assert.equal(s.divida[0], 1);
  assert.match(s.msg, /fica devendo 1 bola/);
  // jogador 1 encaçapa a 3 e fica com as lisas: a dívida do 0 é paga com a menor lisa (5)
  Object.assign(s, { bolaNaMao: false });
  Object.assign(s.bolas[0], { x: 750, y: 375, fora: false });
  Object.assign(s.bolas.find((b) => b.n === 3), { x: 900, y: 450 });
  const d = Math.hypot(250, 125);
  agir(s, 1, { t: 'tacar', dx: 250 / d, dy: 125 / d, forca: 0.5, ex: 0, ey: 0 });
  assert.deepEqual(s.grupos, ['listradas', 'lisas']);
  assert.equal(s.divida[0], 0);
  assert.equal(s.bolas.find((b) => b.n === 5).fora, true);
  assert.match(s.msg, /a 5 saiu da mesa/);
});

test('bola encaçapada na saída já define o grupo de quem quebrou', () => {
  const s = novo(2);
  s.bolas = [bola(0, 750, 375), bola(3, 900, 450), bola(12, 100, 100), bola(8, 500, 100)];
  const d = Math.hypot(250, 125);
  agir(s, 0, { t: 'tacar', dx: 250 / d, dy: 125 / d, forca: 0.5, ex: 0, ey: 0 });
  assert.deepEqual(s.grupos, ['lisas', 'listradas']);
  assert.equal(s.vez, 0);
  assert.equal(s.abertura, false);
});
