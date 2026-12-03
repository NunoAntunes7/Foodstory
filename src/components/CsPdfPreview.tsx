"use client";

import { useEffect, useRef, useState } from "react";
import CsDocumento from "@/components/CsDocumento";
import { descarregar, gerarPdf, partilhar, type PdfGerado } from "@/lib/csPdf";
import type { CsCabecalho, CsConteudo } from "@/lib/cs";

type Doc = { numero: string; versao: number; estado: string; cabecalho: CsCabecalho; conteudo: CsConteudo };

// Pré-visualização do PDF da CS (para o telemóvel): ver as páginas, partilhar (WhatsApp, e-mail…) ou descarregar.
export default function CsPdfPreview({
  doc, anexos, onFechar, documento, titulo, nomeFicheiro,
}: {
  doc: Doc; anexos: { url: string; nome: string }[]; onFechar: () => void;
  documento?: React.ReactNode; titulo?: string; nomeFicheiro?: string; // para outros documentos além da CS
}) {
  const raiz = useRef<HTMLDivElement>(null);
  const [pdf, setPdf] = useState<PdfGerado | null>(null);
  const [erro, setErro] = useState("");
  const [podePartilhar, setPodePartilhar] = useState(false);
  const nome = nomeFicheiro ?? `CS_${doc.numero.replace(/[^\w-]+/g, "-")}_V${doc.versao}.pdf`;
  const tituloDoc = titulo ?? `CS ${doc.numero} · V${doc.versao}`;

  useEffect(() => {
    let cancelado = false;
    (async () => {
      try {
        const el = raiz.current;
        if (!el) return;
        const imgs = Array.from(el.querySelectorAll<HTMLImageElement>("img"));
        await Promise.race([
          Promise.all(imgs.map((i) => (i.complete ? Promise.resolve() : new Promise((r) => { i.onload = r; i.onerror = r; })))),
          new Promise((r) => setTimeout(r, 10000)),
        ]);
        const r = await gerarPdf(el, documento ? { subirTexto: 3 } : {});
        if (!cancelado) {
          setPdf(r);
          const f = new File([r.blob], nome, { type: "application/pdf" });
          const nav: any = navigator;
          setPodePartilhar(!!(nav.canShare && nav.canShare({ files: [f] })));
        }
      } catch (e: any) {
        if (!cancelado) setErro(e?.message ?? "Não foi possível gerar o PDF.");
      }
    })();
    return () => {
      cancelado = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="fixed inset-0 z-[80] bg-[#2b2b2b] flex flex-col">
      <div className="flex items-center gap-2 p-3 bg-white border-b border-[#E4E4E0] flex-wrap">
        <p className="text-sm font-medium flex-1 min-w-[8rem]">{tituloDoc}</p>
        {pdf && podePartilhar && (
          <button onClick={() => partilhar(pdf.blob, nome, tituloDoc)} className="h-9 rounded-lg bg-brand-500 text-white text-sm font-medium px-4">
            Partilhar
          </button>
        )}
        {pdf && (
          <button onClick={() => descarregar(pdf.blob, nome)} className={`h-9 rounded-lg px-4 text-sm font-medium ${podePartilhar ? "border border-[#E4E4E0] bg-white" : "bg-brand-500 text-white"}`}>
            Descarregar PDF
          </button>
        )}
        <button onClick={onFechar} className="h-9 rounded-lg border border-[#E4E4E0] bg-white px-4 text-sm">Fechar</button>
      </div>

      <div className="flex-1 overflow-auto p-3 space-y-3">
        {!pdf && !erro && <p className="text-sm text-white text-center py-10">A preparar o PDF…</p>}
        {erro && <p className="text-sm text-red-300 text-center py-10">{erro}</p>}
        {pdf?.paginas.map((p, i) => (
          // eslint-disable-next-line @next/next/no-img-element
          <img key={i} src={p} alt={`Página ${i + 1}`} className="w-full max-w-3xl mx-auto bg-white shadow" />
        ))}
        {pdf && !podePartilhar && (
          <p className="text-xs text-white/70 text-center pb-4">Descarrega o PDF e envia-o por WhatsApp ou e-mail a partir dos ficheiros do telemóvel.</p>
        )}
      </div>

      {/* Documento fora do ecrã, na largura de uma folha A4, de onde se gera o PDF. */}
      <div ref={raiz} style={{ position: "fixed", left: -10000, top: 0, width: 794, background: "#fff" }} aria-hidden>
        {documento ?? <CsDocumento {...doc} anexos={anexos} />}
      </div>
    </div>
  );
}
