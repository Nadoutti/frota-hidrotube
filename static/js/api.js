// Chamadas ao servidor. Em erro, lança ApiError com { status, body }; status 0 = servidor fora do ar.
export class ApiError extends Error {
  constructor(status, body) { super(body?.error ?? 'servidor fora do ar'); this.status = status; this.body = body; }
}

async function call(method, route, { query = {}, body, blob = false } = {}) {
  const init = { method, signal: AbortSignal.timeout(20000) };
  if (body !== undefined) Object.assign(init, { body: JSON.stringify(body), headers: { 'Content-Type': 'application/json' } });
  let res;
  try {
    res = await fetch(`/api/${route}?${new URLSearchParams(query)}`, init);
  } catch {
    throw new ApiError(0, null);
  }
  if (blob && res.ok) return res.blob();
  let data = null;
  try { data = await res.json(); } catch { if (res.ok) throw new ApiError(0, null); }
  if (!res.ok) throw new ApiError(res.status, data);
  return data;
}

export const api = {
  status: () => call('GET', 'status'),
  dados: () => call('GET', 'dados'),
  salvar: (colecao, item) => call('PUT', 'registro', { query: { colecao }, body: item }),
  apagar: (colecao, item) => call('POST', 'apagar', { body: { colecao, id: item.id, rev: item.rev } }),
  config: (valores) => call('PUT', 'config', { body: valores }),
  backups: () => call('GET', 'backups'),
  backup: () => call('POST', 'backups'),
  restaurar: (nome) => call('POST', 'restaurar', { body: { nome } }),
  abrirPasta: (qual) => call('POST', 'abrir-pasta', { body: { qual } }),
  excel: (abas, nome) => call('POST', 'excel', { query: { nome }, body: abas, blob: true }),
};

/** Mensagem em português para um erro da API. */
export function explicar(err) {
  if (!(err instanceof ApiError)) return 'Algo deu errado. Tente de novo.';
  if (err.status === 0) return 'O servidor do app não está respondendo. Feche o app e abra de novo pelo atalho.';
  const { error, campo } = err.body ?? {};
  if (error === 'duplicate') return campo === 'placa' ? 'Já existe um veículo com essa placa.' : 'Esse nome já está cadastrado.';
  if (error === 'in use') return 'Não dá para apagar: há lançamentos que usam este cadastro. Você pode desativá-lo.';
  if (error === 'conflict') return 'Este registro foi mudado em outra janela. Os dados foram recarregados; confira e tente de novo.';
  if (error === 'invalid') return `Confira o campo "${campo}".`;
  return 'Não foi possível salvar. Tente de novo.';
}
