import { compileAndRunAtto, DEFAULT_OPT_OPTIONS } from "./index.ts";
import { TestCaseResult } from "./types.ts";

interface TestSpec {
  id: string;
  name: string;
  category: TestCaseResult["category"];
  run: () => { passed: boolean; detail: string };
}

const TEST_SPECS: TestSpec[] = [
  {
    id: "lex-01",
    name: "Lexer scans keywords, tensor annotations, and @ matmul",
    category: "Lexer",
    run: () => {
      const res = compileAndRunAtto(`let x: Tensor<f32, [2, 2]> = [[1, 2], [3, 4]]\nlet y = x @ x`, DEFAULT_OPT_OPTIONS, false);
      const hasAt = res.tokens.some((t) => t.lexeme === "@");
      return {
        passed: hasAt && res.diagnostics.length === 0,
        detail: `${res.tokens.length} tokens scanned, '@' token present=${hasAt}`,
      };
    },
  },
  {
    id: "lex-02",
    name: "Lexer handles scientific floats and comments",
    category: "Lexer",
    run: () => {
      const res = compileAndRunAtto(`// comment\n/* block */\nlet lr = 1.5e-4`, DEFAULT_OPT_OPTIONS, false);
      const numTok = res.tokens.find((t) => t.literal === 1.5e-4);
      return {
        passed: Boolean(numTok) && res.diagnostics.length === 0,
        detail: `Parsed float literal ${numTok?.literal ?? "none"}`,
      };
    },
  },
  {
    id: "lex-neg-01",
    name: "Lexer reports unterminated string literal",
    category: "Negative",
    run: () => {
      const res = compileAndRunAtto(`let s = "unclosed`, DEFAULT_OPT_OPTIONS, false);
      const hasLexErr = res.diagnostics.some((d) => d.stage === "Lexer" && d.severity === "error");
      return {
        passed: hasLexErr,
        detail: hasLexErr ? "Detected unterminated string error" : "Missed error",
      };
    },
  },
  {
    id: "parse-01",
    name: "Parser builds ModelDecl with layers and forward fn",
    category: "Parser",
    run: () => {
      const res = compileAndRunAtto(
        `model M { layer l1 = linear(4, 2)\n fn forward(x) { return relu(x) } }`,
        DEFAULT_OPT_OPTIONS,
        false
      );
      const hasModel = res.ast.body.some((s) => s.kind === "ModelDecl");
      return {
        passed: hasModel && res.diagnostics.length === 0,
        detail: `AST nodes=${res.astNodeCount}, ModelDecl=${hasModel}`,
      };
    },
  },
  {
    id: "parse-02",
    name: "Parser enforces operator precedence (* and @ over +)",
    category: "Parser",
    run: () => {
      const res = compileAndRunAtto(`fn main() { return 2 + 3 * 4 }`, DEFAULT_OPT_OPTIONS, true);
      return {
        passed: res.execution.success && res.execution.returnValue === "14",
        detail: `Evaluated 2 + 3 * 4 = ${res.execution.returnValue}`,
      };
    },
  },
  {
    id: "sem-01",
    name: "Semantic checker rejects reassignment to immutable const",
    category: "Negative",
    run: () => {
      const res = compileAndRunAtto(`const PI = 3.14\nPI = 4.0`, DEFAULT_OPT_OPTIONS, false);
      const err = res.diagnostics.find((d) => d.message.includes("immutable constant"));
      return {
        passed: Boolean(err),
        detail: err ? err.message : "Failed to catch const mutation",
      };
    },
  },
  {
    id: "sem-02",
    name: "Semantic checker catches static tensor matmul shape mismatch",
    category: "Negative",
    run: () => {
      const res = compileAndRunAtto(
        `let a = [[1, 2, 3]]\nlet b = [[1, 2], [3, 4]]\nlet c = a @ b`,
        DEFAULT_OPT_OPTIONS,
        false
      );
      const err = res.diagnostics.find((d) => d.message.includes("shape mismatch"));
      return {
        passed: Boolean(err),
        detail: err ? err.message : "Failed to detect [1,3] @ [2,2]",
      };
    },
  },
  {
    id: "sem-03",
    name: "Semantic checker catches undefined variable reference",
    category: "Negative",
    run: () => {
      const res = compileAndRunAtto(`fn main() { return unknown_var + 1 }`, DEFAULT_OPT_OPTIONS, false);
      const err = res.diagnostics.find((d) => d.message.includes("Undefined identifier"));
      return {
        passed: Boolean(err),
        detail: err ? err.message : "Missed undefined identifier",
      };
    },
  },
  {
    id: "opt-01",
    name: "Optimizer performs compile-time constant folding",
    category: "Optimizer",
    run: () => {
      const res = compileAndRunAtto(`fn f() { let x = 10 + 20 * 2\n return x }`, DEFAULT_OPT_OPTIONS, false);
      const foldPass = res.optReport.passes.find((p) => p.passName === "Constant Folding");
      return {
        passed: Boolean(foldPass && foldPass.changes >= 2),
        detail: `Folded ${foldPass?.changes ?? 0} constant expressions`,
      };
    },
  },
  {
    id: "opt-02",
    name: "Optimizer fuses MATMUL + Bias + ReLU into single kernel",
    category: "Optimizer",
    run: () => {
      const res = compileAndRunAtto(
        `fn layer_fn(x, w, b) { return relu((x @ w) + b) }`,
        DEFAULT_OPT_OPTIONS,
        false
      );
      return {
        passed: res.optReport.fusedKernels >= 1,
        detail: `Fused kernels=${res.optReport.fusedKernels}, ops ${res.optReport.opsBefore}->${res.optReport.opsAfter}`,
      };
    },
  },
  {
    id: "opt-03",
    name: "Optimizer applies INT8 quantization when enabled",
    category: "Optimizer",
    run: () => {
      const res = compileAndRunAtto(
        `fn q(x, w, b) { return relu((x @ w) + b) }`,
        { ...DEFAULT_OPT_OPTIONS, int8Quantization: true },
        false
      );
      return {
        passed: res.optReport.quantizedOps >= 1,
        detail: `Quantized ops=${res.optReport.quantizedOps}`,
      };
    },
  },
  {
    id: "cg-01",
    name: "Codegen emits all 9 target backends cleanly",
    category: "Codegen",
    run: () => {
      const res = compileAndRunAtto(
        `fn infer(x, w, b) { return relu((x @ w) + b) }`,
        DEFAULT_OPT_OPTIONS,
        false
      );
      const keys = Object.keys(res.generatedCode) as (keyof typeof res.generatedCode)[];
      const allPopulated = keys.length === 9 && keys.every((k) => res.generatedCode[k].length > 40);
      return {
        passed: allPopulated,
        detail: `${keys.length} targets generated (x86-64, ARM64, LLVM, CUDA, JVM, Python, C++20, Rust, WASM)`,
      };
    },
  },
  {
    id: "cg-02",
    name: "x86-64 backend emits FMA3 vfmadd231ps & vmaxps hex encoding",
    category: "Codegen",
    run: () => {
      const res = compileAndRunAtto(
        `fn infer(x, w, b) { return relu((x @ w) + b) }`,
        DEFAULT_OPT_OPTIONS,
        false
      );
      const asm = res.generatedCode.x86_64;
      const ok = asm.includes("vfmadd231ps") && asm.includes("vmaxps");
      return {
        passed: ok,
        detail: ok ? "AVX2/FMA3 fused instructions emitted" : "Missing FMA3 instructions",
      };
    },
  },
  {
    id: "rt-01",
    name: "Runtime executes recursive Fibonacci function",
    category: "Runtime",
    run: () => {
      const res = compileAndRunAtto(
        `fn fib(n: i32) -> i32 { if n <= 1 { return n }\n return fib(n - 1) + fib(n - 2) }\nfn main() { return fib(8) }`,
        DEFAULT_OPT_OPTIONS,
        true
      );
      return {
        passed: res.execution.success && res.execution.returnValue === "21",
        detail: `fib(8) = ${res.execution.returnValue}`,
      };
    },
  },
  {
    id: "rt-02",
    name: "Runtime computes 2x2 matrix multiplication & ReLU",
    category: "Runtime",
    run: () => {
      const res = compileAndRunAtto(
        `fn main() { let a = [[1, -2], [3, 4]]\n let b = [[2, 0], [1, 1]]\n return relu(a @ b) }`,
        DEFAULT_OPT_OPTIONS,
        true
      );
      return {
        passed: res.execution.success && res.execution.returnValue === "[[0, 0], [10, 4]]",
        detail: `relu(a @ b) = ${res.execution.returnValue}`,
      };
    },
  },
  {
    id: "rt-03",
    name: "Runtime computes softmax probability distribution summing to 1.0",
    category: "Runtime",
    run: () => {
      const res = compileAndRunAtto(
        `fn main() { let p = softmax([1.0, 2.0, 3.0])\n return sum(p) }`,
        DEFAULT_OPT_OPTIONS,
        true
      );
      const total = Number(res.execution.returnValue);
      return {
        passed: res.execution.success && Math.abs(total - 1.0) < 0.01,
        detail: `sum(softmax([1,2,3])) = ${total}`,
      };
    },
  },
  {
    id: "rt-04",
    name: "Runtime spawns actor and delivers deterministic mailbox messages",
    category: "Runtime",
    run: () => {
      const res = compileAndRunAtto(
        `actor Counter { let n = 0\n on inc(v) { n = n + v\n print(n) } }\nfn main() { let c = spawn Counter()\n send c.inc(5)\n send c.inc(7) }`,
        DEFAULT_OPT_OPTIONS,
        true
      );
      return {
        passed:
          res.execution.success &&
          res.execution.actorMessagesProcessed === 2 &&
          res.execution.stdout[1] === "12",
        detail: `stdout=${JSON.stringify(res.execution.stdout)}, msgs=${res.execution.actorMessagesProcessed}`,
      };
    },
  },
  {
    id: "rt-05",
    name: "Runtime catches runtime division-by-zero via try/catch",
    category: "Runtime",
    run: () => {
      const res = compileAndRunAtto(
        `fn main() { try { let x = 10 / 0\n return x } catch (e) { return "caught" } }`,
        DEFAULT_OPT_OPTIONS,
        true
      );
      return {
        passed: res.execution.success && res.execution.returnValue === "caught",
        detail: `Exception recovery returned '${res.execution.returnValue}'`,
      };
    },
  },
];

export function runAttoTestSuite(): TestCaseResult[] {
  return TEST_SPECS.map((spec) => {
    const t0 = performance.now();
    try {
      const outcome = spec.run();
      return {
        id: spec.id,
        name: spec.name,
        category: spec.category,
        passed: outcome.passed,
        durationMs: Math.max(0.05, Math.round((performance.now() - t0) * 100) / 100),
        detail: outcome.detail,
      };
    } catch (err) {
      return {
        id: spec.id,
        name: spec.name,
        category: spec.category,
        passed: false,
        durationMs: Math.max(0.05, Math.round((performance.now() - t0) * 100) / 100),
        detail: err instanceof Error ? err.message : String(err),
      };
    }
  });
}
