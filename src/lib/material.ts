// Categorias de inventário que entram na Lista de Material de um evento.
export const CATEGORIAS_MATERIAL = [
  "Mobiliário", "Material de Cozinha", "Material Buffet", "Material de Sala", "Material Diverso", "Produtos de Limpeza", "Bebidas",
];

export type Emprestimo = {
  id: number; item_id: number; empresa_origem_id: number; quantidade: number;
  estado: "Pendente" | "Aprovado" | "Recusado"; pedido_em: string;
};
export type Item = { id: number; lista_id: number; artigo_id: number; quantidade: number; nota: string | null; emprestimos: Emprestimo[] };
export type EventoSemana = {
  pipeline_id: number; dia: string; empresa_id: number | null; cliente: string; itens: Item[];
};

export const aprovado = (i: Item) => i.emprestimos.filter((e) => e.estado === "Aprovado").reduce((s, e) => s + Number(e.quantidade), 0);
export const pendente = (i: Item) => i.emprestimos.filter((e) => e.estado === "Pendente").reduce((s, e) => s + Number(e.quantidade), 0);

// Quanto um item de um evento retira ao stock da empresa `empresaId`.
export function consumoEmpresa(ev: { empresa_id: number | null }, it: Item, empresaId: number): number {
  const emprestadoDeFora = aprovado(it);
  const proprio = ev.empresa_id === empresaId ? Math.max(0, Number(it.quantidade) - emprestadoDeFora) : 0;
  const emprestadoDaEmpresa = it.emprestimos
    .filter((e) => e.estado === "Aprovado" && e.empresa_origem_id === empresaId)
    .reduce((s, e) => s + Number(e.quantidade), 0);
  return proprio + emprestadoDaEmpresa;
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
