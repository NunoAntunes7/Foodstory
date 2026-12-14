"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabaseClient";
import { abrirEmNovoSeparador } from "@/lib/tabs";

type Linha = { id: number; nome: string; nif: string | null; setor: string | null; localidade: string | null; etiquetas: string[]; telefone: string | null; email: string | null; pessoas: number };
const sel = "h-9 rounded-lg border border-[#E4E4E0] bg-white px-3 text-sm";
const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();

export default function ContactosPage() {
  const router = useRouter();
  const [linhas, setLinhas] = useState<Linha[]>([]);
  const [carregado, setCarregado] = useState(false);
  const [erro, setErro] = useState("");
  const [q, setQ] = useState("");
  const [fSetor, setFSetor] = useState("Todos");
  const [fLocal, setFLocal] = useState("Todas");
  const [fEtiq, setFEtiq] = useState("Todas");
  const [soComPessoas, setSoComPessoas] = useState(false);
  const [limite, setLimite] = useState(200);

  useEffect(() => {
    async function carregar() {
      if (!supabase) { setErro("Supabase não está configurado."); setCarregado(true); return; }
      const { data: s } = await supabase.auth.getSession();
      if (!s.session) { router.push("/login"); return; }
      const cs: any[] = [];
      for (let p = 0; ; p++) {
        const { data, error } = await supabase.from("clientes").select("id, nome, nif, setor, localidade, etiquetas, telefone, email").order("nome").range(p * 1000, p * 1000 + 999);
        if (error) { setErro(error.message + " (o ficheiro crm.sql já foi corrido?)"); setCarregado(true); return; }
        cs.push(...(data ?? []));
        if (!data || data.length < 1000) break;
      }
      const cont = new Map<number, number>();
      for (let p = 0; ; p++) {
        const { data, error } = await supabase.from("contactos").select("cliente_id").eq("ativo", true).range(p * 1000, p * 1000 + 999);
        if (error) break;
        (data ?? []).forEach((c: any) => cont.set(c.cliente_id, (cont.get(c.cliente_id) ?? 0) + 1));
        if (!data || data.length < 1000) break;
      }
      setLinhas(cs.map((c) => ({ ...c, etiquetas: c.etiquetas ?? [], pessoas: cont.get(c.id) ?? 0 })));
      setCarregado(true);
    }
    carregar();
  }, [router]);

  const setores = useMemo(() => ["Todos", ...Array.from(new Set(linhas.map((l) => l.setor).filter(Boolean) as string[])).sort()], [linhas]);
  const locais = useMemo(() => ["Todas", ...Array.from(new Set(linhas.map((l) => l.localidade).filter(Boolean) as string[])).sort()], [linhas]);
  const etiquetas = useMemo(() => ["Todas", ...Array.from(new Set(linhas.flatMap((l) => l.etiquetas))).sort()], [linhas]);
  const visiveis = useMemo(() => linhas.filter((l) => {
    if (fSetor !== "Todos" && l.setor !== fSetor) return false;
    if (fLocal !== "Todas" && l.localidade !== fLocal) return false;
    if (fEtiq !== "Todas" && !l.etiquetas.includes(fEtiq)) return false;
    if (soComPessoas && l.pessoas === 0) return false;
    if (q.trim() && !norm(`${l.nome} ${l.nif ?? ""}`).includes(norm(q))) return false;
    return true;
  }), [linhas, q, fSetor, fLocal, fEtiq, soComPessoas]);
  useEffect(() => setLimite(200), [q, fSetor, fLocal, fEtiq, soComPessoas]);

  function abrir(l: Linha, ev: React.MouseEvent) {
    const c = `/contactos/${l.id}`;
    if ((ev.ctrlKey || ev.metaKey || ev.shiftKey) && abrirEmNovoSeparador(c)) return;
    router.push(c);
  }
  return (
    <main className="max-w-[1400px] mx-auto px-4 py-8">
      <div className="mb-6 flex items-start justify-between flex-wrap gap-3">
        <div>
          <Link href="/" className="text-xs text-[#6B6B6B] hover:underline">← Início</Link>
          <h1 className="text-xl font-medium mt-1">Contactos</h1>
          <p className="text-sm text-[#6B6B6B]">Empresas e as pessoas de contacto de cada uma, com setor, localização e etiquetas.</p>
        </div>
        <Link href="/contactos/nova" className="h-9 rounded-lg bg-brand-500 text-white text-sm font-medium px-4 flex items-center hover:bg-brand-600">+ Nova empresa</Link>
      </div>
      <div className="flex flex-wrap items-center gap-2 mb-4">
        <input className={`${sel} w-60`} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Nome ou NIF" />
        <select className={sel} value={fSetor} onChange={(e) => setFSetor(e.target.value)}>{setores.map((s) => <option key={s} value={s}>{s === "Todos" ? "Setor: todos" : s}</option>)}</select>
        <select className={sel} value={fLocal} onChange={(e) => setFLocal(e.target.value)}>{locais.map((s) => <option key={s} value={s}>{s === "Todas" ? "Localidade: todas" : s}</option>)}</select>
        <select className={sel} value={fEtiq} onChange={(e) => setFEtiq(e.target.value)}>{etiquetas.map((s) => <option key={s} value={s}>{s === "Todas" ? "Etiqueta: todas" : s}</option>)}</select>
        <label className="text-xs text-[#6B6B6B] flex items-center gap-1"><input type="checkbox" checked={soComPessoas} onChange={(e) => setSoComPessoas(e.target.checked)} /> Só com pessoas</label>
        <span className="text-xs text-[#6B6B6B] ml-auto">{visiveis.length} de {linhas.length}</span>
      </div>
      {erro && <p className="text-sm text-red-600 mb-3">{erro}</p>}
      <div className="rounded-xl border border-[#E4E4E0] bg-white overflow-x-auto">
        <table className="w-full text-sm">
          <thead><tr className="text-left text-xs text-[#6B6B6B] border-b border-[#E4E4E0]">
            {["Empresa", "NIF", "Setor", "Localidade", "Pessoas", "Etiquetas", "Telefone", "Email"].map((h) => <th key={h} className="px-4 py-3 font-medium">{h}</th>)}
          </tr></thead>
          <tbody>
            {!carregado && <tr><td colSpan={8} className="px-4 py-8 text-center text-[#6B6B6B]">A carregar…</td></tr>}
            {carregado && visiveis.slice(0, limite).map((l) => (
              <tr key={l.id} onClick={(ev) => abrir(l, ev)} title="Ctrl+clique abre num novo separador" className="border-b border-[#EFEFEC] last:border-0 cursor-pointer hover:bg-[#FAFAF8]">
                <td className="px-4 py-3 font-medium">{l.nome}</td>
                <td className="px-4 py-3 text-[#6B6B6B]">{l.nif ?? "—"}</td>
                <td className="px-4 py-3 text-[#6B6B6B]">{l.setor ?? "—"}</td>
                <td className="px-4 py-3 text-[#6B6B6B]">{l.localidade ?? "—"}</td>
                <td className="px-4 py-3 text-[#6B6B6B]">{l.pessoas || "—"}</td>
                <td className="px-4 py-3">{l.etiquetas.map((t) => <span key={t} className="mr-1 rounded-full bg-[#EFEFEC] px-2 py-0.5 text-xs">{t}</span>)}</td>
                <td className="px-4 py-3 text-[#6B6B6B]">{l.telefone ?? "—"}</td>
                <td className="px-4 py-3 text-[#6B6B6B]">{l.email ?? "—"}</td>
              </tr>
            ))}
            {carregado && visiveis.length === 0 && <tr><td colSpan={8} className="px-4 py-8 text-center text-[#6B6B6B]">Sem resultados.</td></tr>}
          </tbody>
        </table>
      </div>
      {carregado && visiveis.length > limite && (
        <button onClick={() => setLimite((x) => x + 200)} className="mt-3 h-9 rounded-lg border border-[#E4E4E0] bg-white text-sm px-4">Mostrar mais ({visiveis.length - limite})</button>
      )}
    </main>
  );
}
