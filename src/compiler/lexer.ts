import { Diagnostic, SourceSpan, Token, TokenKind } from "./types.ts";

const KEYWORDS: Record<string, TokenKind> = {
  fn: TokenKind.KwFn,
  let: TokenKind.KwLet,
  const: TokenKind.KwConst,
  tensor: TokenKind.KwTensor,
  model: TokenKind.KwModel,
  layer: TokenKind.KwLayer,
  actor: TokenKind.KwActor,
  on: TokenKind.KwOn,
  spawn: TokenKind.KwSpawn,
  send: TokenKind.KwSend,
  struct: TokenKind.KwStruct,
  import: TokenKind.KwImport,
  target: TokenKind.KwTarget,
  if: TokenKind.KwIf,
  else: TokenKind.KwElse,
  for: TokenKind.KwFor,
  in: TokenKind.KwIn,
  while: TokenKind.KwWhile,
  return: TokenKind.KwReturn,
  try: TokenKind.KwTry,
  catch: TokenKind.KwCatch,
  async: TokenKind.KwAsync,
  await: TokenKind.KwAwait,
  true: TokenKind.KwTrue,
  false: TokenKind.KwFalse,
  print: TokenKind.KwPrint,
  export: TokenKind.KwExport,
};

export interface LexerResult {
  tokens: Token[];
  diagnostics: Diagnostic[];
}

