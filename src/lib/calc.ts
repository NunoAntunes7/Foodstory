// Avalia expressões aritméticas simples escritas nos campos de valor, como no Excel:
// "1967+980+240", "6*100", "pax*126", "(20*10)", "-(1000*18.01%)". Aceita vírgula decimal,
// um "=" inicial opcional e a variável "pax" (N Pax do evento). Não usa eval.
export function avaliar(texto: string, variaveis: Record<string, number> = {}): number | null {
  const s = texto.trim().replace(/^[=+]+/, "").replace(/,/g, ".").replace(/\s+/g, "");
  if (s === "") return null;
  let i = 0;

  const peek = () => s[i];

  function expressao(): number {
    let v = termo();
    while (peek() === "+" || peek() === "-") {
      const op = s[i++];
      const r = termo();
      v = op === "+" ? v + r : v - r;
    }
    return v;
  }

  function termo(): number {
    let v = unario();
    while (peek() === "*" || peek() === "/") {
      const op = s[i++];
      const r = unario();
      v = op === "*" ? v * r : v / r;
    }
    return v;
  }

  function unario(): number {
    if (peek() === "-") {
      i++;
      return -unario();
    }
    if (peek() === "+") {
      i++;
      return unario();
    }
    return posfixo();
  }

  function posfixo(): number {
    let v = primario();
    while (peek() === "%") {
      i++;
      v = v / 100;
    }
    return v;
  }

  function primario(): number {
    if (peek() === "(") {
      i++;
      const v = expressao();
      if (peek() !== ")") throw new Error("parêntesis");
      i++;
      return v;
    }
    const num = /^(\d+(\.\d*)?|\.\d+)/.exec(s.slice(i));
    if (num) {
      i += num[0].length;
      return parseFloat(num[0]);
    }
    const id = /^[a-zA-Z_]+/.exec(s.slice(i));
    if (id) {
      const chave = id[0].toLowerCase();
      if (chave in variaveis) {
        i += id[0].length;
        return variaveis[chave];
      }
    }
    throw new Error("expressão inválida");
  }

  try {
    const v = expressao();
    if (i !== s.length || !Number.isFinite(v)) return null;
    return v;
  } catch {
    return null;
  }
}

export function formatarNumero(v: number): string {
  return String(Math.round(v * 100) / 100);
}
