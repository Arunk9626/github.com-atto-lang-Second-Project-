export interface SourceSpan {
  line: number;
  column: number;
  endLine: number;
  endColumn: number;
  offset: number;
  length: number;
}

export type DiagnosticSeverity = "error" | "warning" | "info";
export type CompilerStage =
  | "Source"
  | "Lexer"
  | "Parser"
  | "Semantic"
  | "IR"
  | "Optimizer"
  | "Codegen"
  | "Runtime";

export interface Diagnostic {
  id: string;
  severity: DiagnosticSeverity;
  stage: CompilerStage;
  message: string;
  span: SourceSpan;
  hint?: string;
}

export enum TokenKind {
  // Literals & Identifiers
  Identifier = "Identifier",
  Number = "Number",
  String = "String",

  // Keywords
  KwFn = "fn",
  KwLet = "let",
  KwConst = "const",
  KwTensor = "tensor",
  KwModel = "model",
  KwLayer = "layer",
  KwActor = "actor",
  KwOn = "on",
  KwSpawn = "spawn",
  KwSend = "send",
  KwStruct = "struct",
  KwImport = "import",
  KwTarget = "target",
  KwIf = "if",
  KwElse = "else",
  KwFor = "for",
  KwIn = "in",
  KwWhile = "while",
  KwReturn = "return",
  KwTry = "try",
  KwCatch = "catch",
  KwAsync = "async",
  KwAwait = "await",
  KwTrue = "true",
  KwFalse = "false",
  KwPrint = "print",
  KwExport = "export",

  // Operators & Punctuation
  Plus = "+",
  Minus = "-",
  Star = "*",
  Slash = "/",
  Percent = "%",
  At = "@", // Matrix multiplication
  Assign = "=",
  Eq = "==",
  Neq = "!=",
  Lt = "<",
  Lte = "<=",
  Gt = ">",
  Gte = ">=",
  And = "&&",
  Or = "||",
  Bang = "!",
  Arrow = "->",
  FatArrow = "=>",
  ColonColon = "::",
  DotDot = "..",
  Dot = ".",
  Comma = ",",
  Colon = ":",
  Semicolon = ";",
  LParen = "(",
  RParen = ")",
  LBrace = "{",
  RBrace = "}",
  LBracket = "[",
  RBracket = "]",

  EOF = "EOF",
}

export interface Token {
  kind: TokenKind;
  lexeme: string;
  literal?: number | string | boolean;
  span: SourceSpan;
}

export interface TypeAnnotation {
  name: string;
  dtype?: string;
  shape?: (number | string)[];
  span: SourceSpan;
}

export interface Param {
  name: string;
  typeAnnotation?: TypeAnnotation;
  span: SourceSpan;
}

export interface Program {
  kind: "Program";
  body: Stmt[];
  span: SourceSpan;
}

export type Stmt =
  | ImportStmt
  | TargetStmt
  | FnDecl
  | ModelDecl
  | ActorDecl
  | StructDecl
  | LetStmt
  | ConstStmt
  | AssignStmt
  | ReturnStmt
  | IfStmt
  | WhileStmt
  | ForStmt
  | TryCatchStmt
  | PrintStmt
  | SendStmt
  | BlockStmt
  | ExprStmt;

export interface ImportStmt {
  kind: "ImportStmt";
  path: string[];
  span: SourceSpan;
}

export interface TargetStmt {
  kind: "TargetStmt";
  targets: string[];
  span: SourceSpan;
}

export interface FnDecl {
  kind: "FnDecl";
  name: string;
  params: Param[];
  returnType?: TypeAnnotation;
  body: BlockStmt;
  isAsync: boolean;
  isExported: boolean;
  span: SourceSpan;
}

export interface LayerDef {
  name: string;
  op: string;
  args: Expr[];
  span: SourceSpan;
}

export interface ModelDecl {
  kind: "ModelDecl";
  name: string;
  layers: LayerDef[];
  forward?: FnDecl;
  span: SourceSpan;
}

export interface ActorHandler {
  name: string;
  params: Param[];
  body: BlockStmt;
  span: SourceSpan;
}

