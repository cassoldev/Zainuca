// Rede e salas: mesmo molde do Carteado da ZAI (PeerJS, o anfitrião roda a partida, convidados mandam ações).
import * as J from './regras.js';
import * as Mesa from './mesa.js';
import { mudo, alternarMudo } from './som.js';

const $ = (s) => document.querySelector(s);
const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const idPeer = (codigo) => 'sinucazai-' + codigo;
const NOMES_BOT = ['Beto', 'Cida', 'Zé', 'Nina', 'Tião'];
const MAX_ESPECTADORES = 6;
const OFFLINE_MS = 3 * 60 * 1000; // igual ao Carteado: 3 min fora e o assento vira bot
const rand = (n) => Math.floor(Math.random() * n);

let peer = null;
let sala = null; // só no anfitrião
let guest = null; // só no convidado: { codigo, nome, senha, key, conn, entrou, falhas, saindo }
let ultimo = null;

// ---------- utilidades ----------
function aviso(msg) {
  const el = $('#aviso');
  el.textContent = msg;
  el.hidden = false;
  clearTimeout(aviso.t);
  aviso.t = setTimeout(() => (el.hidden = true), 4000);
}
function mostrar(tela) {
  for (const t of ['home', 'lobby', 'jogo']) $('#' + t).hidden = t !== tela;
  if (tela !== 'jogo' && $('#jogo').dataset.montado) { delete $('#jogo').dataset.montado; Mesa.resetar(); }
}
const chave = () => Math.random().toString(36).slice(2) + Date.now().toString(36);
const limpar = (n) => (String(n || '').trim().slice(0, 16) || 'Jogador');
function nomeSalvo() {
  try { return localStorage.getItem('nome') || ''; } catch { return ''; }
}

// ---------- home ----------
function iniciarHome() {
  $('#nome').value = nomeSalvo();
  const codigo = new URLSearchParams(location.search).get('sala');
  if (codigo) $('#codigo').value = codigo.toUpperCase().slice(0, 8);
  $('#nome').addEventListener('keydown', (e) => e.key === 'Enter' && codigo && entrarSala());
  $('#form-criar').addEventListener('submit', (e) => { e.preventDefault(); criarSala(); });
  $('#form-entrar').addEventListener('submit', (e) => { e.preventDefault(); entrarSala(); });
  mostrar('home');
  if (!codigo) return;
  // Link de convite: entra direto. Sem nome salvo, pede só o nome.
  $('#home').classList.add('convite');
  $('#convite').textContent = 'Você foi convidado para a sala ' + $('#codigo').value;
  if (nomeSalvo()) entrarSala();
  else $('#nome').focus();
}
function lerNome() {
  const nome = limpar($('#nome').value);
  try { localStorage.setItem('nome', nome); } catch { /* sem armazenamento: segue sem lembrar */ }
  return nome;
}

// ---------- anfitrião ----------
function criarSala(tentativa = 0) {
  const btn = $('#form-criar button');
  if (tentativa === 0) {
    if (btn.disabled) return; // clique duplo criava duas salas no ForestMon
    btn.disabled = true;
  }
  const alfabeto = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const codigo = Array.from({ length: 5 }, () => alfabeto[rand(alfabeto.length)]).join('');
  const nome = lerNome();
  const p = new Peer(idPeer(codigo));
  p.on('open', () => {
    peer = p;
    sala = {
      codigo, vagas: Number($('#vagas-sel').value), senha: $('#senha').value, estado: null, timer: null,
      jogadores: [{ nome, key: 'host', conn: null, bot: false }],
      espectadores: [], // só assistem: recebem o estado, não mandam ação nem mira
    };
    p.on('connection', (conn) => conn.on('data', (m) => aoReceber(conn, m)).on('close', () => aoFechar(conn)));
    sala.vigia = setInterval(vigiarOffline, 15000);
    history.replaceState(null, '', location.pathname);
    btn.disabled = false;
    sync();
  });
  p.on('error', (e) => {
    p.destroy();
    if (e.type === 'unavailable-id' && tentativa < 5) return criarSala(tentativa + 1);
    btn.disabled = false;
    aviso('Não deu para criar a sala. Verifique a conexão e tente de novo.');
  });
}

