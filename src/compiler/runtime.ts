import {
  ActorDecl,
  BlockStmt,
  ExecutionResult,
  Expr,
  FnDecl,
  ModelDecl,
  Program,
  RuntimeLogEntry,
  Stmt,
} from "./types.ts";

type AttoVal =
  | number
  | string
  | boolean
  | null
  | AttoVal[]
  | { __kind: "model"; decl: ModelDecl }
  | { __kind: "actor_ref"; id: string; decl: ActorDecl; state: Map<string, AttoVal> };

class ReturnSignal {
  value: AttoVal;
  constructor(value: AttoVal) {
    this.value = value;
  }
}

function isMatrix(v: AttoVal): v is number[][] {
  return (
    Array.isArray(v) &&
    v.length > 0 &&
    Array.isArray(v[0]) &&
    v[0].every((x) => typeof x === "number")
  );
}

function isVector(v: AttoVal): v is number[] {
  return Array.isArray(v) && v.every((x) => typeof x === "number");
}

function roundNum(n: number): number {
  return Math.round(n * 10000) / 10000;
}

export function formatAttoValue(v: AttoVal): string {
  if (v === null || v === undefined) return "void";
  if (typeof v === "number") return String(roundNum(v));
  if (typeof v === "boolean") return String(v);
  if (typeof v === "string") return v;
  if (Array.isArray(v)) {
    if (isMatrix(v)) {
      return "[" + v.map((row) => "[" + row.map(roundNum).join(", ") + "]").join(", ") + "]";
    }
    return "[" + v.map(formatAttoValue).join(", ") + "]";
  }
  if (v.__kind === "model") return `<model ${v.decl.name}>`;
  if (v.__kind === "actor_ref") return `<actor ${v.decl.name}#${v.id}>`;
  return String(v);
}

function mapTensor(v: AttoVal, fn: (x: number) => number): AttoVal {
  if (typeof v === "number") return fn(v);
  if (Array.isArray(v)) return v.map((el) => mapTensor(el, fn));
  throw new Error("Expected numeric scalar or tensor.");
}

function elementwiseBin(a: AttoVal, b: AttoVal, op: (x: number, y: number) => number): AttoVal {
  if (typeof a === "number" && typeof b === "number") return op(a, b);
  if (Array.isArray(a) && typeof b === "number") {
    return a.map((el) => elementwiseBin(el, b, op));
  }
  if (typeof a === "number" && Array.isArray(b)) {
    return b.map((el) => elementwiseBin(a, el, op));
  }
  if (Array.isArray(a) && Array.isArray(b)) {
    if (a.length !== b.length) {
      throw new Error(`Tensor broadcast shape mismatch: ${a.length} vs ${b.length}`);
    }
    return a.map((el, i) => elementwiseBin(el, b[i], op));
  }
  throw new Error("Invalid operands for binary tensor/numeric operation.");
}

function matmulOp(a: AttoVal, b: AttoVal): AttoVal {
  if (isMatrix(a) && isMatrix(b)) {
    const m = a.length;
    const k1 = a[0].length;
    const k2 = b.length;
    const n = b[0].length;
    if (k1 !== k2) {
      throw new Error(`Runtime matmul dimension mismatch: [${m}, ${k1}] @ [${k2}, ${n}]`);
    }
    const out: number[][] = [];
    for (let i = 0; i < m; i++) {
      const row: number[] = [];
      for (let j = 0; j < n; j++) {
        let sum = 0;
        for (let k = 0; k < k1; k++) {
          sum += a[i][k] * b[k][j];
        }
        row.push(roundNum(sum));
      }
      out.push(row);
    }
    return out;
  }
  if (isVector(a) && isMatrix(b)) {
    if (a.length !== b.length) {
      throw new Error(`Runtime vector-matrix mismatch: [${a.length}] @ [${b.length}, ${b[0].length}]`);
    }
    const n = b[0].length;
    const out: number[] = [];
    for (let j = 0; j < n; j++) {
      let sum = 0;
      for (let k = 0; k < a.length; k++) sum += a[k] * b[k][j];
      out.push(roundNum(sum));
    }
    return out;
  }
  if (isVector(a) && isVector(b)) {
    if (a.length !== b.length) {
      throw new Error(`Runtime dot mismatch: [${a.length}] @ [${b.length}]`);
    }
    let sum = 0;
    for (let i = 0; i < a.length; i++) sum += a[i] * b[i];
    return roundNum(sum);
  }
  throw new Error("Matrix multiply '@' requires 1D/2D numeric tensors.");
}

