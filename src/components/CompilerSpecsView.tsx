import React from "react";
import { ExternalLink } from "lucide-react";
import { ATTO_SPEC_V01 } from "../compiler/specs.ts";
import { AttoSpecExplorer } from "./AttoSpecExplorer.tsx";

interface CompilerSpecsViewProps {
  mode: "specification" | "architecture";
  onOpenGitHub?: () => void;
}

export const CompilerSpecsView: React.FC<CompilerSpecsViewProps> = ({ mode, onOpenGitHub }) => {
  if (mode === "specification") {
    return (
      <div className="space-y-8">
        <div className="border-b border-slate-200 dark:border-slate-800 pb-5">
          <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <span>Language Specification</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono">v{ATTO_SPEC_V01.version}</span>
            <span aria-hidden="true">·</span>
            <span>{ATTO_SPEC_V01.license}</span>
          </div>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-50">
            Atto-Lang Formal Specification
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400 max-w-3xl">
            Atto-Lang combines static tensor shape verification, ownership &amp; borrowing safety, first-class neural network model blocks, and isolated actor concurrency across native and managed targets.
          </p>
        </div>

        <AttoSpecExplorer />

        <section className="space-y-3">
          <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
            01. Extended Backus–Naur Form (EBNF) Grammar
          </h2>
          <pre className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#111827] text-xs font-mono leading-relaxed text-slate-800 dark:text-slate-200 overflow-x-auto">
            <code>{ATTO_SPEC_V01.ebnfGrammar}</code>
          </pre>
        </section>

        <section className="space-y-3">
          <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
            02. Operator Precedence & Associativity
          </h2>
          <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827]">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                  <th className="py-2.5 px-4 font-medium">Level</th>
                  <th className="py-2.5 px-4 font-medium">Operators</th>
                  <th className="py-2.5 px-4 font-medium">Associativity</th>
                  <th className="py-2.5 px-4 font-medium">Semantics</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800/80">
                {ATTO_SPEC_V01.precedenceTable.map((row) => (
                  <tr key={row.level}>
                    <td className="py-2.5 px-4 font-mono tabular-nums text-xs text-slate-500 dark:text-slate-400">
                      {row.level}
                    </td>
                    <td className="py-2.5 px-4 font-mono text-xs font-medium text-blue-600 dark:text-blue-400">
                      {row.operators}
                    </td>
                    <td className="py-2.5 px-4 text-xs text-slate-700 dark:text-slate-300">
                      {row.associativity}
                    </td>
                    <td className="py-2.5 px-4 text-xs text-slate-600 dark:text-slate-400">
                      {row.description}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5">
          <div className="p-5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827]">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Type &amp; Tensor Shape System
            </h3>
            <p className="mt-2 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
              Primitive scalars (<span className="font-mono">i32</span>, <span className="font-mono">f32</span>, <span className="font-mono">bool</span>, <span className="font-mono">string</span>) coexist with shaped tensors <span className="font-mono">Tensor&lt;f32, [M, K]&gt;</span>. Matrix multiplication <span className="font-mono">@</span> validates inner dimension compatibility statically prior to IR lowering.
            </p>
          </div>
          <div className="p-5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827]">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Ownership &amp; Borrowing
            </h3>
            <p className="mt-2 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
              Values have a single deterministic owner at scope exit. Tensor buffers pass zero-copy across fused kernels via lexical borrows, while actor <span className="font-mono">send</span> transfers ownership cleanly across mailbox boundaries without data races.
            </p>
          </div>
          <div className="p-5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827]">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Scope &amp; Immutability Rules
            </h3>
            <p className="mt-2 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
              Bindings introduced with <span className="font-mono">const</span> are compile-time immutable and eligible for aggressive constant folding. Mutable bindings use <span className="font-mono">let</span> with lexical block scoping and shadow prevention within identical frames.
            </p>
          </div>
          <div className="p-5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827]">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Actor &amp; Concurrency Model
            </h3>
            <p className="mt-2 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
              Actors isolate internal mutable state behind typed <span className="font-mono">on msg(...)</span> mailbox handlers invoked via <span className="font-mono">spawn</span> and <span className="font-mono">send</span>. Runtime faults propagate cleanly through structured <span className="font-mono">try / catch</span> blocks.
            </p>
          </div>
        </section>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between border-b border-slate-200 dark:border-slate-800 pb-5">
        <div>
          <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <span>Ecosystem Architecture</span>
            <span aria-hidden="true">·</span>
            <span>Clean-Room Independent Design</span>
          </div>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-50">
            Compiler Architecture & Multi-Module Blueprint
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400 max-w-3xl">
            Evaluation of Java-first, Truffle-first, and Hybrid IR-first architectures, paired with the Maven multi-module layout, CLI commands, and phased implementation roadmap.
          </p>
        </div>

        <button
          type="button"
          onClick={onOpenGitHub}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111827] text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
        >
          <span>github.com/atto-lang</span>
          <ExternalLink className="w-3.5 h-3.5" />
        </button>
      </div>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
          01. Compiler Architecture Comparison
        </h2>
        <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827]">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                <th className="py-2.5 px-4 font-medium">Architecture</th>
                <th className="py-2.5 px-4 font-medium">Advantages</th>
                <th className="py-2.5 px-4 font-medium">Trade-Offs</th>
                <th className="py-2.5 px-4 font-medium">Recommendation</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800/80">
              {ATTO_SPEC_V01.architectureComparison.map((row) => (
                <tr key={row.approach}>
                  <td className="py-3 px-4 text-xs font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                    {row.approach}
                  </td>
                  <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-400">
                    {row.pros}
                  </td>
                  <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-400">
                    {row.cons}
                  </td>
                  <td className="py-3 px-4 text-xs font-medium text-blue-600 dark:text-blue-400 whitespace-nowrap">
                    {row.verdict}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="space-y-3">
          <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
            02. Maven Multi-Module Repository Layout
          </h2>
          <pre className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#111827] text-xs font-mono leading-relaxed text-slate-800 dark:text-slate-200 overflow-x-auto">
            <code>{ATTO_SPEC_V01.mavenStructure}</code>
          </pre>
        </div>

        <div className="space-y-3">
          <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
            03. Implementation Milestones & CLI
          </h2>
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] divide-y divide-slate-200 dark:divide-slate-800">
            {ATTO_SPEC_V01.roadmapMilestones.map((m) => (
              <div key={m.phase} className="p-3.5 flex items-start justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                    <span className="font-mono">{m.phase}</span>
                    <span aria-hidden="true">·</span>
                    <span
                      className={
                        m.status === "Implemented"
                          ? "text-emerald-600 dark:text-emerald-400 font-medium"
                          : "text-amber-600 dark:text-amber-400 font-medium"
                      }
                    >
                      {m.status}
                    </span>
                  </div>
                  <div className="mt-0.5 text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {m.title}
                  </div>
                  <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
                    {m.detail}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
};
