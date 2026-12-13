import {
  ActorDecl,
  ActorHandler,
  BlockStmt,
  Diagnostic,
  Expr,
  FnDecl,
  LayerDef,
  ModelDecl,
  Param,
  Program,
  SourceSpan,
  Stmt,
  StructDecl,
  Token,
  TokenKind,
  TypeAnnotation,
} from "./types.ts";

export interface ParserResult {
  ast: Program;
  diagnostics: Diagnostic[];
  nodeCount: number;
}

export function parseAttoTokens(tokens: Token[]): ParserResult {
  const diagnostics: Diagnostic[] = [];
  let current = 0;
  let diagCounter = 0;
  let nodeCount = 1; // Program

  const peek = () => tokens[current] ?? tokens[tokens.length - 1];
  const previous = () => tokens[Math.max(0, current - 1)];
  const isAtEnd = () => peek().kind === TokenKind.EOF;

  const advance = () => {
    if (!isAtEnd()) current++;
    return previous();
  };

  const check = (kind: TokenKind) => !isAtEnd() && peek().kind === kind;

  const match = (...kinds: TokenKind[]) => {
    for (const k of kinds) {
      if (check(k)) {
        advance();
        return true;
      }
    }
    return false;
  };

  const error = (token: Token, message: string, hint?: string) => {
    diagnostics.push({
      id: `parse-${++diagCounter}`,
      severity: "error",
      stage: "Parser",
      message,
      span: token.span,
      hint,
    });
  };

  const consume = (kind: TokenKind, message: string, hint?: string): Token | null => {
    if (check(kind)) return advance();
    error(peek(), message, hint);
    return null;
  };

  const synchronize = () => {
    advance();
    while (!isAtEnd()) {
      if (previous().kind === TokenKind.Semicolon) return;
      switch (peek().kind) {
        case TokenKind.KwFn:
        case TokenKind.KwLet:
        case TokenKind.KwConst:
        case TokenKind.KwModel:
        case TokenKind.KwActor:
        case TokenKind.KwStruct:
        case TokenKind.KwImport:
        case TokenKind.KwTarget:
        case TokenKind.KwFor:
        case TokenKind.KwIf:
        case TokenKind.KwWhile:
        case TokenKind.KwReturn:
          return;
      }
      advance();
    }
  };

  const spanFrom = (start: SourceSpan, end: SourceSpan): SourceSpan => ({
    line: start.line,
    column: start.column,
    endLine: end.endLine,
    endColumn: end.endColumn,
    offset: start.offset,
    length: Math.max(1, end.offset + end.length - start.offset),
  });

  const parseTypeAnnotation = (): TypeAnnotation | undefined => {
    const start = peek().span;
    if (!check(TokenKind.Identifier) && !check(TokenKind.KwTensor)) {
      error(peek(), "Expected type name after ':'.");
      return undefined;
    }
    const nameTok = advance();
    nodeCount++;
    const ann: TypeAnnotation = {
      name: nameTok.lexeme,
      span: nameTok.span,
    };

    if (match(TokenKind.Lt)) {
      // e.g. Tensor<f32, [2, 3]> or Array<f32>
      if (check(TokenKind.Identifier)) {
        ann.dtype = advance().lexeme;
      }
      if (match(TokenKind.Comma)) {
        if (match(TokenKind.LBracket)) {
          const dims: (number | string)[] = [];
          while (!check(TokenKind.RBracket) && !isAtEnd()) {
            if (check(TokenKind.Number)) {
              dims.push(Number(advance().literal));
            } else if (check(TokenKind.Identifier)) {
              dims.push(advance().lexeme);
            } else {
              error(peek(), "Expected numeric or symbolic dimension in tensor shape.");
              advance();
            }
            if (!match(TokenKind.Comma)) break;
          }
          consume(TokenKind.RBracket, "Expected ']' after tensor shape.");
          ann.shape = dims;
        }
      }
      const closeTok = consume(TokenKind.Gt, "Expected '>' to close generic type arguments.");
      if (closeTok) {
        ann.span = spanFrom(start, closeTok.span);
      }
    }
    return ann;
  };

  const parseParamList = (): Param[] => {
    const params: Param[] = [];
    if (!check(TokenKind.RParen)) {
      do {
        const nameTok = consume(TokenKind.Identifier, "Expected parameter name.");
        if (!nameTok) break;
        let typeAnn: TypeAnnotation | undefined;
        if (match(TokenKind.Colon)) {
          typeAnn = parseTypeAnnotation();
        }
        nodeCount++;
        params.push({
          name: nameTok.lexeme,
          typeAnnotation: typeAnn,
          span: typeAnn ? spanFrom(nameTok.span, typeAnn.span) : nameTok.span,
        });
      } while (match(TokenKind.Comma));
    }
    return params;
  };

  const parseBlock = (): BlockStmt => {
    const open = consume(TokenKind.LBrace, "Expected '{' to open block.");
    const startSpan = open ? open.span : peek().span;
    const statements: Stmt[] = [];
    while (!check(TokenKind.RBrace) && !isAtEnd()) {
      const s = parseStatement();
      if (s) statements.push(s);
      else synchronize();
    }
    const close = consume(TokenKind.RBrace, "Expected '}' to close block.");
    nodeCount++;
    return {
      kind: "BlockStmt",
      statements,
      span: spanFrom(startSpan, close ? close.span : previous().span),
    };
  };

  const parseImport = (): Stmt => {
    const start = advance().span; // import
    const path: string[] = [];
    const first = consume(TokenKind.Identifier, "Expected module name after 'import'.");
    if (first) path.push(first.lexeme);
    while (match(TokenKind.ColonColon)) {
      const seg = consume(TokenKind.Identifier, "Expected identifier after '::'.");
      if (seg) path.push(seg.lexeme);
    }
    const semi = match(TokenKind.Semicolon) ? previous().span : previous().span;
    nodeCount++;
    return { kind: "ImportStmt", path, span: spanFrom(start, semi) };
  };

  const parseTarget = (): Stmt => {
    const start = advance().span; // target
    const targets: string[] = [];
    do {
      if (check(TokenKind.Identifier) || check(TokenKind.String)) {
        const tok = advance();
        targets.push(typeof tok.literal === "string" ? tok.literal : tok.lexeme);
      } else {
        error(peek(), "Expected target identifier (e.g., x86_64, arm64, cuda, jvm, python).");
        break;
      }
    } while (match(TokenKind.Comma));
    match(TokenKind.Semicolon);
    nodeCount++;
    return { kind: "TargetStmt", targets, span: spanFrom(start, previous().span) };
  };

  const parseFn = (isAsync = false, isExported = false): FnDecl => {
    const start = advance().span; // fn
    const nameTok = consume(TokenKind.Identifier, "Expected function name.");
    consume(TokenKind.LParen, "Expected '(' after function name.");
    const params = parseParamList();
    consume(TokenKind.RParen, "Expected ')' after parameters.");
    let returnType: TypeAnnotation | undefined;
    if (match(TokenKind.Arrow)) {
      returnType = parseTypeAnnotation();
    }
    const body = parseBlock();
    nodeCount++;
    return {
      kind: "FnDecl",
      name: nameTok ? nameTok.lexeme : "<anonymous>",
      params,
      returnType,
      body,
      isAsync,
      isExported,
      span: spanFrom(start, body.span),
    };
  };

  const parseModel = (): ModelDecl => {
    const start = advance().span; // model
    const nameTok = consume(TokenKind.Identifier, "Expected model name.");
    consume(TokenKind.LBrace, "Expected '{' after model name.");
    const layers: LayerDef[] = [];
    let forward: FnDecl | undefined;

    while (!check(TokenKind.RBrace) && !isAtEnd()) {
      if (match(TokenKind.KwLayer)) {
        const lStart = previous().span;
        const lName = consume(TokenKind.Identifier, "Expected layer name.");
        consume(TokenKind.Assign, "Expected '=' after layer name.");
        const opTok = consume(TokenKind.Identifier, "Expected layer operator (e.g., linear, relu, softmax, layernorm).");
        consume(TokenKind.LParen, "Expected '(' after layer operator.");
        const args: Expr[] = [];
        if (!check(TokenKind.RParen)) {
          do {
            args.push(parseExpression());
          } while (match(TokenKind.Comma));
        }
        const closeP = consume(TokenKind.RParen, "Expected ')' after layer arguments.");
        match(TokenKind.Semicolon);
        nodeCount++;
        layers.push({
          name: lName ? lName.lexeme : "layer",
          op: opTok ? opTok.lexeme : "linear",
          args,
          span: spanFrom(lStart, closeP ? closeP.span : previous().span),
        });
      } else if (check(TokenKind.KwFn)) {
        forward = parseFn(false, false);
      } else {
        error(peek(), "Expected 'layer' or 'fn forward(...)' inside model block.");
        advance();
      }
    }

    const close = consume(TokenKind.RBrace, "Expected '}' to close model block.");
    nodeCount++;
    return {
      kind: "ModelDecl",
      name: nameTok ? nameTok.lexeme : "Model",
      layers,
      forward,
      span: spanFrom(start, close ? close.span : previous().span),
    };
  };

  const parseActor = (): ActorDecl => {
    const start = advance().span; // actor
    const nameTok = consume(TokenKind.Identifier, "Expected actor name.");
    consume(TokenKind.LBrace, "Expected '{' after actor name.");
    const fields: { name: string; init: Expr; span: SourceSpan }[] = [];
    const handlers: ActorHandler[] = [];

    while (!check(TokenKind.RBrace) && !isAtEnd()) {
      if (match(TokenKind.KwLet)) {
        const fStart = previous().span;
        const fName = consume(TokenKind.Identifier, "Expected actor state field name.");
        consume(TokenKind.Assign, "Expected '=' in actor state field.");
        const init = parseExpression();
        match(TokenKind.Semicolon);
        fields.push({
          name: fName ? fName.lexeme : "state",
          init,
          span: spanFrom(fStart, previous().span),
        });
      } else if (match(TokenKind.KwOn)) {
        const hStart = previous().span;
        const hName = consume(TokenKind.Identifier, "Expected message handler name after 'on'.");
        consume(TokenKind.LParen, "Expected '(' after handler name.");
        const params = parseParamList();
        consume(TokenKind.RParen, "Expected ')' after handler parameters.");
        const body = parseBlock();
        nodeCount++;
        handlers.push({
          name: hName ? hName.lexeme : "message",
          params,
          body,
          span: spanFrom(hStart, body.span),
        });
      } else {
        error(peek(), "Expected 'let' field or 'on <msg>(...)' handler inside actor.");
        advance();
      }
    }

    const close = consume(TokenKind.RBrace, "Expected '}' to close actor.");
    nodeCount++;
    return {
      kind: "ActorDecl",
      name: nameTok ? nameTok.lexeme : "Actor",
      fields,
      handlers,
      span: spanFrom(start, close ? close.span : previous().span),
    };
  };

  const parseStruct = (): StructDecl => {
    const start = advance().span; // struct
    const nameTok = consume(TokenKind.Identifier, "Expected struct name.");
    consume(TokenKind.LBrace, "Expected '{' after struct name.");
    const fields: Param[] = [];
    while (!check(TokenKind.RBrace) && !isAtEnd()) {
      const fName = consume(TokenKind.Identifier, "Expected field name.");
      let typeAnn: TypeAnnotation | undefined;
      if (match(TokenKind.Colon)) {
        typeAnn = parseTypeAnnotation();
      }
      match(TokenKind.Comma, TokenKind.Semicolon);
      if (fName) {
        fields.push({
          name: fName.lexeme,
          typeAnnotation: typeAnn,
          span: fName.span,
        });
      }
    }
    const close = consume(TokenKind.RBrace, "Expected '}' after struct fields.");
    nodeCount++;
    return {
      kind: "StructDecl",
      name: nameTok ? nameTok.lexeme : "Struct",
      fields,
      span: spanFrom(start, close ? close.span : previous().span),
    };
  };

  const parseStatement = (): Stmt | null => {
    try {
      if (check(TokenKind.KwImport)) return parseImport();
      if (check(TokenKind.KwTarget)) return parseTarget();
      if (match(TokenKind.KwExport)) {
        if (match(TokenKind.KwAsync)) return parseFn(true, true);
        if (check(TokenKind.KwFn)) return parseFn(false, true);
        error(peek(), "Expected 'fn' after 'export'.");
        return null;
      }
      if (match(TokenKind.KwAsync)) {
        if (check(TokenKind.KwFn)) return parseFn(true, false);
        error(peek(), "Expected 'fn' after 'async'.");
        return null;
      }
      if (check(TokenKind.KwFn)) return parseFn(false, false);
      if (check(TokenKind.KwModel)) return parseModel();
      if (check(TokenKind.KwActor)) return parseActor();
      if (check(TokenKind.KwStruct)) return parseStruct();

      if (match(TokenKind.KwLet, TokenKind.KwTensor)) {
        const start = previous().span;
        const nameTok = consume(TokenKind.Identifier, "Expected variable name.");
        let typeAnn: TypeAnnotation | undefined;
        if (match(TokenKind.Colon)) {
          typeAnn = parseTypeAnnotation();
        }
        consume(TokenKind.Assign, "Expected '=' in variable declaration.");
        const initializer = parseExpression();
        match(TokenKind.Semicolon);
        nodeCount++;
        return {
          kind: "LetStmt",
          name: nameTok ? nameTok.lexeme : "_err",
          typeAnnotation: typeAnn,
          initializer,
          span: spanFrom(start, previous().span),
        };
      }

      if (match(TokenKind.KwConst)) {
        const start = previous().span;
        const nameTok = consume(TokenKind.Identifier, "Expected constant name.");
        let typeAnn: TypeAnnotation | undefined;
        if (match(TokenKind.Colon)) {
          typeAnn = parseTypeAnnotation();
        }
        consume(TokenKind.Assign, "Expected '=' in constant declaration.");
        const initializer = parseExpression();
        match(TokenKind.Semicolon);
        nodeCount++;
        return {
          kind: "ConstStmt",
          name: nameTok ? nameTok.lexeme : "_err",
          typeAnnotation: typeAnn,
          initializer,
          span: spanFrom(start, previous().span),
        };
      }

      if (match(TokenKind.KwReturn)) {
        const start = previous().span;
        let value: Expr | undefined;
        if (!check(TokenKind.Semicolon) && !check(TokenKind.RBrace) && !isAtEnd()) {
          value = parseExpression();
        }
        match(TokenKind.Semicolon);
        nodeCount++;
        return { kind: "ReturnStmt", value, span: spanFrom(start, previous().span) };
      }

      if (match(TokenKind.KwIf)) {
        const start = previous().span;
        const condition = parseExpression();
        const thenBranch = parseBlock();
        let elseBranch: BlockStmt | undefined;
        if (match(TokenKind.KwElse)) {
          if (check(TokenKind.KwIf)) {
            const nested = parseStatement();
            elseBranch = {
              kind: "BlockStmt",
              statements: nested ? [nested] : [],
              span: nested ? nested.span : previous().span,
            };
          } else {
            elseBranch = parseBlock();
          }
        }
        nodeCount++;
        return {
          kind: "IfStmt",
          condition,
          thenBranch,
          elseBranch,
          span: spanFrom(start, (elseBranch ?? thenBranch).span),
        };
      }

      if (match(TokenKind.KwWhile)) {
        const start = previous().span;
        const condition = parseExpression();
        const body = parseBlock();
        nodeCount++;
        return { kind: "WhileStmt", condition, body, span: spanFrom(start, body.span) };
      }

      if (match(TokenKind.KwFor)) {
        const start = previous().span;
        const varTok = consume(TokenKind.Identifier, "Expected loop variable name.");
        consume(TokenKind.KwIn, "Expected 'in' after loop variable.");
        const iterable = parseExpression();
        const body = parseBlock();
        nodeCount++;
        return {
          kind: "ForStmt",
          variable: varTok ? varTok.lexeme : "i",
          iterable,
          body,
          span: spanFrom(start, body.span),
        };
      }

      if (match(TokenKind.KwTry)) {
        const start = previous().span;
        const tryBlock = parseBlock();
        consume(TokenKind.KwCatch, "Expected 'catch' after try block.");
        consume(TokenKind.LParen, "Expected '(' after 'catch'.");
        const catchTok = consume(TokenKind.Identifier, "Expected error binding name.");
        consume(TokenKind.RParen, "Expected ')' after catch binding.");
        const catchBlock = parseBlock();
        nodeCount++;
        return {
          kind: "TryCatchStmt",
          tryBlock,
          catchVar: catchTok ? catchTok.lexeme : "err",
          catchBlock,
          span: spanFrom(start, catchBlock.span),
        };
      }

      if (match(TokenKind.KwPrint)) {
        const start = previous().span;
        consume(TokenKind.LParen, "Expected '(' after 'print'.");
        const args: Expr[] = [];
        if (!check(TokenKind.RParen)) {
          do {
            args.push(parseExpression());
          } while (match(TokenKind.Comma));
        }
        const close = consume(TokenKind.RParen, "Expected ')' after print arguments.");
        match(TokenKind.Semicolon);
        nodeCount++;
        return {
          kind: "PrintStmt",
          args,
          span: spanFrom(start, close ? close.span : previous().span),
        };
      }

      if (match(TokenKind.KwSend)) {
        const start = previous().span;
        const target = parsePrimary();
        consume(TokenKind.Dot, "Expected '.' before actor message name (e.g., send worker.infer(x)).");
        const msgTok = consume(TokenKind.Identifier, "Expected message handler name.");
        consume(TokenKind.LParen, "Expected '(' after message name.");
        const args: Expr[] = [];
        if (!check(TokenKind.RParen)) {
          do {
            args.push(parseExpression());
          } while (match(TokenKind.Comma));
        }
        const close = consume(TokenKind.RParen, "Expected ')' after message arguments.");
        match(TokenKind.Semicolon);
        nodeCount++;
        return {
          kind: "SendStmt",
          target,
          message: msgTok ? msgTok.lexeme : "msg",
          args,
          span: spanFrom(start, close ? close.span : previous().span),
        };
      }

      if (check(TokenKind.LBrace)) {
        return parseBlock();
      }

      // Assignment or Expression Statement
      const expr = parseExpression();
      if (expr.kind === "IdentifierExpr" && match(TokenKind.Assign)) {
        const value = parseExpression();
        match(TokenKind.Semicolon);
        nodeCount++;
        return {
          kind: "AssignStmt",
          name: expr.name,
          value,
          span: spanFrom(expr.span, previous().span),
        };
      }

      match(TokenKind.Semicolon);
      nodeCount++;
      return {
        kind: "ExprStmt",
        expression: expr,
        span: expr.span,
      };
    } catch {
      return null;
    }
  };

  const parseExpression = (): Expr => parseOr();

  const parseOr = (): Expr => {
    let expr = parseAnd();
    while (match(TokenKind.Or)) {
      const op = previous().lexeme;
      const right = parseAnd();
      nodeCount++;
      expr = { kind: "BinaryExpr", operator: op, left: expr, right, span: spanFrom(expr.span, right.span) };
    }
    return expr;
  };

  const parseAnd = (): Expr => {
    let expr = parseEquality();
    while (match(TokenKind.And)) {
      const op = previous().lexeme;
      const right = parseEquality();
      nodeCount++;
      expr = { kind: "BinaryExpr", operator: op, left: expr, right, span: spanFrom(expr.span, right.span) };
    }
    return expr;
  };

  const parseEquality = (): Expr => {
    let expr = parseComparison();
    while (match(TokenKind.Eq, TokenKind.Neq)) {
      const op = previous().lexeme;
      const right = parseComparison();
      nodeCount++;
      expr = { kind: "BinaryExpr", operator: op, left: expr, right, span: spanFrom(expr.span, right.span) };
    }
    return expr;
  };

  const parseComparison = (): Expr => {
    let expr = parseRange();
    while (match(TokenKind.Lt, TokenKind.Lte, TokenKind.Gt, TokenKind.Gte)) {
      const op = previous().lexeme;
      const right = parseRange();
      nodeCount++;
      expr = { kind: "BinaryExpr", operator: op, left: expr, right, span: spanFrom(expr.span, right.span) };
    }
    return expr;
  };

  const parseRange = (): Expr => {
    let expr = parseTerm();
    if (match(TokenKind.DotDot)) {
      const end = parseTerm();
      nodeCount++;
      expr = { kind: "RangeExpr", start: expr, end, span: spanFrom(expr.span, end.span) };
    }
    return expr;
  };

  const parseTerm = (): Expr => {
    let expr = parseFactor();
    while (match(TokenKind.Plus, TokenKind.Minus)) {
      const op = previous().lexeme;
      const right = parseFactor();
      nodeCount++;
      expr = { kind: "BinaryExpr", operator: op, left: expr, right, span: spanFrom(expr.span, right.span) };
    }
    return expr;
  };

  const parseFactor = (): Expr => {
    let expr = parseUnary();
    while (match(TokenKind.Star, TokenKind.Slash, TokenKind.Percent, TokenKind.At)) {
      const op = previous().lexeme;
      const right = parseUnary();
      nodeCount++;
      expr = { kind: "BinaryExpr", operator: op, left: expr, right, span: spanFrom(expr.span, right.span) };
    }
    return expr;
  };

  const parseUnary = (): Expr => {
    if (match(TokenKind.Minus, TokenKind.Bang)) {
      const opTok = previous();
      const operand = parseUnary();
      nodeCount++;
      return {
        kind: "UnaryExpr",
        operator: opTok.lexeme as "-" | "!",
        operand,
        span: spanFrom(opTok.span, operand.span),
      };
    }
    if (match(TokenKind.KwAwait)) {
      const start = previous().span;
      const operand = parseUnary();
      nodeCount++;
      return { kind: "AwaitExpr", operand, span: spanFrom(start, operand.span) };
    }
    return parsePostfix();
  };

  const parsePostfix = (): Expr => {
    let expr = parsePrimary();
    while (true) {
      if (match(TokenKind.LParen)) {
        const args: Expr[] = [];
        if (!check(TokenKind.RParen)) {
          do {
            args.push(parseExpression());
          } while (match(TokenKind.Comma));
        }
        const close = consume(TokenKind.RParen, "Expected ')' after call arguments.");
        nodeCount++;
        expr = {
          kind: "CallExpr",
          callee: expr,
          args,
          span: spanFrom(expr.span, close ? close.span : previous().span),
        };
      } else if (match(TokenKind.Dot)) {
        const prop = consume(TokenKind.Identifier, "Expected property or method name after '.'.");
        nodeCount++;
        expr = {
          kind: "MemberExpr",
          object: expr,
          property: prop ? prop.lexeme : "",
          span: spanFrom(expr.span, prop ? prop.span : previous().span),
        };
      } else if (match(TokenKind.LBracket)) {
        const idx = parseExpression();
        const close = consume(TokenKind.RBracket, "Expected ']' after index expression.");
        nodeCount++;
        expr = {
          kind: "IndexExpr",
          object: expr,
          index: idx,
          span: spanFrom(expr.span, close ? close.span : previous().span),
        };
      } else {
        break;
      }
    }
    return expr;
  };

  const parsePrimary = (): Expr => {
    if (match(TokenKind.Number)) {
      const tok = previous();
      nodeCount++;
      return {
        kind: "NumberLiteral",
        value: Number(tok.literal ?? 0),
        isFloat: tok.lexeme.includes(".") || tok.lexeme.toLowerCase().includes("e"),
        span: tok.span,
      };
    }
    if (match(TokenKind.String)) {
      const tok = previous();
      nodeCount++;
      return {
        kind: "StringLiteral",
        value: String(tok.literal ?? ""),
        span: tok.span,
      };
    }
    if (match(TokenKind.KwTrue, TokenKind.KwFalse)) {
      const tok = previous();
      nodeCount++;
      return {
        kind: "BoolLiteral",
        value: Boolean(tok.literal),
        span: tok.span,
      };
    }
    if (match(TokenKind.KwSpawn)) {
      const start = previous().span;
      const actorTok = consume(TokenKind.Identifier, "Expected actor name after 'spawn'.");
      const args: Expr[] = [];
      if (match(TokenKind.LParen)) {
        if (!check(TokenKind.RParen)) {
          do {
            args.push(parseExpression());
          } while (match(TokenKind.Comma));
        }
        consume(TokenKind.RParen, "Expected ')' after spawn arguments.");
      }
      nodeCount++;
      return {
        kind: "SpawnExpr",
        actorName: actorTok ? actorTok.lexeme : "Actor",
        args,
        span: spanFrom(start, previous().span),
      };
    }
    if (match(TokenKind.Identifier)) {
      const tok = previous();
      nodeCount++;
      return { kind: "IdentifierExpr", name: tok.lexeme, span: tok.span };
    }
    if (match(TokenKind.LBracket)) {
      const start = previous().span;
      const elements: Expr[] = [];
      if (!check(TokenKind.RBracket)) {
        do {
          if (check(TokenKind.RBracket)) break;
          elements.push(parseExpression());
        } while (match(TokenKind.Comma));
      }
      const close = consume(TokenKind.RBracket, "Expected ']' after array/tensor literal.");
      nodeCount++;
      return {
        kind: "ArrayLiteral",
        elements,
        span: spanFrom(start, close ? close.span : previous().span),
      };
    }
    if (match(TokenKind.LParen)) {
      const expr = parseExpression();
      consume(TokenKind.RParen, "Expected ')' after grouped expression.");
      return expr;
    }

    error(peek(), `Unexpected token '${peek().lexeme || peek().kind}' in expression.`);
    const errTok = advance();
    return { kind: "NumberLiteral", value: 0, isFloat: false, span: errTok.span };
  };

  const body: Stmt[] = [];
  const startSpan = peek().span;
  while (!isAtEnd()) {
    const stmt = parseStatement();
    if (stmt) body.push(stmt);
    else synchronize();
  }

  return {
    ast: {
      kind: "Program",
      body,
      span: body.length > 0 ? spanFrom(startSpan, body[body.length - 1].span) : startSpan,
    },
    diagnostics,
    nodeCount,
  };
}
