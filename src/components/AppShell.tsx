"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { supabase } from "@/lib/supabaseClient";
import { menuItems } from "@/lib/mockData";

// Páginas que nunca levam o menu lateral nem separadores.
const SEM_SHELL = ["/login", "/definir-password"];

// Áreas já construídas. As restantes aparecem no menu como "em breve".
const DISPONIVEIS = ["/calendario", "/pipeline", "/leads", "/contactos", "/cs", "/inventario", "/material", "/faturas", "/auditoria", "/key-figures", "/tarefas", "/back-office"];

type Separador = { id: number; src: string; path: string; titulo: string };

function tituloDe(path: string): string {
  if (path === "/" || path === "") return "Início";
  if (path === "/pipeline") return "Pipeline";
  if (path.startsWith("/calendario")) return "Calendário";
  if (path === "/pipeline/novo") return "Novo evento";
  const cs = path.match(/^\/pipeline\/(\d+)\/cs/);
  if (cs) return `CS #${cs[1]}`;
  const mat = path.match(/^\/pipeline\/(\d+)\/material/);
  if (mat) return `Material #${mat[1]}`;
  const editar = path.match(/^\/pipeline\/(\d+)\/editar/);
  if (editar) return `Evento #${editar[1]}`;
  if (path === "/contactos/nova") return "Nova empresa";
  const emp = path.match(/^\/contactos\/(\d+)/);
  if (emp) return `Empresa #${emp[1]}`;
  if (path.startsWith("/contactos")) return "Contactos";
  if (path === "/leads/nova") return "Nova lead";
  const lead = path.match(/^\/leads\/(\d+)/);
  if (lead) return `Lead #${lead[1]}`;
  if (path.startsWith("/leads")) return "Leads";
  if (path.startsWith("/key-figures")) return "Key Figures";
  if (path.startsWith("/tarefas")) return "Tarefas";
  if (path === "/cs") return "CS";
  if (path.startsWith("/inventario")) return "Inventário";
  if (path.startsWith("/material/semana")) return "Mapa semanal";
  if (path.startsWith("/material")) return "Lista de Material";
  const fat = path.match(/^\/faturas\/(\d+)/);
  if (fat) return `Fatura #${fat[1]}`;
  if (path.startsWith("/faturas")) return "Faturas";
  if (path.startsWith("/auditoria")) return "Registo de alterações";
  const item = menuItems.find((m) => path.startsWith(m.href));
  return item ? item.label : path;
}

function Icone({ nome }: { nome: string }) {
  const caminhos: Record<string, string[]> = {
    home: ["M3 11l9-8 9 8", "M5 10v10h14V10"],
    calendar: ["M4 6h16v14H4z", "M4 10h16", "M8 3v4", "M16 3v4"],
    pipeline: ["M3 4h18l-7 8v7l-4 2v-9z"],
    chart: ["M4 20V10", "M10 20V4", "M16 20v-7", "M22 20H2"],
    box: ["M3 7l9-4 9 4v10l-9 4-9-4z", "M3 7l9 4 9-4", "M12 11v10"],
    truck: ["M1 6h13v10H1z", "M14 10h4l3 3v3h-7", "M4 17a2 2 0 104 0a2 2 0 10-4 0", "M15 17a2 2 0 104 0a2 2 0 10-4 0"],
    invoice: ["M6 2h12v20l-3-2-3 2-3-2-3 2z", "M9 7h6", "M9 11h6"],
    doc: ["M6 2h9l5 5v15H6z", "M14 2v6h6", "M9 13h8", "M9 17h8"],
    check: ["M9 12l2 2 4-4", "M4 4h16v16H4z"],
    settings: ["M4 6h10", "M18 6h2", "M4 12h2", "M10 12h10", "M4 18h12", "M14 4v4", "M8 10v4", "M16 16v4"]
  };
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className="shrink-0"
    >
      {(caminhos[nome] ?? caminhos.home).map((d, i) => (
        <path key={i} d={d} />
      ))}
    </svg>
  );
}

