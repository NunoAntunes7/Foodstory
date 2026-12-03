"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabaseClient";
import { formatarQtd, lerTudo, norm, urlsAssinadas, type Armazem, type Artigo, type Categoria, type Empresa, type Subgrupo } from "@/lib/inventario";
import ArtigoForm from "@/components/ArtigoForm";

const sel = "h-9 rounded-lg border border-[#E4E4E0] bg-white px-2 text-sm";

export default function InventarioPage() {
  const router = useRouter();
  const [erro, setErro] = useState("");
  const [carregado, setCarregado] = useState(false);
  const [categorias, setCategorias] = useState<Categoria[]>([]);
  const [subgrupos, setSubgrupos] = useState<Subgrupo[]>([]);
  const [armazens, setArmazens] = useState<Armazem[]>([]);
  const [empresas, setEmpresas] = useState<Empresa[]>([]);
  const [artigos, setArtigos] = useState<Artigo[]>([]);
  const [stock, setStock] = useState<Record<number, Record<number, number>>>({}); // artigo -> armazém -> qtd
  const [minimos, setMinimos] = useState<Record<number, Record<number, number>>>({});
  const [soAbaixo, setSoAbaixo] = useState(false);
  const [urls, setUrls] = useState<Record<string, string>>({});
  const [catId, setCatId] = useState<number | null>(null);
  const [pesquisa, setPesquisa] = useState("");
  const [fSub, setFSub] = useState("Todos");
  const [fArm, setFArm] = useState("Todos");
  const [soComStock, setSoComStock] = useState(false);
  const [semFoto, setSemFoto] = useState(false);
  const [quebradas, setQuebradas] = useState<Set<string>>(new Set());
  const tentadas = useRef<Set<string>>(new Set());
  const [editar, setEditar] = useState<Artigo | null | undefined>(undefined); // undefined = fechado

  const carregar = useCallback(async () => {
    if (!supabase) return setErro("Supabase não está configurado.");
    const { data: sessao } = await supabase.auth.getSession();
    if (!sessao.session) return router.push("/login");
    try {
      const [c, s, a, e, art, st] = await Promise.all([
        lerTudo<Categoria>("inv_categorias", "*", "ordem"),
        lerTudo<Subgrupo>("inv_subgrupos", "*", "nome"),
        lerTudo<Armazem>("inv_armazens", "*", "id"),
        lerTudo<Empresa>("inv_empresas", "*", "id"),
        lerTudo<Artigo>("inv_artigos", "*", "id"),
        lerTudo<{ artigo_id: number; armazem_id: number; quantidade: number; stock_minimo: number }>("inv_stock", "artigo_id, armazem_id, quantidade, stock_minimo", "artigo_id"),
      ]);
      setCategorias(c.filter((x) => x.ativo));
      setSubgrupos(s);
      setArmazens(a);
      setEmpresas(e);
      setArtigos(art);
      const m: Record<number, Record<number, number>> = {};
      const mm: Record<number, Record<number, number>> = {};
      st.forEach((r) => {
        (m[r.artigo_id] ??= {})[r.armazem_id] = Number(r.quantidade);
        (mm[r.artigo_id] ??= {})[r.armazem_id] = Number(r.stock_minimo ?? 0);
      });
      setStock(m);
      setMinimos(mm);
      setCatId((atual) => atual ?? c.find((x) => x.ativo)?.id ?? null);
      setErro("");
    } catch (x: any) {
      setErro(x.message + " (as tabelas do inventário já foram criadas no Supabase?)");
    }
    setCarregado(true);
  }, [router]);

  useEffect(() => {
    carregar();
  }, [carregar]);

  const nomeArm = (a: Armazem) => `${empresas.find((e) => e.id === a.empresa_id)?.nome ?? ""} — ${a.nome}`;

  const total = (id: number) => {
    const m = stock[id] ?? {};
    if (fArm === "Todos") return Object.values(m).reduce((x, y) => x + y, 0);
    return m[Number(fArm)] ?? 0;
  };

  const minimo = (id: number) => {
    const m = minimos[id] ?? {};
    if (fArm === "Todos") return Object.values(m).reduce((x, y) => x + y, 0);
    return m[Number(fArm)] ?? 0;
  };

  const doCat = useMemo(() => artigos.filter((a) => a.categoria_id === catId), [artigos, catId]);
  const subsCat = useMemo(() => subgrupos.filter((s) => s.categoria_id === catId), [subgrupos, catId]);

  const lista = useMemo(() => {
    const q = norm(pesquisa);
    return doCat
      .filter((a) => {
        if (fSub !== "Todos" && String(a.subgrupo_id ?? 0) !== fSub) return false;
        if (q && !norm(`${a.nome} ${a.codigo} ${a.colecao ?? ""} ${a.material ?? ""} ${a.cor ?? ""}`).includes(q)) return false;
        if (soComStock && total(a.id) <= 0) return false;
        if (semFoto && a.thumb_path) return false;
        if (soAbaixo && !(minimo(a.id) > 0 && total(a.id) < minimo(a.id))) return false;
        return true;
      })
      .sort((x, y) => {
        const sx = subgrupos.find((s) => s.id === x.subgrupo_id)?.nome ?? "";
        const sy = subgrupos.find((s) => s.id === y.subgrupo_id)?.nome ?? "";
        return sx.localeCompare(sy) || x.nome.localeCompare(y.nome);
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [doCat, pesquisa, fSub, fArm, soComStock, semFoto, soAbaixo, stock, minimos, subgrupos]);

  // Miniaturas só dos artigos visíveis (máx. 150 de cada vez).
  const visiveis = lista.slice(0, 150);
  useEffect(() => {
    const falta = visiveis.map((a) => a.thumb_path).filter((p): p is string => !!p && !urls[p]);
    if (falta.length) urlsAssinadas(falta).then((m) => setUrls((u) => ({ ...u, ...m })));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lista]);

  const categoria = categorias.find((c) => c.id === catId);
  const fmt = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(2));

  if (!carregado) return <main className="max-w-6xl mx-auto px-4 py-8"><p className="text-sm text-[#6B6B6B]">A carregar…</p></main>;

  return (
    <main className="max-w-6xl mx-auto px-4 py-6">
      <div className="flex items-center justify-between flex-wrap gap-3 mb-3">
        <h1 className="text-2xl font-medium">Inventário</h1>
        {categoria && (
          <button onClick={() => setEditar(null)} className="rounded-lg bg-brand-500 text-white text-sm font-medium px-4 h-9 hover:bg-brand-600">
            + Novo artigo
          </button>
        )}
      </div>
      {erro && <p className="text-sm text-red-600 mb-3">{erro}</p>}

      <div className="flex flex-wrap gap-2 mb-4">
        {categorias.map((c) => {
          const n = artigos.filter((a) => a.categoria_id === c.id && a.ativo).length;
          return (
            <button
              key={c.id}
              onClick={() => { setCatId(c.id); setFSub("Todos"); }}
              className={`h-9 rounded-lg border px-3 text-sm ${c.id === catId ? "border-brand-400 bg-brand-50 text-brand-600" : "border-[#E4E4E0] bg-white text-[#6B6B6B]"}`}
            >
              {c.nome} <span className="text-xs opacity-70">({n})</span>
            </button>
          );
        })}
      </div>

      <div className="flex flex-wrap items-center gap-2 mb-3">
        <input value={pesquisa} onChange={(e) => setPesquisa(e.target.value)} placeholder="Pesquisar nome, código, cor…" className={`${sel} w-64`} />
        <select className={sel} value={fSub} onChange={(e) => setFSub(e.target.value)}>
          <option value="Todos">Subgrupo: todos</option>
          <option value="0">(sem subgrupo)</option>
          {subsCat.map((s) => <option key={s.id} value={s.id}>{s.nome}</option>)}
        </select>
        <select className={sel} value={fArm} onChange={(e) => setFArm(e.target.value)}>
          <option value="Todos">Armazém: todos (total)</option>
          {armazens.map((a) => <option key={a.id} value={a.id}>{nomeArm(a)}</option>)}
        </select>
        <label className="text-xs text-[#6B6B6B] flex items-center gap-1"><input type="checkbox" checked={soComStock} onChange={(e) => setSoComStock(e.target.checked)} />Só com stock</label>
        <label className="text-xs text-[#6B6B6B] flex items-center gap-1"><input type="checkbox" checked={semFoto} onChange={(e) => setSemFoto(e.target.checked)} />Só sem foto</label>
        <label className="text-xs text-[#6B6B6B] flex items-center gap-1"><input type="checkbox" checked={soAbaixo} onChange={(e) => setSoAbaixo(e.target.checked)} />Abaixo do mínimo</label>
        <span className="text-xs text-[#6B6B6B] ml-auto">{lista.length} artigos{lista.length > 150 ? " (a mostrar 150; afina a pesquisa)" : ""}</span>
      </div>

      <div className="rounded-xl border border-[#E4E4E0] bg-white overflow-auto">
        <table className="w-full text-sm">
          <thead className="bg-[#FAFAF8] text-xs text-[#6B6B6B] text-left">
            <tr>
              <th className="p-2 w-16">Foto</th><th className="p-2">Código</th><th className="p-2">Artigo</th>
              <th className="p-2">Subgrupo</th><th className="p-2">Detalhes</th><th className="p-2 text-right">Stock</th><th className="p-2 text-right">Mínimo</th>
            </tr>
          </thead>
          <tbody>
            {visiveis.map((a) => (
              <tr key={a.id} onClick={() => setEditar(a)} className={`border-t border-[#EFEFEC] cursor-pointer hover:bg-[#FAFAF8] ${a.ativo ? "" : "opacity-50"}`}>
                <td className="p-1">
                  <div className="w-12 h-12 rounded bg-[#EFEFEC] flex items-center justify-center overflow-hidden">
                    {a.thumb_path && urls[a.thumb_path] && !quebradas.has(a.thumb_path) ? (
                      <img
                        src={urls[a.thumb_path]} alt="" loading="lazy" className="w-full h-full object-cover"
                        onError={() => {
                          // a ligação pode ter expirado: pede outra uma vez; se voltar a falhar, mostra «!»
                          const p = a.thumb_path!;
                          setQuebradas((q) => new Set(q).add(p));
                          urlsAssinadas([p]).then((m) => {
                            if (m[p]) {
                              setUrls((u) => ({ ...u, ...m }));
                              if (!tentadas.current.has(p)) {
                                tentadas.current.add(p);
                                setQuebradas((q) => { const n = new Set(q); n.delete(p); return n; });
                              }
                            }
                          });
                        }}
                      />
                    ) : a.thumb_path ? <span className="text-[10px] text-red-500" title="Não foi possível carregar a imagem">!</span> : <span className="text-[10px] text-[#A3A3A3]">—</span>}
                  </div>
                </td>
                <td className="p-2 text-xs text-[#6B6B6B]">{a.codigo}</td>
                <td className="p-2 font-medium">{a.nome}</td>
                <td className="p-2 text-xs text-[#6B6B6B]">{subgrupos.find((s) => s.id === a.subgrupo_id)?.nome ?? ""}</td>
                <td className="p-2 text-xs text-[#6B6B6B]">{[a.unidade, a.colecao, a.material, a.cor].filter(Boolean).join(" · ")}</td>
                <td className={`p-2 text-right font-medium ${minimo(a.id) > 0 && total(a.id) < minimo(a.id) ? "text-red-600" : ""}`}>{formatarQtd(total(a.id), a)}</td>
                <td className="p-2 text-right text-[#6B6B6B]">{minimo(a.id) > 0 ? formatarQtd(minimo(a.id), a) : "—"}</td>
              </tr>
            ))}
            {lista.length === 0 && <tr><td colSpan={7} className="p-6 text-center text-[#6B6B6B]">Sem artigos.</td></tr>}
          </tbody>
        </table>
      </div>

      {editar !== undefined && categoria && (
        <ArtigoForm
          artigo={editar}
          categoria={categoria}
          subgrupos={subsCat.filter((s) => s.ativo || s.id === editar?.subgrupo_id)}
          armazens={armazens}
          empresas={empresas}
          stockInicial={editar ? stock[editar.id] ?? {} : {}}
          minInicial={editar ? minimos[editar.id] ?? {} : {}}
          onFechar={() => setEditar(undefined)}
          onGuardado={() => { setEditar(undefined); setUrls({}); carregar(); }}
        />
      )}
    </main>
  );
}