const seatDe = (p) => sala.jogadores.indexOf(p);
// os assentos mudam ao montar os times, então o anfitrião nem sempre é o 0
const seatHost = () => sala.jogadores.findIndex((p) => p.key === 'host');
const nomesSala = () => sala.jogadores.map((p) => p.nome);

function montar(seat) {
  return {
    codigo: sala.codigo, vagas: sala.vagas, seat, comSenha: !!sala.senha,
    jogadores: sala.jogadores.map((p) => ({ nome: p.nome, bot: p.bot, offline: !!p.offline, host: p.key === 'host', time: p.time ?? null })),
    espectadores: sala.espectadores.map((p) => p.nome),
    vista: sala.estado, // sinuca não tem informação escondida: todos veem a mesma mesa
  };
}

function sync() {
  render(montar(seatHost()));
  sala.jogadores.forEach((p, i) => p.conn?.open && p.conn.send({ t: 'estado', e: montar(i) }));
  const vista = montar(-1); // assento -1: assistindo
  sala.espectadores.forEach((p) => p.conn.open && p.conn.send({ t: 'estado', e: vista }));
}

function recusar(conn, msg, pedirSenha = false) {
  conn.send({ t: 'erro', msg, fatal: !pedirSenha, senha: pedirSenha });
  if (!pedirSenha) setTimeout(() => conn.close(), 300); // com senha, o convidado tenta de novo na mesma conexão
}

function aoReceber(conn, m) {
  if (!sala) return;
  if (m.t === 'entrar') {
    let p = sala.jogadores.find((x) => !x.bot && x.key === m.key);
    if (p) { p.conn = conn; p.offline = null; } // voltou antes dos 3 min
    else {
      if (sala.senha && m.senha !== sala.senha) {
        return recusar(conn, m.senha ? 'Senha incorreta.' : 'Esta sala tem senha.', true);
      }
      // partida começada ou mesa cheia: entra para assistir
      if (sala.estado || sala.jogadores.length >= sala.vagas) {
        if (sala.espectadores.length >= MAX_ESPECTADORES) return recusar(conn, 'Sala cheia, até para assistir.');
        sala.espectadores = sala.espectadores.filter((x) => x.key !== m.key);
        sala.espectadores.push({ nome: limpar(m.nome), key: m.key, conn });
        return sync();
      }
      p = { nome: limpar(m.nome), key: m.key, conn, bot: false };
      sala.jogadores.push(p);
    }
    return sync();
  }
  const p = sala.jogadores.find((x) => x.conn === conn);
  if (!p) { // espectador: só pode sair
    if (m.t === 'sair') tirarEspectador(conn);
    return;
  }
  if (m.t === 'agir') aplicar(seatDe(p), m.a);
  if (m.t === 'mira') repassarMira(seatDe(p), m);
  if (m.t === 'sair') { sala.jogadores.splice(seatDe(p), 1); sync(); }
}

// Mira ao vivo: quem está na vez manda, o anfitrião repassa aos outros (não entra no estado).
function repassarMira(seat, m) {
  if (!sala?.estado || sala.estado.vez !== seat || ![m.dx, m.dy, m.forca, m.x, m.y].every(Number.isFinite)) return;
  const efeito = (n) => (Number.isFinite(n) ? Math.max(-0.8, Math.min(0.8, n)) : 0);
  const msg = { t: 'mira', seat, dx: m.dx, dy: m.dy, forca: m.forca, ex: efeito(m.ex), ey: efeito(m.ey), x: m.x, y: m.y };
  if (seat !== seatHost()) Mesa.miraRemota(msg);
  sala.jogadores.forEach((p, i) => i !== seat && p.conn?.open && p.conn.send(msg));
  sala.espectadores.forEach((p) => p.conn.open && p.conn.send(msg));
}

