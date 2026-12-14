# Frota Hidrotube

App local para controlar a frota da Hidrotube: abastecimentos, manutenções, trocas de óleo, alertas e relatórios. Substitui a planilha `Controle de veículos 2026.xlsm`.

Segue a mesma arquitetura do [arquiteturas](https://github.com/Nadoutti/arquiteturas): um `server.py` só com a biblioteca padrão do Python, que serve uma interface em JavaScript puro (sem build) e grava os dados em arquivos JSON na pasta Documentos. Funciona sem internet e nada sai do computador.

## Para quem vai usar

Veja o [LEIAME.txt](LEIAME.txt): extrair o `FrotaHidrotube.zip`, dois cliques em `Instalar atalhos.bat`, usar o atalho da Área de Trabalho. O ZIP já traz um Python embutido; não é preciso instalar nada.

## O que corrige em relação à planilha

| Planilha | App |
|---|---|
| Alerta de óleo dava "troca próxima" para quase todos (regra `próx. troca <= km × 1,05`, veículo sem troca = 0, erro `#VALUE!` zerava o veículo) | Situação **em dia / próxima / vencida / sem registro**, por km restantes **e** por tempo (padrão: 1.000 km ou 15 dias; troca a cada intervalo do óleo ou 6 meses) |
| A tabela de alertas apontava para linhas fixas do cadastro (os dois Cronos não apareciam) | Todo veículo ativo aparece sozinho |
| Troca de óleo lançada em Manutenções não chegava ao alerta | Troca de óleo é um tipo de manutenção, com óleo e filtros |
| Km/L = km ÷ litros do mesmo abastecimento, sem saber se encheu o tanque | Consumo de tanque cheio a tanque cheio; abastecimento parcial entra no trecho seguinte |
| Hodômetro menor que o anterior virava km negativo | Não deixa salvar; os lançamentos antigos assim vão para a tela **Conferir** |
| Km percorridos dependiam da ordem das linhas e de copiar fórmula de matriz | Calculados pela data e pelo hodômetro, em qualquer ordem |
| "eletrica", "Eletrica", "OUTROS"… | Listas fechadas, com "cadastrar novo" na hora; renomear atualiza os lançamentos |
| "Média R$/Lt" era média simples; "Média Custo/L" era R$/km | Preço médio ponderado pelos litros e custo por km com nome certo |
| Tabelas dinâmicas só atualizavam no botão | Tudo atualiza na hora |
| Motorista misturado no modelo ("F-350 - Ismael") | Campo próprio |

O app **não corrige nada sozinho**: o que parece errado (hodômetro que volta, consumo fora do normal do veículo, troca de óleo sem tipo) aparece em **Conferir**, onde se corrige ou se marca "Está certo".

## Estrutura

```
server.py                 API + arquivos estáticos (stdlib)
static/
  index.html style.css sw.js manifest.webmanifest icon.svg
  js/calculos.js          contas: km, consumo, troca de óleo, conferência, resumos (testado)
  js/formato.js           números, dinheiro e datas em pt-BR (testado)
  js/estado.js api.js     dados em memória e chamadas ao servidor
  js/app.js               rotas (#/painel, #/abastecimentos, #/veiculos/<id>...)
  js/painel.js lancamentos.js veiculos.js relatorios.js conferir.js cadastros.js
  js/formularios.js       janelas de lançamento e validações
  js/graficos.js          colunas e barras em HTML/CSS, com dica e tabela
  js/excel.js filtros.js ui.js
ferramentas/
  importar_planilha.py    lê o .xlsm antigo (stdlib) e gera dados-iniciais/
  empacotar.py            monta dist/FrotaHidrotube.zip com Python embutido
  icones.mjs              gera os PNG e o .ico a partir do icon.svg
  capturas.mjs            capturas de tela de todas as páginas
Frota Hidrotube.bat       abre o app (servidor sem janela + Edge em modo app)
Instalar atalhos.bat      atalhos na Área de Trabalho, menu Iniciar e inicialização
```

Dados (padrão `Documentos\Frota Hidrotube\`): `veiculos.json`, `abastecimentos.json`, `manutencoes.json`, `listas.json`, `config.json`, `backups\` (um ZIP por dia antes da primeira gravação, guarda os últimos 30), `.lixeira\` (registros apagados) e `servidor.log`.

Variáveis de ambiente: `FROTA_DIR` (pasta dos dados), `FROTA_PORT` (porta, padrão 8794), `FROTA_SEED` (dados da primeira vez; padrão `dados-iniciais/`).

## Desenvolvimento

```bash
python server.py --open                                   # roda (dados em Documentos\Frota Hidrotube)
python ferramentas/importar_planilha.py "refs/Controle de veículos 2026.xlsm" dados-iniciais
python ferramentas/empacotar.py                           # gera dist/FrotaHidrotube.zip (cadastros, gastos zerados)
python ferramentas/empacotar.py --com-historico           # idem, levando os gastos de 2026 da planilha
npm run video                                             # vídeo de demonstração com dados fictícios → dist/video/
npm install && npm test                                   # testes: servidor, lógica e navegador (usa o Edge instalado)
```

`refs/`, `dados-iniciais/` e `dist/` têm dados da empresa e ficam fora do git.

## Licenças

Fontes Geist (SIL OFL) e Venus Rising, as mesmas do site hidrotube.com.br. Ícones no traço do [Lucide](https://lucide.dev) (ISC).
