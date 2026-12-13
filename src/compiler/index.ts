import { generateAllTargets } from "./codegen.ts";
import { lowerAstToIR } from "./ir.ts";
import { lexAttoSource } from "./lexer.ts";
import { optimizeIR } from "./optimizer.ts";
import { parseAttoTokens } from "./parser.ts";
import { executeAttoProgram } from "./runtime.ts";
import { analyzeSemantics } from "./semantic.ts";
import {
  CompilationOutput,
  Diagnostic,
  OptimizationOptions,
} from "./types.ts";

export const DEFAULT_OPT_OPTIONS: OptimizationOptions = {
  constantFolding: true,
  algebraicSimplification: true,
  operatorFusion: true,
  deadCodeElimination: true,
  int8Quantization: false,
};

export function compileAndRunAtto(
  source: string,
  optOptions: OptimizationOptions = DEFAULT_OPT_OPTIONS,
  runExecution = true
): CompilationOutput {
  const t0 = performance.now();

  const lexResult = lexAttoSource(source);
  const parseResult = parseAttoTokens(lexResult.tokens);
  const semanticResult = analyzeSemantics(parseResult.ast);

  const diagnostics: Diagnostic[] = [
    ...lexResult.diagnostics,
    ...parseResult.diagnostics,
    ...semanticResult.diagnostics,
  ];

  const hasErrors = diagnostics.some((d) => d.severity === "error");

  const irBefore = lowerAstToIR(parseResult.ast);
  const { optimized: irAfter, report: optReport } = optimizeIR(irBefore, optOptions);
  const generatedCode = generateAllTargets(irAfter);

  const execution =
    runExecution && !hasErrors
      ? executeAttoProgram(parseResult.ast)
      : {
          success: !hasErrors,
          stdout: [],
          logs: hasErrors
            ? diagnostics
                .filter((d) => d.severity === "error")
                .map((d) => ({
                  kind: "error" as const,
                  text: `[${d.stage} Line ${d.span.line}:${d.span.column}] ${d.message}`,
                }))
            : [],
          returnValue: hasErrors ? "Halted due to compile errors" : "Skipped",
          executionMs: 0,
          tensorOpsExecuted: 0,
          actorMessagesProcessed: 0,
          peakMemoryKb: 0,
          arenaBytesAllocated: 0,
          zeroGcMode: true,
        };

  const compileMs = Math.max(0.1, Math.round((performance.now() - t0) * 100) / 100);

  return {
    tokens: lexResult.tokens,
    ast: parseResult.ast,
    symbols: semanticResult.symbols,
    diagnostics,
    irBefore,
    irAfter,
    optReport,
    generatedCode,
    execution,
    compileMs,
    astNodeCount: parseResult.nodeCount,
  };
}