function tirarEspectador(conn) {
  const antes = sala.espectadores.length;
  sala.espectadores = sala.espectadores.filter((x) => x.conn !== conn);
  if (sala.espectadores.length !== antes) sync();
}

function aoFechar(conn) {
  if (!sala) return;
  const p = sala.jogadores.find((x) => x.conn === conn);
  if (!p) return tirarEspectador(conn);
  p.conn = null;
  if (sala.estado) p.offline = Date.now();
  else sala.jogadores.splice(seatDe(p), 1);
  sync();
}

function vigiarOffline() {
  if (!sala?.estado) return;
  let mudou = false;
  for (const p of sala.jogadores) {
    if (p.offline && Date.now() - p.offline >= OFFLINE_MS) {
      Object.assign(p, { bot: true, offline: null, nome: '🤖 ' + p.nome });
      mudou = true;
    }
  }
  if (mudou) { sync(); andar(); }
}

function aplicar(seat, a) {
  const erro = J.agir(sala.estado, seat, a, nomesSala());
  if (erro) {
    if (seat === seatHost()) { aviso(erro); Mesa.liberar(); }
    else sala.jogadores[seat].conn?.send({ t: 'erro', msg: erro });
    return;
  }
  if (a.t === 'tacar') sala.hora = Date.now();
  sync();
  andar();
}

// Faz os bots jogarem, esperando a tacada anterior terminar de rolar na tela.
function andar() {
  clearTimeout(sala.timer);
  const s = sala.estado;
  const seat = s && J.quem(s);
  if (seat == null || !sala.jogadores[seat].bot) return;
  const rolando = s.ultima ? Math.max(0, s.ultima.ms - (Date.now() - sala.hora)) : 0;
  sala.timer = setTimeout(() => {
    const a = J.bot(s, seat);
    const erro = J.agir(s, seat, a, nomesSala());
    if (erro) console.error('bot:', erro);
    if (a.t === 'tacar') sala.hora = Date.now();
    sync();
    andar();
  }, rolando + 900 + rand(700));
}

function acaoHost(a) {
  if (a === 'bot') {
    if (sala.jogadores.length >= sala.vagas) return;
    const usados = sala.jogadores.map((p) => p.nome);
    const nome = '🤖 ' + (NOMES_BOT.find((n) => !usados.includes('🤖 ' + n)) ?? 'Bot' + rand(99));
    sala.jogadores.push({ nome, key: chave(), conn: null, bot: true });
  } else if (a.startsWith('tirar:')) {
    const i = Number(a.slice(6));
    if (sala.jogadores[i]?.bot && !sala.estado) sala.jogadores.splice(i, 1);
  } else if (a.startsWith('time:')) {
    const [, i, t] = a.split(':');
    const p = sala.jogadores[Number(i)];
    if (p && !sala.estado) p.time = t === '' ? null : Number(t);
  } else if (a === 'iniciar' || a === 'de-novo') {
    if (sala.jogadores.length !== sala.vagas) return aviso('Complete as vagas com jogadores ou bots.');
    if (a === 'iniciar' && sala.vagas === 4) {
      const erro = montarTimes();
      if (erro) return aviso(erro);
    }
    sala.estado = J.novo(sala.vagas);
    // quem quebra alterna a cada partida
    sala.quebra = a === 'de-novo' ? ((sala.quebra ?? 0) + 1) % sala.vagas : 0;
    sala.estado.vez = sala.quebra;
    sala.estado.msg = `${sala.jogadores[sala.quebra].nome} quebra. ` + sala.estado.msg;
    sync();
    return andar();
  }
  sync();
}

