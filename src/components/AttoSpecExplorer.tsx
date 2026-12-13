import React, { useCallback, useEffect, useState } from "react";
import { ChevronRight, ExternalLink, FileText, Folder, RefreshCw } from "lucide-react";

interface AttoSpecRepo {
  name: string;
  fullName: string;
  visibility: string;
  description: string;
  htmlUrl: string;
  language: string;
  stars: number;
  forks: number;
  issues: number;
  pullRequests: number;
  updatedAt: string;
  pushedAt: string;
}

interface AttoSpecEntry {
  name: string;
  path: string;
  type: string;
  htmlUrl: string;
}

function formatRelativeDate(iso?: string): string {
  if (!iso) return "Updated recently";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "Updated recently";
  return `Updated ${date.toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
  })}`;
}

export const AttoSpecExplorer: React.FC = () => {
  const [repo, setRepo] = useState<AttoSpecRepo | null>(null);
  const [currentPath, setCurrentPath] = useState<string>("");
  const [entries, setEntries] = useState<AttoSpecEntry[]>([]);
  const [activeFilePath, setActiveFilePath] = useState<string>("");
  const [fileContent, setFileContent] = useState<string>("");
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string>("");
  const [expandedBrowser, setExpandedBrowser] = useState<boolean>(false);

  const fetchSpecPath = useCallback(async (targetPath: string) => {
    setLoading(true);
    setError("");
    try {
      const qs = targetPath ? `?path=${encodeURIComponent(targetPath)}` : "";
      const resp = await fetch(`/api/github/atto-spec${qs}`);
      const data = await resp.json();
      if (!resp.ok || !data.ok) {
        setError(data.error ?? "Unable to load atto-spec repository.");
      } else {
        setRepo(data.repo);
        setCurrentPath(data.path ?? "");
        if (Array.isArray(data.entries) && data.entries.length > 0) {
          setEntries(data.entries);
        }
        if (data.activeFilePath) {
          setActiveFilePath(data.activeFilePath);
          setFileContent(data.fileContent ?? "");
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Network error loading atto-spec.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchSpecPath("");
  }, [fetchSpecPath]);

  const pathSegments = currentPath ? currentPath.split("/").filter(Boolean) : [];

  const displayRepo: AttoSpecRepo = repo ?? {
    name: "atto-spec",
    fullName: "atto-lang/atto-spec",
    visibility: "public",
    description:
      "Canonical AttoLang language specification, including syntax, semantics, types, ownership, and concurrency.",
    htmlUrl: "https://github.com/atto-lang/atto-spec",
    language: "JavaScript",
    stars: 0,
    forks: 0,
    issues: 28,
    pullRequests: 9,
    updatedAt: "",
    pushedAt: "",
  };

  return (
    <section className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] overflow-hidden">
      <div className="p-5 flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div className="space-y-1.5 min-w-0">
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <span className="font-mono font-semibold text-base text-slate-900 dark:text-slate-100">
              {displayRepo.name}
            </span>
            <span aria-hidden="true">·</span>
            <span className="capitalize">{displayRepo.visibility}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono">github.com/{displayRepo.fullName}</span>
          </div>

          <p className="text-sm text-slate-700 dark:text-slate-300 max-w-3xl">
            {displayRepo.description}
          </p>

          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums pt-1">
            <span>{displayRepo.language}</span>
            <span aria-hidden="true">·</span>
            <span>{displayRepo.stars} stars</span>
            <span aria-hidden="true">·</span>
            <span>{displayRepo.forks} forks</span>
            <span aria-hidden="true">·</span>
            <span>{displayRepo.issues} issues</span>
            <span aria-hidden="true">·</span>
            <span>{displayRepo.pullRequests} PRs</span>
            <span aria-hidden="true">·</span>
            <span className="font-sans">
              {formatRelativeDate(displayRepo.pushedAt || displayRepo.updatedAt)}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setExpandedBrowser((v) => !v)}
            className="px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F17] text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
          >
            {expandedBrowser ? "Hide Spec Files" : "Browse atto-spec Files"}
          </button>

          <button
            type="button"
            onClick={() => fetchSpecPath(currentPath)}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
            <span>Sync</span>
          </button>

          <a
            href={displayRepo.htmlUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-blue-600 hover:bg-blue-500 text-white whitespace-nowrap shrink-0"
          >
            <span>Open Repo</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
        </div>
      </div>

      {error && (
        <div className="px-5 pb-4 text-xs text-red-600 dark:text-red-400">
          {error}
        </div>
      )}

      {expandedBrowser && (
        <div className="border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0B0F17] p-5 space-y-4">
          {/* Breadcrumb path navigation */}
          <div className="flex flex-wrap items-center gap-1.5 text-xs font-mono">
            <button
              type="button"
              onClick={() => fetchSpecPath("")}
              className="text-blue-600 dark:text-blue-400 hover:underline font-semibold"
            >
              atto-spec
            </button>
            {pathSegments.map((seg, idx) => {
              const segPath = pathSegments.slice(0, idx + 1).join("/");
              return (
                <React.Fragment key={segPath}>
                  <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
                  <button
                    type="button"
                    onClick={() => fetchSpecPath(segPath)}
                    className="text-blue-600 dark:text-blue-400 hover:underline"
                  >
                    {seg}
                  </button>
                </React.Fragment>
              );
            })}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            {/* Directory / File List */}
            <div className="lg:col-span-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] divide-y divide-slate-200 dark:divide-slate-800 max-h-80 overflow-y-auto">
              {currentPath && (
                <button
                  type="button"
                  onClick={() => {
                    const parent = pathSegments.slice(0, -1).join("/");
                    fetchSpecPath(parent);
                  }}
                  className="w-full px-3 py-2 text-left text-xs font-mono text-slate-500 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800/50"
                >
                  .. (parent directory)
                </button>
              )}
              {entries.map((entry) => (
                <button
                  key={entry.path}
                  type="button"
                  onClick={() => fetchSpecPath(entry.path)}
                  className={`w-full px-3 py-2 flex items-center gap-2 text-left text-xs font-mono transition-colors ${
                    activeFilePath === entry.path
                      ? "bg-blue-600/10 text-blue-600 dark:text-blue-400"
                      : "text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800/50"
                  }`}
                >
                  {entry.type === "dir" ? (
                    <Folder className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                  ) : (
                    <FileText className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  )}
                  <span className="truncate">{entry.name}</span>
                </button>
              ))}
            </div>

            {/* File Content Viewer */}
            <div className="lg:col-span-8 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] overflow-hidden flex flex-col">
              <div className="px-3.5 py-2 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs font-mono text-slate-600 dark:text-slate-400">
                <span>{activeFilePath || "Select a file from atto-spec"}</span>
                {loading && <span>Loading...</span>}
              </div>
              <pre className="p-4 text-xs font-mono leading-relaxed text-slate-800 dark:text-slate-200 overflow-x-auto max-h-72">
                <code>{fileContent || "Select a specification document to inspect its contents."}</code>
              </pre>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
