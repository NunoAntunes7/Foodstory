import { supabase } from "@/lib/supabaseClient";

export const ESTADOS_FATURA = ["Por validar", "Validada", "Exportada"] as const;
export const COR_ESTADO_FATURA: Record<string, string> = {
  "Por validar": "bg-yellow-100 text-yellow-800",
  Validada: "bg-blue-100 text-blue-800",
  Exportada: "bg-green-100 text-green-800",
};
export const EMPRESAS_FATURA = ["Foodstory", "Vandelli", "Regium"];
export const BUCKET_FATURAS = "faturas";

export type Fatura = {
  id: number; estado: string; empresa: string | null; tipo_documento: string | null;
  fornecedor_nome: string | null; fornecedor_nif: string | null; numero_documento: string | null;
  data_documento: string | null; data_vencimento: string | null; atcud: string | null; referencia: string | null;
  moeda: string; total_sem_iva: number | null; total_iva: number | null; total_com_iva: number | null;
  observacoes: string | null; ficheiros: string[]; leitura: any; leitura_erro: string | null;
  criado_em: string; exportado_em: string | null; lote_exportacao: string | null;
};
export type LinhaFatura = {
  id?: number; ordem: number; artigo_codigo: string; descricao: string; quantidade: string; unidade: string;
  preco_unitario: string; desconto_pct: string; total_linha: string; taxa_iva: string; lote: string; validade: string;
};
export type IvaFatura = { id?: number; taxa: string; base: string; montante: string };

export const num = (v: any): number | null => {
  if (v === null || v === undefined || String(v).trim() === "") return null;
  const n = Number(String(v).replace(/\s/g, "").replace(",", "."));
  return isNaN(n) ? null : n;
};
export const dinheiro = (v: number | null | undefined) =>
  v === null || v === undefined ? "—" : v.toLocaleString("pt-PT", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const dataPt = (v: string | null | undefined) => (v ? String(v).slice(0, 10).split("-").reverse().join("/") : "—");

// NIF português: 9 dígitos e dígito de controlo (módulo 11).
export function nifValido(nif: string | null | undefined): boolean {
  const n = String(nif ?? "").replace(/\D/g, "");
  if (n.length !== 9) return false;
  let soma = 0;
  for (let i = 0; i < 8; i++) soma += Number(n[i]) * (9 - i);
  const resto = soma % 11;
  const dc = resto < 2 ? 0 : 11 - resto;
  return dc === Number(n[8]);
}

// Verificações de coerência mostradas ao validar.
export function verificar(f: { total_sem_iva: string; total_iva: string; total_com_iva: string; fornecedor_nif: string }, linhas: LinhaFatura[], iva: IvaFatura[]): string[] {
  const av: string[] = [];
  if (f.fornecedor_nif && !nifValido(f.fornecedor_nif)) av.push("O NIF do fornecedor não tem um dígito de controlo válido: confirma-o na imagem.");
  let soma = 0;
  linhas.forEach((l, i) => {
    const q = num(l.quantidade), p = num(l.preco_unitario), t = num(l.total_linha), d = num(l.desconto_pct) ?? 0;
    if (t !== null) soma += t;
    if (q !== null && p !== null && t !== null) {
      const esperado = q * p * (1 - d / 100);
      if (Math.abs(esperado - t) > 0.03) av.push(`Linha ${i + 1}: ${q} × ${p} = ${esperado.toFixed(2)}, mas o total da linha é ${t.toFixed(2)}.`);
    }
  });
  const ts = num(f.total_sem_iva);
  if (ts !== null && linhas.length && Math.abs(soma - ts) > 0.05) av.push(`A soma das linhas (${soma.toFixed(2)}) não bate com o Total s/IVA (${ts.toFixed(2)}).`);
  const ti = num(f.total_iva), tc = num(f.total_com_iva);
  if (ts !== null && ti !== null && tc !== null && Math.abs(ts + ti - tc) > 0.03) av.push(`Total s/IVA + IVA (${(ts + ti).toFixed(2)}) não bate com o Total c/IVA (${tc.toFixed(2)}).`);
  iva.forEach((x) => {
    const b = num(x.base), t = num(x.taxa), m = num(x.montante);
    if (b !== null && t !== null && m !== null && Math.abs((b * t) / 100 - m) > 0.03) av.push(`IVA a ${t}%: ${b.toFixed(2)} × ${t}% = ${((b * t) / 100).toFixed(2)}, mas o montante é ${m.toFixed(2)}.`);
  });
  return av;
}

// ---- imagens ----
function canvasJpeg(c: HTMLCanvasElement, q: number): Promise<Blob> {
  return new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error("Falha ao comprimir a imagem."))), "image/jpeg", q));
}

