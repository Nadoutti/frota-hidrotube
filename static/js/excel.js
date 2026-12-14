// Exporta os dados (já com as contas feitas) para uma planilha do Excel.
import { api, explicar } from './api.js';
import { resumoPorVeiculo, statusOleo, todosTrechos } from './calculos.js';
import { estado, nomeVeiculo, ordenarVeiculos, veiculo } from './estado.js';
import { dentro } from './filtros.js';
import { hoje } from './formato.js';
import { avisar, baixar } from './ui.js';

const r2 = (v) => (v === null || v === undefined ? null : Math.round(v * 100) / 100);
const SITUACAO = { 'em-dia': 'Em dia', proximo: 'Troca próxima', vencido: 'Troca vencida', 'sem-registro': 'Sem registro' };

export function abasExcel(filtro = {}) {
  const d = estado.dados, t = todosTrechos(d.abastecimentos), dia = hoje();
  const placa = (id) => veiculo(id)?.placa ?? '';
  const veic = (id) => nomeVeiculo(id, { placa: false });
  const abs = d.abastecimentos.filter(dentro(filtro)).sort((a, b) => a.data.localeCompare(b.data) || a.hodometro - b.hodometro);
  const mans = d.manutencoes.filter(dentro(filtro)).sort((a, b) => a.data.localeCompare(b.data));
  const vs = ordenarVeiculos(d.veiculos).filter((v) => !filtro.veiculo || v.id === filtro.veiculo);
  return [
    { nome: 'Resumo por veículo',
      colunas: ['Placa', 'Veículo', 'Combustível (R$)', 'Manutenção (R$)', 'Total (R$)', 'Km rodados', 'Litros', 'Km/L', 'Preço médio (R$/L)', 'Custo por km (R$)'],
      tipos: [null, null, 'moeda', 'moeda', 'moeda', null, 'decimal', 'decimal', 'moeda', 'moeda'],
      larguras: [12, 28, 16, 16, 16, 12, 12, 10, 18, 16],
      linhas: resumoPorVeiculo({ ...d, veiculos: vs }, filtro).map((r) => [r.veiculo.placa, veic(r.veiculo.id), r2(r.combustivel), r2(r.manutencao), r2(r.total),
        r.kmRodados, r2(r.litros), r2(r.kmL), r2(r.precoMedio), r2(r.custoKm)]) },
    { nome: 'Abastecimentos',
      colunas: ['Data', 'Placa', 'Veículo', 'Posto', 'Litros', 'Preço por litro', 'Valor', 'Hodômetro', 'Km rodados', 'Km/L', 'Tanque cheio', 'Observação'],
      tipos: ['data', null, null, null, 'decimal', 'moeda', 'moeda', null, null, 'decimal', null, null],
      larguras: [12, 12, 26, 20, 10, 14, 12, 12, 12, 8, 12, 30],
      linhas: abs.map((a) => [a.data, placa(a.veiculo), veic(a.veiculo), a.posto, r2(a.litros), a.precoLitro, a.valor, a.hodometro,
        t.get(a.id)?.km ?? null, r2(t.get(a.id)?.trecho?.kmL), a.tanqueCheio !== false, a.obs || null]) },
    { nome: 'Manutenções',
      colunas: ['Data', 'Placa', 'Veículo', 'Serviço', 'Oficina', 'Descrição', 'Hodômetro', 'Custo', 'Óleo', 'Filtro de óleo', 'Filtro de combustível', 'Filtro de ar', 'Observação'],
      tipos: ['data', null, null, null, null, null, null, 'moeda'],
      larguras: [12, 12, 26, 22, 24, 60, 12, 12, 20, 12, 12, 12, 30],
      linhas: mans.map((m) => [m.data, placa(m.veiculo), veic(m.veiculo), m.servico, m.oficina || null, m.descricao || null, m.hodometro ?? null, m.custo,
        m.oleo ?? null, m.filtroOleo ?? null, m.filtroCombustivel ?? null, m.filtroAr ?? null, m.obs || null]) },
    { nome: 'Veículos',
      colunas: ['Placa', 'Fabricante', 'Modelo', 'Motorista', 'Tipo', 'Ano', 'Combustível', 'Em uso', 'Km atual', 'Troca de óleo', 'Próxima troca (km)', 'Próxima troca (data)'],
      tipos: [null, null, null, null, null, null, null, null, null, null, null, 'data'],
      larguras: [12, 14, 16, 16, 12, 8, 12, 10, 12, 16, 18, 18],
      linhas: vs.map((v) => {
        const s = statusOleo(v.id, d, dia);
        return [v.placa, v.fabricante, v.modelo, v.motorista || null, v.tipo || null, v.ano ?? null, v.combustivel || null, v.ativo !== false,
          s.kmAtual, SITUACAO[s.status], s.proxKm ?? null, s.proxData ?? null];
      }) },
  ];
}

export async function exportarExcel(filtro = {}, nome = `frota-hidrotube-${hoje()}`) {
  try {
    baixar(await api.excel(abasExcel(filtro), nome), `${nome}.xlsx`);
    avisar('Planilha salva na pasta Downloads.');
  } catch (err) {
    avisar(explicar(err), { erro: true });
  }
}