export function lexAttoSource(source: string): LexerResult {
  const tokens: Token[] = [];
  const diagnostics: Diagnostic[] = [];

  let index = 0;
  let line = 1;
  let column = 1;
  let diagCounter = 0;

  const isAtEnd = () => index >= source.length;
  const peek = (offset = 0) =>
    index + offset < source.length ? source[index + offset] : "\0";

  const advance = () => {
    const ch = source[index++];
    if (ch === "\n") {
      line++;
      column = 1;
    } else {
      column++;
    }
    return ch;
  };

  const makeSpan = (
    startLine: number,
    startCol: number,
    startOffset: number
  ): SourceSpan => ({
    line: startLine,
    column: startCol,
    endLine: line,
    endColumn: column,
    offset: startOffset,
    length: Math.max(1, index - startOffset),
  });

  const addToken = (
    kind: TokenKind,
    lexeme: string,
    startLine: number,
    startCol: number,
    startOffset: number,
    literal?: number | string | boolean
  ) => {
    tokens.push({
      kind,
      lexeme,
      literal,
      span: makeSpan(startLine, startCol, startOffset),
    });
  };

  while (!isAtEnd()) {
    const startOffset = index;
    const startLine = line;
    const startCol = column;
    const ch = advance();

    // Whitespace
    if (ch === " " || ch === "\t" || ch === "\r" || ch === "\n") {
      continue;
    }

    // Comments
    if (ch === "/" && peek() === "/") {
      while (!isAtEnd() && peek() !== "\n") {
        advance();
      }
      continue;
    }
    if (ch === "/" && peek() === "*") {
      advance(); // consume *
      let closed = false;
      while (!isAtEnd()) {
        if (peek() === "*" && peek(1) === "/") {
          advance();
          advance();
          closed = true;
          break;
        }
        advance();
      }
      if (!closed) {
        diagnostics.push({
          id: `lex-${++diagCounter}`,
          severity: "error",
          stage: "Lexer",
          message: "Unterminated block comment '/* ... */'.",
          span: makeSpan(startLine, startCol, startOffset),
          hint: "Add '*/' to close the block comment.",
        });
      }
      continue;
    }

    // Strings
    if (ch === '"' || ch === "'") {
      const quote = ch;
      let value = "";
      let closed = false;
      while (!isAtEnd()) {
        const next = advance();
        if (next === quote) {
          closed = true;
          break;
        }
        if (next === "\\") {
          if (isAtEnd()) break;
          const esc = advance();
          if (esc === "n") value += "\n";
          else if (esc === "t") value += "\t";
          else if (esc === "\\") value += "\\";
          else if (esc === quote) value += quote;
          else value += esc;
        } else if (next === "\n") {
          break;
        } else {
          value += next;
        }
      }
      if (!closed) {
        diagnostics.push({
          id: `lex-${++diagCounter}`,
          severity: "error",
          stage: "Lexer",
          message: "Unterminated string literal.",
          span: makeSpan(startLine, startCol, startOffset),
          hint: `Close the string with ${quote}.`,
        });
      } else {
        addToken(
          TokenKind.String,
          source.slice(startOffset, index),
          startLine,
          startCol,
          startOffset,
          value
        );
      }
      continue;
    }

    // Numbers (integers, floats, scientific notation)
    if (ch >= "0" && ch <= "9") {
      while (!isAtEnd() && ((peek() >= "0" && peek() <= "9") || peek() === "_")) {
        advance();
      }
      let isFloat = false;
      if (peek() === "." && peek(1) >= "0" && peek(1) <= "9") {
        isFloat = true;
        advance(); // consume .
        while (!isAtEnd() && ((peek() >= "0" && peek() <= "9") || peek() === "_")) {
          advance();
        }
      }
      if (peek() === "e" || peek() === "E") {
        isFloat = true;
        advance();
        if (peek() === "+" || peek() === "-") advance();
        while (!isAtEnd() && peek() >= "0" && peek() <= "9") {
          advance();
        }
      }
      const raw = source.slice(startOffset, index);
      const numericVal = Number(raw.replaceAll("_", ""));
      addToken(
        TokenKind.Number,
        raw,
        startLine,
        startCol,
        startOffset,
        numericVal
      );
      void isFloat;
      continue;
    }

    // Identifiers and Keywords
    if ((ch >= "a" && ch <= "z") || (ch >= "A" && ch <= "Z") || ch === "_") {
      while (
        !isAtEnd() &&
        ((peek() >= "a" && peek() <= "z") ||
          (peek() >= "A" && peek() <= "Z") ||
          (peek() >= "0" && peek() <= "9") ||
          peek() === "_")
      ) {
        advance();
      }
      const word = source.slice(startOffset, index);
      const kw = KEYWORDS[word];
      if (kw === TokenKind.KwTrue) {
        addToken(kw, word, startLine, startCol, startOffset, true);
      } else if (kw === TokenKind.KwFalse) {
        addToken(kw, word, startLine, startCol, startOffset, false);
      } else if (kw) {
        addToken(kw, word, startLine, startCol, startOffset);
      } else {
        addToken(TokenKind.Identifier, word, startLine, startCol, startOffset);
      }
      continue;
    }

    // Two-char operators
    const two = ch + peek();
    if (two === "==") {
      advance();
      addToken(TokenKind.Eq, "==", startLine, startCol, startOffset);
      continue;
    }
    if (two === "!=") {
      advance();
      addToken(TokenKind.Neq, "!=", startLine, startCol, startOffset);
      continue;
    }
    if (two === "<=") {
      advance();
      addToken(TokenKind.Lte, "<=", startLine, startCol, startOffset);
      continue;
    }
    if (two === ">=") {
      advance();
      addToken(TokenKind.Gte, ">=", startLine, startCol, startOffset);
      continue;
    }
    if (two === "&&") {
      advance();
      addToken(TokenKind.And, "&&", startLine, startCol, startOffset);
      continue;
    }
    if (two === "||") {
      advance();
      addToken(TokenKind.Or, "||", startLine, startCol, startOffset);
      continue;
    }
    if (two === "->") {
      advance();
      addToken(TokenKind.Arrow, "->", startLine, startCol, startOffset);
      continue;
    }
    if (two === "=>") {
      advance();
      addToken(TokenKind.FatArrow, "=>", startLine, startCol, startOffset);
      continue;
    }
    if (two === "::") {
      advance();
      addToken(TokenKind.ColonColon, "::", startLine, startCol, startOffset);
      continue;
    }
    if (two === "..") {
      advance();
      addToken(TokenKind.DotDot, "..", startLine, startCol, startOffset);
      continue;
    }

    // Single-char tokens
    const singleMap: Record<string, TokenKind> = {
      "+": TokenKind.Plus,
      "-": TokenKind.Minus,
      "*": TokenKind.Star,
      "/": TokenKind.Slash,
      "%": TokenKind.Percent,
      "@": TokenKind.At,
      "=": TokenKind.Assign,
      "<": TokenKind.Lt,
      ">": TokenKind.Gt,
      "!": TokenKind.Bang,
      ".": TokenKind.Dot,
      ",": TokenKind.Comma,
      ":": TokenKind.Colon,
      ";": TokenKind.Semicolon,
      "(": TokenKind.LParen,
      ")": TokenKind.RParen,
      "{": TokenKind.LBrace,
      "}": TokenKind.RBrace,
      "[": TokenKind.LBracket,
      "]": TokenKind.RBracket,
    };

    const singleKind = singleMap[ch];
    if (singleKind) {
      addToken(singleKind, ch, startLine, startCol, startOffset);
      continue;
    }

    diagnostics.push({
      id: `lex-${++diagCounter}`,
      severity: "error",
      stage: "Lexer",
      message: `Unexpected character '${ch}'.`,
      span: makeSpan(startLine, startCol, startOffset),
      hint: "Remove or replace the invalid symbol.",
    });
  }

  tokens.push({
    kind: TokenKind.EOF,
    lexeme: "",
    span: {
      line,
      column,
      endLine: line,
      endColumn: column,
      offset: index,
      length: 0,
    },
  });

  return { tokens, diagnostics };
}