// Versão pequena (≈1500 px) enviada à IA; a original (≤2000 px) fica guardada.
export async function paraIA(blob: Blob): Promise<string> {
  const bmp = await createImageBitmap(blob);
  const e = Math.min(1, 1500 / Math.max(bmp.width, bmp.height));
  const c = document.createElement("canvas");
  c.width = Math.round(bmp.width * e);
  c.height = Math.round(bmp.height * e);
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.drawImage(bmp, 0, 0, c.width, c.height);
  bmp.close();
  const jpg = await canvasJpeg(c, 0.75);
  return await new Promise<string>((res) => {
    const r = new FileReader();
    r.onload = () => res(String(r.result).split(",")[1]);
    r.readAsDataURL(jpg);
  });
}

export async function urlsFaturas(caminhos: string[]): Promise<string[]> {
  if (!supabase || caminhos.length === 0) return [];
  const { data } = await supabase.storage.from(BUCKET_FATURAS).createSignedUrls(caminhos, 3600);
  const mapa = new Map((data ?? []).map((d) => [d.path, d.signedUrl]));
  return caminhos.map((c) => mapa.get(c) ?? "");
}

// ---- exportação para o PHC ----
export type FaturaExport = Fatura & { linhas: LinhaFatura[]; iva: IvaFatura[] };

const SEP = ";";
const csvCel = (v: any) => {
  const t = v === null || v === undefined ? "" : String(v);
  return /[;"\n\r]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
};
const dec = (v: any) => (num(v) === null ? "" : String(num(v)).replace(".", ","));

export const COLUNAS_CAB = ["Empresa", "Tipo documento", "N.º documento", "Data", "Vencimento", "Fornecedor", "NIF fornecedor", "Moeda", "Total s/IVA", "Total IVA", "Total c/IVA", "ATCUD", "Referência", "Observações", "Lote de exportação"];
export const COLUNAS_LIN = ["N.º documento", "NIF fornecedor", "Linha", "Artigo", "Descrição", "Quantidade", "Unidade", "Preço unitário", "Desconto %", "Total linha s/IVA", "Taxa IVA %", "Lote", "Validade"];
export const COLUNAS_IVA = ["N.º documento", "NIF fornecedor", "Taxa IVA %", "Base", "Montante IVA"];

const cabLinha = (f: FaturaExport, lote: string) => [
  f.empresa, f.tipo_documento, f.numero_documento, f.data_documento, f.data_vencimento, f.fornecedor_nome, f.fornecedor_nif, f.moeda,
  dec(f.total_sem_iva), dec(f.total_iva), dec(f.total_com_iva), f.atcud, f.referencia, f.observacoes, lote,
];
const linLinha = (f: FaturaExport, l: LinhaFatura, i: number) => [
  f.numero_documento, f.fornecedor_nif, i + 1, l.artigo_codigo, l.descricao, dec(l.quantidade), l.unidade, dec(l.preco_unitario),
  dec(l.desconto_pct), dec(l.total_linha), dec(l.taxa_iva), l.lote, l.validade,
];

// Um único CSV (uma linha por artigo, com os dados do cabeçalho repetidos): simples de mapear na importação do PHC.
export function csvPlano(faturas: FaturaExport[], lote: string): string {
  const cab = ["Empresa", "Tipo documento", "N.º documento", "Data", "Vencimento", "Fornecedor", "NIF fornecedor", "Moeda", "Total s/IVA", "Total IVA", "Total c/IVA", "ATCUD", "Referência", "Lote de exportação"];
  const linhas = [[...cab, ...COLUNAS_LIN.slice(2)].map(csvCel).join(SEP)];
  faturas.forEach((f) => {
    const c = cabLinha(f, lote);
    const base = [...c.slice(0, 13), c[14]];
    (f.linhas.length ? f.linhas : [null]).forEach((l, i) => {
      const lin = l ? linLinha(f, l, i).slice(2) : COLUNAS_LIN.slice(2).map(() => "");
      linhas.push([...base, ...lin].map(csvCel).join(SEP));
    });
  });
  return "﻿" + linhas.join("\r\n");
}

const SHEETJS = "https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js";
function carregarSheetJs(): Promise<any> {
  const w = window as any;
  if (w.XLSX) return Promise.resolve(w.XLSX);
  return new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = SHEETJS;
    s.onload = () => resolve(w.XLSX);
    s.onerror = () => reject(new Error("Não foi possível carregar o gerador de Excel. Verifica a ligação à Internet."));
    document.head.appendChild(s);
  });
}

