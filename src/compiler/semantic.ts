import {
  AttoType,
  BlockStmt,
  Diagnostic,
  Expr,
  Program,
  SourceSpan,
  Stmt,
  SymbolEntry,
  TypeAnnotation,
} from "./types.ts";

export interface SemanticResult {
  symbols: SymbolEntry[];
  diagnostics: Diagnostic[];
}

const VALID_STD_MODULES = new Set([
  "std::nn",
  "std::math",
  "std::io",
  "std::actors",
  "std::quant",
  "std::tensor",
  "std::ffi::python",
  "std::ffi::java",
  "std::ffi::cpp",
  "std::ffi::rust",
]);

const BUILTIN_FUNCTIONS: Record<string, { minArgs: number; maxArgs: number; ret: AttoType }> = {
  relu: { minArgs: 1, maxArgs: 1, ret: { tag: "tensor" } },
  softmax: { minArgs: 1, maxArgs: 1, ret: { tag: "tensor" } },
  sigmoid: { minArgs: 1, maxArgs: 1, ret: { tag: "tensor" } },
  layernorm: { minArgs: 1, maxArgs: 1, ret: { tag: "tensor" } },
  matmul: { minArgs: 2, maxArgs: 2, ret: { tag: "tensor" } },
  zeros: { minArgs: 1, maxArgs: 2, ret: { tag: "tensor" } },
  ones: { minArgs: 1, maxArgs: 2, ret: { tag: "tensor" } },
  transpose: { minArgs: 1, maxArgs: 1, ret: { tag: "tensor" } },
  sum: { minArgs: 1, maxArgs: 1, ret: { tag: "number" } },
  mean: { minArgs: 1, maxArgs: 1, ret: { tag: "number" } },
  argmax: { minArgs: 1, maxArgs: 1, ret: { tag: "i32" } },
  dot: { minArgs: 2, maxArgs: 2, ret: { tag: "number" } },
  sqrt: { minArgs: 1, maxArgs: 1, ret: { tag: "f32" } },
  abs: { minArgs: 1, maxArgs: 1, ret: { tag: "number" } },
  len: { minArgs: 1, maxArgs: 1, ret: { tag: "i32" } },
  scale: { minArgs: 2, maxArgs: 2, ret: { tag: "tensor" } },
};

function annotationToType(ann?: TypeAnnotation): AttoType {
  if (!ann) return { tag: "unknown" };
  const lower = ann.name.toLowerCase();
  if (lower === "tensor") {
    return { tag: "tensor", dtype: ann.dtype ?? "f32", shape: ann.shape };
  }
  if (lower === "f32" || lower === "f64") return { tag: "f32" };
  if (lower === "i32" || lower === "i64" || lower === "int") return { tag: "i32" };
  if (lower === "bool") return { tag: "bool" };
  if (lower === "string" || lower === "str") return { tag: "string" };
  if (lower === "array") return { tag: "array" };
  if (lower === "void") return { tag: "void" };
  return { tag: "struct", name: ann.name };
}

function inferArrayShape(expr: Expr): (number | string)[] | undefined {
  if (expr.kind !== "ArrayLiteral") return undefined;
  const rows = expr.elements.length;
  if (rows === 0) return [0];
  const first = expr.elements[0];
  if (first.kind === "ArrayLiteral") {
    const cols = first.elements.length;
    return [rows, cols];
  }
  return [rows];
}

