"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabaseClient";
import BackOfficeInventario from "@/components/BackOfficeInventario";
import BackOfficeUtilizadores from "@/components/BackOfficeUtilizadores";
import BackOfficeFunil from "@/components/BackOfficeFunil";

type Opcao = { id: number; nome: string; ativo: boolean };

// Cada campo de seleção do Pipeline. "tabela" = catálogo próprio; "campo" = tabela opcoes_selecao.
const LISTAS = [
  { chave: "segmento", titulo: "Segmento", tabela: "segmentos" },
  { chave: "cat_espaco", titulo: "Cat Espaço", tabela: "categorias_espaco" },
  { chave: "source", titulo: "Source", tabela: "sources" },
  { chave: "tipo_servico", titulo: "Tipo serviço", tabela: "opcoes_selecao", campo: "tipo_servico" },
  { chave: "espaco", titulo: "Espaço", tabela: "opcoes_selecao", campo: "espaco" },
  { chave: "operacao", titulo: "Operação", tabela: "opcoes_selecao", campo: "operacao" },
  { chave: "momento", titulo: "Momentos de serviço (CS)", tabela: "opcoes_selecao", campo: "momento_servico" },
] as const;

function norm(s: string) {
  return s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim().replace(/\s+/g, " ");
}

export default function BackOfficePage() {
  const router = useRouter();
  const [sel, setSel] = useState<string>("segmento");
  const lista = LISTAS.find((l) => l.chave === sel) ?? LISTAS[0];

  const [opcoes, setOpcoes] = useState<Opcao[]>([]);
  const [carregado, setCarregado] = useState(false);
  const [erro, setErro] = useState("");
  const [aviso, setAviso] = useState("");
  const [novo, setNovo] = useState("");
  const [pesquisa, setPesquisa] = useState("");
  const [mostrarInativas, setMostrarInativas] = useState(true);

  const carregar = useCallback(async () => {
    if (!supabase) {
      setErro("Supabase não está configurado.");
      setCarregado(true);
      return;
    }
    const { data: sessao } = await supabase.auth.getSession();
    if (!sessao.session) {
      router.push("/login");
      return;
    }
    setCarregado(false);
    const todas: Opcao[] = [];
    for (let pagina = 0; ; pagina++) {
      let q: any = supabase.from(lista.tabela).select("id, nome, ativo").order("nome");
      if ("campo" in lista) q = q.eq("campo", lista.campo);
      const { data, error } = await q.range(pagina * 1000, pagina * 1000 + 999);
      if (error) {
        setErro(error.message);
        setCarregado(true);
        return;
      }
      todas.push(...((data as Opcao[]) ?? []));
      if (!data || data.length < 1000) break;
    }
    setOpcoes(todas);
    setErro("");
    setCarregado(true);
  }, [lista, router]);

  useEffect(() => {
    setAviso("");
    setNovo("");
    setPesquisa("");
    carregar();
  }, [carregar]);

  async function adicionar(e: React.FormEvent) {
    e.preventDefault();
    if (!supabase) return;
    const nome = novo.trim().replace(/\s+/g, " ");
    if (!nome) return;
    if (opcoes.some((o) => norm(o.nome) === norm(nome))) {
      setErro(`«${nome}» já existe.`);
      return;
    }
    const payload: any = { nome };
    if ("campo" in lista) payload.campo = lista.campo;
    const { error } = await supabase.from(lista.tabela).insert(payload);
    if (error) {
      setErro(error.message);
      return;
    }
    setNovo("");
    setErro("");
    setAviso(`«${nome}» criada.`);
    carregar();
  }

  async function alternarAtivo(o: Opcao) {
    if (!supabase) return;
    const { error } = await supabase.from(lista.tabela).update({ ativo: !o.ativo }).eq("id", o.id);
    if (error) setErro(error.message);
    else {
      setErro("");
      setOpcoes((atuais) => atuais.map((x) => (x.id === o.id ? { ...x, ativo: !o.ativo } : x)));
    }
  }

  async function eliminar(o: Opcao) {
    if (!supabase) return;
    const texto =
      lista.tabela === "opcoes_selecao"
        ? `Eliminar «${o.nome}»? Os eventos que já a usam mantêm o valor.`
        : `Eliminar «${o.nome}»?`;
    if (!window.confirm(texto)) return;
    const { error } = await supabase.from(lista.tabela).delete().eq("id", o.id);
    if (error) {
      setErro(
        error.code === "23503"
          ? `«${o.nome}» está em uso por eventos e não pode ser eliminada. Desativa-a para deixar de aparecer nas listas.`
          : error.message
      );
      return;
    }
    setErro("");
    setAviso(`«${o.nome}» eliminada.`);
    setOpcoes((atuais) => atuais.filter((x) => x.id !== o.id));
  }

  const visiveis = useMemo(
    () =>
      opcoes.filter(
        (o) => (mostrarInativas || o.ativo) && (!pesquisa || norm(o.nome).includes(norm(pesquisa)))
      ),
    [opcoes, pesquisa, mostrarInativas]
  );

  return (
    <main className="max-w-4xl mx-auto px-4 py-6">
      <h1 className="text-2xl font-medium">Back Office</h1>
      <p className="text-sm text-[#6B6B6B] mb-4">
        Opções dos campos de seleção do Pipeline. As desativadas deixam de aparecer ao criar eventos, mas os eventos
        existentes não mudam.
      </p>

      <div className="flex flex-wrap gap-2 mb-4">
        {LISTAS.map((l) => (
          <button
            key={l.chave}
            onClick={() => setSel(l.chave)}
            className={`h-9 rounded-lg border px-3 text-sm ${
              sel !== "__inventario" && sel !== "__utilizadores" && sel !== "__funil" && l.chave === lista.chave ? "border-brand-400 bg-brand-50 text-brand-600" : "border-[#E4E4E0] bg-white text-[#6B6B6B]"
            }`}
          >
            {l.titulo}
          </button>
        ))}
        <button
          onClick={() => setSel("__inventario")}
          className={`h-9 rounded-lg border px-3 text-sm ${
            sel === "__inventario" ? "border-brand-400 bg-brand-50 text-brand-600" : "border-[#E4E4E0] bg-white text-[#6B6B6B]"
          }`}
        >
          Inventário
        </button>
        <button
          onClick={() => setSel("__funil")}
          className={`h-9 rounded-lg border px-3 text-sm ${
            sel === "__funil" ? "border-brand-400 bg-brand-50 text-brand-600" : "border-[#E4E4E0] bg-white text-[#6B6B6B]"
          }`}
        >
          Funil (probabilidades)
        </button>
        <button
          onClick={() => setSel("__utilizadores")}
          className={`h-9 rounded-lg border px-3 text-sm ${
            sel === "__utilizadores" ? "border-brand-400 bg-brand-50 text-brand-600" : "border-[#E4E4E0] bg-white text-[#6B6B6B]"
          }`}
        >
          Utilizadores
        </button>
      </div>

      {sel === "__funil" ? (
        <BackOfficeFunil />
      ) : sel === "__utilizadores" ? (
        <BackOfficeUtilizadores />
      ) : sel === "__inventario" ? (
        <BackOfficeInventario />
      ) : (
      <div className="rounded-xl border border-[#E4E4E0] bg-white p-4">
        <form onSubmit={adicionar} className="flex gap-2 mb-3">
          <input
            value={novo}
            onChange={(e) => setNovo(e.target.value)}
            placeholder={`Nova opção de ${lista.titulo}`}
            className="flex-1 h-10 rounded-lg border border-[#E4E4E0] px-3 text-sm"
          />
          <button type="submit" className="h-10 rounded-lg bg-brand-500 text-white text-sm font-medium px-4 hover:bg-brand-600">
            Criar
          </button>
        </form>

        <div className="flex flex-wrap items-center gap-3 mb-3">
          <input
            value={pesquisa}
            onChange={(e) => setPesquisa(e.target.value)}
            placeholder="Pesquisar"
            className="h-9 rounded-lg border border-[#E4E4E0] px-3 text-sm"
          />
          <label className="text-xs text-[#6B6B6B] flex items-center gap-1">
            <input type="checkbox" checked={mostrarInativas} onChange={(e) => setMostrarInativas(e.target.checked)} />
            Mostrar desativadas
          </label>
          <span className="text-xs text-[#6B6B6B] ml-auto">{visiveis.length} de {opcoes.length}</span>
        </div>

        {erro && <p className="text-sm text-red-600 mb-2">{erro}</p>}
        {aviso && !erro && <p className="text-sm text-green-700 mb-2">{aviso}</p>}

        {!carregado ? (
          <p className="text-sm text-[#6B6B6B]">A carregar…</p>
        ) : (
          <ul className="divide-y divide-[#EFEFEC] max-h-[60vh] overflow-auto">
            {visiveis.map((o) => (
              <li key={o.id} className="flex items-center gap-3 py-2 text-sm">
                <span className={`flex-1 ${o.ativo ? "" : "text-[#A3A3A3] line-through"}`}>{o.nome}</span>
                <button onClick={() => alternarAtivo(o)} className="text-xs text-[#6B6B6B] hover:underline">
                  {o.ativo ? "Desativar" : "Ativar"}
                </button>
                <button onClick={() => eliminar(o)} className="text-xs text-red-600 hover:underline">
                  Eliminar
                </button>
              </li>
            ))}
            {visiveis.length === 0 && <li className="py-4 text-sm text-[#6B6B6B]">Sem opções.</li>}
          </ul>
        )}
      </div>
      )}

      <p className="text-xs text-[#6B6B6B] mt-3">
        Empresa (Foodstory, Vandelli, Regium) e Estado são fixos. Os clientes e comerciais são geridos à parte.
      </p>
    </main>
  );
}
