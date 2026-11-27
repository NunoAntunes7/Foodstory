// Pede ao shell da app (menu lateral + separadores) para abrir uma página
// num novo separador. Devolve false se a página não estiver dentro do shell,
// para quem chama poder navegar normalmente.
export function abrirEmNovoSeparador(path: string): boolean {
  if (typeof window === "undefined" || window.self === window.top) return false;
  window.parent.postMessage({ type: "fs-open-tab", path }, window.location.origin);
  return true;
}
