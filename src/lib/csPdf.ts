// Gera o PDF da CS no browser (funciona também no telemóvel) a partir do documento renderizado.
const H2C = "https://cdnjs.cloudflare.com/ajax/libs/html2canvas/1.4.1/html2canvas.min.js";
const JSPDF = "https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js";

function carregarScript(src: string, global: string): Promise<any> {
  const w = window as any;
  if (w[global]) return Promise.resolve(w[global]);
  return new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = src;
    s.onload = () => resolve(w[global]);
    s.onerror = () => reject(new Error("Não foi possível carregar o gerador de PDF. Verifica a ligação à Internet."));
    document.head.appendChild(s);
  });
}

export function ehTelemovel(): boolean {
  if (typeof window === "undefined") return false;
  return window.matchMedia("(pointer: coarse)").matches || /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
}

export type PdfGerado = { blob: Blob; paginas: string[] };

const LARGURA = 794; // A4 a 96 dpi
const ALTURA = 1123;

// `raiz` = contentor que tem lá dentro a tabela .cs-doc (largura 794 px).
// O html2canvas desenha o texto das células ligeiramente mais abaixo do que o browser; com `subirTexto`
// sobe-se o texto uns pixéis (sem mudar a altura das linhas, para não desalinhar os cortes das páginas).
function subirTextoNasCelulas(docClone: Document, px: number) {
  const vista = docClone.defaultView;
  if (!vista) return;
  docClone.querySelectorAll<HTMLElement>(".cs-doc td, .cs-doc th").forEach((td) => {
    if (td.hasAttribute("data-sem-ajuste") || td.querySelector("table")) return;
    const cs = vista.getComputedStyle(td);
    const pt = parseFloat(cs.paddingTop) || 0;
    const pb = parseFloat(cs.paddingBottom) || 0;
    const linhaFixa = !!td.parentElement?.style.height;
    const deslocar = linhaFixa ? px : Math.min(px, pt);
    if (deslocar <= 0) return;
    td.style.paddingTop = `${pt - (linhaFixa ? 0 : deslocar)}px`;
    td.style.paddingBottom = `${pb + deslocar * (linhaFixa ? 2 : 1)}px`;
  });
}

export async function gerarPdf(raiz: HTMLElement, opcoes2: { subirTexto?: number } = {}): Promise<PdfGerado> {
  const [html2canvas, jspdfMod] = await Promise.all([carregarScript(H2C, "html2canvas"), carregarScript(JSPDF, "jspdf")]);
  const { jsPDF } = jspdfMod;

  const cab = raiz.querySelector<HTMLElement>(".cs-doc > thead td")!;
  const rod = raiz.querySelector<HTMLElement>(".cs-doc > tfoot td")!;
  const corpo = raiz.querySelector<HTMLElement>(".cs-doc > tbody > tr > td")!;
  const hCab = cab.getBoundingClientRect().height;
  const hRod = rod.getBoundingClientRect().height;
  const hCorpo = Math.ceil(corpo.getBoundingClientRect().height);
  const area = ALTURA - hCab - hRod;

  // Pontos onde se pode cortar (fim de blocos) e quebras forçadas (anexos).
  const topo = corpo.getBoundingClientRect().top;
  const fins = new Set<number>();
  corpo.querySelectorAll<HTMLElement>("h1, section, p, table.break-inside-avoid, tr").forEach((el) => {
    if (el.tagName === "TR" && el.parentElement?.closest(".break-inside-avoid")) return;
    fins.add(Math.round(el.getBoundingClientRect().bottom - topo));
  });
  const fins_ord = Array.from(fins).sort((a, b) => a - b);
  const forcadas = Array.from(corpo.querySelectorAll<HTMLElement>("[data-nova-pagina]"))
    .map((el) => Math.round(el.getBoundingClientRect().top - topo))
    .sort((a, b) => a - b);

  const cortes: [number, number][] = [];
  let y = 0;
  while (y < hCorpo - 1) {
    const limite = y + area;
    let fim: number;
    const forcada = forcadas.find((t) => t > y + 1 && t <= limite);
    if (forcada !== undefined) fim = forcada;
    else if (hCorpo <= limite) fim = hCorpo;
    else {
      const candidatos = fins_ord.filter((f) => f > y + 40 && f <= limite);
      fim = candidatos.length ? candidatos[candidatos.length - 1] : limite;
    }
    cortes.push([y, fim]);
    y = fim;
  }

  // Resolução: 2x, reduzida se o corpo for muito alto (limite de memória dos telemóveis).
  const escala = Math.min(2, Math.sqrt(12_000_000 / (LARGURA * Math.max(hCorpo, 1))));
  const opcoes = {
    scale: escala, useCORS: true, backgroundColor: "#ffffff", logging: false,
    onclone: opcoes2.subirTexto ? (d: Document) => subirTextoNasCelulas(d, opcoes2.subirTexto!) : undefined,
  };
  const [cCab, cRod, cCorpo] = await Promise.all([html2canvas(cab, opcoes), html2canvas(rod, opcoes), html2canvas(corpo, opcoes)]);

  const pdf = new jsPDF({ unit: "mm", format: "a4", compress: true });
  const paginas: string[] = [];
  cortes.forEach(([ini, fim], i) => {
    const c = document.createElement("canvas");
    c.width = Math.round(LARGURA * escala);
    c.height = Math.round(ALTURA * escala);
    const ctx = c.getContext("2d")!;
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.drawImage(cCab, 0, 0, cCab.width, cCab.height, 0, 0, LARGURA * escala, hCab * escala);
    const sy = ini * escala;
    const sh = Math.min((fim - ini) * escala, cCorpo.height - sy);
    if (sh > 0) ctx.drawImage(cCorpo, 0, sy, cCorpo.width, sh, 0, hCab * escala, LARGURA * escala, sh);
    ctx.drawImage(cRod, 0, 0, cRod.width, cRod.height, 0, (ALTURA - hRod) * escala, LARGURA * escala, hRod * escala);
    const jpg = c.toDataURL("image/jpeg", 0.85);
    paginas.push(jpg);
    if (i > 0) pdf.addPage();
    pdf.addImage(jpg, "JPEG", 0, 0, 210, 297);
  });

  return { blob: pdf.output("blob"), paginas };
}

export async function partilhar(blob: Blob, nome: string, titulo: string): Promise<boolean> {
  const ficheiro = new File([blob], nome, { type: "application/pdf" });
  const nav: any = navigator;
  if (nav.canShare && nav.canShare({ files: [ficheiro] })) {
    try {
      await nav.share({ files: [ficheiro], title: titulo });
    } catch {
      /* o utilizador cancelou */
    }
    return true;
  }
  return false;
}

export function descarregar(blob: Blob, nome: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = nome;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
