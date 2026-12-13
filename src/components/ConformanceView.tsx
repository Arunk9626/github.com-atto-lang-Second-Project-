import React, { useMemo, useState } from "react";
import { Play } from "lucide-react";
import { runAttoTestSuite } from "../compiler/tests.ts";
import { TestCaseResult } from "../compiler/types.ts";

export const ConformanceView: React.FC = () => {
  const [results, setResults] = useState<TestCaseResult[]>(() => runAttoTestSuite());
  const [category, setCategory] = useState<string>("All");

  const categories = ["All", "Lexer", "Parser", "Semantic", "Optimizer", "Codegen", "Runtime", "Negative"];

  const stats = useMemo(() => {
    const passed = results.filter((r) => r.passed).length;
    const failed = results.length - passed;
    const totalMs = Math.round(results.reduce((a, b) => a + b.durationMs, 0) * 100) / 100;
    return { total: results.length, passed, failed, totalMs };
  }, [results]);

  const filtered =
    category === "All" ? results : results.filter((r) => r.category === category);

  const handleRerun = () => {
    setResults(runAttoTestSuite());
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between border-b border-slate-200 dark:border-slate-800 pb-5">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-50">
            Compiler & Runtime Conformance Suite
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Live verification across all eight compiler stages, negative diagnostics, neural operator fusion, and deterministic actor execution.
          </p>
        </div>

        <button
          type="button"
          onClick={handleRerun}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-500 rounded-lg transition-colors whitespace-nowrap shrink-0"
        >
          <Play className="w-3.5 h-3.5" />
          <span>Run All Tests</span>
        </button>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827]">
          <div className="text-xs text-slate-500 dark:text-slate-400">Total Cases</div>
          <div className="mt-1 text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
            {stats.total}
          </div>
        </div>
        <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827]">
          <div className="text-xs text-slate-500 dark:text-slate-400">Passed</div>
          <div className="mt-1 text-2xl font-bold font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
            {stats.passed}
          </div>
        </div>
        <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827]">
          <div className="text-xs text-slate-500 dark:text-slate-400">Failed</div>
          <div className="mt-1 text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
            {stats.failed}
          </div>
        </div>
        <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827]">
          <div className="text-xs text-slate-500 dark:text-slate-400">Suite Duration</div>
          <div className="mt-1 text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
            {stats.totalMs} ms
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg w-fit">
        {categories.map((cat) => (
          <button
            key={cat}
            type="button"
            onClick={() => setCategory(cat)}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              category === cat
                ? "bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-xs"
                : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"
            }`}
          >
            {cat}
          </button>
        ))}
      </div>

      <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827]">
        <table className="w-full text-left border-collapse text-sm">
          <thead>
            <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
              <th className="py-2.5 px-4 font-medium">ID</th>
              <th className="py-2.5 px-4 font-medium">Stage</th>
              <th className="py-2.5 px-4 font-medium">Test Specification</th>
              <th className="py-2.5 px-4 font-medium">Observed Result</th>
              <th className="py-2.5 px-4 font-medium text-right">Time</th>
              <th className="py-2.5 px-4 font-medium text-right">Outcome</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200 dark:divide-slate-800/80">
            {filtered.map((t) => (
              <tr key={t.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors">
                <td className="py-2.5 px-4 font-mono text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap">
                  {t.id}
                </td>
                <td className="py-2.5 px-4 text-xs font-medium text-slate-700 dark:text-slate-300 whitespace-nowrap">
                  {t.category}
                </td>
                <td className="py-2.5 px-4 text-xs font-medium text-slate-900 dark:text-slate-100">
                  {t.name}
                </td>
                <td className="py-2.5 px-4 font-mono text-xs text-slate-600 dark:text-slate-400">
                  {t.detail}
                </td>
                <td className="py-2.5 px-4 font-mono text-xs tabular-nums text-right text-slate-500 dark:text-slate-400 whitespace-nowrap">
                  {t.durationMs} ms
                </td>
                <td className="py-2.5 px-4 text-xs font-semibold text-right whitespace-nowrap">
                  <span
                    className={
                      t.passed
                        ? "text-emerald-600 dark:text-emerald-400"
                        : "text-red-600 dark:text-red-400"
                    }
                  >
                    {t.passed ? "PASS" : "FAIL"}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};
