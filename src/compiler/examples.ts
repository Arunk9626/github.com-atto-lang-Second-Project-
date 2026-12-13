export interface AttoExample {
  id: string;
  title: string;
  subtitle: string;
  code: string;
}

export const ATTO_EXAMPLES: AttoExample[] = [
  {
    id: "realtime-llvm",
    title: "Real-Time LLVM Native Control",
    subtitle: "Zero-GC linear arena inference & deterministic actor loop",
    code: `import std::nn
import std::actors
target llvm_ir, x86_64, arm64, cpp20_simd, rust_ndarray

const DEADLINE_US = 250

actor TelemetryController {
  let tick = 0

  on step(sensor_vec) {
    let weights = [[0.85, -0.35], [0.40, 0.90], [-0.20, 0.65]]
    let bias = [0.05, -0.02]
    // Fused into single @atto_rt_gemm_bias_relu_f32 LLVM call
    let cmd = relu((sensor_vec @ weights) + bias)
    tick = tick + 1
    print("RT tick #", tick, "actuator:", cmd, "mode:", argmax(cmd))
  }
}

fn main() {
  print("Deadline budget (us):", DEADLINE_US)
  let ctrl = spawn TelemetryController()
  send ctrl.step([1.1, 0.4, -0.2])
  send ctrl.step([0.3, -0.8, 1.4])
  return DEADLINE_US
}`,
  },
  {
    id: "neural-mlp",
    title: "Neural MLP & Operator Fusion",
    subtitle: "Fuses MATMUL + Bias + ReLU into single hardware SIMD kernel",
    code: `import std::nn
import std::quant
target llvm_ir, x86_64, arm64, cuda, jvm_java, python_pytorch, rust_ndarray

model ClassifierMLP {
  layer hidden = linear(3, 2)
  layer act = relu()
  layer head = softmax()

  fn forward(x: Tensor<f32, [2, 3]>, w: Tensor<f32, [3, 2]>, bias: Tensor<f32, [2]>) -> Tensor<f32, [2, 2]> {
    // AttoIR fuses matmul + bias + relu into NN_FUSED_GEMM_BIAS_RELU
    let hidden_out = relu((x @ w) + bias)
    return softmax(hidden_out)
  }
}

fn main() {
  const scale_factor = 1.0 + 0.0
  let x: Tensor<f32, [2, 3]> = [[1.2, -0.5, 0.8], [0.3, 1.5, -0.4]]
  let w: Tensor<f32, [3, 2]> = [[0.6, -0.2], [0.4, 0.9], [-0.3, 0.5]]
  let bias = [0.1, -0.1]

  let probs = ClassifierMLP.forward(x, w, bias)
  print("Class probabilities:", probs)
  print("Sample 0 predicted class:", argmax(probs[0]))
  print("Sample 1 predicted class:", argmax(probs[1]))
  return scale_factor
}`,
  },
  {
    id: "hello-world",
    title: "Hello World & Constant Folding",
    subtitle: "Minimal executable Atto-Lang program with compile-time folding",
    code: `import std::io
target x86_64, llvm_ir, jvm_java, python_pytorch, wasm_simd

fn compute_magic() -> i32 {
  // Constant folding evaluates 6 * 7 at compile time
  let base = 6 * 7
  let identity = base * 1 + 0
  return identity
}

fn main() {
  print("Hello from Atto-Lang AI Compiler!")
  let answer = compute_magic()
  print("Folded answer:", answer)
  return answer
}`,
  },
  {
    id: "attention-block",
    title: "Scaled Dot-Product Attention",
    subtitle: "Transformer Q @ K^T attention weights and value projection",
    code: `import std::nn
import std::math
target cuda, x86_64, arm64, cpp20_simd

fn scaled_attention(q: Tensor<f32, [2, 2]>, k: Tensor<f32, [2, 2]>, v: Tensor<f32, [2, 2]>) -> Tensor<f32, [2, 2]> {
  let kt = transpose(k)
  let dk = 2.0
  let scores = scale(q @ kt, 1.0 / sqrt(dk))
  let weights = softmax(scores)
  return weights @ v
}

fn main() {
  let q: Tensor<f32, [2, 2]> = [[1.0, 0.5], [0.2, 1.2]]
  let k: Tensor<f32, [2, 2]> = [[0.8, 0.3], [0.4, 0.9]]
  let v: Tensor<f32, [2, 2]> = [[1.0, 2.0], [3.0, 4.0]]

  let ctx = scaled_attention(q, k, v)
  print("Attention context matrix:", ctx)
  print("Normalized energy:", layernorm(ctx))
  return sum(ctx)
}`,
  },
  {
    id: "actor-pipeline",
    title: "Concurrent Actor Inference",
    subtitle: "Isolated actor mailboxes dispatching tensor inference requests",
    code: `import std::actors
import std::nn
target jvm_java, rust_ndarray, python_pytorch

actor InferenceWorker {
  let processed = 0

  on classify(sample) {
    let weights = [[0.9, -0.4], [0.2, 0.8]]
    let logits = relu(sample @ weights)
    let probs = softmax(logits)
    processed = processed + 1
    print("Worker batch #", processed, "probs:", probs, "class:", argmax(probs))
  }
}

fn main() {
  let worker = spawn InferenceWorker()
  send worker.classify([1.4, 0.3])
  send worker.classify([-0.5, 1.8])
  send worker.classify([0.7, 0.7])
  return "Actors completed"
}`,
  },
  {
    id: "shape-error",
    title: "Static Shape Mismatch Demo",
    subtitle: "Catches incompatible [2, 3] @ [4, 2] matrix dimensions at compile time",
    code: `import std::nn
target x86_64, cuda

fn broken_projection() {
  let a: Tensor<f32, [2, 3]> = [[1.0, 2.0, 3.0], [4.0, 5.0, 6.0]]
  let b: Tensor<f32, [4, 2]> = [[1.0, 0.0], [0.0, 1.0], [1.0, 1.0], [0.5, 0.5]]

  // Semantic checker halts compilation before machine codegen
  return a @ b
}

fn main() {
  print(broken_projection())
}`,
  },
];
