export const ESTADOS_CS = ["Em preparação", "Aguarda confirmação", "Concluída"] as const;
export const FUNCOES_PESSOAL = ["Empregados de mesa", "Chefes de sala"] as const;

export type Pessoal = { funcao: string; numero: string; entrada: string; saida: string };
export type Momento = {
  momento: string; inicio: string; fim: string; zona: string; bebidas: string; descricao: string; instrucoes: string;
};

export type CsConteudo = {
  nome_evento: string;
  hora_evento: string;
  morada: string;
  data_montagem: string;
  hora_montagem: string;
  data_desmontagem: string;
  hora_desmontagem: string;
  convidados_adultos: string;
  criancas: string;
  staff_cliente: string;
  descricao: string;
  cronograma: string;
  fb: string;
  pacote_bebidas: string;
  restricoes: string;
  refeicoes_staff_cliente: string;
  refeicoes_staff_foodstory: string;
  material: string;
  fardamento: string;
  avs: string;
  observacoes: string;
  pessoal: Pessoal[];
  momentos: Momento[];
};

// Dados do Pipeline congelados em cada versão.
export type CsCabecalho = {
  data: string;
  cliente_direto: string;
  cliente_final: string;
  segmento: string;
  cat_espaco: string;
  espaco: string;
  tipo_servico: string;
  n_pax: number;
  comerciais: string;
  empresa: string;
};

export const FARDAMENTO_PADRAO = `Imagem:
• Unhas curtas com verniz discreto
• Cabelo sempre apanhado com elástico
• Maquilhagem discreta
• Brincos discretos
• Anel apenas aliança

Fardamento:
• Calças pretas clássica, camisa preta, sapato preto clássico.
• Avental preto FS

Nota para as meninas:
Para as meninas soutiens cor de pele.
Top branco com camisa branca se usarem
Top preto com camisa preto se usarem

Montagens:
• Calças de ganga + polo + tennis.

Fumar:
Peço que quando vão fumar informem o Chef e não num local com clientes
Lavar as mãos após fumar`;

export function conteudoInicial(nomeEvento: string, dataEvento = ""): CsConteudo {
  return {
    nome_evento: nomeEvento,
    hora_evento: "", morada: "",
    data_montagem: dataEvento, hora_montagem: "", data_desmontagem: dataEvento, hora_desmontagem: "",
    convidados_adultos: "", criancas: "", staff_cliente: "",
    descricao: "", cronograma: "", fb: "", pacote_bebidas: "", restricoes: "",
    refeicoes_staff_cliente: "", refeicoes_staff_foodstory: "", material: "",
    fardamento: FARDAMENTO_PADRAO,
    avs: "", observacoes: "",
    pessoal: [], momentos: [],
  };
}

// Garante todos os campos mesmo em versões antigas/incompletas.
export function normalizarConteudo(c: any, nomeEvento: string, dataEvento = ""): CsConteudo {
  const base = conteudoInicial(nomeEvento, dataEvento);
  const guardado = c ?? {};
  return {
    ...base,
    ...guardado,
    // versões antigas sem estes campos: datas por defeito = data do evento
    data_montagem: guardado.data_montagem || base.data_montagem,
    data_desmontagem: guardado.data_desmontagem || base.data_desmontagem, pessoal: c?.pessoal ?? [], momentos: c?.momentos ?? [] };
}

export function dataLonga(v: string) {
  if (!v) return "";
  return new Date(`${String(v).slice(0, 10)}T12:00:00`).toLocaleDateString("pt-PT", { day: "numeric", month: "long", year: "numeric" });
}