// Duplas: assentos 0 e 2 são o Time 1, 1 e 3 o Time 2. Quem ficou sem time é sorteado nas vagas que sobraram.
function montarTimes() {
  const js = sala.jogadores;
  const times = [js.filter((p) => p.time === 0), js.filter((p) => p.time === 1)];
  if (times.some((t) => t.length > 2)) return 'Cada time tem só 2 jogadores. Mude alguém de time.';
  const livres = js.filter((p) => p.time == null).sort(() => Math.random() - 0.5);
  for (const t of times) while (t.length < 2) t.push(livres.pop());
  for (const t of times) if (Math.random() < 0.5) t.reverse();
  sala.jogadores = [times[0][0], times[1][0], times[0][1], times[1][1]];
}

// ---------- convidado ----------
function entrarSala() {
  if (guest) return;
  const codigo = $('#codigo').value.trim().toUpperCase();
  if (!codigo) return aviso('Digite o código da sala.');
  guest = { codigo, nome: lerNome(), senha: $('#senha-entrar').value, key: chave(), entrou: false, falhas: 0 };
  $('#form-entrar button').disabled = true;
  peer = new Peer();
  peer.on('open', conectar);
  peer.on('error', (e) => {
    if (e.type === 'peer-unavailable') return falhou();
    aviso('Erro de conexão: ' + e.type);
    sairDaSala();
  });
}

function conectar() {
  if (!guest || guest.saindo) return;
  const conn = peer.connect(idPeer(guest.codigo), { reliable: true });
  guest.conn = conn;
  conn.on('open', () => {
    guest.falhas = 0;
    conn.send({ t: 'entrar', nome: guest.nome, senha: guest.senha, key: guest.key });
  });
  conn.on('data', (m) => {
    if (m.t === 'estado') { guest.entrou = true; render(m.e); }
    if (m.t === 'mira') Mesa.miraRemota(m);
    if (m.t === 'erro' && m.senha) {
      pedirSenha(m.msg).then((s) => {
        if (!guest) return;
        if (s === null) return sairDaSala();
        guest.senha = s;
        conn.send({ t: 'entrar', nome: guest.nome, senha: s, key: guest.key });
      });
      return;
    }
    if (m.t === 'erro') {
      aviso(m.msg);
      Mesa.liberar();
      if (m.fatal) sairDaSala();
    }
  });
  conn.on('close', () => guest && !guest.saindo && falhou());
}

// Telinha de senha: o link do convite nunca leva a senha.
function pedirSenha(msg) {
  const d = $('#senha-dlg');
  $('#senha-msg').textContent = msg + ' Digite a senha para entrar.';
  $('#senha-dig').value = '';
  d.returnValue = '';
  return new Promise((resolve) => {
    d.addEventListener('close', () => resolve(d.returnValue === 'ok' ? $('#senha-dig').value : null), { once: true });
    d.showModal();
    $('#senha-dig').focus();
  });
}
$('#senha-cancelar').addEventListener('click', () => $('#senha-dlg').close('cancel'));

function falhou() {
  if (!guest || guest.saindo) return;
  if (!guest.entrou) { aviso('Sala não encontrada. Confira o código.'); return sairDaSala(); }
  if (++guest.falhas > 20) { aviso('O anfitrião saiu: a partida terminou.'); return sairDaSala(); }
  $('#offline').hidden = false;
  setTimeout(conectar, 3000);
}

function enviar(m) { guest?.conn?.open && guest.conn.send(m); }

// ---------- sair ----------
function sairDaSala() {
  if (sala) { clearTimeout(sala.timer); clearInterval(sala.vigia); }
  if (guest) { guest.saindo = true; enviar({ t: 'sair' }); }
  peer?.destroy();
  peer = sala = guest = ultimo = null;
  $('#offline').hidden = true;
  $('#form-entrar button').disabled = false;
  $('#form-criar button').disabled = false;
  $('#home').classList.remove('convite');
  $('#convite').textContent = '';
  history.replaceState(null, '', location.pathname);
  mostrar('home');
}

// ---------- telas ----------
function render(e) {
  ultimo = e;
  $('#offline').hidden = true;
  if (e.vista) return renderJogo(e);
  renderLobby(e);
}

