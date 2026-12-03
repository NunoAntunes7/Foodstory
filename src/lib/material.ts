// Categorias de inventário que entram na Lista de Material de um evento.
export const CATEGORIAS_MATERIAL = [
  "Mobiliário", "Material de Cozinha", "Material Buffet", "Material de Sala", "Material Diverso", "Produtos de Limpeza", "Bebidas",
];

export const ESTADOS_LISTA = ["Inicial", "Em planeamento", "Concluída"] as const;
export const COR_ESTADO_LISTA: Record<string, string> = {
  Inicial: "bg-[#EFEFEC] text-[#4A4A4A]",
  "Em planeamento": "bg-blue-100 text-blue-800",
  "Concluída": "bg-green-100 text-green-800",
};

export type Emprestimo = {
  id: number; item_id: number; empresa_origem_id: number; quantidade: number;
  estado: "Pendente" | "Aprovado" | "Recusado"; pedido_em: string;
};
export type Item = { id: number; lista_id: number; artigo_id: number; quantidade: number; nota: string | null; emprestimos: Emprestimo[] };
export type EventoSemana = {
  pipeline_id: number; dia: string; fonte: string; cliente: string; itens: Item[];
};

// «Fonte» = de onde vem o stock de um evento: Foodstory (sem CCB), CCB, Vandelli ou Regium.
export const FONTES = ["Foodstory", "CCB", "Vandelli", "Regium"];
export const fonteDoEvento = (empresa: string | null | undefined, catEspaco: string | null | undefined) =>
  (catEspaco ?? "").trim().toUpperCase() === "CCB" ? "CCB" : (empresa ?? "");
// Empresa a que pertence cada fonte (o CCB é um armazém da Foodstory).
export const empresaDaFonte = (fonte: string) => (fonte === "CCB" ? "Foodstory" : fonte);
// O armazém entra no stock desta fonte?
export const armazemNaFonte = (fonte: string, empresaNome: string, armazemNome: string) =>
  fonte === "CCB"
    ? empresaNome === "Foodstory" && armazemNome.trim().toUpperCase() === "CCB"
    : fonte === "Foodstory"
    ? empresaNome === "Foodstory" && armazemNome.trim().toUpperCase() !== "CCB"
    : empresaNome === fonte;

export const aprovado = (i: Item) => i.emprestimos.filter((e) => e.estado === "Aprovado").reduce((s, e) => s + Number(e.quantidade), 0);
export const pendente = (i: Item) => i.emprestimos.filter((e) => e.estado === "Pendente").reduce((s, e) => s + Number(e.quantidade), 0);

// Quanto um item de um evento retira ao stock da empresa `empresaId`.
export function consumoEmpresa(ev: { fonte: string }, it: Item, fonte: string, nomeEmpresa: (id: number) => string): number {
  const emprestadoDeFora = aprovado(it);
  const proprio = ev.fonte === fonte ? Math.max(0, Number(it.quantidade) - emprestadoDeFora) : 0;
  const emprestadoDaFonte = it.emprestimos
    .filter((e) => e.estado === "Aprovado" && nomeEmpresa(e.empresa_origem_id) === fonte)
    .reduce((s, e) => s + Number(e.quantidade), 0);
  return proprio + emprestadoDaFonte;
}

export function inicioSemana(dia: string): { ini: string; fim: string } {
  const d = new Date(`${dia}T12:00:00`);
  const dow = (d.getDay() + 6) % 7; // segunda = 0
  const ini = new Date(d);
  ini.setDate(d.getDate() - dow);
  const fim = new Date(ini);
  fim.setDate(ini.getDate() + 6);
  const f = (x: Date) => `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}`;
  return { ini: f(ini), fim: f(fim) };
}

export const diaPt = (v: string) => v.slice(0, 10).split("-").reverse().join("/");
export const fmtQ = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(2));
