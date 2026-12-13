import React, { useState } from "react";
import { Check, Copy } from "lucide-react";
import { TARGET_LANGUAGES } from "../compiler/codegen.ts";
import { CompilationOutput, TargetLanguageId } from "../compiler/types.ts";

interface TargetsMatrixViewProps {
  compilation: CompilationOutput;
  activeTarget: TargetLanguageId;
  onSelectTarget: (id: TargetLanguageId) => void;
}

export const TargetsMatrixView: React.FC<TargetsMatrixViewProps> = ({
  compilation,
  activeTarget,
  onSelectTarget,
}) => {
  const [categoryFilter, setCategoryFilter] = useState<string>("All");
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const categories = ["All", "Machine Code", "GPU / IR", "Systems", "Managed / AI"];
  const filtered =
    categoryFilter === "All"
      ? TARGET_LANGUAGES
      : TARGET_LANGUAGES.filter((t) => t.category === categoryFilter);

  const handleCopy = async (id: TargetLanguageId, code: string) => {
    await navigator.clipboard.writeText(code);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1500);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between border-b border-slate-200 dark:border-slate-800 pb-5">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-50">
            Multi-Language & Machine Code Targets
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400 max-w-2xl">
            Atto-Lang lowers a single typed AttoIR graph into nine native, GPU, systems, and managed targets simultaneously—supporting broader target coverage than single-VM languages.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg">
          {categories.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategoryFilter(cat)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                categoryFilter === cat
                  ? "bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-xs"
                  : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {filtered.map((meta) => {
          const code = compilation.generatedCode[meta.id] ?? "";
          const isSelected = activeTarget === meta.id;
          return (
            <div
              key={meta.id}
              className={`flex flex-col rounded-lg border transition-colors bg-white dark:bg-[#111827] ${
                isSelected
                  ? "border-blue-500/70"
                  : "border-slate-200 dark:border-slate-800"
              }`}
            >
              <div className="flex items-start justify-between gap-4 px-4 py-3 border-b border-slate-200 dark:border-slate-800">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                    <span>{meta.category}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono">{meta.extension}</span>
                  </div>
                  <h2 className="mt-0.5 text-base font-semibold text-slate-900 dark:text-slate-100 truncate">
                    {meta.name}
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
                    {meta.description}
                  </p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleCopy(meta.id, code)}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
                  >
                    {copiedId === meta.id ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-500" />
                        <span>Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        <span>Copy</span>
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => onSelectTarget(meta.id)}
                    className={`px-2.5 py-1.5 text-xs font-medium rounded-md whitespace-nowrap shrink-0 transition-colors ${
                      isSelected
                        ? "bg-blue-600 text-white"
                        : "bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700"
                    }`}
                  >
                    {isSelected ? "Active" : "Inspect"}
                  </button>
                </div>
              </div>

              <pre className="p-4 text-xs leading-relaxed font-mono text-slate-800 dark:text-slate-200 overflow-x-auto max-h-64 bg-slate-50/60 dark:bg-[#0B0F17] rounded-b-lg">
                <code>{code}</code>
              </pre>
            </div>
          );
        })}
      </div>
    </div>
  );
};
