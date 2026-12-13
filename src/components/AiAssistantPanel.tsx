import React, { useState } from "react";
import { Sparkles, Send } from "lucide-react";
import { Diagnostic, TargetLanguageId } from "../compiler/types.ts";

interface AiAssistantPanelProps {
  sourceCode: string;
  diagnostics: Diagnostic[];
  activeTarget: TargetLanguageId;
  aiEnabled: boolean;
  onToggleAi: (enabled: boolean) => void;
}

export const AiAssistantPanel: React.FC<AiAssistantPanelProps> = ({
  sourceCode,
  diagnostics,
  activeTarget,
  aiEnabled,
  onToggleAi,
}) => {
  const [question, setQuestion] = useState("");
  const [reply, setReply] = useState<string>("");
  const [modelUsed, setModelUsed] = useState<string>("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string>("");

  const runAssist = async (mode: "explain" | "optimize" | "fix" | "translate", customQ?: string) => {
    if (!aiEnabled) return;
    setLoading(true);
    setError("");
    try {
      const resp = await fetch("/api/ai/assist", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode,
          sourceCode,
          diagnostics: diagnostics.map((d) => ({
            severity: d.severity,
            message: d.message,
            line: d.span.line,
          })),
          targetLang: activeTarget,
          question: customQ ?? question,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        setError(data.error ?? "Assistant request failed.");
      } else {
        setReply(data.reply ?? "");
        setModelUsed(data.model ?? "");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Network error reaching /api/ai/assist.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200 dark:border-slate-800">
        <div>
          <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Optional AI Developer Assistant
          </div>
          <p className="text-xs text-slate-600 dark:text-slate-400">
            Core Atto-Lang compilation, optimization, and execution never depend on external AI. Toggle on for code explanations or optimization advice.
          </p>
        </div>

        <button
          type="button"
          onClick={() => onToggleAi(!aiEnabled)}
          className={`px-3 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 ${
            aiEnabled
              ? "bg-blue-600 border-blue-600 text-white"
              : "bg-slate-100 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300"
          }`}
        >
          {aiEnabled ? "AI Enabled" : "AI Disabled (Offline Mode)"}
        </button>
      </div>

      {!aiEnabled ? (
        <div className="p-6 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B0F17] text-center space-y-2">
          <div className="text-sm font-medium text-slate-900 dark:text-slate-100">
            Offline Deterministic Mode Active
          </div>
          <p className="text-xs text-slate-600 dark:text-slate-400 max-w-md mx-auto">
            No external AI requests are permitted. Enable the assistant above if you want Gemini-powered explanations, diagnostic fix suggestions, or fusion reviews.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={loading}
              onClick={() => runAssist("explain")}
              className="px-3 py-1.5 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              Explain Program
            </button>
            <button
              type="button"
              disabled={loading}
              onClick={() => runAssist("optimize")}
              className="px-3 py-1.5 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              Suggest Neural Optimizations
            </button>
            <button
              type="button"
              disabled={loading}
              onClick={() => runAssist("fix")}
              className="px-3 py-1.5 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              Diagnose Errors
            </button>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (question.trim()) runAssist("explain", question.trim());
            }}
            className="flex gap-2"
          >
            <input
              type="text"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder="Ask about tensor shapes, operator fusion, or target lowering..."
              className="flex-1 px-3 py-2 text-xs rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B0F17] text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
            <button
              type="submit"
              disabled={loading || !question.trim()}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-500 rounded-md disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <Send className="w-3.5 h-3.5" />
              <span>Ask</span>
            </button>
          </form>

          {loading && (
            <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
              Analyzing Atto-Lang source and IR via server-side assistant...
            </div>
          )}

          {error && (
            <div className="p-3.5 rounded-lg border border-red-300 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 text-xs text-red-700 dark:text-red-300">
              {error}
            </div>
          )}

          {reply && !loading && (
            <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B0F17] space-y-2">
              <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                <Sparkles className="w-3.5 h-3.5 text-blue-500" />
                <span>Advisory Review</span>
                {modelUsed && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono">{modelUsed}</span>
                  </>
                )}
              </div>
              <pre className="whitespace-pre-wrap text-xs leading-relaxed font-sans text-slate-800 dark:text-slate-200">
                {reply}
              </pre>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