export interface ActorDecl {
  kind: "ActorDecl";
  name: string;
  fields: { name: string; init: Expr; span: SourceSpan }[];
  handlers: ActorHandler[];
  span: SourceSpan;
}

export interface StructDecl {
  kind: "StructDecl";
  name: string;
  fields: Param[];
  span: SourceSpan;
}

export interface LetStmt {
  kind: "LetStmt";
  name: string;
  typeAnnotation?: TypeAnnotation;
  initializer: Expr;
  span: SourceSpan;
}

export interface ConstStmt {
  kind: "ConstStmt";
  name: string;
  typeAnnotation?: TypeAnnotation;
  initializer: Expr;
  span: SourceSpan;
}

export interface AssignStmt {
  kind: "AssignStmt";
  name: string;
  value: Expr;
  span: SourceSpan;
}

export interface ReturnStmt {
  kind: "ReturnStmt";
  value?: Expr;
  span: SourceSpan;
}

export interface IfStmt {
  kind: "IfStmt";
  condition: Expr;
  thenBranch: BlockStmt;
  elseBranch?: BlockStmt;
  span: SourceSpan;
}

export interface WhileStmt {
  kind: "WhileStmt";
  condition: Expr;
  body: BlockStmt;
  span: SourceSpan;
}

export interface ForStmt {
  kind: "ForStmt";
  variable: string;
  iterable: Expr;
  body: BlockStmt;
  span: SourceSpan;
}

export interface TryCatchStmt {
  kind: "TryCatchStmt";
  tryBlock: BlockStmt;
  catchVar: string;
  catchBlock: BlockStmt;
  span: SourceSpan;
}

export interface PrintStmt {
  kind: "PrintStmt";
  args: Expr[];
  span: SourceSpan;
}

export interface SendStmt {
  kind: "SendStmt";
  target: Expr;
  message: string;
  args: Expr[];
  span: SourceSpan;
}

export interface BlockStmt {
  kind: "BlockStmt";
  statements: Stmt[];
  span: SourceSpan;
}

export interface ExprStmt {
  kind: "ExprStmt";
  expression: Expr;
  span: SourceSpan;
}

export type Expr =
  | NumberLiteral
  | StringLiteral
  | BoolLiteral
  | IdentifierExpr
  | ArrayLiteral
  | UnaryExpr
  | BinaryExpr
  | CallExpr
  | MemberExpr
  | IndexExpr
  | RangeExpr
  | SpawnExpr
  | AwaitExpr;

export interface NumberLiteral {
  kind: "NumberLiteral";
  value: number;
  isFloat: boolean;
  span: SourceSpan;
}

export interface StringLiteral {
  kind: "StringLiteral";
  value: string;
  span: SourceSpan;
}

export interface BoolLiteral {
  kind: "BoolLiteral";
  value: boolean;
  span: SourceSpan;
}

export interface IdentifierExpr {
  kind: "IdentifierExpr";
  name: string;
  span: SourceSpan;
}

export interface ArrayLiteral {
  kind: "ArrayLiteral";
  elements: Expr[];
  span: SourceSpan;
}

export interface UnaryExpr {
  kind: "UnaryExpr";
  operator: "-" | "!";
  operand: Expr;
  span: SourceSpan;
}

export interface BinaryExpr {
  kind: "BinaryExpr";
  operator: string;
  left: Expr;
  right: Expr;
  span: SourceSpan;
}

export interface CallExpr {
  kind: "CallExpr";
  callee: Expr;
  args: Expr[];
  span: SourceSpan;
}

export interface MemberExpr {
  kind: "MemberExpr";
  object: Expr;
  property: string;
  span: SourceSpan;
}

export interface IndexExpr {
  kind: "IndexExpr";
  object: Expr;
  index: Expr;
  span: SourceSpan;
}

export interface RangeExpr {
  kind: "RangeExpr";
  start: Expr;
  end: Expr;
  span: SourceSpan;
}

export interface SpawnExpr {
  kind: "SpawnExpr";
  actorName: string;
  args: Expr[];
  span: SourceSpan;
}

