import {
  IRFunction,
  IRModule,
  IROp,
  OptimizationOptions,
  OptimizationReport,
  OptPassSummary,
} from "./types.ts";

function cloneModule(mod: IRModule): IRModule {
  return {
    functions: mod.functions.map((f) => ({
      name: f.name,
      params: [...f.params],
      ops: f.ops.map((o) => ({ ...o, args: [...o.args] })),
    })),
    models: mod.models.map((m) => ({
      name: m.name,
      layers: m.layers.map((l) => ({ ...l, params: [...l.params] })),
    })),
    actors: [...mod.actors],
    targets: [...mod.targets],
  };
}

function countOps(mod: IRModule): number {
  return mod.functions.reduce((acc, f) => acc + f.ops.length, 0);
}

export function optimizeIR(
  inputModule: IRModule,
  options: OptimizationOptions
): { optimized: IRModule; report: OptimizationReport } {
  const mod = cloneModule(inputModule);
  const opsBefore = countOps(inputModule);
  const passes: OptPassSummary[] = [];
  let fusedKernels = 0;
  let quantizedOps = 0;

  // Pass 1: Constant Folding
  {
    let changes = 0;
    const details: string[] = [];
    if (options.constantFolding) {
      for (const fn of mod.functions) {
        const constVals = new Map<string, number>();
        for (const op of fn.ops) {
          if (op.op === "CONST_NUM" && op.dest && typeof op.args[0] === "number") {
            constVals.set(op.dest, op.args[0]);
          } else if (
            (op.op === "ADD" ||
              op.op === "SUB" ||
              op.op === "MUL" ||
              op.op === "DIV") &&
            op.dest
          ) {
            const l = constVals.get(String(op.args[0]));
            const r = constVals.get(String(op.args[1]));
            if (l !== undefined && r !== undefined) {
              let folded: number | null = null;
              if (op.op === "ADD") folded = l + r;
              else if (op.op === "SUB") folded = l - r;
              else if (op.op === "MUL") folded = l * r;
              else if (op.op === "DIV" && r !== 0) folded = l / r;
              if (folded !== null) {
                details.push(`${fn.name}: folded ${l} ${op.op} ${r} -> ${folded}`);
                op.op = "CONST_NUM";
                op.args = [folded];
                op.comment = "constant-folded";
                constVals.set(op.dest, folded);
                changes++;
              }
            }
          }
        }
      }
    }
    passes.push({
      passName: "Constant Folding",
      enabled: options.constantFolding,
      changes,
      details,
    });
  }

  // Pass 2: Algebraic Simplification (x + 0 -> x, x * 1 -> x, x * 0 -> 0)
  {
    let changes = 0;
    const details: string[] = [];
    if (options.algebraicSimplification) {
      for (const fn of mod.functions) {
        const constVals = new Map<string, number>();
        for (const op of fn.ops) {
          if (op.op === "CONST_NUM" && op.dest && typeof op.args[0] === "number") {
            constVals.set(op.dest, op.args[0]);
          } else if (op.op === "MUL" && op.dest) {
            const l = constVals.get(String(op.args[0]));
            const r = constVals.get(String(op.args[1]));
            if (l === 0 || r === 0) {
              op.op = "CONST_NUM";
              op.args = [0];
              op.comment = "algebraic x*0 -> 0";
              constVals.set(op.dest, 0);
              details.push(`${fn.name}: simplified multiply by 0`);
              changes++;
            } else if (r === 1) {
              op.op = "LOAD_VAR";
              op.args = [op.args[0]];
              op.comment = "algebraic x*1 -> x";
              details.push(`${fn.name}: eliminated multiply by 1`);
              changes++;
            } else if (l === 1) {
              op.op = "LOAD_VAR";
              op.args = [op.args[1]];
              op.comment = "algebraic 1*x -> x";
              details.push(`${fn.name}: eliminated multiply by 1`);
              changes++;
            }
          } else if (op.op === "ADD" && op.dest) {
            const l = constVals.get(String(op.args[0]));
            const r = constVals.get(String(op.args[1]));
            if (r === 0) {
              op.op = "LOAD_VAR";
              op.args = [op.args[0]];
              op.comment = "algebraic x+0 -> x";
              details.push(`${fn.name}: eliminated add 0`);
              changes++;
            } else if (l === 0) {
              op.op = "LOAD_VAR";
              op.args = [op.args[1]];
              op.comment = "algebraic 0+x -> x";
              details.push(`${fn.name}: eliminated add 0`);
              changes++;
            }
          }
        }
      }
    }
    passes.push({
      passName: "Algebraic Simplification",
      enabled: options.algebraicSimplification,
      changes,
      details,
    });
  }

  // Pass 3: Neural Operator Fusion (MATMUL + ADD + NN_RELU -> NN_FUSED_GEMM_BIAS_RELU)
  {
    let changes = 0;
    const details: string[] = [];
    if (options.operatorFusion) {
      for (const fn of mod.functions) {
        const nextOps: IROp[] = [];
        for (let i = 0; i < fn.ops.length; i++) {
          const op0 = fn.ops[i];
          const op1 = fn.ops[i + 1];

          // Pattern A: MATMUL(A, B) -> [optional LOAD_VAR/CONST_NUM for bias] -> ADD(t0, bias) -> NN_RELU(t1)
          if (op0 && op0.op === "MATMUL" && op0.dest) {
            let k = i + 1;
            const preservedLoads: IROp[] = [];
            while (
              k < fn.ops.length &&
              (fn.ops[k].op === "LOAD_VAR" || fn.ops[k].op === "CONST_NUM")
            ) {
              preservedLoads.push(fn.ops[k]);
              k++;
            }
            const addOp = fn.ops[k];
            const reluOp = fn.ops[k + 1];
            if (
              addOp &&
              reluOp &&
              addOp.op === "ADD" &&
              reluOp.op === "NN_RELU" &&
              addOp.dest &&
              addOp.args.includes(op0.dest) &&
              reluOp.args[0] === addOp.dest
            ) {
              const biasArg = addOp.args[0] === op0.dest ? addOp.args[1] : addOp.args[0];
              for (const loadOp of preservedLoads) {
                nextOps.push(loadOp);
              }
              nextOps.push({
                id: op0.id,
                op: "NN_FUSED_GEMM_BIAS_RELU",
                dest: reluOp.dest,
                args: [op0.args[0], op0.args[1], biasArg],
                comment: "fused GEMM+Bias+ReLU kernel",
              });
              fusedKernels++;
              changes += 2;
              details.push(`${fn.name}: fused MATMUL + ADD + RELU -> NN_FUSED_GEMM_BIAS_RELU`);
              i = k + 1;
              continue;
            }
          }

          // Pattern B: MATMUL(A, B) -> NN_RELU(t0)
          if (
            op0 &&
            op1 &&
            op0.op === "MATMUL" &&
            op1.op === "NN_RELU" &&
            op0.dest &&
            op1.args[0] === op0.dest
          ) {
            nextOps.push({
              id: op0.id,
              op: "NN_FUSED_GEMM_BIAS_RELU",
              dest: op1.dest,
              args: [op0.args[0], op0.args[1], "zero_bias"],
              comment: "fused GEMM+ReLU kernel",
            });
            fusedKernels++;
            changes += 1;
            details.push(`${fn.name}: fused MATMUL + RELU -> NN_FUSED_GEMM_BIAS_RELU`);
            i += 1;
            continue;
          }

          nextOps.push(op0);
        }
        fn.ops = nextOps;
      }

      // Also fuse adjacent model layers (linear + relu)
      for (const m of mod.models) {
        const fusedLayers: typeof m.layers = [];
        for (let i = 0; i < m.layers.length; i++) {
          const cur = m.layers[i];
          const nxt = m.layers[i + 1];
          if (cur.op === "linear" && nxt && nxt.op === "relu") {
            fusedLayers.push({
              name: `${cur.name}_${nxt.name}`,
              op: "fused_linear_relu",
              params: cur.params,
            });
            fusedKernels++;
            changes++;
            details.push(`model ${m.name}: fused ${cur.name} + ${nxt.name}`);
            i++;
          } else {
            fusedLayers.push(cur);
          }
        }
        m.layers = fusedLayers;
      }
    }
    passes.push({
      passName: "Neural Operator Fusion",
      enabled: options.operatorFusion,
      changes,
      details,
    });
  }

  // Pass 4: INT8 Quantization Calibration
  {
    let changes = 0;
    const details: string[] = [];
    if (options.int8Quantization) {
      for (const fn of mod.functions) {
        const nextOps: IROp[] = [];
        for (const op of fn.ops) {
          if (
            op.op === "MATMUL" ||
            op.op === "NN_FUSED_GEMM_BIAS_RELU" ||
            op.op === "NN_LINEAR"
          ) {
            op.comment = (op.comment ? op.comment + " | " : "") + "INT8 quantized";
            quantizedOps++;
            changes++;
            details.push(`${fn.name}: INT8 symmetric quantization on ${op.op}`);
          }
          nextOps.push(op);
        }
        fn.ops = nextOps;
      }
    }
    passes.push({
      passName: "INT8 Quantization Pass",
      enabled: options.int8Quantization,
      changes,
      details,
    });
  }

  // Pass 5: Dead Code Elimination (unused pure temps)
  {
    let changes = 0;
    const details: string[] = [];
    if (options.deadCodeElimination) {
      const pureOps = new Set(["CONST_NUM", "CONST_STR", "CONST_BOOL", "LOAD_VAR", "ADD", "SUB", "MUL", "DIV"]);
      const eliminateDeadInFn = (fn: IRFunction): number => {
        let removed = 0;
        let changed = true;
        while (changed) {
          changed = false;
          const usedRegs = new Set<string>();
          for (const op of fn.ops) {
            for (const arg of op.args) {
              if (typeof arg === "string" && arg.startsWith("%t")) {
                usedRegs.add(arg);
              }
            }
          }
          const filtered = fn.ops.filter((op) => {
            if (op.dest && pureOps.has(op.op) && !usedRegs.has(op.dest)) {
              removed++;
              changed = true;
              details.push(`${fn.name}: eliminated dead ${op.op} (${op.dest})`);
              return false;
            }
            return true;
          });
          fn.ops = filtered;
        }
        return removed;
      };

      for (const fn of mod.functions) {
        changes += eliminateDeadInFn(fn);
      }
    }
    passes.push({
      passName: "Dead Code Elimination",
      enabled: options.deadCodeElimination,
      changes,
      details,
    });
  }

  const opsAfter = countOps(mod);
  const reductionPercent =
    opsBefore > 0 ? Math.max(0, Math.round(((opsBefore - opsAfter) / opsBefore) * 100)) : 0;

  return {
    optimized: mod,
    report: {
      opsBefore,
      opsAfter,
      reductionPercent,
      fusedKernels,
      quantizedOps,
      passes,
    },
  };
}