const linkConvite = (e) => `${location.origin}${location.pathname}?sala=${e.codigo}`;
const NOMES_TIME = ['Aleatório', 'Time 1', 'Time 2'];
// Antes da partida: o anfitrião escolhe o time de cada um; os outros só veem a escolha.
function escolhaTime(e, i, souHost) {
  if (e.vagas !== 4) return '';
  const t = e.jogadores[i]?.time;
  if (!souHost) return `<small>${NOMES_TIME[t == null ? 0 : t + 1]}</small>`;
  const opcao = (v, rot) => `<option value="${v}"${String(t ?? '') === v ? ' selected' : ''}>${rot}</option>`;
  return `<select class="time-sel" data-time="${i}" aria-label="Time de ${esc(e.jogadores[i].nome)}">${opcao('', 'Aleatório')}${opcao('0', 'Time 1')}${opcao('1', 'Time 2')}</select>`;
}

// Vagas de quem só assiste (quem entra com a mesa cheia ou a partida começada).
function assistindo(e) {
  const n = e.espectadores?.length ?? 0;
  if (!n && e.jogadores.length < e.vagas) return '';
  const nomes = n ? e.espectadores.map(esc).join(', ') : 'ninguém ainda';
  return `<p class="dica">Assistindo (${n} de ${MAX_ESPECTADORES}): ${nomes}</p>`;
}

function renderLobby(e) {
  mostrar('lobby');
  const souHost = !guest;
  const lugares = Array.from({ length: e.vagas }, (_, i) => {
    const p = e.jogadores[i];
    if (!p) return `<li class="vago"><span>Vaga livre</span></li>`;
    const tirar = souHost && p.bot ? `<button class="mini" data-host="tirar:${i}">Tirar</button>` : '';
    return `<li class="${i === e.seat ? 'eu' : ''}"><span>${esc(p.nome)}${p.host ? ' (anfitrião)' : ''}</span>${escolhaTime(e, i, souHost)}${tirar}</li>`;
  }).join('');
  const cheio = e.jogadores.length === e.vagas;
  $('#lobby').innerHTML = `
    <header><h2>Bola 8 <small>${e.vagas === 4 ? 'duplas' : '1 contra 1'}</small></h2><div class="barra"><button class="mini" data-ajuda>Ajuda</button><button class="mini" data-sair>Sair</button></div></header>
    <div class="codigo"><small>Código da sala${e.comSenha ? ' (com senha)' : ''}</small><b>${esc(e.codigo)}</b>
      <button data-copiar>Copiar link de convite</button></div>
    <ul class="lugares">${lugares}</ul>
    ${assistindo(e)}
    ${souHost
      ? `<div class="linha">${cheio ? '' : '<button data-host="bot">+ Adicionar bot</button>'}
         <button class="alto" data-host="iniciar" ${cheio ? '' : 'disabled'}>Iniciar partida</button></div>`
      : `<p class="status">${e.seat < 0 ? 'Você está assistindo. ' : ''}Aguardando o anfitrião iniciar…</p>`}
    ${e.vagas === 4 ? '<p class="dica">Escolha o time de cada um. Quem ficar em Aleatório é sorteado. Na mesa a vez alterna entre os times.</p>' : ''}`;
}

