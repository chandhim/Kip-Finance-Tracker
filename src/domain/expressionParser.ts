/**
 * Safe recursive-descent arithmetic expression parser for the calculator-first
 * entry sheet (FR-1). Supports +, -, *, /, unicode × ÷ −, parentheses, and
 * decimals. Never uses eval() or new Function().
 */

export type ExpressionResult =
  | { ok: true; value: number }
  | { ok: false; error: string };

type Token =
  | { type: "number"; value: number }
  | { type: "op"; value: "+" | "-" | "*" | "/" }
  | { type: "lparen" }
  | { type: "rparen" };

function tokenize(raw: string): Token[] | { error: string } {
  const normalized = raw
    .replace(/×/g, "*")
    .replace(/÷/g, "/")
    .replace(/[−–]/g, "-")
    .replace(/,/g, "")
    .trim();

  if (!normalized) {
    return { error: "Empty expression" };
  }

  const tokens: Token[] = [];
  let i = 0;

  while (i < normalized.length) {
    const ch = normalized[i];
    if (ch === " " || ch === "\t") {
      i += 1;
      continue;
    }

    if ((ch >= "0" && ch <= "9") || ch === ".") {
      let numStr = "";
      let dotCount = 0;
      while (i < normalized.length) {
        const c = normalized[i];
        if (c >= "0" && c <= "9") {
          numStr += c;
          i += 1;
        } else if (c === ".") {
          dotCount += 1;
          if (dotCount > 1) {
            return { error: "Invalid decimal number" };
          }
          numStr += c;
          i += 1;
        } else {
          break;
        }
      }
      if (numStr === ".") {
        return { error: "Invalid number '.'" };
      }
      const parsed = Number(numStr);
      if (!Number.isFinite(parsed)) {
        return { error: "Number out of range" };
      }
      tokens.push({ type: "number", value: parsed });
      continue;
    }

    if (ch === "+" || ch === "-" || ch === "*" || ch === "/") {
      tokens.push({ type: "op", value: ch });
      i += 1;
      continue;
    }

    if (ch === "(") {
      tokens.push({ type: "lparen" });
      i += 1;
      continue;
    }

    if (ch === ")") {
      tokens.push({ type: "rparen" });
      i += 1;
      continue;
    }

    return { error: `Unexpected character '${ch}'` };
  }

  return tokens;
}

class Parser {
  private pos = 0;
  constructor(private readonly tokens: Token[]) {}

  private peek(): Token | undefined {
    return this.tokens[this.pos];
  }

  private consume(): Token {
    const tok = this.tokens[this.pos];
    this.pos += 1;
    return tok;
  }

  public parse(): ExpressionResult {
    try {
      const value = this.parseAddSub();
      if (this.pos < this.tokens.length) {
        return { ok: false, error: "Unexpected trailing tokens" };
      }
      if (!Number.isFinite(value)) {
        return { ok: false, error: "Result is not finite" };
      }
      return { ok: true, value: Math.round(value * 100) / 100 };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : "Invalid expression",
      };
    }
  }

  private parseAddSub(): number {
    let left = this.parseMulDiv();
    while (true) {
      const tok = this.peek();
      if (tok && tok.type === "op" && (tok.value === "+" || tok.value === "-")) {
        this.consume();
        const right = this.parseMulDiv();
        left = tok.value === "+" ? left + right : left - right;
      } else {
        break;
      }
    }
    return left;
  }

  private parseMulDiv(): number {
    let left = this.parseUnary();
    while (true) {
      const tok = this.peek();
      if (tok && tok.type === "op" && (tok.value === "*" || tok.value === "/")) {
        this.consume();
        const right = this.parseUnary();
        if (tok.value === "/") {
          if (right === 0) {
            throw new Error("Division by zero");
          }
          left = left / right;
        } else {
          left = left * right;
        }
      } else {
        break;
      }
    }
    return left;
  }

  private parseUnary(): number {
    const tok = this.peek();
    if (tok && tok.type === "op" && (tok.value === "+" || tok.value === "-")) {
      this.consume();
      const val = this.parseUnary();
      return tok.value === "-" ? -val : val;
    }
    return this.parsePrimary();
  }

  private parsePrimary(): number {
    const tok = this.peek();
    if (!tok) {
      throw new Error("Unexpected end of expression");
    }
    if (tok.type === "number") {
      this.consume();
      return tok.value;
    }
    if (tok.type === "lparen") {
      this.consume();
      const value = this.parseAddSub();
      const closing = this.peek();
      if (!closing || closing.type !== "rparen") {
        throw new Error("Missing closing parenthesis");
      }
      this.consume();
      return value;
    }
    throw new Error("Expected number or '('");
  }
}

export function evaluateExpression(input: string): ExpressionResult {
  const tokenized = tokenize(input);
  if (!Array.isArray(tokenized)) {
    return { ok: false, error: tokenized.error };
  }
  return new Parser(tokenized).parse();
}
