import { LocalStorage } from "@raycast/api";
import { GoogleGenAI, ThinkingLevel } from "@google/genai";
import { execSync } from "child_process";

const GEMINI_API_KEY_STORAGE = "geminiApiKey";

export type CommitWithDiff = {
  hash: string;
  message: string;
  diff: string;
  filesChanged: number;
};

export async function getGeminiApiKey(): Promise<string | null> {
  const key = await LocalStorage.getItem<string>(GEMINI_API_KEY_STORAGE);
  return key || null;
}

export async function setGeminiApiKey(key: string): Promise<void> {
  await LocalStorage.setItem(GEMINI_API_KEY_STORAGE, key);
}

export async function removeGeminiApiKey(): Promise<void> {
  await LocalStorage.removeItem(GEMINI_API_KEY_STORAGE);
}

function getCommitFilesCount(repoPath: string, commitHash: string): number {
  try {
    const output = execSync(`git show --stat --format="" "${commitHash}" | tail -1`, {
      cwd: repoPath,
      encoding: "utf-8",
      timeout: 10000,
    });
    const match = output.match(/(\d+) files? changed/);
    return match ? parseInt(match[1], 10) : 0;
  } catch {
    return 0;
  }
}

function fetchSmallCommitDiff(repoPath: string, commitHash: string): string {
  try {
    const output = execSync(`git show --stat --patch --no-color "${commitHash}" | head -500`, {
      cwd: repoPath,
      encoding: "utf-8",
      timeout: 30000,
      maxBuffer: 1024 * 1024,
    });
    return output;
  } catch {
    return "";
  }
}

function fetchMediumCommitDiff(repoPath: string, commitHash: string): string {
  try {
    const stat = execSync(`git show --stat --format="%s" "${commitHash}"`, {
      cwd: repoPath,
      encoding: "utf-8",
      timeout: 10000,
    });

    const diffOutput = execSync(`git show --patch --no-color "${commitHash}" | head -200`, {
      cwd: repoPath,
      encoding: "utf-8",
      timeout: 30000,
      maxBuffer: 512 * 1024,
    });

    return `${stat}\n\n--- Truncated diff (first 200 lines) ---\n${diffOutput}`;
  } catch {
    return "";
  }
}

function fetchLargeCommitSummary(repoPath: string, commitHash: string, message: string): string {
  try {
    const stat = execSync(`git show --stat --format="" "${commitHash}"`, {
      cwd: repoPath,
      encoding: "utf-8",
      timeout: 10000,
    });

    return `Commit: ${message}\n\nFiles changed:\n${stat}\n\n(Diff content omitted due to large number of files)`;
  } catch {
    return `Commit: ${message}\n\n(Could not fetch file list)`;
  }
}

export function fetchCommitDiff(repoPath: string, commitHash: string, message: string): CommitWithDiff {
  const filesChanged = getCommitFilesCount(repoPath, commitHash);

  let diff: string;

  if (filesChanged < 5) {
    diff = fetchSmallCommitDiff(repoPath, commitHash);
  } else if (filesChanged < 20) {
    diff = fetchMediumCommitDiff(repoPath, commitHash);
  } else {
    diff = fetchLargeCommitSummary(repoPath, commitHash, message);
  }

  return {
    hash: commitHash,
    message,
    diff,
    filesChanged,
  };
}

export async function generateDescription(commits: CommitWithDiff[], apiKey: string): Promise<string> {
  const ai = new GoogleGenAI({ apiKey });

  const commitContext = commits
    .map(
      (c, i) => `
=== Commit ${i + 1} ===
Hash: ${c.hash}
Message: ${c.message}
Files changed: ${c.filesChanged}

${c.diff}
`,
    )
    .join("\n\n");

  const prompt = `Analyze the following git commits and generate a plain text bullet-point summary of the work completed. Write as if describing the work to a project manager or client.

Requirements:
- Plain text only, NO markdown, NO HTML, NO XML, NO formatting symbols
- Use simple bullet points with just a dash and space at the start of each line (e.g., "- Added feature X")
- Total length must be between 600-700 characters
- Focus on the "what" and "why", not implementation details
- Use action verbs (Added, Fixed, Updated, Refactored, etc.)
- Do not include commit hashes or technical jargon
- If commits are related, group them into a single coherent point

Commits to analyze:
${commitContext}

Generate the plain text bullet-point summary:`;

  const response = await ai.models.generateContent({
    model: "gemini-3-flash-preview",
    contents: prompt,
    config: {
      thinkingConfig: {
        thinkingLevel: ThinkingLevel.LOW,
        includeThoughts: false,
      },
    },
  });

  return response.text || "";
}