// Excel com folhas Cabeçalhos, Linhas, IVA e Mapeamento (sugestão de campos do PHC).
export async function excelPhc(faturas: FaturaExport[], lote: string): Promise<Blob> {
  const X = await carregarSheetJs();
  const wb = X.utils.book_new();
  const num2 = (v: any) => (num(v) === null ? "" : num(v));
  const cab = [COLUNAS_CAB, ...faturas.map((f) => [f.empresa, f.tipo_documento, f.numero_documento, f.data_documento, f.data_vencimento, f.fornecedor_nome, f.fornecedor_nif, f.moeda, num2(f.total_sem_iva), num2(f.total_iva), num2(f.total_com_iva), f.atcud, f.referencia, f.observacoes, lote])];
  const lin: any[][] = [COLUNAS_LIN];
  const iva: any[][] = [COLUNAS_IVA];
  faturas.forEach((f) => {
    f.linhas.forEach((l, i) => lin.push([f.numero_documento, f.fornecedor_nif, i + 1, l.artigo_codigo, l.descricao, num2(l.quantidade), l.unidade, num2(l.preco_unitario), num2(l.desconto_pct), num2(l.total_linha), num2(l.taxa_iva), l.lote, l.validade]));
    f.iva.forEach((x) => iva.push([f.numero_documento, f.fornecedor_nif, num2(x.taxa), num2(x.base), num2(x.montante)]));
  });
  const mapa = [
    ["Folha", "Coluna", "Campo PHC sugerido (a confirmar com o consultor PHC)"],
    ["Cabeçalhos", "Fornecedor", "fo.nome"], ["Cabeçalhos", "NIF fornecedor", "fo.ncont"], ["Cabeçalhos", "Tipo documento", "fo.docnome"],
    ["Cabeçalhos", "N.º documento", "fo.adoc"], ["Cabeçalhos", "Data", "fo.data"], ["Cabeçalhos", "Vencimento", "fo.pdata"],
    ["Cabeçalhos", "Total c/IVA", "fo.total"], ["Cabeçalhos", "Moeda", "fo.moeda"],
    ["Linhas", "Artigo", "fn.ref"], ["Linhas", "Descrição", "fn.design"], ["Linhas", "Quantidade", "fn.qtt"],
    ["Linhas", "Preço unitário", "fn.epv"], ["Linhas", "Taxa IVA %", "fn.iva"], ["Linhas", "Lote", "fn.lote"], ["Linhas", "Validade", "fn.validade"],
  ];
  [["Cabeçalhos", cab], ["Linhas", lin], ["IVA", iva], ["Mapeamento", mapa]].forEach(([nome, dados]: any) =>
    X.utils.book_append_sheet(wb, X.utils.aoa_to_sheet(dados), nome)
  );
  const out = X.write(wb, { bookType: "xlsx", type: "array" });
  return new Blob([out], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
}

export function descarregarFicheiro(blob: Blob, nome: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = nome;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