export interface AwaitExpr {
  kind: "AwaitExpr";
  operand: Expr;
  span: SourceSpan;
}

export interface AttoType {
  tag: "number" | "f32" | "i32" | "bool" | "string" | "tensor" | "array" | "model" | "actor" | "struct" | "void" | "unknown";
  shape?: (number | string)[];
  dtype?: string;
  name?: string;
}

export interface SymbolEntry {
  name: string;
  type: AttoType;
  mutable: boolean;
  kind: "var" | "const" | "fn" | "model" | "actor" | "struct" | "param";
  scopeDepth: number;
  span: SourceSpan;
}

export type IROpCode =
  | "CONST_NUM"
  | "CONST_STR"
  | "CONST_BOOL"
  | "CONST_TENSOR"
  | "ALLOC_ARRAY"
  | "LOAD_VAR"
  | "STORE_VAR"
  | "ADD"
  | "SUB"
  | "MUL"
  | "DIV"
  | "MOD"
  | "CMP"
  | "MATMUL"
  | "NN_LINEAR"
  | "NN_RELU"
  | "NN_SOFTMAX"
  | "NN_LAYERNORM"
  | "NN_FUSED_GEMM_BIAS_RELU"
  | "QUANTIZE_INT8"
  | "CALL"
  | "ACTOR_SPAWN"
  | "ACTOR_SEND"
  | "PRINT"
  | "JMP_IF_FALSE"
  | "JMP"
  | "LABEL"
  | "RET";

export interface IROp {
  id: number;
  op: IROpCode;
  dest?: string;
  args: (string | number | boolean | number[])[];
  type?: AttoType;
  comment?: string;
}

export interface IRFunction {
  name: string;
  params: string[];
  ops: IROp[];
}

export interface IRModule {
  functions: IRFunction[];
  models: { name: string; layers: { name: string; op: string; params: number[] }[] }[];
  actors: string[];
  targets: string[];
}

export interface OptimizationOptions {
  constantFolding: boolean;
  algebraicSimplification: boolean;
  operatorFusion: boolean;
  deadCodeElimination: boolean;
  int8Quantization: boolean;
}

export interface OptPassSummary {
  passName: string;
  enabled: boolean;
  changes: number;
  details: string[];
}

export interface OptimizationReport {
  opsBefore: number;
  opsAfter: number;
  reductionPercent: number;
  fusedKernels: number;
  quantizedOps: number;
  passes: OptPassSummary[];
}

export type TargetLanguageId =
  | "x86_64"
  | "arm64"
  | "llvm_ir"
  | "cuda"
  | "jvm_java"
  | "python_pytorch"
  | "cpp20_simd"
  | "rust_ndarray"
  | "wasm_simd";

export interface TargetLanguageMeta {
  id: TargetLanguageId;
  name: string;
  extension: string;
  category: "Machine Code" | "GPU / IR" | "Systems" | "Managed / AI";
  description: string;
}

export interface RuntimeLogEntry {
  kind: "stdout" | "actor" | "tensor" | "error";
  text: string;
}

export interface ExecutionResult {
  success: boolean;
  stdout: string[];
  logs: RuntimeLogEntry[];
  returnValue: string;
  executionMs: number;
  tensorOpsExecuted: number;
  actorMessagesProcessed: number;
  peakMemoryKb: number;
  arenaBytesAllocated: number;
  zeroGcMode: boolean;
}

export interface CompilationOutput {
  tokens: Token[];
  ast: Program;
  symbols: SymbolEntry[];
  diagnostics: Diagnostic[];
  irBefore: IRModule;
  irAfter: IRModule;
  optReport: OptimizationReport;
  generatedCode: Record<TargetLanguageId, string>;
  execution: ExecutionResult;
  compileMs: number;
  astNodeCount: number;
}

export interface TestCaseResult {
  id: string;
  name: string;
  category: "Lexer" | "Parser" | "Semantic" | "Optimizer" | "Codegen" | "Runtime" | "Negative";
  passed: boolean;
  durationMs: number;
  detail: string;
}
