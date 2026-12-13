import React, { useCallback, useEffect, useMemo, useState } from "react";
import { ArrowLeft, CheckCircle2, ExternalLink, RefreshCw, Search, XCircle } from "lucide-react";
import { AttoSpecExplorer } from "./AttoSpecExplorer.tsx";

interface GitHubOrgProfile {
  login: string;
  name: string;
  description: string;
  avatarUrl: string;
  htmlUrl: string;
  publicRepos: number;
  followers: number;
}

interface GitHubRepo {
  id: number;
  name: string;
  fullName: string;
  visibility?: string;
  description: string;
  htmlUrl: string;
  language: string;
  stars: number;
  forks: number;
  openIssues?: number;
  updatedAt: string;
  defaultBranch: string;
}

interface LinkCheckOutcome {
  ok: boolean;
  status?: number;
  kind?: string;
  url?: string;
  title?: string;
  description?: string;
  language?: string;
  stars?: number;
  publicRepos?: number;
  readmePreview?: string;
  error?: string;
}

interface GitHubProjectViewProps {
  onBack: () => void;
}

export const GitHubProjectView: React.FC<GitHubProjectViewProps> = ({ onBack }) => {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [statusCode, setStatusCode] = useState<number | null>(null);
  const [checkedAt, setCheckedAt] = useState<string>("");
  const [profile, setProfile] = useState<GitHubOrgProfile | null>(null);
  const [repos, setRepos] = useState<GitHubRepo[]>([]);
  const [search, setSearch] = useState("");
  const [langFilter, setLangFilter] = useState("All");

  const [checkUrl, setCheckUrl] = useState("https://github.com/atto-lang");
  const [checkingLink, setCheckingLink] = useState(false);
  const [linkResult, setLinkResult] = useState<LinkCheckOutcome | null>(null);

  const loadOrganization = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const resp = await fetch("/api/github/atto-lang");
      const data = await resp.json();
      if (!resp.ok || !data.ok) {
        setStatusCode(data.status ?? resp.status);
        setError(data.error ?? "Failed to load Atto-Lang GitHub organization.");
      } else {
        setStatusCode(data.status);
        setCheckedAt(data.checkedAt);
        setProfile(data.profile);
        setRepos(data.repos ?? []);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Network error loading GitHub project.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadOrganization();
  }, [loadOrganization]);

  const handleVerifyLink = async (targetUrl?: string) => {
    const urlToCheck = (targetUrl ?? checkUrl).trim();
    if (!urlToCheck) return;
    setCheckUrl(urlToCheck);
    setCheckingLink(true);
    try {
      const resp = await fetch(`/api/github/check?url=${encodeURIComponent(urlToCheck)}`);
      const data = await resp.json();
      setLinkResult(data);
    } catch (err) {
      setLinkResult({
        ok: false,
        error: err instanceof Error ? err.message : "Failed to verify link.",
      });
    } finally {
      setCheckingLink(false);
    }
  };

  const languages = useMemo(() => {
    const counts = new Map<string, number>();
    for (const r of repos) {
      counts.set(r.language, (counts.get(r.language) ?? 0) + 1);
    }
    return [
      "All",
      ...Array.from(counts.entries())
        .sort((a, b) => b[1] - a[1])
        .slice(0, 7)
        .map(([lang]) => lang),
    ];
  }, [repos]);

  const filteredRepos = useMemo(() => {
    const q = search.trim().toLowerCase();
    return repos.filter((r) => {
      const matchesLang = langFilter === "All" || r.language === langFilter;
      const matchesQuery =
        !q ||
        r.name.toLowerCase().includes(q) ||
        r.description.toLowerCase().includes(q);
      return matchesLang && matchesQuery;
    });
  }, [repos, search, langFilter]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between border-b border-slate-200 dark:border-slate-800 pb-5">
        <div className="space-y-1">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to Workbench</span>
          </button>
          <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 pt-1">
            <span>GitHub Project Explorer</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono">https://github.com/atto-lang</span>
            {statusCode !== null && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-mono text-emerald-600 dark:text-emerald-400">
                  HTTP {statusCode} Verified
                </span>
              </>
            )}
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-50">
            {profile?.name || "Atto-Lang"} GitHub Repositories
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={loadOrganization}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111827] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
            <span>Refresh Live Data</span>
          </button>

          <a
            href="https://github.com/atto-lang"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-blue-600 hover:bg-blue-500 text-white whitespace-nowrap shrink-0"
          >
            <span>Open on GitHub</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
        </div>
      </div>

      {/* Interactive Link Verification Bar */}
      <section className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Live Link Checker & Repository Inspector
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              Verify https://github.com/atto-lang or inspect any repository path directly inside Atto-Lang.
            </p>
          </div>
          {checkedAt && (
            <span className="text-xs font-mono text-slate-500 dark:text-slate-400">
              Verified {new Date(checkedAt).toLocaleTimeString()}
            </span>
          )}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleVerifyLink();
          }}
          className="flex flex-col sm:flex-row gap-2"
        >
          <input
            type="url"
            value={checkUrl}
            onChange={(e) => setCheckUrl(e.target.value)}
            placeholder="https://github.com/atto-lang or https://github.com/atto-lang/atto-cli"
            className="flex-1 px-3 py-2 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F17] text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
          <button
            type="submit"
            disabled={checkingLink}
            className="px-4 py-2 text-xs font-semibold rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:opacity-90 whitespace-nowrap shrink-0 disabled:opacity-50"
          >
            {checkingLink ? "Checking..." : "Check & Inspect Link"}
          </button>
        </form>

        {linkResult && (
          <div
            className={`p-3.5 rounded-lg border text-xs space-y-2 ${
              linkResult.ok
                ? "border-emerald-300 dark:border-emerald-900/60 bg-emerald-50 dark:bg-emerald-950/20"
                : "border-red-300 dark:border-red-900/60 bg-red-50 dark:bg-red-950/20"
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 font-medium">
                {linkResult.ok ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                ) : (
                  <XCircle className="w-4 h-4 text-red-600 dark:text-red-400 shrink-0" />
                )}
                <span className="text-slate-900 dark:text-slate-100">
                  {linkResult.ok
                    ? `Link Active (HTTP ${linkResult.status}): ${linkResult.title}`
                    : linkResult.error}
                </span>
              </div>
              {linkResult.url && (
                <a
                  href={linkResult.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-blue-600 dark:text-blue-400 hover:underline font-mono"
                >
                  <span>Open URL</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              )}
            </div>
            {linkResult.description && (
              <p className="text-slate-700 dark:text-slate-300">{linkResult.description}</p>
            )}
            {linkResult.readmePreview && (
              <pre className="p-3 rounded border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B0F17] font-mono text-[11px] leading-relaxed overflow-x-auto max-h-56 text-slate-800 dark:text-slate-200">
                <code>{linkResult.readmePreview}</code>
              </pre>
            )}
          </div>
        )}
      </section>

      {/* Featured Canonical Language Specification Repository */}
      <AttoSpecExplorer />

      {/* Summary & Search */}
      {error ? (
        <div className="p-4 rounded-lg border border-red-300 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 text-sm text-red-700 dark:text-red-300">
          {error}
        </div>
      ) : loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {Array.from({ length: 6 }).map((_, idx) => (
            <div
              key={idx}
              className="h-32 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] animate-pulse"
            />
          ))}
        </div>
      ) : (
        <>
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="relative flex-1 max-w-md">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={`Filter ${repos.length} Atto-Lang repositories...`}
                className="w-full pl-9 pr-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111827] text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>

            <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg">
              {languages.map((lang) => (
                <button
                  key={lang}
                  type="button"
                  onClick={() => setLangFilter(lang)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    langFilter === lang
                      ? "bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-xs"
                      : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"
                  }`}
                >
                  {lang}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {filteredRepos.map((repo) => (
              <div
                key={repo.id}
                className="flex flex-col justify-between p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] space-y-3"
              >
                <div>
                  <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                    <span className="capitalize">{repo.visibility || "public"}</span>
                    <span className="font-mono tabular-nums">
                      {repo.language} · {repo.stars} · {repo.forks} · {repo.openIssues ?? 0}
                    </span>
                  </div>
                  <h3 className="mt-1 text-sm font-semibold text-slate-900 dark:text-slate-100 font-mono truncate">
                    {repo.name}
                  </h3>
                  <p className="mt-1 text-xs text-slate-600 dark:text-slate-400 line-clamp-2">
                    {repo.description || "Atto-Lang ecosystem repository."}
                  </p>
                </div>

                <div className="flex items-center justify-between pt-2 border-t border-slate-200 dark:border-slate-800 text-xs">
                  <button
                    type="button"
                    onClick={() => handleVerifyLink(repo.htmlUrl)}
                    className="font-medium text-blue-600 dark:text-blue-400 hover:underline"
                  >
                    Inspect README
                  </button>
                  <a
                    href={repo.htmlUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
                  >
                    <span>GitHub</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
};
