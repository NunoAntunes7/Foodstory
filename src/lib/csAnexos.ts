import { supabase } from "@/lib/supabaseClient";

export const BUCKET = "cs-anexos";
export const MAX_BYTES = 20 * 1024 * 1024; // limite por ficheiro carregado
export const MAX_LADO = 2000; // pixels no maior lado depois de comprimir
export const MAX_PAGINAS_PDF = 40;

export type Anexo = {
  id: number;
  nome: string;
  ordem: number;
  caminho: string;
  largura: number | null;
  altura: number | null;
  tamanho: number | null;
  url: string;
};

// Lista os anexos ativos do evento, com ligações temporárias (1 hora) para os mostrar.
export async function listarAnexos(pipelineId: number): Promise<Anexo[]> {
  if (!supabase) return [];
  const { data } = await supabase
    .from("cs_anexos")
    .select("id, nome, ordem, caminho, largura, altura, tamanho")
    .eq("pipeline_id", pipelineId)
    .is("removido_em", null)
    .order("ordem")
    .order("id");
  const linhas = (data as any[]) ?? [];
  if (linhas.length === 0) return [];
  const { data: urls } = await supabase.storage.from(BUCKET).createSignedUrls(
    linhas.map((l) => l.caminho),
    3600
  );
  const mapa = new Map((urls ?? []).map((u: any) => [u.path, u.signedUrl as string]));
  return linhas.map((l) => ({ ...l, url: mapa.get(l.caminho) ?? "" }));
}

export type ImagemPronta = { blob: Blob; largura: number; altura: number; nome: string };

function canvasParaJpeg(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Não foi possível comprimir a imagem."))), "image/jpeg", 0.82)
  );
}

async function imagemParaJpeg(file: File): Promise<ImagemPronta> {
  const bmp = await createImageBitmap(file, { imageOrientation: "from-image" });
  const escala = Math.min(1, MAX_LADO / Math.max(bmp.width, bmp.height));
  const largura = Math.round(bmp.width * escala);
  const altura = Math.round(bmp.height * escala);
  const canvas = document.createElement("canvas");
  canvas.width = largura;
  canvas.height = altura;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#fff"; // PNG/WebP transparentes ficam com fundo branco
  ctx.fillRect(0, 0, largura, altura);
  ctx.drawImage(bmp, 0, 0, largura, altura);
  bmp.close();
  return { blob: await canvasParaJpeg(canvas), largura, altura, nome: file.name };
}

// pdf.js é carregado do CDN só quando é preciso.
const PDFJS = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174";
function carregarPdfJs(): Promise<any> {
  const w = window as any;
  if (w.pdfjsLib) return Promise.resolve(w.pdfjsLib);
  return new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = `${PDFJS}/pdf.min.js`;
    s.onload = () => {
      w.pdfjsLib.GlobalWorkerOptions.workerSrc = `${PDFJS}/pdf.worker.min.js`;
      resolve(w.pdfjsLib);
    };
    s.onerror = () => reject(new Error("Não foi possível carregar o leitor de PDF. Verifica a ligação à Internet."));
    document.head.appendChild(s);
  });
}

async function pdfParaJpegs(file: File): Promise<ImagemPronta[]> {
  const pdfjs = await carregarPdfJs();
  const pdf = await pdfjs.getDocument({ data: await file.arrayBuffer() }).promise;
  if (pdf.numPages > MAX_PAGINAS_PDF) {
    throw new Error(`O PDF «${file.name}» tem ${pdf.numPages} páginas (máximo ${MAX_PAGINAS_PDF}).`);
  }
  const base = file.name.replace(/\.pdf$/i, "");
  const paginas: ImagemPronta[] = [];
  for (let n = 1; n <= pdf.numPages; n++) {
    const pagina = await pdf.getPage(n);
    const v1 = pagina.getViewport({ scale: 1 });
    const escala = Math.min(3, MAX_LADO / Math.max(v1.width, v1.height));
    const vp = pagina.getViewport({ scale: escala });
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(vp.width);
    canvas.height = Math.round(vp.height);
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    await pagina.render({ canvasContext: ctx, viewport: vp }).promise;
    paginas.push({
      blob: await canvasParaJpeg(canvas),
      largura: canvas.width,
      altura: canvas.height,
      nome: pdf.numPages > 1 ? `${base} — pág. ${n}` : base,
    });
  }
  return paginas;
}

// Converte um ficheiro (imagem ou PDF) numa lista de JPEGs prontos a enviar.
export async function prepararFicheiro(file: File): Promise<ImagemPronta[]> {
  if (file.size > MAX_BYTES) throw new Error(`«${file.name}» tem mais de 20 MB.`);
  if (file.type === "application/pdf" || /\.pdf$/i.test(file.name)) return pdfParaJpegs(file);
  if (["image/jpeg", "image/png", "image/webp"].includes(file.type)) return [await imagemParaJpeg(file)];
  throw new Error(`«${file.name}»: só são aceites PDF, JPG, PNG ou WebP.`);
}
