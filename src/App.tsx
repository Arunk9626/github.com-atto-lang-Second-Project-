import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  Moon,
  Play,
  Sun,
  Terminal,
} from "lucide-react";
import { TARGET_LANGUAGES } from "./compiler/codegen.ts";
import { ATTO_EXAMPLES } from "./compiler/examples.ts";
import { compileAndRunAtto, DEFAULT_OPT_OPTIONS } from "./compiler/index.ts";
import { formatIR } from "./compiler/ir.ts";
import {
  CompilationOutput,
  OptimizationOptions,
  TargetLanguageId,
} from "./compiler/types.ts";
import { AiAssistantPanel } from "./components/AiAssistantPanel.tsx";
import { CompilerSpecsView } from "./components/CompilerSpecsView.tsx";
import { ConformanceView } from "./components/ConformanceView.tsx";
import { GitHubProjectView } from "./components/GitHubProjectView.tsx";
import { TargetsMatrixView } from "./components/TargetsMatrixView.tsx";

type MainView =
  | "workbench"
  | "targets"
  | "specification"
  | "conformance"
  | "architecture"
  | "github";

type InspectorTab = "runtime" | "codegen" | "ir" | "ast" | "ai";

export default function App() {
  const [activeView, setActiveView] = useState<MainView>("workbench");
  const [selectedExampleId, setSelectedExampleId] = useState<string>(
    ATTO_EXAMPLES[0].id
  );
  const [sourceCode, setSourceCode] = useState<string>(ATTO_EXAMPLES[0].code);
  const [optOptions, setOptOptions] =
    useState<OptimizationOptions>(DEFAULT_OPT_OPTIONS);
  const [activeTarget, setActiveTarget] = useState<TargetLanguageId>("llvm_ir");
  const [inspectorTab, setInspectorTab] = useState<InspectorTab>("runtime");
  const [aiEnabled, setAiEnabled] = useState<boolean>(false);
  const [darkMode, setDarkMode] = useState<boolean>(true);
  const [copiedTarget, setCopiedTarget] = useState<boolean>(false);
  const [compileTick, setCompileTick] = useState<number>(0);
  const [runCount, setRunCount] = useState<number>(1);
  const [lastRunAt, setLastRunAt] = useState<string>(() =>
    new Date().toLocaleTimeString()
  );
  const [justRan, setJustRan] = useState<boolean>(false);
  const outputPanelRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) root.classList.add("dark");
    else root.classList.remove("dark");
  }, [darkMode]);

  const compilation = useMemo<CompilationOutput>(() => {
    void compileTick;
    try {
      return compileAndRunAtto(sourceCode, optOptions, true);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      return {
        tokens: [],
        ast: {
          kind: "Program" as const,
          body: [],
          span: { line: 1, column: 1, endLine: 1, endColumn: 1, offset: 0, length: 0 },
        },
        symbols: [],
        diagnostics: [
          {
            id: "internal-err",
            severity: "error" as const,
            stage: "Runtime" as const,
            message: `Compiler exception: ${msg}`,
            span: { line: 1, column: 1, endLine: 1, endColumn: 1, offset: 0, length: 0 },
          },
        ],
        irBefore: { functions: [], models: [], actors: [], targets: [] },
        irAfter: { functions: [], models: [], actors: [], targets: [] },
        optReport: {
          opsBefore: 0,
          opsAfter: 0,
          reductionPercent: 0,
          fusedKernels: 0,
          quantizedOps: 0,
          passes: [],
        },
        generatedCode: {
          x86_64: "",
          arm64: "",
          llvm_ir: "",
          cuda: "",
          jvm_java: "",
          python_pytorch: "",
          cpp20_simd: "",
          rust_ndarray: "",
          wasm_simd: "",
        },
        execution: {
          success: false,
          stdout: [],
          logs: [{ kind: "error" as const, text: msg }],
          returnValue: msg,
          executionMs: 0,
          tensorOpsExecuted: 0,
          actorMessagesProcessed: 0,
          peakMemoryKb: 0,
          arenaBytesAllocated: 0,
          zeroGcMode: true,
        },
        compileMs: 0,
        astNodeCount: 0,
      };
    }
  }, [sourceCode, optOptions, compileTick]);

  const errorCount = compilation.diagnostics.filter(
    (d) => d.severity === "error"
  ).length;
  const warningCount = compilation.diagnostics.filter(
    (d) => d.severity === "warning"
  ).length;

  const lineNumbers = useMemo(() => {
    const count = sourceCode.split("\n").length;
    return Array.from({ length: count }, (_, i) => i + 1);
  }, [sourceCode]);

  const handleSelectExample = (id: string) => {
    setSelectedExampleId(id);
    const ex = ATTO_EXAMPLES.find((e) => e.id === id);
    if (ex) {
      setSourceCode(ex.code);
      setInspectorTab("runtime");
      setRunCount((c) => c + 1);
      setLastRunAt(new Date().toLocaleTimeString());
    }
  };

  const toggleOpt = (key: keyof OptimizationOptions) => {
    setOptOptions((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const handleCompileAndRun = () => {
    setCompileTick((t) => t + 1);
    setRunCount((c) => c + 1);
    setLastRunAt(new Date().toLocaleTimeString());
    setActiveView("workbench");
    setInspectorTab("runtime");
    setJustRan(true);
    setTimeout(() => setJustRan(false), 500);
    requestAnimationFrame(() => {
      outputPanelRef.current?.scrollIntoView({
        behavior: "smooth",
        block: "nearest",
      });
    });
  };

  const handleDownloadSource = () => {
    const blob = new Blob([sourceCode], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${selectedExampleId || "program"}.atto`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleCopyTargetCode = async () => {
    const text = compilation.generatedCode[activeTarget] ?? "";
    await navigator.clipboard.writeText(text);
    setCopiedTarget(true);
    setTimeout(() => setCopiedTarget(false), 1500);
  };

  const activeTargetMeta =
    TARGET_LANGUAGES.find((t) => t.id === activeTarget) ?? TARGET_LANGUAGES[0];

  const irBeforeText = useMemo(
    () => formatIR(compilation.irBefore),
    [compilation.irBefore]
  );
  const irAfterText = useMemo(
    () => formatIR(compilation.irAfter),
    [compilation.irAfter]
  );

  const navItems: { id: MainView; label: string }[] = [
    { id: "workbench", label: "Workbench" },
    { id: "targets", label: "Targets" },
    { id: "specification", label: "Specification" },
    { id: "conformance", label: "Conformance" },
    { id: "architecture", label: "Architecture" },
  ];

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900 dark:bg-[#0B0F17] dark:text-slate-100">
      {/* Strict 3-Zone Top Bar Contract */}
      <header className="border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B0F17]">
        <div className="max-w-[1440px] mx-auto px-6 h-14 flex items-center justify-between gap-8">
          <a
            href="#top"
            onClick={(e) => {
              e.preventDefault();
              setActiveView("workbench");
            }}
            className="font-display text-lg font-bold tracking-tight text-slate-900 dark:text-slate-50 whitespace-nowrap shrink-0"
          >
            Atto-Lang
          </a>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium">
            {navItems.map((item) => {
              const isActive = activeView === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveView(item.id)}
                  className={`py-1 transition-colors whitespace-nowrap shrink-0 border-b-2 ${
                    isActive
                      ? "border-blue-600 text-slate-900 dark:text-slate-50"
                      : "border-transparent text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          <div className="shrink-0">
            <button
              type="button"
              onClick={handleCompileAndRun}
              className="cursor-pointer inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 active:scale-[0.98] rounded-lg transition-all whitespace-nowrap shrink-0"
            >
              <Play className="w-3.5 h-3.5" />
              <span>Compile & Run</span>
            </button>
          </div>
        </div>
      </header>

      {/* Mobile Nav Strip */}
      <div className="md:hidden border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B0F17] px-4 py-2 flex items-center gap-4 overflow-x-auto">
        {navItems.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setActiveView(item.id)}
            className={`text-xs font-medium whitespace-nowrap shrink-0 ${
              activeView === item.id
                ? "text-blue-600 dark:text-blue-400"
                : "text-slate-600 dark:text-slate-400"
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {/* Main Content Viewport */}
      <main className="flex-1 max-w-[1440px] w-full mx-auto px-6 py-6 space-y-6">
        {activeView === "workbench" && (
          <>
            {/* Hero Intro + Workspace Controls Toolbar */}
            <section className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between border-b border-slate-200 dark:border-slate-800 pb-5">
              <div>
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                  <span>LLVM-Based Compiler</span>
                  <span aria-hidden="true">·</span>
                  <span>Zero-GC Native Runtime</span>
                  <span aria-hidden="true">·</span>
                  <span>High-Performance &amp; Real-Time Systems</span>
                </div>
                <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-50">
                  LLVM Compiler &amp; Real-Time Native Runtime
                </h1>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <label htmlFor="example-select" className="sr-only">
                  Load Example Program
                </label>
                <select
                  id="example-select"
                  value={selectedExampleId}
                  onChange={(e) => handleSelectExample(e.target.value)}
                  className="px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111827] text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
                >
                  {ATTO_EXAMPLES.map((ex) => (
                    <option key={ex.id} value={ex.id}>
                      {ex.title}
                    </option>
                  ))}
                </select>

                <button
                  type="button"
                  onClick={handleDownloadSource}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111827] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Export .atto</span>
                </button>

                <button
                  type="button"
                  onClick={() => setActiveView("github")}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111827] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>GitHub Project</span>
                </button>

                <button
                  type="button"
                  onClick={() => setDarkMode((d) => !d)}
                  aria-label="Toggle color theme"
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111827] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
                >
                  {darkMode ? (
                    <>
                      <Sun className="w-3.5 h-3.5" />
                      <span>Light</span>
                    </>
                  ) : (
                    <>
                      <Moon className="w-3.5 h-3.5" />
                      <span>Dark</span>
                    </>
                  )}
                </button>
              </div>
            </section>

            {/* Full-Width 4-Column Live Compiler Telemetry Strip */}
            <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827]">
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  Compile Diagnostics
                </div>
                <div className="mt-1 flex items-baseline justify-between">
                  <span
                    className={`text-xl font-bold font-mono tabular-nums ${
                      errorCount > 0
                        ? "text-red-600 dark:text-red-400"
                        : "text-emerald-600 dark:text-emerald-400"
                    }`}
                  >
                    {errorCount > 0 ? `${errorCount} Error(s)` : "Clean Build"}
                  </span>
                  <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                    {compilation.compileMs} ms
                  </span>
                </div>
              </div>

              <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827]">
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  Lexical & AST Scale
                </div>
                <div className="mt-1 flex items-baseline justify-between">
                  <span className="text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                    {compilation.astNodeCount} Nodes
                  </span>
                  <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                    {compilation.tokens.length} tokens
                  </span>
                </div>
              </div>

              <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827]">
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  AttoIR Optimization
                </div>
                <div className="mt-1 flex items-baseline justify-between">
                  <span className="text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                    {compilation.optReport.opsBefore} → {compilation.optReport.opsAfter} ops
                  </span>
                  <span className="text-xs font-mono tabular-nums text-blue-600 dark:text-blue-400">
                    -{compilation.optReport.reductionPercent}%
                  </span>
                </div>
              </div>

              <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827]">
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  Neural Fusion & Execution
                </div>
                <div className="mt-1 flex items-baseline justify-between">
                  <span className="text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                    {compilation.optReport.fusedKernels} Fused
                  </span>
                  <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                    {compilation.execution.tensorOpsExecuted} tensor ops
                  </span>
                </div>
              </div>
            </section>

            {/* Optimization Passes Control Bar */}
            <section className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827]">
              <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                Optimization Pipeline Passes
              </span>
              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    { key: "constantFolding", label: "Constant Folding" },
                    { key: "algebraicSimplification", label: "Algebraic" },
                    { key: "operatorFusion", label: "GEMM+ReLU Fusion" },
                    { key: "int8Quantization", label: "INT8 Quantize" },
                    { key: "deadCodeElimination", label: "Dead Code Elim" },
                  ] as const
                ).map((pass) => {
                  const active = optOptions[pass.key];
                  return (
                    <button
                      key={pass.key}
                      type="button"
                      onClick={() => toggleOpt(pass.key)}
                      className={`px-2.5 py-1 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 ${
                        active
                          ? "bg-blue-600/10 border-blue-500/50 text-blue-600 dark:text-blue-400"
                          : "bg-slate-50 dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400"
                      }`}
                    >
                      {pass.label}
                    </button>
                  );
                })}
              </div>
            </section>

            {/* Main 2-Column Split Workbench */}
            <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
              {/* Left Column: Atto-Lang Source Editor */}
              <div className="lg:col-span-6 flex flex-col rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] overflow-hidden">
                <div className="flex items-center justify-between px-4 py-2.5 border-b border-slate-200 dark:border-slate-800">
                  <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400">
                    <span className="font-semibold text-slate-900 dark:text-slate-100">
                      Source Editor
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono">{selectedExampleId}.atto</span>
                  </div>
                  <div className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                    {lineNumbers.length} lines · Ctrl+Enter to run
                  </div>
                </div>

                <div className="flex flex-1 min-h-[440px] bg-slate-50/70 dark:bg-[#0B0F17] font-mono text-xs leading-6">
                  <div
                    aria-hidden="true"
                    className="select-none py-4 px-3 text-right text-slate-400 dark:text-slate-600 border-r border-slate-200 dark:border-slate-800 tabular-nums"
                  >
                    {lineNumbers.map((num) => (
                      <div key={num}>{num}</div>
                    ))}
                  </div>
                  <textarea
                    value={sourceCode}
                    onChange={(e) => setSourceCode(e.target.value)}
                    onKeyDown={(e) => {
                      if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
                        e.preventDefault();
                        handleCompileAndRun();
                      }
                    }}
                    spellCheck={false}
                    aria-label="Atto-Lang source code editor"
                    className="flex-1 w-full p-4 bg-transparent text-slate-900 dark:text-slate-100 resize-none focus:outline-none leading-6 font-mono"
                  />
                </div>

                {/* Live Compiler Diagnostics Tray */}
                <div className="border-t border-slate-200 dark:border-slate-800 px-4 py-3 bg-white dark:bg-[#111827]">
                  <div className="flex items-center justify-between text-xs mb-2">
                    <span className="font-semibold text-slate-900 dark:text-slate-100">
                      Compiler Diagnostics
                    </span>
                    <span className="text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                      {errorCount} errors · {warningCount} warnings
                    </span>
                  </div>
                  {compilation.diagnostics.length === 0 ? (
                    <div className="text-xs text-emerald-600 dark:text-emerald-400">
                      All stages passed: Lexer, Parser, Semantic Type & Tensor Shape Checker succeeded.
                    </div>
                  ) : (
                    <div className="space-y-1.5 max-h-32 overflow-y-auto">
                      {compilation.diagnostics.map((d) => (
                        <div
                          key={d.id}
                          className={`p-2 rounded border text-xs ${
                            d.severity === "error"
                              ? "border-red-300 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 text-red-700 dark:text-red-300"
                              : "border-amber-300 dark:border-amber-900/60 bg-amber-50 dark:bg-amber-950/30 text-amber-800 dark:text-amber-300"
                          }`}
                        >
                          <div className="font-mono font-medium">
                            [{d.stage}] Line {d.span.line}:{d.span.column} — {d.message}
                          </div>
                          {d.hint && (
                            <div className="mt-0.5 text-[11px] opacity-85">
                              Hint: {d.hint}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* Right Column: Multi-Stage Output Inspector */}
              <div
                ref={outputPanelRef}
                className={`lg:col-span-6 flex flex-col rounded-lg border bg-white dark:bg-[#111827] overflow-hidden transition-shadow duration-200 ${
                  justRan
                    ? "border-blue-500 ring-2 ring-blue-500/35"
                    : "border-slate-200 dark:border-slate-800"
                }`}
              >
                <div className="flex items-center justify-between gap-2 px-3 py-2 border-b border-slate-200 dark:border-slate-800 overflow-x-auto">
                  <div className="flex items-center gap-1">
                    {(
                      [
                        { id: "runtime", label: "Runtime Output" },
                        { id: "codegen", label: "Target Code (9)" },
                        { id: "ir", label: "AttoIR & Passes" },
                        { id: "ast", label: "Tokens & AST" },
                        { id: "ai", label: "AI Assistant" },
                      ] as const
                    ).map((tab) => (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setInspectorTab(tab.id)}
                        className={`cursor-pointer px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                          inspectorTab === tab.id
                            ? "bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900"
                            : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"
                        }`}
                      >
                        {tab.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex-1 p-4 overflow-y-auto max-h-[600px]">
                  {inspectorTab === "runtime" && (
                    <div className="space-y-4">
                      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200 dark:border-slate-800 text-xs">
                        <div className="flex flex-wrap items-center gap-2 text-slate-600 dark:text-slate-400">
                          <Terminal className="w-3.5 h-3.5" />
                          <span className="font-mono tabular-nums text-slate-900 dark:text-slate-100 font-medium">
                            Run #{runCount}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>
                            <strong
                              className={
                                compilation.execution.success
                                  ? "text-emerald-600 dark:text-emerald-400"
                                  : "text-red-600 dark:text-red-400"
                              }
                            >
                              {compilation.execution.success ? "Exited 0" : "Halted"}
                            </strong>
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums">
                            {compilation.execution.executionMs} ms
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums">
                            {lastRunAt}
                          </span>
                        </div>
                        <div className="font-mono text-slate-700 dark:text-slate-300">
                          Return: <span className="font-semibold">{compilation.execution.returnValue}</span>
                        </div>
                      </div>

                      <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B0F17] p-4 font-mono text-xs space-y-1.5 min-h-[260px]">
                        {compilation.execution.logs.length === 0 ? (
                          <div className="text-slate-500 dark:text-slate-500">
                            No stdout emitted. Add print(...) statements to inspect tensor or scalar values.
                          </div>
                        ) : (
                          compilation.execution.logs.map((entry, idx) => (
                            <div
                              key={idx}
                              className={
                                entry.kind === "error"
                                  ? "text-red-600 dark:text-red-400"
                                  : entry.kind === "actor"
                                  ? "text-blue-600 dark:text-blue-400"
                                  : "text-slate-900 dark:text-slate-100"
                              }
                            >
                              {entry.kind === "actor" ? `[actor] ${entry.text}` : entry.text}
                            </div>
                          ))
                        )}
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                        <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800">
                          <div className="text-slate-500 dark:text-slate-400">Linear Arena</div>
                          <div className="mt-0.5 font-mono font-semibold tabular-nums">
                            {compilation.execution.arenaBytesAllocated} B
                          </div>
                        </div>
                        <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800">
                          <div className="text-slate-500 dark:text-slate-400">Memory Mode</div>
                          <div className="mt-0.5 font-mono font-semibold text-emerald-600 dark:text-emerald-400">
                            {compilation.execution.zeroGcMode ? "Zero-GC" : "Managed"}
                          </div>
                        </div>
                        <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800">
                          <div className="text-slate-500 dark:text-slate-400">Tensor Ops</div>
                          <div className="mt-0.5 font-mono font-semibold tabular-nums">
                            {compilation.execution.tensorOpsExecuted}
                          </div>
                        </div>
                        <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800">
                          <div className="text-slate-500 dark:text-slate-400">Actor Messages</div>
                          <div className="mt-0.5 font-mono font-semibold tabular-nums">
                            {compilation.execution.actorMessagesProcessed}
                          </div>
                        </div>
                      </div>
                    </div>
                  )}

                  {inspectorTab === "codegen" && (
                    <div className="space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <select
                          aria-label="Select compilation target"
                          value={activeTarget}
                          onChange={(e) =>
                            setActiveTarget(e.target.value as TargetLanguageId)
                          }
                          className="px-3 py-1.5 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B0F17] text-slate-900 dark:text-slate-100"
                        >
                          {TARGET_LANGUAGES.map((t) => (
                            <option key={t.id} value={t.id}>
                              {t.name} ({t.extension})
                            </option>
                          ))}
                        </select>

                        <button
                          type="button"
                          onClick={handleCopyTargetCode}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
                        >
                          {copiedTarget ? (
                            <>
                              <Check className="w-3.5 h-3.5 text-emerald-500" />
                              <span>Copied</span>
                            </>
                          ) : (
                            <>
                              <Copy className="w-3.5 h-3.5" />
                              <span>Copy {activeTargetMeta.extension}</span>
                            </>
                          )}
                        </button>
                      </div>

                      <p className="text-xs text-slate-600 dark:text-slate-400">
                        {activeTargetMeta.category} · {activeTargetMeta.description}
                      </p>

                      <pre className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B0F17] font-mono text-xs leading-relaxed text-slate-800 dark:text-slate-200 overflow-x-auto max-h-[420px]">
                        <code>{compilation.generatedCode[activeTarget]}</code>
                      </pre>
                    </div>
                  )}

                  {inspectorTab === "ir" && (
                    <div className="space-y-4">
                      <div className="space-y-2">
                        <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                          Optimization Pass Log
                        </div>
                        <div className="divide-y divide-slate-200 dark:divide-slate-800 rounded-lg border border-slate-200 dark:border-slate-800">
                          {compilation.optReport.passes.map((p) => (
                            <div
                              key={p.passName}
                              className="px-3 py-2 flex items-center justify-between text-xs"
                            >
                              <span className="font-medium text-slate-800 dark:text-slate-200">
                                {p.passName}
                              </span>
                              <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                                {p.enabled ? `${p.changes} transform(s)` : "Bypassed"}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>

                      <div className="grid grid-cols-1 gap-3">
                        <div>
                          <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 mb-1.5">
                            Optimized AttoIR ({compilation.optReport.opsAfter} ops)
                          </div>
                          <pre className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B0F17] font-mono text-xs leading-relaxed overflow-x-auto max-h-56">
                            <code>{irAfterText || "; Empty IR module"}</code>
                          </pre>
                        </div>
                        <div>
                          <div className="text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1.5">
                            Pre-Optimization AttoIR ({compilation.optReport.opsBefore} ops)
                          </div>
                          <pre className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B0F17] font-mono text-xs leading-relaxed text-slate-600 dark:text-slate-400 overflow-x-auto max-h-44">
                            <code>{irBeforeText || "; Empty IR module"}</code>
                          </pre>
                        </div>
                      </div>
                    </div>
                  )}

                  {inspectorTab === "ast" && (
                    <div className="space-y-4">
                      <div>
                        <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 mb-2">
                          Symbol Table ({compilation.symbols.length})
                        </div>
                        <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800">
                          <table className="w-full text-left border-collapse text-xs">
                            <thead>
                              <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                                <th className="py-2 px-3 font-medium">Symbol</th>
                                <th className="py-2 px-3 font-medium">Kind</th>
                                <th className="py-2 px-3 font-medium">Type / Shape</th>
                                <th className="py-2 px-3 font-medium text-right">Line</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                              {compilation.symbols.map((sym, i) => (
                                <tr key={`${sym.name}-${i}`}>
                                  <td className="py-1.5 px-3 font-mono font-medium">
                                    {sym.name}
                                  </td>
                                  <td className="py-1.5 px-3 text-slate-600 dark:text-slate-400">
                                    {sym.kind}
                                  </td>
                                  <td className="py-1.5 px-3 font-mono text-blue-600 dark:text-blue-400">
                                    {sym.type.tag}
                                    {sym.type.shape
                                      ? `<[${sym.type.shape.join(", ")}]>`
                                      : ""}
                                  </td>
                                  <td className="py-1.5 px-3 font-mono tabular-nums text-right text-slate-500">
                                    {sym.span.line}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </div>

                      <div>
                        <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 mb-2">
                          Abstract Syntax Tree (AST JSON)
                        </div>
                        <pre className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B0F17] font-mono text-[11px] leading-relaxed overflow-x-auto max-h-64">
                          <code>{JSON.stringify(compilation.ast, null, 2)}</code>
                        </pre>
                      </div>
                    </div>
                  )}

                  {inspectorTab === "ai" && (
                    <AiAssistantPanel
                      sourceCode={sourceCode}
                      diagnostics={compilation.diagnostics}
                      activeTarget={activeTarget}
                      aiEnabled={aiEnabled}
                      onToggleAi={setAiEnabled}
                    />
                  )}
                </div>
              </div>
            </section>
          </>
        )}

        {activeView === "targets" && (
          <TargetsMatrixView
            compilation={compilation}
            activeTarget={activeTarget}
            onSelectTarget={(id) => {
              setActiveTarget(id);
              setActiveView("workbench");
              setInspectorTab("codegen");
            }}
          />
        )}

        {activeView === "specification" && (
          <CompilerSpecsView mode="specification" />
        )}

        {activeView === "conformance" && <ConformanceView />}

        {activeView === "architecture" && (
          <CompilerSpecsView
            mode="architecture"
            onOpenGitHub={() => setActiveView("github")}
          />
        )}

        {activeView === "github" && (
          <GitHubProjectView onBack={() => setActiveView("workbench")} />
        )}
      </main>

      {/* Clean Footer with Explicit "Made by Atto-Lang" Attribution */}
      <footer className="border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B0F17] mt-auto">
        <div className="max-w-[1440px] mx-auto px-6 py-4 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-400">
          <div className="flex items-center gap-3">
            <span className="font-medium text-slate-900 dark:text-slate-100">
              Made by Atto-Lang
            </span>
            <span aria-hidden="true">·</span>
            <button
              type="button"
              onClick={() => setActiveView("github")}
              className="inline-flex items-center gap-1 text-blue-600 dark:text-blue-400 hover:underline font-mono"
            >
              <span>github.com/atto-lang</span>
              <ExternalLink className="w-3 h-3" />
            </button>
          </div>
          <div>
            Independent Clean-Room Implementation · Apache-2.0 Open Architecture · Zero External Compiler Dependencies
          </div>
        </div>
      </footer>
    </div>
  );
}
