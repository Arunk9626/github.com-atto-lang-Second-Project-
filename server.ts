import "dotenv/config";
import express from "express";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { GoogleGenAI, ThinkingLevel } from "@google/genai";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === "production";

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === "MY_GEMINI_API_KEY") {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  });
}

async function createServer() {
  const app = express();
  app.use(express.json({ limit: "1mb" }));

  app.get("/api/health", (_req, res) => {
    res.json({
      status: "ok",
      engine: "Atto-Lang Compiler & Runtime",
      aiConfigured: Boolean(
        process.env.GEMINI_API_KEY &&
          process.env.GEMINI_API_KEY !== "MY_GEMINI_API_KEY"
      ),
    });
  });

  app.post("/api/ai/assist", async (req, res) => {
    try {
      const { mode, sourceCode, diagnostics, targetLang, question } = req.body ?? {};
      if (typeof sourceCode !== "string" || sourceCode.length > 32000) {
        res.status(400).json({ error: "Invalid or oversized sourceCode payload." });
        return;
      }

      const ai = getGeminiClient();
      if (!ai) {
        res.status(503).json({
          error:
            "Gemini API key is not configured in Secrets. Atto-Lang core compilation, optimization, and execution continue to work 100% offline.",
        });
        return;
      }

      const safeMode =
        mode === "explain" ||
        mode === "optimize" ||
        mode === "fix" ||
        mode === "translate"
          ? mode
          : "explain";

      const systemInstruction = [
        "You are the optional Atto-Lang Compiler Developer Assistant.",
        "Atto-Lang is an independent AI programming language and neural-optimizing compiler that lowers source programs through AttoIR to x86-64 AVX2, ARM64 NEON, LLVM IR, CUDA, JVM Bytecode, Java 21, Python PyTorch, C++20, Rust, and WebAssembly.",
        "Be concise, precise, and technical. Never execute code automatically. Highlight potential tensor shape mismatches, operator fusion opportunities (GEMM + Bias + ReLU), and memory layout improvements.",
        "Respond in plain structured markdown under 280 words.",
      ].join(" ");

      const diagnosticText = Array.isArray(diagnostics) && diagnostics.length > 0
        ? `\nDiagnostics:\n${diagnostics.slice(0, 8).map((d: { severity?: string; message?: string; line?: number }) => `- [${d.severity ?? "error"}] line ${d.line ?? "?"}: ${d.message ?? ""}`).join("\n")}`
        : "\nDiagnostics: None (clean compile)";

      const prompt = [
        `Task Mode: ${safeMode}`,
        targetLang ? `Active Target: ${String(targetLang)}` : "",
        question ? `Developer Question: ${String(question).slice(0, 500)}` : "",
        diagnosticText,
        "\nAtto-Lang Source:\n```atto\n" + sourceCode + "\n```",
      ]
        .filter(Boolean)
        .join("\n");

      const response = await ai.models.generateContent({
        model: "gemini-4-hydrogen",
        contents: prompt,
        config: {
          systemInstruction,
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        },
      });

      res.json({
        reply: response.text ?? "No response returned by assistant.",
        model: "gemini-4-hydrogen",
      });
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : "Failed to reach Gemini assistant.";
      res.status(500).json({ error: message });
    }
  });

  app.get("/api/github/atto-lang", async (_req, res) => {
    try {
      const headers = {
        "User-Agent": "atto-lang-studio",
        Accept: "application/vnd.github+json",
      };

      const [orgRes, reposRes] = await Promise.all([
        fetch("https://api.github.com/users/atto-lang", { headers }),
        fetch(
          "https://api.github.com/users/atto-lang/repos?per_page=100&sort=updated",
          { headers }
        ),
      ]);

      if (!orgRes.ok) {
        res.status(orgRes.status).json({
          ok: false,
          status: orgRes.status,
          error: `GitHub returned HTTP ${orgRes.status} for atto-lang.`,
        });
        return;
      }

      const orgData = await orgRes.json();
      const reposData = reposRes.ok ? await reposRes.json() : [];
      const mappedRepos = Array.isArray(reposData)
        ? reposData.map((r: Record<string, unknown>) => ({
            id: r.id,
            name: r.name,
            fullName: r.full_name,
            visibility: r.visibility || (r.private ? "private" : "public"),
            description: r.description || "",
            htmlUrl: r.html_url,
            language: r.language || "Other",
            stars: Number(r.stargazers_count ?? 0),
            forks: Number(r.forks_count ?? 0),
            openIssues: Number(r.open_issues_count ?? 0),
            updatedAt: r.updated_at,
            pushedAt: r.pushed_at,
            defaultBranch: r.default_branch || "main",
          }))
        : [];

      // Ensure atto-spec is always available even if org has >100 repos
      if (!mappedRepos.some((r) => r.name === "atto-spec")) {
        const specRes = await fetch("https://api.github.com/repos/atto-lang/atto-spec", {
          headers,
        });
        if (specRes.ok) {
          const r = await specRes.json();
          mappedRepos.unshift({
            id: r.id,
            name: r.name,
            fullName: r.full_name,
            visibility: r.visibility || "public",
            description: r.description || "",
            htmlUrl: r.html_url,
            language: r.language || "JavaScript",
            stars: Number(r.stargazers_count ?? 0),
            forks: Number(r.forks_count ?? 0),
            openIssues: Number(r.open_issues_count ?? 0),
            updatedAt: r.updated_at,
            pushedAt: r.pushed_at,
            defaultBranch: r.default_branch || "main",
          });
        }
      }

      res.json({
        ok: true,
        status: orgRes.status,
        url: "https://github.com/atto-lang",
        checkedAt: new Date().toISOString(),
        profile: {
          login: orgData.login,
          name: orgData.name || "Atto-Lang",
          description: orgData.description || "",
          avatarUrl: orgData.avatar_url,
          htmlUrl: orgData.html_url,
          publicRepos: orgData.public_repos ?? mappedRepos.length,
          followers: orgData.followers ?? 0,
        },
        repos: mappedRepos,
      });
    } catch (err: unknown) {
      res.status(502).json({
        ok: false,
        status: 502,
        error:
          err instanceof Error
            ? err.message
            : "Unable to reach GitHub API.",
      });
    }
  });

  app.get("/api/github/atto-spec", async (req, res) => {
    try {
      const subPath = String(req.query.path ?? "").replace(/^\/+/, "").trim();
      const headers = {
        "User-Agent": "atto-lang-studio",
        Accept: "application/vnd.github+json",
      };

      const repoUrl = "https://api.github.com/repos/atto-lang/atto-spec";
      const contentsUrl = subPath
        ? `https://api.github.com/repos/atto-lang/atto-spec/contents/${subPath
            .split("/")
            .map(encodeURIComponent)
            .join("/")}`
        : "https://api.github.com/repos/atto-lang/atto-spec/contents";

      const [repoRes, contentsRes, pullsRes] = await Promise.all([
        fetch(repoUrl, { headers }),
        fetch(contentsUrl, { headers }),
        fetch(
          "https://api.github.com/repos/atto-lang/atto-spec/pulls?state=open&per_page=100",
          { headers }
        ),
      ]);

      if (!repoRes.ok) {
        res.status(repoRes.status).json({
          ok: false,
          error: `GitHub returned HTTP ${repoRes.status} for atto-lang/atto-spec.`,
        });
        return;
      }

      const repoData = await repoRes.json();
      const pullsData = pullsRes.ok ? await pullsRes.json() : [];
      const openPulls = Array.isArray(pullsData) ? pullsData.length : 0;
      const totalOpen = Number(repoData.open_issues_count ?? 0);
      const openIssuesOnly = Math.max(0, totalOpen - openPulls);

      let entries: { name: string; path: string; type: string; htmlUrl: string }[] = [];
      let fileContent = "";
      let activeFilePath = "";

      if (contentsRes.ok) {
        const contentsData = await contentsRes.json();
        if (Array.isArray(contentsData)) {
          entries = contentsData.map((item: Record<string, unknown>) => ({
            name: String(item.name ?? ""),
            path: String(item.path ?? ""),
            type: String(item.type ?? "file"),
            htmlUrl: String(item.html_url ?? ""),
          }));
        } else if (contentsData && typeof contentsData === "object") {
          activeFilePath = String(contentsData.path ?? subPath);
          if (contentsData.content) {
            fileContent = Buffer.from(String(contentsData.content), "base64")
              .toString("utf8")
              .slice(0, 12000);
          }
        }
      }

      if (!subPath && !fileContent) {
        const readmeRes = await fetch(
          "https://api.github.com/repos/atto-lang/atto-spec/readme",
          { headers }
        );
        if (readmeRes.ok) {
          const readmeData = await readmeRes.json();
          if (readmeData?.content) {
            activeFilePath = String(readmeData.path ?? "README.md");
            fileContent = Buffer.from(String(readmeData.content), "base64")
              .toString("utf8")
              .slice(0, 12000);
          }
        }
      }

      res.json({
        ok: true,
        repo: {
          name: repoData.name,
          fullName: repoData.full_name,
          visibility: repoData.visibility || "public",
          description:
            repoData.description ||
            "Canonical AttoLang language specification, including syntax, semantics, types, ownership, and concurrency.",
          htmlUrl: repoData.html_url,
          language: repoData.language || "JavaScript",
          stars: Number(repoData.stargazers_count ?? 0),
          forks: Number(repoData.forks_count ?? 0),
          issues: openIssuesOnly,
          pullRequests: openPulls,
          updatedAt: repoData.updated_at,
          pushedAt: repoData.pushed_at,
        },
        path: subPath,
        entries,
        activeFilePath,
        fileContent,
      });
    } catch (err: unknown) {
      res.status(502).json({
        ok: false,
        error:
          err instanceof Error ? err.message : "Failed to load atto-spec.",
      });
    }
  });

  app.get("/api/github/check", async (req, res) => {
    try {
      const rawUrl = String(req.query.url ?? "").trim();
      let parsed: URL;
      try {
        parsed = new URL(rawUrl);
      } catch {
        res.status(400).json({ ok: false, error: "Enter a valid https://github.com/atto-lang URL." });
        return;
      }

      if (
        parsed.protocol !== "https:" ||
        parsed.hostname !== "github.com" ||
        !parsed.pathname.toLowerCase().startsWith("/atto-lang")
      ) {
        res.status(400).json({
          ok: false,
          error: "Only https://github.com/atto-lang links can be verified here.",
        });
        return;
      }

      const parts = parsed.pathname.split("/").filter(Boolean);
      const headers = {
        "User-Agent": "atto-lang-studio",
        Accept: "application/vnd.github+json",
      };

      if (parts.length === 1) {
        const orgRes = await fetch("https://api.github.com/users/atto-lang", { headers });
        const orgJson = orgRes.ok ? await orgRes.json() : null;
        res.json({
          ok: orgRes.ok,
          status: orgRes.status,
          kind: "organization",
          url: "https://github.com/atto-lang",
          title: orgJson?.name || orgJson?.login || "atto-lang",
          description: orgJson?.description || "Atto-Lang GitHub Organization",
          publicRepos: orgJson?.public_repos ?? 0,
        });
        return;
      }

      const repoName = parts[1];
      const repoRes = await fetch(
        `https://api.github.com/repos/atto-lang/${encodeURIComponent(repoName)}`,
        { headers }
      );
      if (!repoRes.ok) {
        res.status(repoRes.status).json({
          ok: false,
          status: repoRes.status,
          url: rawUrl,
          error: `Repository atto-lang/${repoName} returned HTTP ${repoRes.status}.`,
        });
        return;
      }
      const repoJson = await repoRes.json();
      let readmePreview = "";
      const readmeRes = await fetch(
        `https://api.github.com/repos/atto-lang/${encodeURIComponent(repoName)}/readme`,
        { headers }
      );
      if (readmeRes.ok) {
        const readmeJson = await readmeRes.json();
        if (readmeJson?.content) {
          readmePreview = Buffer.from(
            String(readmeJson.content),
            "base64"
          )
            .toString("utf8")
            .slice(0, 3000);
        }
      }

      res.json({
        ok: true,
        status: repoRes.status,
        kind: "repository",
        url: repoJson.html_url,
        title: repoJson.full_name,
        description: repoJson.description || "",
        language: repoJson.language || "Mixed",
        stars: repoJson.stargazers_count ?? 0,
        readmePreview,
      });
    } catch (err: unknown) {
      res.status(502).json({
        ok: false,
        error: err instanceof Error ? err.message : "Failed to verify GitHub link.",
      });
    }
  });

  if (!isProduction) {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, "dist");
    app.use(express.static(distDir));
    app.get("/{*splat}", (_req, res) => {
      const indexHtml = path.join(distDir, "index.html");
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send("Build artifacts not found. Run npm run build first.");
      }
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Atto-Lang Studio server listening on http://0.0.0.0:${PORT}`);
  });
}

createServer();
