import {
  Expr,
  IRFunction,
  IRModule,
  IROp,
  IROpCode,
  Program,
  Stmt,
} from "./types.ts";

export function lowerAstToIR(program: Program): IRModule {
  const functions: IRFunction[] = [];
  const models: IRModule["models"] = [];
  const actors: string[] = [];
  const targets: string[] = [];

  let tempCounter = 0;
  let labelCounter = 0;
  let opId = 0;

  const nextTemp = () => `%t${++tempCounter}`;
  const nextLabel = (prefix: string) => `${prefix}_${++labelCounter}`;

  const lowerFunctionBody = (name: string, params: string[], stmts: Stmt[]): IRFunction => {
    const ops: IROp[] = [];
    const emit = (
      op: IROpCode,
      args: (string | number | boolean | number[])[],
      dest?: string,
      comment?: string
    ) => {
      ops.push({ id: ++opId, op, dest, args, comment });
    };

    const lowerExpr = (expr: Expr): string => {
      switch (expr.kind) {
        case "NumberLiteral": {
          const dest = nextTemp();
          emit("CONST_NUM", [expr.value], dest);
          return dest;
        }
        case "StringLiteral": {
          const dest = nextTemp();
          emit("CONST_STR", [expr.value], dest);
          return dest;
        }
        case "BoolLiteral": {
          const dest = nextTemp();
          emit("CONST_BOOL", [expr.value], dest);
          return dest;
        }
        case "IdentifierExpr": {
          const dest = nextTemp();
          emit("LOAD_VAR", [expr.name], dest);
          return dest;
        }
        case "ArrayLiteral": {
          const elemRegs = expr.elements.map(lowerExpr);
          const dest = nextTemp();
          emit("ALLOC_ARRAY", elemRegs, dest, `tensor/array[${elemRegs.length}]`);
          return dest;
        }
        case "UnaryExpr": {
          const val = lowerExpr(expr.operand);
          const dest = nextTemp();
          if (expr.operator === "-") {
            const zero = nextTemp();
            emit("CONST_NUM", [0], zero);
            emit("SUB", [zero, val], dest);
          } else {
            emit("CMP", ["!", val], dest);
          }
          return dest;
        }
        case "BinaryExpr": {
          const left = lowerExpr(expr.left);
          const right = lowerExpr(expr.right);
          const dest = nextTemp();
          if (expr.operator === "+") emit("ADD", [left, right], dest);
          else if (expr.operator === "-") emit("SUB", [left, right], dest);
          else if (expr.operator === "*") emit("MUL", [left, right], dest);
          else if (expr.operator === "/") emit("DIV", [left, right], dest);
          else if (expr.operator === "%") emit("MOD", [left, right], dest);
          else if (expr.operator === "@") emit("MATMUL", [left, right], dest, "dense GEMM");
          else emit("CMP", [expr.operator, left, right], dest);
          return dest;
        }
        case "CallExpr": {
          const argRegs = expr.args.map(lowerExpr);
          const dest = nextTemp();
          if (expr.callee.kind === "IdentifierExpr") {
            const fn = expr.callee.name;
            if (fn === "relu") emit("NN_RELU", argRegs, dest);
            else if (fn === "softmax") emit("NN_SOFTMAX", argRegs, dest);
            else if (fn === "layernorm") emit("NN_LAYERNORM", argRegs, dest);
            else if (fn === "matmul") emit("MATMUL", argRegs, dest);
            else emit("CALL", [fn, ...argRegs], dest);
          } else if (expr.callee.kind === "MemberExpr") {
            const obj = lowerExpr(expr.callee.object);
            emit("CALL", [`${obj}.${expr.callee.property}`, ...argRegs], dest);
          } else {
            emit("CALL", ["<expr>", ...argRegs], dest);
          }
          return dest;
        }
        case "MemberExpr": {
          const obj = lowerExpr(expr.object);
          const dest = nextTemp();
          emit("LOAD_VAR", [`${obj}.${expr.property}`], dest);
          return dest;
        }
        case "IndexExpr": {
          const obj = lowerExpr(expr.object);
          const idx = lowerExpr(expr.index);
          const dest = nextTemp();
          emit("CALL", ["__index", obj, idx], dest);
          return dest;
        }
        case "RangeExpr": {
          const s = lowerExpr(expr.start);
          const e = lowerExpr(expr.end);
          const dest = nextTemp();
          emit("CALL", ["__range", s, e], dest);
          return dest;
        }
        case "SpawnExpr": {
          const argRegs = expr.args.map(lowerExpr);
          const dest = nextTemp();
          emit("ACTOR_SPAWN", [expr.actorName, ...argRegs], dest);
          return dest;
        }
        case "AwaitExpr":
          return lowerExpr(expr.operand);
      }
    };

    const lowerStmt = (stmt: Stmt) => {
      switch (stmt.kind) {
        case "LetStmt":
        case "ConstStmt": {
          const reg = lowerExpr(stmt.initializer);
          emit("STORE_VAR", [stmt.name, reg], undefined, stmt.kind === "ConstStmt" ? "const" : undefined);
          break;
        }
        case "AssignStmt": {
          const reg = lowerExpr(stmt.value);
          emit("STORE_VAR", [stmt.name, reg]);
          break;
        }
        case "ReturnStmt": {
          const reg = stmt.value ? lowerExpr(stmt.value) : undefined;
          emit("RET", reg ? [reg] : []);
          break;
        }
        case "IfStmt": {
          const cond = lowerExpr(stmt.condition);
          const elseLbl = nextLabel("else");
          const endLbl = nextLabel("endif");
          emit("JMP_IF_FALSE", [cond, stmt.elseBranch ? elseLbl : endLbl]);
          for (const s of stmt.thenBranch.statements) lowerStmt(s);
          if (stmt.elseBranch) {
            emit("JMP", [endLbl]);
            emit("LABEL", [elseLbl]);
            for (const s of stmt.elseBranch.statements) lowerStmt(s);
          }
          emit("LABEL", [endLbl]);
          break;
        }
        case "WhileStmt": {
          const loopLbl = nextLabel("while_cond");
          const endLbl = nextLabel("while_end");
          emit("LABEL", [loopLbl]);
          const cond = lowerExpr(stmt.condition);
          emit("JMP_IF_FALSE", [cond, endLbl]);
          for (const s of stmt.body.statements) lowerStmt(s);
          emit("JMP", [loopLbl]);
          emit("LABEL", [endLbl]);
          break;
        }
        case "ForStmt": {
          const iterReg = lowerExpr(stmt.iterable);
          const loopLbl = nextLabel("for_body");
          emit("STORE_VAR", [`__iter_${stmt.variable}`, iterReg]);
          emit("LABEL", [loopLbl]);
          for (const s of stmt.body.statements) lowerStmt(s);
          break;
        }
        case "TryCatchStmt": {
          for (const s of stmt.tryBlock.statements) lowerStmt(s);
          break;
        }
        case "PrintStmt": {
          const argRegs = stmt.args.map(lowerExpr);
          emit("PRINT", argRegs);
          break;
        }
        case "SendStmt": {
          const targetReg = lowerExpr(stmt.target);
          const argRegs = stmt.args.map(lowerExpr);
          emit("ACTOR_SEND", [targetReg, stmt.message, ...argRegs]);
          break;
        }
        case "BlockStmt":
          for (const s of stmt.statements) lowerStmt(s);
          break;
        case "ExprStmt":
          lowerExpr(stmt.expression);
          break;
        case "FnDecl":
        case "ModelDecl":
        case "ActorDecl":
        case "StructDecl":
        case "ImportStmt":
        case "TargetStmt":
          break;
      }
    };

    for (const s of stmts) lowerStmt(s);
    if (ops.length === 0 || ops[ops.length - 1].op !== "RET") {
      emit("RET", []);
    }
    return { name, params, ops };
  };

  const topLevelStmts: Stmt[] = [];

  for (const stmt of program.body) {
    if (stmt.kind === "TargetStmt") {
      targets.push(...stmt.targets);
    } else if (stmt.kind === "FnDecl") {
      functions.push(
        lowerFunctionBody(
          stmt.name,
          stmt.params.map((p) => p.name),
          stmt.body.statements
        )
      );
    } else if (stmt.kind === "ModelDecl") {
      const layerMeta = stmt.layers.map((l) => ({
        name: l.name,
        op: l.op,
        params: l.args.map((a) => (a.kind === "NumberLiteral" ? a.value : 0)),
      }));
      models.push({ name: stmt.name, layers: layerMeta });
      if (stmt.forward) {
        functions.push(
          lowerFunctionBody(
            `${stmt.name}::${stmt.forward.name}`,
            stmt.forward.params.map((p) => p.name),
            stmt.forward.body.statements
          )
        );
      }
    } else if (stmt.kind === "ActorDecl") {
      actors.push(stmt.name);
      for (const h of stmt.handlers) {
        functions.push(
          lowerFunctionBody(
            `${stmt.name}::on_${h.name}`,
            h.params.map((p) => p.name),
            h.body.statements
          )
        );
      }
    } else if (stmt.kind !== "ImportStmt" && stmt.kind !== "StructDecl") {
      topLevelStmts.push(stmt);
    }
  }

  if (topLevelStmts.length > 0) {
    functions.push(lowerFunctionBody("__main__", [], topLevelStmts));
  }

  return { functions, models, actors, targets };
}

export function formatIR(module: IRModule): string {
  const lines: string[] = [];
  if (module.targets.length > 0) {
    lines.push(`; targets = [${module.targets.join(", ")}]`);
  }
  for (const m of module.models) {
    lines.push(`model @${m.name} {`);
    for (const l of m.layers) {
      lines.push(`  layer ${l.name} = ${l.op}(${l.params.join(", ")})`);
    }
    lines.push(`}`);
    lines.push("");
  }
  for (const fn of module.functions) {
    lines.push(`fn @${fn.name}(${fn.params.join(", ")}) {`);
    for (const op of fn.ops) {
      if (op.op === "LABEL") {
        lines.push(`  ${op.args[0]}:`);
        continue;
      }
      const lhs = op.dest ? `${op.dest} = ` : "";
      const rhs = `${op.op} ${op.args.map((a) => JSON.stringify(a)).join(", ")}`;
      const cmt = op.comment ? `  ; ${op.comment}` : "";
      lines.push(`    ${lhs}${rhs}${cmt}`);
    }
    lines.push(`}`);
    lines.push("");
  }
  return lines.join("\n").trim();
}
