// Os dados em memória. Toda gravação passa por aqui e avisa a tela para se redesenhar.
import { api, ApiError } from './api.js';

export const estado = { dados: null, online: true };
const ouvintes = new Set();

export const aoMudar = (fn) => { ouvintes.add(fn); return () => ouvintes.delete(fn); };
const avisar = () => ouvintes.forEach((fn) => fn());

export async function carregar() {
  try {
    estado.dados = await api.dados();
    estado.online = true;
  } catch (err) {
    estado.online = false;
    if (!(err instanceof ApiError && err.status === 0)) throw err;
  }
  avisar();
}

function trocar(colecao, item) {
  const lista = estado.dados[colecao], i = lista.findIndex((x) => x.id === item.id);
  if (i >= 0) lista[i] = item; else lista.push(item);
}

/** Grava e devolve o registro salvo. Em conflito, recarrega tudo antes de lançar o erro. */
export async function salvar(colecao, item) {
  try {
    const r = await api.salvar(colecao, item);
    if (r.renomeados?.length) await carregar();
    else { trocar(colecao, r.item); avisar(); }
    return r.item;
  } catch (err) {
    await tratar(err);
    throw err;
  }
}

export async function apagar(colecao, item) {
  try {
    await api.apagar(colecao, item);
    estado.dados[colecao] = estado.dados[colecao].filter((x) => x.id !== item.id);
    avisar();
  } catch (err) {
    await tratar(err);
    throw err;
  }
}

/** Volta um registro apagado (desfazer). */
export async function restaurarItem(colecao, item) {
  const { rev, ...resto } = item;
  return salvar(colecao, resto);
}

export async function salvarConfig(valores) {
  const { config } = await api.config(valores);
  estado.dados.config = config;
  avisar();
}

async function tratar(err) {
  if (err instanceof ApiError && err.status === 0) { estado.online = false; avisar(); }
  if (err instanceof ApiError && err.body?.error === 'conflict') await carregar();
}

// ---------- consultas comuns ----------

export const veiculo = (id) => estado.dados.veiculos.find((v) => v.id === id);
export function nomeVeiculo(id, { placa = true } = {}) {
  const v = veiculo(id);
  if (!v) return '(veículo apagado)';
  const nome = [v.modelo, v.motorista].filter(Boolean).join(' · ');
  return placa ? `${nome} (${v.placa})` : nome;
}
export const veiculosAtivos = () => ordenarVeiculos(estado.dados.veiculos.filter((v) => v.ativo !== false));
export const ordenarVeiculos = (vs) => [...vs].sort((a, b) => (a.modelo || '').localeCompare(b.modelo || '') || (a.motorista || '').localeCompare(b.motorista || ''));
export const itensLista = (tipo, { todos = false } = {}) => estado.dados.listas
  .filter((l) => l.lista === tipo && (todos || l.ativo !== false))
  .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