function renderJogo(e) {
  const jogo = $('#jogo');
  if (!jogo.dataset.montado) {
    mostrar('jogo');
    jogo.dataset.montado = '1';
    jogo.innerHTML = `
      <header><h2><span>Zai</span>nuca <small>${esc(e.codigo)}${e.seat < 0 ? ', assistindo' : ''}</small></h2>
        <div class="barra"><button class="mini" data-som>${mudo() ? 'Som: off' : 'Som: on'}</button><button class="mini" data-ajuda>Ajuda</button><button class="mini" data-sair>Sair</button></div></header>
      <div id="mesa"></div>
      <div id="fim" class="linha centro"></div>`;
    Mesa.montar($('#mesa'), {
      agir: (a) => (guest ? enviar({ t: 'agir', a }) : aplicar(seatHost(), a)),
      mirar: (m) => (guest ? enviar({ t: 'mira', ...m }) : repassarMira(seatHost(), m)),
    });
  }
  jogo.classList.toggle('espectador', e.seat < 0);
  const nomes = e.jogadores.map((p) => p.nome + (p.offline ? ' (offline)' : ''));
  Mesa.atualizar(e.vista, e.seat, nomes);
  $('#fim').innerHTML = e.vista.fase !== 'fim' ? (e.espectadores?.length ? `<p class="dica">Assistindo: ${e.espectadores.map(esc).join(', ')}</p>` : '')
    : !guest ? '<button class="alto" data-host="de-novo">Jogar de novo</button>' : '<p class="status">Aguardando o anfitrião para jogar de novo.</p>';
}

const AJUDA = `
  <h3>Bola 8</h3>
  <p>Depois da saída, quem encaçapar primeiro fica com aquele grupo: <b>lisas</b> (1 a 7) ou <b>listradas</b> (9 a 15). Derrube todas as suas e depois a 8. Acertou uma bola sua, joga de novo.</p>
  <ul>
    <li><b>Tacar:</b> clique (ou toque) para onde quer mirar, arraste para trás e solte. Quanto mais puxa, mais forte. Voltar até o ponto do clique ou apertar Esc desiste.</li>
    <li><b>Ajuste fino:</b> enquanto puxa, arraste para o lado e a mira gira devagar. A roda do mouse e as setas ← → também giram (Shift gira mais). A linha da mira já mostra o caminho com a força e o efeito escolhidos. A barra da direita também dá a força: puxe o taco para baixo e solte. No teclado: foco na barra, ↓ ↑ e Enter.</li>
    <li><b>Efeito:</b> toque na bolinha branca. Em cima a branca segue, embaixo ela volta, nos lados muda a saída da tabela.</li>
    <li><b>Bola na mão:</b> arraste a branca para onde quiser. Na saída, só atrás da linha.</li>
  </ul>
  <p><b>Faltas</b> (o adversário fica com a bola na mão e quem errou <b>paga uma bola</b>: sai da mesa a bola de menor número do adversário, como se ele tivesse encaçapado; com a mesa aberta, fica devendo e paga quando os grupos forem definidos): branca na caçapa; não tocar em nenhuma bola; tocar primeiro numa bola do outro grupo ou na 8 antes da hora; nenhuma bola encostar na tabela depois do toque.</p>
  <p><b>Perde</b> quem derrubar a 8 antes de limpar o grupo, ou com falta. A 8 que cai na saída volta para a marca. Não precisa cantar a caçapa.</p>
  <p><b>Duplas:</b> jogadores 1 e 3 contra 2 e 4; a vez gira 1, 2, 3, 4.</p>`;

document.addEventListener('change', (ev) => {
  const sel = ev.target.closest('select[data-time]');
  if (sel && sala) acaoHost(`time:${sel.dataset.time}:${sel.value}`);
});

document.addEventListener('click', async (ev) => {
  const alvo = ev.target.closest('button');
  if (!alvo) return;
  if ('som' in alvo.dataset) { alternarMudo(); alvo.textContent = mudo() ? 'Som: off' : 'Som: on'; }
  else if ('ajuda' in alvo.dataset) {
    $('#painel').innerHTML = AJUDA + '<form method="dialog"><button class="alto">Fechar</button></form>';
    $('#painel').showModal();
  } else if ('sair' in alvo.dataset) {
    if (!guest && sala && !confirm('Sair encerra a partida para todos. Sair mesmo?')) return;
    sairDaSala();
  } else if ('copiar' in alvo.dataset) {
    try { await navigator.clipboard.writeText(linkConvite(ultimo)); aviso('Link copiado.'); }
    catch { prompt('Copie o link:', linkConvite(ultimo)); }
  } else if (alvo.dataset.host && sala) acaoHost(alvo.dataset.host);
});

iniciarHome();