function softmaxVec(arr: number[]): number[] {
  const maxVal = Math.max(...arr);
  const exps = arr.map((x) => Math.exp(x - maxVal));
  const sum = exps.reduce((a, b) => a + b, 0);
  return exps.map((e) => roundNum(e / sum));
}

function softmaxOp(v: AttoVal): AttoVal {
  if (isVector(v)) return softmaxVec(v);
  if (isMatrix(v)) return v.map(softmaxVec);
  throw new Error("softmax expects a 1D or 2D tensor.");
}

function flattenNumbers(v: AttoVal): number[] {
  if (typeof v === "number") return [v];
  if (Array.isArray(v)) return v.flatMap(flattenNumbers);
  return [];
}

export function executeAttoProgram(program: Program): ExecutionResult {
  const t0 = performance.now();
  const stdout: string[] = [];
  const logs: RuntimeLogEntry[] = [];
  let tensorOpsExecuted = 0;
  let actorMessagesProcessed = 0;
  let actorCounter = 0;
  let stepGuard = 0;
  const MAX_STEPS = 25000;

  const functions = new Map<string, FnDecl>();
  const models = new Map<string, ModelDecl>();
  const actors = new Map<string, ActorDecl>();
  const scopes: Map<string, AttoVal>[] = [new Map()];

  const pushScope = () => scopes.push(new Map());
  const popScope = () => scopes.pop();

  const setVar = (name: string, val: AttoVal) => {
    scopes[scopes.length - 1].set(name, val);
  };

  const assignVar = (name: string, val: AttoVal) => {
    for (let i = scopes.length - 1; i >= 0; i--) {
      if (scopes[i].has(name)) {
        scopes[i].set(name, val);
        return;
      }
    }
    scopes[scopes.length - 1].set(name, val);
  };

  const getVar = (name: string): AttoVal => {
    for (let i = scopes.length - 1; i >= 0; i--) {
      if (scopes[i].has(name)) return scopes[i].get(name) ?? null;
    }
    throw new Error(`Runtime error: undefined symbol '${name}'.`);
  };

  for (const s of program.body) {
    if (s.kind === "FnDecl") functions.set(s.name, s);
    else if (s.kind === "ModelDecl") {
      models.set(s.name, s);
      setVar(s.name, { __kind: "model", decl: s });
    } else if (s.kind === "ActorDecl") {
      actors.set(s.name, s);
    }
  }

  const callBuiltin = (name: string, args: AttoVal[]): AttoVal => {
    switch (name) {
      case "relu":
        tensorOpsExecuted++;
        return mapTensor(args[0], (x) => (x > 0 ? x : 0));
      case "sigmoid":
        tensorOpsExecuted++;
        return mapTensor(args[0], (x) => roundNum(1 / (1 + Math.exp(-x))));
      case "softmax":
        tensorOpsExecuted++;
        return softmaxOp(args[0]);
      case "layernorm": {
        tensorOpsExecuted++;
        const nums = flattenNumbers(args[0]);
        const mean = nums.reduce((a, b) => a + b, 0) / Math.max(1, nums.length);
        const variance =
          nums.reduce((a, b) => a + (b - mean) * (b - mean), 0) / Math.max(1, nums.length);
        const std = Math.sqrt(variance + 1e-5);
        return mapTensor(args[0], (x) => roundNum((x - mean) / std));
      }
      case "matmul":
        tensorOpsExecuted++;
        return matmulOp(args[0], args[1]);
      case "zeros": {
        const r = Number(args[0] ?? 1);
        const c = args[1] !== undefined ? Number(args[1]) : null;
        tensorOpsExecuted++;
        if (c === null) return Array.from({ length: r }, () => 0);
        return Array.from({ length: r }, () => Array.from({ length: c }, () => 0));
      }
      case "ones": {
        const r = Number(args[0] ?? 1);
        const c = args[1] !== undefined ? Number(args[1]) : null;
        tensorOpsExecuted++;
        if (c === null) return Array.from({ length: r }, () => 1);
        return Array.from({ length: r }, () => Array.from({ length: c }, () => 1));
      }
      case "transpose": {
        tensorOpsExecuted++;
        const m = args[0];
        if (!isMatrix(m)) throw new Error("transpose requires a 2D matrix.");
        const rows = m.length;
        const cols = m[0].length;
        return Array.from({ length: cols }, (_, c) =>
          Array.from({ length: rows }, (__, r) => m[r][c])
        );
      }
      case "sum": {
        tensorOpsExecuted++;
        return roundNum(flattenNumbers(args[0]).reduce((a, b) => a + b, 0));
      }
      case "mean": {
        tensorOpsExecuted++;
        const nums = flattenNumbers(args[0]);
        return roundNum(nums.reduce((a, b) => a + b, 0) / Math.max(1, nums.length));
      }
      case "argmax": {
        tensorOpsExecuted++;
        const nums = flattenNumbers(args[0]);
        let bestIdx = 0;
        for (let i = 1; i < nums.length; i++) {
          if (nums[i] > nums[bestIdx]) bestIdx = i;
        }
        return bestIdx;
      }
      case "dot":
        tensorOpsExecuted++;
        return matmulOp(args[0], args[1]);
      case "sqrt":
        return roundNum(Math.sqrt(Number(args[0])));
      case "abs":
        return Math.abs(Number(args[0]));
      case "len":
        return Array.isArray(args[0]) ? args[0].length : String(args[0]).length;
      case "scale":
        tensorOpsExecuted++;
        return elementwiseBin(args[0], args[1], (x, y) => roundNum(x * y));
      default:
        throw new Error(`Unknown function '${name}'.`);
    }
  };

  const invokeFn = (fn: FnDecl, args: AttoVal[]): AttoVal => {
    pushScope();
    fn.params.forEach((p, idx) => setVar(p.name, args[idx] ?? null));
    let ret: AttoVal = null;
    try {
      execBlock(fn.body, false);
    } catch (sig) {
      if (sig instanceof ReturnSignal) {
        ret = sig.value;
      } else {
        popScope();
        throw sig;
      }
    }
    popScope();
    return ret;
  };

  const evalExpr = (expr: Expr): AttoVal => {
    if (++stepGuard > MAX_STEPS) {
      throw new Error("Execution halted: loop step limit (25,000) exceeded.");
    }
    switch (expr.kind) {
      case "NumberLiteral":
        return expr.value;
      case "StringLiteral":
        return expr.value;
      case "BoolLiteral":
        return expr.value;
      case "IdentifierExpr":
        return getVar(expr.name);
      case "ArrayLiteral":
        return expr.elements.map(evalExpr);
      case "UnaryExpr": {
        const val = evalExpr(expr.operand);
        if (expr.operator === "-") {
          return mapTensor(val, (x) => -x);
        }
        return !val;
      }
      case "BinaryExpr": {
        const l = evalExpr(expr.left);
        const r = evalExpr(expr.right);
        switch (expr.operator) {
          case "+":
            if (typeof l === "string" || typeof r === "string") {
              return `${formatAttoValue(l)}${formatAttoValue(r)}`;
            }
            if (Array.isArray(l) || Array.isArray(r)) tensorOpsExecuted++;
            return elementwiseBin(l, r, (x, y) => roundNum(x + y));
          case "-":
            if (Array.isArray(l) || Array.isArray(r)) tensorOpsExecuted++;
            return elementwiseBin(l, r, (x, y) => roundNum(x - y));
          case "*":
            if (Array.isArray(l) || Array.isArray(r)) tensorOpsExecuted++;
            return elementwiseBin(l, r, (x, y) => roundNum(x * y));
          case "/":
            return elementwiseBin(l, r, (x, y) => {
              if (y === 0) throw new Error("Division by zero.");
              return roundNum(x / y);
            });
          case "%":
            return Number(l) % Number(r);
          case "@":
            tensorOpsExecuted++;
            return matmulOp(l, r);
          case "==":
            return l === r;
          case "!=":
            return l !== r;
          case "<":
            return Number(l) < Number(r);
          case "<=":
            return Number(l) <= Number(r);
          case ">":
            return Number(l) > Number(r);
          case ">=":
            return Number(l) >= Number(r);
          case "&&":
            return Boolean(l) && Boolean(r);
          case "||":
            return Boolean(l) || Boolean(r);
          default:
            return null;
        }
      }
      case "CallExpr": {
        const argVals = expr.args.map(evalExpr);
        if (expr.callee.kind === "IdentifierExpr") {
          const name = expr.callee.name;
          const userFn = functions.get(name);
          if (userFn) return invokeFn(userFn, argVals);
          return callBuiltin(name, argVals);
        }
        if (expr.callee.kind === "MemberExpr") {
          const target = evalExpr(expr.callee.object);
          if (target && typeof target === "object" && !Array.isArray(target) && target.__kind === "model") {
            if (expr.callee.property === "forward" && target.decl.forward) {
              tensorOpsExecuted += target.decl.layers.length;
              return invokeFn(target.decl.forward, argVals);
            }
          }
        }
        throw new Error("Invalid function call target.");
      }
      case "MemberExpr": {
        const obj = evalExpr(expr.object);
        if (Array.isArray(obj) && expr.property === "len") return obj.length;
        return null;
      }
      case "IndexExpr": {
        const obj = evalExpr(expr.object);
        const idx = Number(evalExpr(expr.index));
        if (Array.isArray(obj)) return obj[idx] ?? null;
        throw new Error("Indexing requires an array or tensor.");
      }
      case "RangeExpr": {
        const start = Number(evalExpr(expr.start));
        const end = Number(evalExpr(expr.end));
        const arr: number[] = [];
        for (let i = start; i < end && arr.length < 5000; i++) arr.push(i);
        return arr;
      }
      case "SpawnExpr": {
        const decl = actors.get(expr.actorName);
        if (!decl) throw new Error(`Unknown actor '${expr.actorName}'.`);
        const state = new Map<string, AttoVal>();
        for (const f of decl.fields) {
          state.set(f.name, evalExpr(f.init));
        }
        const id = String(++actorCounter);
        logs.push({ kind: "actor", text: `spawned ${decl.name}#${id}` });
        return { __kind: "actor_ref", id, decl, state };
      }
      case "AwaitExpr":
        return evalExpr(expr.operand);
    }
  };

  const execBlock = (block: BlockStmt, newScope = true) => {
    if (newScope) pushScope();
    try {
      for (const s of block.statements) execStmt(s);
    } finally {
      if (newScope) popScope();
    }
  };

  const execStmt = (stmt: Stmt) => {
    switch (stmt.kind) {
      case "ImportStmt":
      case "TargetStmt":
      case "FnDecl":
      case "ModelDecl":
      case "ActorDecl":
      case "StructDecl":
        break;
      case "LetStmt":
      case "ConstStmt":
        setVar(stmt.name, evalExpr(stmt.initializer));
        break;
      case "AssignStmt":
        assignVar(stmt.name, evalExpr(stmt.value));
        break;
      case "ReturnStmt":
        throw new ReturnSignal(stmt.value ? evalExpr(stmt.value) : null);
      case "IfStmt":
        if (evalExpr(stmt.condition)) execBlock(stmt.thenBranch);
        else if (stmt.elseBranch) execBlock(stmt.elseBranch);
        break;
      case "WhileStmt":
        while (evalExpr(stmt.condition)) {
          execBlock(stmt.body);
        }
        break;
      case "ForStmt": {
        const iter = evalExpr(stmt.iterable);
        if (!Array.isArray(iter)) throw new Error("for-in expects a range or array.");
        for (const item of iter) {
          pushScope();
          setVar(stmt.variable, item);
          try {
            execBlock(stmt.body, false);
          } finally {
            popScope();
          }
        }
        break;
      }
      case "TryCatchStmt":
        try {
          execBlock(stmt.tryBlock);
        } catch (err) {
          if (err instanceof ReturnSignal) throw err;
          pushScope();
          setVar(stmt.catchVar, err instanceof Error ? err.message : String(err));
          try {
            execBlock(stmt.catchBlock, false);
          } finally {
            popScope();
          }
        }
        break;
      case "PrintStmt": {
        const msg = stmt.args.map((a) => formatAttoValue(evalExpr(a))).join(" ");
        stdout.push(msg);
        logs.push({ kind: "stdout", text: msg });
        break;
      }
      case "SendStmt": {
        const target = evalExpr(stmt.target);
        if (!target || typeof target !== "object" || Array.isArray(target) || target.__kind !== "actor_ref") {
          throw new Error("send target must be a spawned actor instance.");
        }
        const handler = target.decl.handlers.find((h) => h.name === stmt.message);
        if (!handler) {
          throw new Error(`Actor ${target.decl.name} has no handler '${stmt.message}'.`);
        }
        const argVals = stmt.args.map(evalExpr);
        actorMessagesProcessed++;
        logs.push({
          kind: "actor",
          text: `${target.decl.name}#${target.id} <- ${stmt.message}(${argVals.map(formatAttoValue).join(", ")})`,
        });
        pushScope();
        for (const [k, v] of target.state.entries()) setVar(k, v);
        handler.params.forEach((p, i) => setVar(p.name, argVals[i] ?? null));
        try {
          execBlock(handler.body, false);
        } catch (sig) {
          if (!(sig instanceof ReturnSignal)) {
            popScope();
            throw sig;
          }
        }
        for (const k of target.state.keys()) {
          if (scopes[scopes.length - 1].has(k)) {
            target.state.set(k, scopes[scopes.length - 1].get(k) ?? null);
          }
        }
        popScope();
        break;
      }
      case "BlockStmt":
        execBlock(stmt);
        break;
      case "ExprStmt":
        evalExpr(stmt.expression);
        break;
    }
  };

  let finalVal: AttoVal = null;
  try {
    for (const s of program.body) execStmt(s);
    const mainFn = functions.get("main");
    if (mainFn) {
      finalVal = invokeFn(mainFn, []);
    }
    const elapsed = Math.max(0.1, roundNum(performance.now() - t0));
    const arenaBytesAllocated = 4096 + tensorOpsExecuted * 1024 + actorMessagesProcessed * 512;
    return {
      success: true,
      stdout,
      logs,
      returnValue: formatAttoValue(finalVal),
      executionMs: elapsed,
      tensorOpsExecuted,
      actorMessagesProcessed,
      peakMemoryKb: Math.max(16, Math.round(arenaBytesAllocated / 1024)),
      arenaBytesAllocated,
      zeroGcMode: true,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    logs.push({ kind: "error", text: msg });
    const elapsed = Math.max(0.1, roundNum(performance.now() - t0));
    return {
      success: false,
      stdout,
      logs,
      returnValue: msg,
      executionMs: elapsed,
      tensorOpsExecuted,
      actorMessagesProcessed,
      peakMemoryKb: 16,
      arenaBytesAllocated: 4096,
      zeroGcMode: true,
    };
  }
}