export default function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [modo, setModo] = useState<"a-ver" | "shell" | "embed">("a-ver");
  const [separadores, setSeparadores] = useState<Separador[]>([]);
  const [ativo, setAtivo] = useState<number>(0);
  const [menuAberto, setMenuAberto] = useState(false);
  const [nome, setNome] = useState("");
  const contador = useRef(0);
  const iframes = useRef<Record<number, HTMLIFrameElement | null>>({});

  const semShell = SEM_SHELL.includes(pathname) || pathname.startsWith("/outlook");

  // Dentro de um iframe (separador) a página aparece sem menu; no topo, com shell.
  useEffect(() => {
    setModo(window.self !== window.top ? "embed" : "shell");
  }, []);

  // Separador (iframe): diz ao shell em que página está, para atualizar o título.
  useEffect(() => {
    if (modo !== "embed") return;
    window.parent.postMessage({ type: "fs-path", path: pathname }, window.location.origin);
  }, [modo, pathname]);

  const abrir = useCallback((path: string, forcarNovo: boolean) => {
    setSeparadores((atuais) => {
      if (!forcarNovo) {
        const existente = atuais.find((s) => s.path === path);
        if (existente) {
          setAtivo(existente.id);
          return atuais;
        }
      }
      contador.current += 1;
      const novo: Separador = { id: contador.current, src: path, path, titulo: tituloDe(path) };
      setAtivo(novo.id);
      return [...atuais, novo];
    });
    setMenuAberto(false);
  }, []);

  // Primeiro separador = a página onde o utilizador entrou. Começa sempre limpo.
  useEffect(() => {
    if (modo !== "shell" || semShell) return;
    setSeparadores((atuais) => {
      if (atuais.length > 0) return atuais;
      contador.current += 1;
      const primeiro: Separador = { id: contador.current, src: pathname, path: pathname, titulo: tituloDe(pathname) };
      setAtivo(primeiro.id);
      return [primeiro];
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [modo, semShell]);

  // Mensagens dos separadores (iframes).
  useEffect(() => {
    if (modo !== "shell") return;
    function aoReceber(e: MessageEvent) {
      if (e.origin !== window.location.origin || !e.data) return;
      if (e.data.type === "fs-open-tab" && typeof e.data.path === "string") {
        abrir(e.data.path, true);
      } else if (e.data.type === "fs-path" && typeof e.data.path === "string") {
        const caminho: string = e.data.path;
        const id = Object.keys(iframes.current)
          .map(Number)
          .find((k) => iframes.current[k]?.contentWindow === e.source);
        if (id === undefined) return;
        setSeparadores((atuais) =>
          atuais.map((s) => (s.id === id ? { ...s, path: caminho, titulo: tituloDe(caminho) } : s))
        );
      }
    }
    window.addEventListener("message", aoReceber);
    return () => window.removeEventListener("message", aoReceber);
  }, [modo, abrir]);

  // Sessão e nome do utilizador.
  useEffect(() => {
    if (modo !== "shell" || semShell || !supabase) return;
    const cliente = supabase;
    async function carregar() {
      const { data } = await cliente.auth.getSession();
      if (!data.session) {
        window.location.href = "/login";
        return;
      }
      const { data: utilizador } = await cliente
        .from("utilizadores")
        .select("nome")
        .eq("auth_user_id", data.session.user.id)
        .maybeSingle();
      if (utilizador) setNome(utilizador.nome);
    }
    carregar();
    const { data: sub } = cliente.auth.onAuthStateChange((evento) => {
      if (evento === "SIGNED_OUT") window.location.href = "/login";
    });
    return () => sub.subscription.unsubscribe();
  }, [modo, semShell]);

  function fechar(id: number) {
    setSeparadores((atuais) => {
      const indice = atuais.findIndex((s) => s.id === id);
      const restantes = atuais.filter((s) => s.id !== id);
      if (restantes.length === 0) {
        contador.current += 1;
        const inicio: Separador = { id: contador.current, src: "/", path: "/", titulo: "Início" };
        setAtivo(inicio.id);
        return [inicio];
      }
      if (id === ativo) {
        const vizinho = restantes[Math.min(indice, restantes.length - 1)];
        setAtivo(vizinho.id);
      }
      return restantes;
    });
  }

  async function sair() {
    if (supabase) await supabase.auth.signOut();
    window.location.href = "/login";
  }

  if (semShell || modo === "embed") return <>{children}</>;
  if (modo === "a-ver") return null;

  const caminhoAtivo = separadores.find((s) => s.id === ativo)?.path ?? "";
  const itens = [{ label: "Início", href: "/", icon: "home" }, ...menuItems];

  return (
    <div className="flex h-screen overflow-hidden">
      {menuAberto && (
        <div className="fixed inset-0 z-20 bg-black/30 md:hidden" onClick={() => setMenuAberto(false)} />
      )}

      <aside
        className={`${menuAberto ? "flex" : "hidden"} md:flex fixed md:static inset-y-0 left-0 z-30 w-56 shrink-0 flex-col bg-black text-white border-r border-white/10`}
      >
        <div className="h-14 px-5 flex items-center border-b border-white/10">
          <img src="/brand/logo.png" alt="FoodStory" className="h-7 w-auto" />
        </div>

        <nav className="flex-1 overflow-y-auto p-3 space-y-1">
          {itens.map((item) => {
            const disponivel = item.href === "/" || DISPONIVEIS.includes(item.href);
            const selecionado =
              item.href === "/" ? caminhoAtivo === "/" : caminhoAtivo.startsWith(item.href);
            if (!disponivel) {
              return (
                <div
                  key={item.href}
                  className="flex items-center gap-3 rounded-lg px-3 h-10 text-sm text-white/35 cursor-default"
                  title="Em breve"
                >
                  <Icone nome={item.icon} />
                  <span className="flex-1">{item.label}</span>
                  <span className="text-[10px] uppercase tracking-wide">em breve</span>
                </div>
              );
            }
            return (
              <button
                key={item.href}
                onClick={(e) => abrir(item.href, e.ctrlKey || e.metaKey || e.shiftKey)}
                title="Ctrl+clique abre num novo separador"
                className={`w-full flex items-center gap-3 rounded-lg px-3 h-10 text-sm text-left transition-colors ${
                  selecionado
                    ? "bg-white/15 text-white font-medium"
                    : "text-white/75 hover:bg-white/10 hover:text-white"
                }`}
              >
                <Icone nome={item.icon} />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="border-t border-white/10 p-3">
          <p className="text-xs text-white/60 px-3 truncate">{nome || "utilizador"}</p>
          <button onClick={sair} className="mt-1 w-full text-left text-xs text-white/60 hover:text-white hover:underline px-3 h-8">
            Sair
          </button>
        </div>
      </aside>

      <div className="flex-1 flex flex-col min-w-0">
        <div className="h-11 shrink-0 flex items-end gap-1 px-2 bg-[#ECECE8] border-b border-[#E4E4E0] overflow-x-auto">
          <button
            onClick={() => setMenuAberto(true)}
            className="md:hidden h-9 px-2 mb-0 text-[#4A4A4A]"
            aria-label="Abrir menu"
          >
            ☰
          </button>
          {separadores.map((s) => (
            <div
              key={s.id}
              className={`group flex items-center gap-1 h-9 pl-3 pr-1 rounded-t-lg text-sm shrink-0 max-w-[200px] cursor-pointer border border-b-0 ${
                s.id === ativo
                  ? "bg-[#F6F6F4] border-[#E4E4E0] text-[#1A1A1A] font-medium"
                  : "bg-transparent border-transparent text-[#6B6B6B] hover:bg-white/60"
              }`}
              onClick={() => setAtivo(s.id)}
              onAuxClick={(e) => {
                if (e.button === 1) fechar(s.id);
              }}
            >
              <span className="truncate">{s.titulo}</span>
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  abrir(s.path, true);
                }}
                className="h-6 w-6 rounded text-[#6B6B6B] hover:bg-[#E4E4E0] leading-none text-xs"
                title="Duplicar separador"
                aria-label={`Duplicar ${s.titulo}`}
              >
                ⧉
              </button>
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  fechar(s.id);
                }}
                className="h-6 w-6 rounded text-[#6B6B6B] hover:bg-[#E4E4E0] leading-none"
                aria-label={`Fechar ${s.titulo}`}
              >
                ×
              </button>
            </div>
          ))}
        </div>

        <div className="flex-1 relative bg-[#F6F6F4]">
          {separadores.map((s) => (
            <iframe
              key={s.id}
              ref={(el) => {
                iframes.current[s.id] = el;
              }}
              src={s.src}
              title={s.titulo}
              className={`absolute inset-0 w-full h-full border-0 ${s.id === ativo ? "block" : "hidden"}`}
            />
          ))}
        </div>
      </div>
    </div>
  );
}
