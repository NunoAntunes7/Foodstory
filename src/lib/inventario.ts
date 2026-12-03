import { supabase } from "@/lib/supabaseClient";

export const BUCKET_INV = "inventario";

export type Categoria = { id: number; nome: string; ordem: number; ativo: boolean };
export type Subgrupo = { id: number; categoria_id: number; nome: string; ativo: boolean };
export type Armazem = { id: number; empresa_id: number; nome: string; ativo: boolean };
export type Empresa = { id: number; nome: string; ativo: boolean };
export type Artigo = {
  id: number;
  codigo: string;
  categoria_id: number;
  subgrupo_id: number | null;
  nome: string;
  colecao: string | null;
  material: string | null;
  cor: string | null;
  notas: string | null;
  unidade: string | null;
  unidade_alt: string | null;
  qtd_por_alt: number | null;
  preco_unitario: number | null;
  foto_path: string | null;
  thumb_path: string | null;
  ativo: boolean;
};

export async function lerTudo<T>(tabela: string, colunas: string, ordem: string): Promise<T[]> {
  if (!supabase) return [];
  const todas: T[] = [];
  for (let p = 0; ; p++) {
    const { data, error } = await supabase.from(tabela).select(colunas).order(ordem).range(p * 1000, p * 1000 + 999);
    if (error) throw new Error(error.message);
    todas.push(...((data as unknown as T[]) ?? []));
    if (!data || data.length < 1000) break;
  }
  return todas;
}

function paraJpeg(canvas: HTMLCanvasElement, q: number): Promise<Blob> {
  return new Promise((res, rej) => canvas.toBlob((b) => (b ? res(b) : rej(new Error("Falha ao comprimir."))), "image/jpeg", q));
}

async function redimensionar(bmp: ImageBitmap, lado: number, q: number): Promise<Blob> {
  const e = Math.min(1, lado / Math.max(bmp.width, bmp.height));
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(bmp.width * e));
  c.height = Math.max(1, Math.round(bmp.height * e));
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.drawImage(bmp, 0, 0, c.width, c.height);
  return paraJpeg(c, q);
}

// Foto normal (máx. 1000 px) + miniatura (máx. 240 px): poucos KB cada.
export async function prepararFoto(file: File): Promise<{ normal: Blob; thumb: Blob }> {
  const bmp = await createImageBitmap(file, { imageOrientation: "from-image" });
  const normal = await redimensionar(bmp, 1000, 0.78);
  const thumb = await redimensionar(bmp, 240, 0.72);
  bmp.close();
  return { normal, thumb };
}

const esperar = (ms: number) => new Promise((r) => setTimeout(r, ms));

// Tenta de novo uma operação que falha por razões passageiras (rede, sessão a renovar).
async function comRepeticao<T>(passo: string, fn: () => Promise<T>, tentativas = 3): Promise<T> {
  let ultimo: any;
  for (let i = 0; i < tentativas; i++) {
    try {
      return await fn();
    } catch (e: any) {
      ultimo = e;
      await esperar(600 * (i + 1));
    }
  }
  throw new Error(`${passo}: ${ultimo?.message ?? "erro desconhecido"}`);
}

export async function enviarFoto(artigoId: number, codigo: string, file: File): Promise<{ foto_path: string; thumb_path: string }> {
  if (!supabase) throw new Error("Supabase não está configurado.");
  const cliente = supabase;
  const { normal, thumb } = await comRepeticao("ler a imagem", () => prepararFoto(file), 1);
  const foto_path = `foto/${codigo}.jpg`;
  const thumb_path = `thumb/${codigo}.jpg`;
  await comRepeticao("enviar a foto", async () => {
    const r = await cliente.storage.from(BUCKET_INV).upload(foto_path, normal, { contentType: "image/jpeg", upsert: true });
    if (r.error) throw new Error(r.error.message);
  });
  await comRepeticao("enviar a miniatura", async () => {
    const r = await cliente.storage.from(BUCKET_INV).upload(thumb_path, thumb, { contentType: "image/jpeg", upsert: true });
    if (r.error) throw new Error(r.error.message);
  });
  await comRepeticao("gravar no artigo", async () => {
    const r = await cliente.from("inv_artigos").update({ foto_path, thumb_path }).eq("id", artigoId);
    if (r.error) throw new Error(r.error.message);
  });
  return { foto_path, thumb_path };
}

export async function urlsAssinadas(caminhos: string[]): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  if (!supabase || caminhos.length === 0) return out;
  for (let i = 0; i < caminhos.length; i += 200) {
    const { data } = await supabase.storage.from(BUCKET_INV).createSignedUrls(caminhos.slice(i, i + 200), 3600);
    (data ?? []).forEach((d) => {
      if (d.path && d.signedUrl) out[d.path] = d.signedUrl;
    });
  }
  return out;
}

export function norm(s: string) {
  return s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim().replace(/\s+/g, " ");
}

// ---- Unidade alternativa (Bebidas e Comida): ex. 1 CX = 24 un ----
export const CATEGORIAS_COM_UNIDADE_ALT = ["Bebidas", "Comida"];
type ComAlt = { unidade_alt?: string | null; qtd_por_alt?: number | null };

export const temAlt = (a: ComAlt | null | undefined): a is { unidade_alt: string; qtd_por_alt: number } =>
  !!a && !!a.unidade_alt && Number(a.qtd_por_alt) > 0;

// Aceita "120" (unidade base) ou "5 CX" / "5cx" (unidade alternativa) e devolve a quantidade na unidade base.
export function lerQtd(texto: string, a: ComAlt | null | undefined): number {
  const t = String(texto ?? "").trim();
  const m = t.match(/^([\d.,]+)\s*([^\d\s.,]*)$/);
  if (!m) return Number(t.replace(",", ".")) || 0;
  const n = Number(m[1].replace(",", ".")) || 0;
  if (temAlt(a) && m[2] && norm(m[2]) === norm(a.unidade_alt)) return n * Number(a.qtd_por_alt);
  return n;
}

// 130 -> "130 (5 CX + 10)" quando o artigo tem unidade alternativa.
export function formatarQtd(n: number, a: ComAlt | null | undefined): string {
  const base = Number.isInteger(n) ? String(n) : n.toFixed(2);
  if (!temAlt(a)) return base;
  const f = Number(a.qtd_por_alt);
  if (n < f) return base;
  const caixas = Math.floor(n / f + 1e-9);
  const resto = Math.round((n - caixas * f) * 100) / 100;
  return `${base} (${caixas} ${a.unidade_alt}${resto ? ` + ${resto}` : ""})`;
}
