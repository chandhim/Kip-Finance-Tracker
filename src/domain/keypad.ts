/**
 * Input sanitiser for the calculator-first entry keypad (FR-1).
 * Guarantees the expression stays parseable: one decimal point per operand,
 * max 2 decimal places, no leading zeros, no doubled/leading operators.
 */

export const KEYPAD_OPERATORS = ["+", "−", "×", "÷"] as const;
export const MAX_EXPRESSION_LENGTH = 24;

function isOperator(ch: string | undefined): boolean {
  return ch !== undefined && (KEYPAD_OPERATORS as readonly string[]).includes(ch);
}

function currentOperand(expr: string): string {
  let i = expr.length - 1;
  while (i >= 0 && !isOperator(expr[i])) {
    i -= 1;
  }
  return expr.slice(i + 1);
}

export function appendKeypadInput(expr: string, key: string): string {
  if (isOperator(key)) {
    if (!expr) {
      return expr;
    }
    const last = expr[expr.length - 1];
    if (isOperator(last) || last === ".") {
      return expr.slice(0, -1) + key;
    }
    return expr.length >= MAX_EXPRESSION_LENGTH ? expr : expr + key;
  }

  if (expr.length >= MAX_EXPRESSION_LENGTH) {
    return expr;
  }

  const operand = currentOperand(expr);

  if (key === ".") {
    if (operand.includes(".")) {
      return expr;
    }
    return expr + (operand === "" ? "0." : ".");
  }

  if (key === "00") {
    if (operand === "") {
      return expr + "0";
    }
    if (operand === "0") {
      return expr;
    }
    return appendKeypadInput(appendKeypadInput(expr, "0"), "0");
  }

  if (/^\d$/.test(key)) {
    const dot = operand.indexOf(".");
    if (dot >= 0 && operand.length - dot - 1 >= 2) {
      return expr;
    }
    if (operand === "0") {
      return expr.slice(0, -1) + key;
    }
    return expr + key;
  }

  return expr;
}
