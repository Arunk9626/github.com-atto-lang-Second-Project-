export const ATTO_SPEC_V01 = {
  version: "0.1.0-alpha",
  license: "Apache-2.0 (Clean-Room Independent Implementation)",
  ebnfGrammar: `program        := { statement } EOF ;
statement      := import_stmt | target_stmt | fn_decl | model_decl | actor_decl
                | struct_decl | let_stmt | const_stmt | assign_stmt
                | return_stmt | if_stmt | while_stmt | for_stmt
                | try_catch_stmt | print_stmt | send_stmt | block ;

import_stmt    := "import" IDENT { "::" IDENT } [";"] ;
target_stmt    := "target" IDENT { "," IDENT } [";"] ;
fn_decl        := ["export"] ["async"] "fn" IDENT "(" [params] ")" ["->" type_ann] block ;
model_decl     := "model" IDENT "{" { layer_def } [fn_decl] "}" ;
layer_def      := "layer" IDENT "=" IDENT "(" [arg_list] ")" [";"] ;
actor_decl     := "actor" IDENT "{" { ("let" IDENT "=" expr) | on_handler } "}" ;
on_handler     := "on" IDENT "(" [params] ")" block ;

type_ann       := ("Tensor" "<" dtype ["," "[" dim { "," dim } "]"] ">") | IDENT ;
expr           := logic_or ;
term           := factor { ("+" | "-") factor } ;
factor         := unary { ("*" | "/" | "%" | "@") unary } ;
postfix        := primary { "(" [args] ")" | "." IDENT | "[" expr "]" } ;`,

  precedenceTable: [
    { level: 1, operators: "() . [] spawn", associativity: "Left", description: "Calls, member access, tensor indexing, actor spawn" },
    { level: 2, operators: "- ! await", associativity: "Right", description: "Unary negation, logical NOT, async await" },
    { level: 3, operators: "* / % @", associativity: "Left", description: "Multiply, divide, modulo, matrix multiply (@)" },
    { level: 4, operators: "+ -", associativity: "Left", description: "Addition, subtraction, tensor broadcast" },
    { level: 5, operators: "< <= > >= ..", associativity: "Left", description: "Relational comparisons and integer ranges" },
    { level: 6, operators: "== !=", associativity: "Left", description: "Equality and inequality" },
    { level: 7, operators: "&& ||", associativity: "Left", description: "Short-circuit logical conjunction and disjunction" },
  ],

  architectureComparison: [
    {
      approach: "Java-First Bytecode Compiler",
      pros: "Fast startup on standard JVM, direct ASM/ClassFile bytecode emission, predictable tooling with Maven & JUnit.",
      cons: "Requires manual runtime support for SIMD tensor kernels and native AOT compilation.",
      verdict: "Strong JVM baseline",
    },
    {
      approach: "Truffle-First AST Interpreter",
      pros: "Automatic Graal JIT specialization, polyglot interoperability with Python/JavaScript via GraalVM.",
      cons: "Heavy coupling to GraalVM Truffle APIs; slower cold-start outside Native Image.",
      verdict: "Best for dynamic polyglot",
    },
    {
      approach: "Hybrid IR-First Multi-Target (Recommended)",
      pros: "Separates Atto-Lang syntax & typed AttoIR from backends; compiles to x86-64/ARM64/CUDA/LLVM, JVM, Python, C++20, Rust, and WASM.",
      cons: "Requires maintaining a clean IR lowering layer and per-target codegen tests.",
      verdict: "Recommended for Atto-Lang",
    },
  ],

  mavenStructure: `atto-lang/
├── pom.xml                        (Maven BOM & multi-module reactor)
├── LICENSE                        (Apache-2.0 clean-room independent code)
├── atto-compiler/
│   ├── atto-lexer/                (Stage 1-2: Source spans & tokenizer)
│   ├── atto-parser/               (Stage 3: Recursive descent + Pratt AST)
│   ├── atto-semantic/             (Stage 4: Scopes & tensor shape checker)
│   ├── atto-ir/                   (Stage 5-6: AttoIR & neural fusion passes)
│   └── atto-codegen/              (Stage 7: x86-64, ARM64, LLVM, CUDA, JVM, Py, C++, Rust, WASM)
├── atto-runtime/
│   ├── atto-rt-core/              (Stage 8: Deterministic tensor & memory runtime)
│   └── atto-rt-actors/            (Isolated actor mailboxes & supervision)
├── atto-stdlib/                   (std::nn, std::math, std::quant, std::io)
├── atto-cli/                      (atto run / check / build / test / fmt)
├── atto-ai-assistant/             (Optional Gemini developer assistant — disabled by default)
└── atto-tests/                    (Unit, conformance, negative, and benchmark suites)`,

  roadmapMilestones: [
    { phase: "Phase 1–2", title: "Lexical & Syntactic Core", status: "Implemented", detail: "Source spans, lexer, recursive-descent parser, and neural/actor AST." },
    { phase: "Phase 3–4", title: "Semantic & Shape Type Checker", status: "Implemented", detail: "Lexical scopes, immutable const enforcement, and static tensor matmul shape verification." },
    { phase: "Phase 5–6", title: "AttoIR & Neural Optimization Passes", status: "Implemented", detail: "Constant folding, algebraic simplification, GEMM+Bias+ReLU fusion, INT8 quantization, and DCE." },
    { phase: "Phase 7–8", title: "9-Target Codegen & Deterministic Runtime", status: "Implemented", detail: "x86-64 AVX2, ARM64 NEON, LLVM IR, CUDA, JVM, Python, C++20, Rust, WASM + live execution & actors." },
    { phase: "Phase 9–10", title: "Native ELF/Mach-O Linker & Package Registry", status: "Planned", detail: "Direct binary emission, lockfile checksums, and GraalVM Truffle native image profile." },
  ],
};
