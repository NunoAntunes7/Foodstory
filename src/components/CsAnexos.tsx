"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { supabase } from "@/lib/supabaseClient";
import { BUCKET, listarAnexos, prepararFicheiro, type Anexo } from "@/lib/csAnexos";

function kb(n: number | null) {
  if (!n) return "";
  return n > 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.round(n / 1024)} KB`;
}

export default function CsAnexos({ pipelineId, meuId }: { pipelineId: number; meuId: number | null }) {
  const [anexos, setAnexos] = useState<Anexo[]>([]);
  const [erro, setErro] = useState("");
  const [estado, setEstado] = useState("");
  const [aArrastar, setAArrastar] = useState(false);
  const [ampliado, setAmpliado] = useState<Anexo | null>(null);
  const input = useRef<HTMLInputElement>(null);

  const carregar = useCallback(async () => setAnexos(await listarAnexos(pipelineId)), [pipelineId]);
  useEffect(() => {
    carregar();
  }, [carregar]);

  async function receber(ficheiros: FileList | File[]) {
    if (!supabase) return;
    const lista = Array.from(ficheiros);
    if (lista.length === 0) return;
    setErro("");
    const erros: string[] = [];
    let ordem = anexos.reduce((m, a) => Math.max(m, a.ordem), 0);

    for (let i = 0; i < lista.length; i++) {
      const f = lista[i];
      try {
        setEstado(`A processar ${i + 1}/${lista.length}: ${f.name}…`);
        const paginas = await prepararFicheiro(f);
        for (const p of paginas) {
          const caminho = `evento-${pipelineId}/${crypto.randomUUID()}.jpg`;
          const { error: eu } = await supabase.storage.from(BUCKET).upload(caminho, p.blob, { contentType: "image/jpeg" });
          if (eu) throw eu;
          ordem += 1;
          const { error: ei } = await supabase.from("cs_anexos").insert({
            pipeline_id: pipelineId, ordem, nome: p.nome, caminho,
            largura: p.largura, altura: p.altura, tamanho: p.blob.size, criado_por: meuId,
          });
          if (ei) throw ei;
        }
      } catch (e: any) {
        erros.push(e.message ?? `Erro com «${f.name}».`);
      }
    }
    setEstado("");
    if (erros.length) setErro(erros.join(" "));
    if (input.current) input.current.value = "";
    carregar();
  }

  async function mover(i: number, delta: number) {
    if (!supabase) return;
    const j = i + delta;
    if (j < 0 || j >= anexos.length) return;
    const a = anexos[i];
    const b = anexos[j];
    // troca as posições; se tiverem a mesma ordem, reatribui sequencialmente
    const novaA = j + 1;
    const novaB = i + 1;
    await supabase.from("cs_anexos").update({ ordem: novaA }).eq("id", a.id);
    await supabase.from("cs_anexos").update({ ordem: novaB }).eq("id", b.id);
    // normaliza as restantes para evitar empates
    await Promise.all(
      anexos.map((x, k) => (k === i || k === j ? null : supabase!.from("cs_anexos").update({ ordem: k + 1 }).eq("id", x.id)))
    );
    carregar();
  }

  async function remover(a: Anexo) {
    if (!supabase) return;
    if (!window.confirm(`Eliminar «${a.nome}»?`)) return;
    const { error } = await supabase
      .from("cs_anexos")
      .update({ removido_em: new Date().toISOString(), removido_por: meuId })
      .eq("id", a.id);
    if (error) return setErro(error.message);
    carregar();
  }

  return (
    <section className="rounded-xl border border-[#E4E4E0] bg-white p-5 mb-4">
      <div className="flex items-start justify-between gap-3 mb-1">
        <div>
          <h2 className="text-sm font-medium">Anexos</h2>
          <p className="text-xs text-[#6B6B6B]">
            Uma página por anexo · seating plan, venue, referências. Os PDFs são importados como páginas. Saem no fim do PDF da CS.
          </p>
        </div>
        <button type="button" onClick={() => input.current?.click()} className="h-9 rounded-lg border border-[#E4E4E0] bg-white px-3 text-xs hover:border-brand-400 shrink-0">
          + Adicionar anexos
        </button>
      </div>

      <input
        ref={input}
        type="file"
        multiple
        accept="application/pdf,image/png,image/jpeg,image/webp"
        className="hidden"
        onChange={(e) => e.target.files && receber(e.target.files)}
      />

      <div
        onClick={() => input.current?.click()}
        onDragOver={(e) => { e.preventDefault(); setAArrastar(true); }}
        onDragLeave={() => setAArrastar(false)}
        onDrop={(e) => { e.preventDefault(); setAArrastar(false); receber(e.dataTransfer.files); }}
        className={`mt-3 rounded-xl border-2 border-dashed px-4 py-8 text-center cursor-pointer transition-colors ${
          aArrastar ? "border-brand-400 bg-brand-50" : "border-[#E4E4E0] bg-[#FAFAF8]"
        }`}
      >
        <p className="text-sm font-medium">Arraste ficheiros para aqui ou clique para procurar</p>
        <p className="text-xs text-[#6B6B6B] mt-1">PDF, JPG, PNG ou WebP · até 20 MB por ficheiro</p>
        {estado && <p className="text-xs text-brand-600 mt-2">{estado}</p>}
      </div>

      {erro && <p className="text-xs text-red-600 mt-2">{erro}</p>}

      {anexos.length > 0 && (
        <ul className="mt-4 grid grid-cols-2 sm:grid-cols-4 gap-3">
          {anexos.map((a, i) => (
            <li key={a.id} className="rounded-lg border border-[#E4E4E0] overflow-hidden bg-white">
              <button type="button" onClick={() => setAmpliado(a)} className="block w-full bg-[#F6F6F4]">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={a.url} alt={a.nome} className="w-full h-32 object-contain" />
              </button>
              <div className="p-2">
                <p className="text-[11px] truncate" title={a.nome}>{i + 1}. {a.nome}</p>
                <p className="text-[10px] text-[#6B6B6B]">{kb(a.tamanho)}</p>
                <div className="flex items-center gap-2 mt-1 text-[11px]">
                  <button type="button" disabled={i === 0} onClick={() => mover(i, -1)} className="text-brand-500 disabled:opacity-30">Subir</button>
                  <button type="button" disabled={i === anexos.length - 1} onClick={() => mover(i, 1)} className="text-brand-500 disabled:opacity-30">Descer</button>
                  <button type="button" onClick={() => remover(a)} className="text-red-600 ml-auto">Eliminar</button>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}

      {ampliado && (
        <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4" onClick={() => setAmpliado(null)}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={ampliado.url} alt={ampliado.nome} className="max-h-full max-w-full object-contain bg-white" />
        </div>
      )}
    </section>
  );
}
