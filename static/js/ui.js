// Pequenos auxiliares de tela: elementos, ícones, janelas e avisos.

/** h('p', { class: 'x', onclick: fn }, 'texto', outroElemento) */
export function h(tag, props = {}, ...children) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props ?? {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k === 'style' && typeof v === 'object') Object.assign(e.style, v);
    else if (['hidden', 'checked', 'value', 'disabled', 'selected', 'open'].includes(k)) e[k] = v;
    else e.setAttribute(k, v === true ? '' : v);
  }
  e.append(...children.flat(Infinity).filter((c) => c !== null && c !== undefined && c !== false).map((c) => (c instanceof Node ? c : String(c))));
  return e;
}

// Ícones no traço do lucide (ISC), o mesmo conjunto do site
const ICONES = {
  painel: '<path d="m3 9 9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><path d="M9 22V12h6v10"/>',
  bomba: '<line x1="3" x2="15" y1="22" y2="22"/><line x1="4" x2="14" y1="9" y2="9"/><path d="M14 22V4a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v18"/><path d="M14 13h2a2 2 0 0 1 2 2v2a2 2 0 0 0 2 2a2 2 0 0 0 2-2V9.83a2 2 0 0 0-.59-1.42L18 5"/>',
  chave: '<path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"/>',
  caminhao: '<path d="M14 18V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v11a1 1 0 0 0 1 1h2"/><path d="M15 18H9"/><path d="M19 18h2a1 1 0 0 0 1-1v-3.65a1 1 0 0 0-.22-.624l-3.48-4.35A1 1 0 0 0 17.52 8H14"/><circle cx="17" cy="18" r="2"/><circle cx="7" cy="18" r="2"/>',
  grafico: '<path d="M3 3v18h18"/><path d="M18 17V9"/><path d="M13 17V5"/><path d="M8 17v-3"/>',
  alerta: '<path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"/><path d="M12 9v4"/><path d="M12 17h.01"/>',
  lista: '<path d="M8 6h13"/><path d="M8 12h13"/><path d="M8 18h13"/><path d="M3 6h.01"/><path d="M3 12h.01"/><path d="M3 18h.01"/>',
  mais: '<path d="M5 12h14"/><path d="M12 5v14"/>',
  ok: '<path d="M20 6 9 17l-5-5"/>',
  fechar: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
  emDia: '<circle cx="12" cy="12" r="10"/><path d="m9 12 2 2 4-4"/>',
  proximo: '<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>',
  vencido: '<circle cx="12" cy="12" r="10"/><path d="M12 8v4"/><path d="M12 16h.01"/>',
  semRegistro: '<circle cx="12" cy="12" r="10"/><path d="M8 12h8"/>',
  baixar: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m7 10 5 5 5-5"/><path d="M12 15V3"/>',
  lapis: '<path d="M21.17 6.81a1 1 0 0 0-3.98-3.98L3.84 16.17a2 2 0 0 0-.5.83l-1.32 4.35a.5.5 0 0 0 .62.62l4.35-1.32a2 2 0 0 0 .83-.5z"/>',
  lixo: '<path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/>',
  gota: '<path d="M12 22a7 7 0 0 0 7-7c0-2-1-3.9-3-5.5s-3.5-4-4-6.5c-.5 2.5-2 4.9-4 6.5C6 11.1 5 13 5 15a7 7 0 0 0 7 7z"/>',
  pasta: '<path d="M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z"/>',
  voltar: '<path d="m12 19-7-7 7-7"/><path d="M19 12H5"/>',
  avancar: '<path d="M5 12h14"/><path d="m12 5 7 7-7 7"/>',
  pausa: '<circle cx="12" cy="12" r="10"/><path d="M10 15V9"/><path d="M14 15V9"/>',
  play: '<circle cx="12" cy="12" r="10"/><path d="m10 8 6 4-6 4z"/>',
  info: '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4"/><path d="M12 8h.01"/>',
};

export function icone(nome, extra = '') {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('viewBox', '0 0 24 24');
  s.setAttribute('class', `ico ${extra}`);
  s.setAttribute('aria-hidden', 'true');
  s.innerHTML = ICONES[nome];
  return s;
}