export function analyzeSemantics(program: Program): SemanticResult {
  const diagnostics: Diagnostic[] = [];
  const allSymbols: SymbolEntry[] = [];
  const scopes: Map<string, SymbolEntry>[] = [new Map()];
  const fnSignatures = new Map<string, { params: number; ret: AttoType }>();
  const modelMap = new Map<string, { layers: string[] }>();
  const actorMap = new Map<string, Set<string>>();

  let diagCounter = 0;

  const addDiag = (
    severity: "error" | "warning" | "info",
    message: string,
    span: SourceSpan,
    hint?: string
  ) => {
    diagnostics.push({
      id: `sem-${++diagCounter}`,
      severity,
      stage: "Semantic",
      message,
      span,
      hint,
    });
  };

  const defineSymbol = (entry: SymbolEntry) => {
    const currentScope = scopes[scopes.length - 1];
    if (currentScope.has(entry.name)) {
      addDiag(
        "error",
        `Duplicate declaration '${entry.name}' in the same scope.`,
        entry.span,
        "Rename the symbol or assign to the existing mutable variable."
      );
      return;
    }
    currentScope.set(entry.name, entry);
    allSymbols.push(entry);
  };

  const resolveSymbol = (name: string): SymbolEntry | undefined => {
    for (let i = scopes.length - 1; i >= 0; i--) {
      const found = scopes[i].get(name);
      if (found) return found;
    }
    return undefined;
  };

  const pushScope = () => scopes.push(new Map());
  const popScope = () => scopes.pop();

  // Pass 1: Hoist top-level fn, model, actor, struct declarations
  for (const stmt of program.body) {
    if (stmt.kind === "FnDecl") {
      const ret = annotationToType(stmt.returnType);
      fnSignatures.set(stmt.name, { params: stmt.params.length, ret });
      defineSymbol({
        name: stmt.name,
        type: ret,
        mutable: false,
        kind: "fn",
        scopeDepth: 0,
        span: stmt.span,
      });
    } else if (stmt.kind === "ModelDecl") {
      modelMap.set(stmt.name, { layers: stmt.layers.map((l) => l.name) });
      defineSymbol({
        name: stmt.name,
        type: { tag: "model", name: stmt.name },
        mutable: false,
        kind: "model",
        scopeDepth: 0,
        span: stmt.span,
      });
    } else if (stmt.kind === "ActorDecl") {
      actorMap.set(stmt.name, new Set(stmt.handlers.map((h) => h.name)));
      defineSymbol({
        name: stmt.name,
        type: { tag: "actor", name: stmt.name },
        mutable: false,
        kind: "actor",
        scopeDepth: 0,
        span: stmt.span,
      });
    } else if (stmt.kind === "StructDecl") {
      defineSymbol({
        name: stmt.name,
        type: { tag: "struct", name: stmt.name },
        mutable: false,
        kind: "struct",
        scopeDepth: 0,
        span: stmt.span,
      });
    }
  }

  const checkExpr = (expr: Expr): AttoType => {
    switch (expr.kind) {
      case "NumberLiteral":
        return { tag: expr.isFloat ? "f32" : "i32" };
      case "StringLiteral":
        return { tag: "string" };
      case "BoolLiteral":
        return { tag: "bool" };
      case "IdentifierExpr": {
        const sym = resolveSymbol(expr.name);
        if (!sym) {
          addDiag(
            "error",
            `Undefined identifier '${expr.name}'.`,
            expr.span,
            "Declare it with 'let' or 'const' before use."
          );
          return { tag: "unknown" };
        }
        return sym.type;
      }
      case "ArrayLiteral": {
        const shape = inferArrayShape(expr);
        for (const el of expr.elements) checkExpr(el);
        const hasNested = expr.elements.some((e) => e.kind === "ArrayLiteral");
        return { tag: hasNested ? "tensor" : "tensor", dtype: "f32", shape };
      }
      case "UnaryExpr": {
        const t = checkExpr(expr.operand);
        if (expr.operator === "!" && t.tag !== "bool" && t.tag !== "unknown") {
          addDiag("warning", `Logical '!' applied to non-boolean type '${t.tag}'.`, expr.span);
        }
        return t;
      }
      case "BinaryExpr": {
        const lt = checkExpr(expr.left);
        const rt = checkExpr(expr.right);
        if (expr.operator === "@") {
          // Matrix multiplication shape check
          if (lt.shape && rt.shape && lt.shape.length === 2 && rt.shape.length === 2) {
            const [m, k1] = lt.shape;
            const [k2, n] = rt.shape;
            if (typeof k1 === "number" && typeof k2 === "number" && k1 !== k2) {
              addDiag(
                "error",
                `Tensor matrix multiplication shape mismatch: [${m}, ${k1}] @ [${k2}, ${n}]. Inner dimensions ${k1} and ${k2} must match.`,
                expr.span,
                `Reshape or transpose the right-hand operand so rows equal ${k1}.`
              );
            }
            return { tag: "tensor", dtype: lt.dtype ?? "f32", shape: [m, n] };
          }
          return { tag: "tensor", dtype: "f32" };
        }
        if (["==", "!=", "<", "<=", ">", ">=", "&&", "||"].includes(expr.operator)) {
          return { tag: "bool" };
        }
        if (lt.tag === "tensor" || rt.tag === "tensor") {
          return { tag: "tensor", dtype: "f32", shape: lt.shape ?? rt.shape };
        }
        if (lt.tag === "string" || rt.tag === "string") return { tag: "string" };
        if (lt.tag === "f32" || rt.tag === "f32") return { tag: "f32" };
        return lt.tag !== "unknown" ? lt : rt;
      }
      case "CallExpr": {
        for (const arg of expr.args) checkExpr(arg);
        if (expr.callee.kind === "IdentifierExpr") {
          const fnName = expr.callee.name;
          const builtin = BUILTIN_FUNCTIONS[fnName];
          if (builtin) {
            if (expr.args.length < builtin.minArgs || expr.args.length > builtin.maxArgs) {
              addDiag(
                "error",
                `Built-in '${fnName}' expects ${builtin.minArgs}..${builtin.maxArgs} argument(s), got ${expr.args.length}.`,
                expr.span
              );
            }
            return builtin.ret;
          }
          const userFn = fnSignatures.get(fnName);
          if (userFn) {
            if (expr.args.length !== userFn.params) {
              addDiag(
                "error",
                `Function '${fnName}' expects ${userFn.params} argument(s), got ${expr.args.length}.`,
                expr.span
              );
            }
            return userFn.ret;
          }
          addDiag("error", `Undefined function '${fnName}'.`, expr.callee.span);
          return { tag: "unknown" };
        }
        if (expr.callee.kind === "MemberExpr") {
          checkExpr(expr.callee.object);
          return { tag: "tensor", dtype: "f32" };
        }
        return { tag: "unknown" };
      }
      case "MemberExpr": {
        const objType = checkExpr(expr.object);
        return objType.tag === "model" ? { tag: "tensor" } : { tag: "unknown" };
      }
      case "IndexExpr": {
        checkExpr(expr.object);
        checkExpr(expr.index);
        return { tag: "unknown" };
      }
      case "RangeExpr": {
        checkExpr(expr.start);
        checkExpr(expr.end);
        return { tag: "array" };
      }
      case "SpawnExpr": {
        if (!actorMap.has(expr.actorName)) {
          addDiag("error", `Unknown actor '${expr.actorName}' in spawn expression.`, expr.span);
        }
        for (const a of expr.args) checkExpr(a);
        return { tag: "actor", name: expr.actorName };
      }
      case "AwaitExpr":
        return checkExpr(expr.operand);
    }
  };

  const checkBlock = (block: BlockStmt) => {
    pushScope();
    for (const s of block.statements) checkStmt(s);
    popScope();
  };

  const checkStmt = (stmt: Stmt) => {
    switch (stmt.kind) {
      case "ImportStmt": {
        const modName = stmt.path.join("::");
        if (!VALID_STD_MODULES.has(modName)) {
          addDiag(
            "warning",
            `External or custom module '${modName}' is outside core stdlib (${Array.from(VALID_STD_MODULES).slice(0, 4).join(", ")}...).`,
            stmt.span
          );
        }
        break;
      }
      case "TargetStmt":
        break;
      case "FnDecl": {
        pushScope();
        for (const p of stmt.params) {
          defineSymbol({
            name: p.name,
            type: annotationToType(p.typeAnnotation),
            mutable: true,
            kind: "param",
            scopeDepth: scopes.length - 1,
            span: p.span,
          });
        }
        for (const s of stmt.body.statements) checkStmt(s);
        popScope();
        break;
      }
      case "ModelDecl": {
        for (const l of stmt.layers) {
          for (const a of l.args) checkExpr(a);
        }
        if (stmt.forward) checkStmt(stmt.forward);
        break;
      }
      case "ActorDecl": {
        pushScope();
        for (const f of stmt.fields) {
          const ft = checkExpr(f.init);
          defineSymbol({
            name: f.name,
            type: ft,
            mutable: true,
            kind: "var",
            scopeDepth: scopes.length - 1,
            span: f.span,
          });
        }
        for (const h of stmt.handlers) {
          pushScope();
          for (const p of h.params) {
            defineSymbol({
              name: p.name,
              type: annotationToType(p.typeAnnotation),
              mutable: false,
              kind: "param",
              scopeDepth: scopes.length - 1,
              span: p.span,
            });
          }
          for (const s of h.body.statements) checkStmt(s);
          popScope();
        }
        popScope();
        break;
      }
      case "StructDecl":
        break;
      case "LetStmt": {
        const initType = checkExpr(stmt.initializer);
        const annType = annotationToType(stmt.typeAnnotation);
        const resolvedType: AttoType =
          annType.tag !== "unknown"
            ? {
                ...annType,
                shape: annType.shape ?? initType.shape,
              }
            : initType;
        if (
          annType.tag === "tensor" &&
          annType.shape &&
          initType.shape &&
          (annType.shape[0] !== initType.shape[0] ||
            (annType.shape[1] !== undefined &&
              initType.shape[1] !== undefined &&
              annType.shape[1] !== initType.shape[1]))
        ) {
          addDiag(
            "error",
            `Declared tensor shape [${annType.shape.join(", ")}] does not match initializer shape [${initType.shape.join(", ")}].`,
            stmt.span
          );
        }
        defineSymbol({
          name: stmt.name,
          type: resolvedType,
          mutable: true,
          kind: "var",
          scopeDepth: scopes.length - 1,
          span: stmt.span,
        });
        break;
      }
      case "ConstStmt": {
        const initType = checkExpr(stmt.initializer);
        const annType = annotationToType(stmt.typeAnnotation);
        defineSymbol({
          name: stmt.name,
          type: annType.tag !== "unknown" ? annType : initType,
          mutable: false,
          kind: "const",
          scopeDepth: scopes.length - 1,
          span: stmt.span,
        });
        break;
      }
      case "AssignStmt": {
        const sym = resolveSymbol(stmt.name);
        if (!sym) {
          addDiag("error", `Cannot assign to undeclared variable '${stmt.name}'.`, stmt.span);
        } else if (!sym.mutable) {
          addDiag(
            "error",
            `Cannot reassign immutable constant '${stmt.name}'.`,
            stmt.span,
            "Change 'const' to 'let' if mutation is intended."
          );
        }
        checkExpr(stmt.value);
        break;
      }
      case "ReturnStmt":
        if (stmt.value) checkExpr(stmt.value);
        break;
      case "IfStmt":
        checkExpr(stmt.condition);
        checkBlock(stmt.thenBranch);
        if (stmt.elseBranch) checkBlock(stmt.elseBranch);
        break;
      case "WhileStmt":
        checkExpr(stmt.condition);
        checkBlock(stmt.body);
        break;
      case "ForStmt":
        checkExpr(stmt.iterable);
        pushScope();
        defineSymbol({
          name: stmt.variable,
          type: { tag: "i32" },
          mutable: false,
          kind: "var",
          scopeDepth: scopes.length - 1,
          span: stmt.span,
        });
        for (const s of stmt.body.statements) checkStmt(s);
        popScope();
        break;
      case "TryCatchStmt":
        checkBlock(stmt.tryBlock);
        pushScope();
        defineSymbol({
          name: stmt.catchVar,
          type: { tag: "string" },
          mutable: false,
          kind: "var",
          scopeDepth: scopes.length - 1,
          span: stmt.span,
        });
        for (const s of stmt.catchBlock.statements) checkStmt(s);
        popScope();
        break;
      case "PrintStmt":
        for (const a of stmt.args) checkExpr(a);
        break;
      case "SendStmt": {
        const targetType = checkExpr(stmt.target);
        if (targetType.tag === "actor" && targetType.name) {
          const handlers = actorMap.get(targetType.name);
          if (handlers && !handlers.has(stmt.message)) {
            addDiag(
              "error",
              `Actor '${targetType.name}' has no message handler 'on ${stmt.message}(...)'.`,
              stmt.span
            );
          }
        }
        for (const a of stmt.args) checkExpr(a);
        break;
      }
      case "BlockStmt":
        checkBlock(stmt);
        break;
      case "ExprStmt":
        checkExpr(stmt.expression);
        break;
    }
  };

  for (const stmt of program.body) {
    checkStmt(stmt);
  }

  return { symbols: allSymbols, diagnostics };
}