export const botao = (texto, { ico, classe = '', ...props } = {}) =>
  h('button', { type: 'button', class: `btn ${classe}`, ...props }, ico ? icone(ico) : null, texto);

const SITUACOES = {
  'em-dia': ['emDia', 'Em dia'], proximo: ['proximo', 'Troca próxima'], vencido: ['vencido', 'Troca vencida'],
  'sem-registro': ['semRegistro', 'Sem registro'],
};
export const situacao = (s) => h('span', { class: `situacao ${s}` }, icone(SITUACOES[s][0]), SITUACOES[s][1]);

// ---------- avisos rápidos ----------

export function avisar(texto, { erro = false, acao = null, tempo = 5000 } = {}) {
  const el = h('div', { class: `toast${erro ? ' erro' : ''}`, role: erro ? 'alert' : 'status' }, h('span', {}, texto));
  if (acao) el.append(h('button', { type: 'button', onclick: () => { acao.fn(); el.remove(); } }, acao.texto));
  document.querySelector('#avisos').append(el);
  setTimeout(() => el.remove(), acao ? tempo * 2 : tempo);
}

// ---------- janelas ----------

/**
 * Abre uma janela de formulário.
 * montar(corpo, janela) preenche o corpo; ao enviar, chama enviar() e fecha se ele devolver true.
 */
export function janela({ titulo, montar, enviar, textoEnviar = 'Salvar', extras = [] }) {
  const corpo = h('div', { class: 'corpo' });
  const salvarBtn = h('button', { type: 'submit', class: 'btn primario' }, icone('ok'), textoEnviar);
  const d = h('dialog', {},
    h('form', { method: 'dialog', novalidate: true },
      h('header', {}, h('h2', {}, titulo), h('button', { type: 'button', class: 'btn icone', 'aria-label': 'Fechar', onclick: () => d.close() }, icone('fechar'))),
      corpo,
      h('footer', {}, ...extras, h('button', { type: 'button', class: 'btn', onclick: () => d.close() }, 'Cancelar'), salvarBtn)));
  const api = { dialog: d, corpo, salvarBtn, fechar: () => d.close() };
  d.querySelector('form').addEventListener('submit', async (e) => {
    e.preventDefault();
    salvarBtn.disabled = true;
    try { if (await enviar(api)) d.close(); } finally { salvarBtn.disabled = false; }
  });
  d.addEventListener('close', () => d.remove());
  montar(corpo, api);
  document.body.append(d);
  d.showModal();
  d.querySelector('.corpo input:not([type=hidden]), .corpo select, .corpo textarea')?.focus();
  return api;
}

/** Pergunta sim/não numa janela. Devolve uma promessa com true/false. */
export function confirmar(texto, { sim = 'Sim', perigo = false } = {}) {
  return new Promise((ok) => {
    let resposta = false;
    const d = h('dialog', {},
      h('form', { method: 'dialog' },
        h('header', {}, h('h2', {}, 'Confirmar')),
        h('div', { class: 'corpo' }, h('p', { style: { gridColumn: '1/-1', margin: 0 } }, texto)),
        h('footer', {},
          h('button', { type: 'button', class: 'btn', onclick: () => d.close() }, 'Cancelar'),
          h('button', { type: 'button', class: `btn ${perigo ? 'perigo' : 'primario'}`, onclick: () => { resposta = true; d.close(); } }, sim))));
    d.addEventListener('close', () => { d.remove(); ok(resposta); });
    document.body.append(d);
    d.showModal();
  });
}

// ---------- campos ----------

export function campo(rotulo, controle, { ajuda = null, largo = false } = {}) {
  const aj = h('small', { class: 'ajuda' }, ajuda ?? '');
  const el = h('label', { class: `campo${largo ? ' largo' : ''}` }, h('span', {}, rotulo), controle, aj);
  el.ajuda = (t) => { aj.textContent = t ?? ''; };
  return el;
}

export function selecao(opcoes, valor, props = {}) {
  return h('select', props, ...opcoes.map(([v, t]) => h('option', { value: v, selected: v === valor }, t)));
}

/** Download de um Blob como arquivo. */
export function baixar(blob, nome) {
  const url = URL.createObjectURL(blob);
  const a = h('a', { href: url, download: nome });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
