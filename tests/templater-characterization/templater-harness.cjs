const fs = require("node:fs");
const path = require("node:path");

const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;

const DEFAULT_IGNORED_DIRECTORIES = new Set([
  ".git",
  ".obsidian",
  "node_modules",
]);

function toVaultPath(value) {
  return value.split(path.sep).join("/");
}

function fromVaultPath(vaultRoot, value) {
  return path.join(vaultRoot, ...value.split("/"));
}

function walkFiles(root, options = {}) {
  const ignored = options.ignoredDirectories || DEFAULT_IGNORED_DIRECTORIES;
  const result = [];

  function visit(directory) {
    for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
      if (entry.isDirectory() && ignored.has(entry.name)) continue;

      const absolutePath = path.join(directory, entry.name);
      if (entry.isDirectory()) visit(absolutePath);
      if (entry.isFile()) result.push(absolutePath);
    }
  }

  visit(root);
  return result;
}

function parseFrontmatter(markdown) {
  const normalized = markdown.replace(/^\uFEFF/, "").replace(/\r\n/g, "\n");
  const match = normalized.match(/^---\n([\s\S]*?)\n---(?:\n|$)/);
  if (!match) return {};

  const frontmatter = {};
  const lines = match[1].split("\n");

  for (let index = 0; index < lines.length; index += 1) {
    const keyValue = lines[index].match(/^([A-Za-z0-9_-]+):(?:\s*(.*))?$/);
    if (!keyValue) continue;

    const [, key, rawValue = ""] = keyValue;
    const value = rawValue.trim();

    if (key === "aliases" && value === "") {
      const aliases = [];
      while (index + 1 < lines.length) {
        const aliasMatch = lines[index + 1].match(/^\s+-\s*(.*)$/);
        if (!aliasMatch) break;
        aliases.push(unquote(aliasMatch[1].trim()));
        index += 1;
      }
      frontmatter.aliases = aliases;
      continue;
    }

    if (key === "aliases" && value.startsWith("[") && value.endsWith("]")) {
      try {
        frontmatter.aliases = JSON.parse(value);
        continue;
      } catch {
        
      }
    }

    frontmatter[key] = coerceScalar(unquote(value));
  }

  return frontmatter;
}

function unquote(value) {
  if (
    (value.startsWith('"') && value.endsWith('"')) ||
    (value.startsWith("'") && value.endsWith("'"))
  ) {
    return value.slice(1, -1);
  }
  return value;
}

function coerceScalar(value) {
  if (/^-?\d+(?:\.\d+)?$/.test(value)) return Number(value);
  if (value === "true") return true;
  if (value === "false") return false;
  if (value === "null") return null;
  return value;
}

function extractTemplaterProgram(templateText) {
  const match = templateText.match(/^\s*<%\*([\s\S]*?)_?%>\s*$/);
  if (!match) throw new Error("Template does not contain one <%* ... %> program block");
  return match[1];
}

function createVaultSnapshot(vaultRoot) {
  const allFiles = walkFiles(vaultRoot);
  const markdownFiles = [];
  const frontmatterByPath = new Map();
  const contentByPath = new Map();
  const directoryPaths = new Set();

  for (const absolutePath of allFiles) {
    const relativePath = toVaultPath(path.relative(vaultRoot, absolutePath));
    let currentDirectory = path.posix.dirname(relativePath);
    while (currentDirectory && currentDirectory !== ".") {
      directoryPaths.add(currentDirectory);
      currentDirectory = path.posix.dirname(currentDirectory);
    }

    if (path.extname(absolutePath).toLowerCase() !== ".md") continue;

    const content = fs.readFileSync(absolutePath, "utf8");
    const file = {
      path: relativePath,
      basename: path.basename(absolutePath, path.extname(absolutePath)),
      extension: "md",
    };
    markdownFiles.push(file);
    contentByPath.set(relativePath, content);
    frontmatterByPath.set(relativePath, parseFrontmatter(content));
  }

  return {
    allFiles,
    contentByPath,
    directoryPaths: [...directoryPaths].sort(),
    frontmatterByPath,
    markdownFiles,
  };
}

function createTemplaterHarness(vaultRoot) {
  const resolvedRoot = path.resolve(vaultRoot);
  const snapshot = createVaultSnapshot(resolvedRoot);
  const readCache = new Map();

  class TFolder {
    constructor(folderPath) {
      this.path = folderPath;
      this.name = path.posix.basename(folderPath);
    }
  }

  const folders = snapshot.directoryPaths.map((folderPath) => new TFolder(folderPath));

  async function readVaultFile(vaultPath) {
    if (readCache.has(vaultPath)) return readCache.get(vaultPath);
    const content = fs.readFileSync(fromVaultPath(resolvedRoot, vaultPath), "utf8");
    readCache.set(vaultPath, content);
    return content;
  }

  async function runTemplate(options) {
    const promptValues = [options.name, options.itemId];
    const notices = [];
    const createdFiles = [];
    const templateText = fs.readFileSync(
      fromVaultPath(resolvedRoot, options.templatePath),
      "utf8",
    );
    const program = extractTemplaterProgram(templateText);

    function Notice(message) {
      notices.push(String(message));
    }

    const app = {
      metadataCache: {
        getFileCache(file) {
          return { frontmatter: snapshot.frontmatterByPath.get(file.path) || {} };
        },
      },
      vault: {
        adapter: {
          async exists(vaultPath) {
            return fs.existsSync(fromVaultPath(resolvedRoot, vaultPath));
          },
          async list(folderPath) {
            const absoluteFolder = fromVaultPath(resolvedRoot, folderPath);
            const entries = fs.readdirSync(absoluteFolder, { withFileTypes: true });
            return {
              files: entries
                .filter((entry) => entry.isFile())
                .map((entry) => path.posix.join(folderPath, entry.name))
                .sort(),
              folders: entries
                .filter((entry) => entry.isDirectory())
                .map((entry) => path.posix.join(folderPath, entry.name))
                .sort(),
            };
          },
          read: readVaultFile,
        },
        getAbstractFileByPath(vaultPath) {
          const absolutePath = fromVaultPath(resolvedRoot, vaultPath);
          if (!fs.existsSync(absolutePath) || !fs.statSync(absolutePath).isFile()) return null;
          return {
            path: vaultPath,
            basename: path.posix.basename(vaultPath, path.posix.extname(vaultPath)),
            extension: path.posix.extname(vaultPath).slice(1),
          };
        },
        getAllLoadedFiles() {
          return folders;
        },
        getMarkdownFiles() {
          return snapshot.markdownFiles;
        },
        async read(file) {
          if (snapshot.contentByPath.has(file.path)) {
            return snapshot.contentByPath.get(file.path);
          }
          return readVaultFile(file.path);
        },
      },
    };

    const tp = {
      file: {
        async create_new(content, name, openNew, targetFolder) {
          createdFiles.push({ content, name, openNew, targetFolder: targetFolder?.path || null });
        },
      },
      obsidian: { TFolder },
      system: {
        async prompt() {
          return promptValues.shift();
        },
        async suggester(_displayItems, actualItems) {
          if (options.suggestedPath) return options.suggestedPath;
          return actualItems[0];
        },
      },
    };

    const execute = new AsyncFunction("tp", "app", "Notice", "tR", program);
    await execute(tp, app, Notice, "");

    return { createdFiles, notices };
  }

  
  
  
  
  async function runMiniParser(options) {
    const hidden = new Set(options.hiddenPaths || []);
    const notices = [], warnings = [], creates = [], legacyCreates = [], createdFolders = [], outputDefaults = [];
    const program = extractTemplaterProgram(
      fs.readFileSync(fromVaultPath(resolvedRoot, MINI_PARSER_TEMPLATE), "utf8"),
    );
    const miniFolders = snapshot.directoryPaths.map((folderPath) => ({
      path: folderPath, name: path.posix.basename(folderPath), children: [],
    }));
    const folderByPath = new Map(miniFolders.map((folder) => [folder.path, folder]));
    const visibleMarkdown = snapshot.markdownFiles.filter((file) => !hidden.has(file.path));

    function Notice(message) {
      notices.push(String(message));
    }

    const app = {
      metadataCache: {
        getFileCache(file) {
          return { frontmatter: snapshot.frontmatterByPath.get(file.path) || {} };
        },
      },
      vault: {
        adapter: {
          async exists(vaultPath) {
            return !hidden.has(vaultPath) && fs.existsSync(fromVaultPath(resolvedRoot, vaultPath));
          },
          async list(folderPath) {
            const entries = fs.readdirSync(fromVaultPath(resolvedRoot, folderPath), { withFileTypes: true });
            return {
              files: entries.filter((entry) => entry.isFile())
                .map((entry) => path.posix.join(folderPath, entry.name)).sort(),
              folders: entries.filter((entry) => entry.isDirectory())
                .map((entry) => path.posix.join(folderPath, entry.name)).sort(),
            };
          },
          read: readVaultFile,
        },
        getAbstractFileByPath(vaultPath) {
          if (hidden.has(vaultPath)) return null;
          if (folderByPath.has(vaultPath)) return folderByPath.get(vaultPath);
          return visibleMarkdown.find((file) => file.path === vaultPath) || null;
        },
        getAllLoadedFiles() {
          return miniFolders;
        },
        getMarkdownFiles() {
          return visibleMarkdown;
        },
        async createFolder(folderPath) {
          createdFolders.push(folderPath);
        },
        async create(vaultPath, content) {
          creates.push({ path: vaultPath, content });
        },
      },
    };

    const tp = {
      file: {
        async create_new(content, name, openNew, targetFolder) {
          legacyCreates.push({ content, name, targetFolder: targetFolder?.path || null });
        },
      },
      system: {
        async prompt(message, initial) {
          if (message.includes("新物品名稱")) return options.name;
          if (message.includes("物品唯一 ID")) return options.itemId;
          if (message.includes("每批 OUTPUT")) { outputDefaults.push(initial); return initial; }
          if (message.includes("三級生產體系")) return initial;
          if (message.includes("配方 NOTE")) return "";
          throw new Error("Unexpected Mini Parser prompt: " + message);
        },
        async suggester(_labels, values, _unused, title) {
          if (values.includes("java") && values.includes("yaml")) return options.mode;
          if (values.includes("KEEP")) return "KEEP";
          if (values.includes("apply") && values.includes("cancel")) return "apply";
          if (title?.includes("新 BIO 建立資料夾")) {
            if (!options.folder || !values.includes(options.folder)) {
              throw new Error("Mini Parser asked for a folder without an evidence-backed answer: " + options.folder);
            }
            return options.folder;
          }
          if (title?.includes("BIO type")) return options.type;
          if (title?.includes("實際提供此配方")) return "";
          throw new Error("Unexpected Mini Parser suggester: " + title);
        },
      },
    };

    const consoleStub = {
      log() {},
      table() {},
      warn(label, list) {
        if (Array.isArray(list)) warnings.push(...list.map(String));
      },
    };
    const execute = new AsyncFunction("tp", "app", "Notice", "console", program);
    await execute(tp, app, Notice, consoleStub);
    return { creates, legacyCreates, createdFolders, notices, warnings, outputDefaults };
  }

  return { runTemplate, runMiniParser, snapshot };
}

const MINI_PARSER_TEMPLATE = "模板放置處/!模板-Mini Parser.md";

function isAuxiliaryPath(vaultPath) {
  return vaultPath.startsWith("@自動化BIO Preview/") || vaultPath.startsWith("開發資料/") || vaultPath.startsWith("tests/") ||
    /(?:^|\/)preview\//i.test(vaultPath) || /\.(?:preview|update-preview|formal-candidate)\.md$/i.test(vaultPath);
}



function resolveReference(snapshot, reference) {
  const raw = String(reference).trim();
  const link = raw.match(/^\[\[([^\]|]+)(?:\|[^\]]*)?\]\]$/);
  if (!link) return raw;
  const target = link[1].trim();
  const exact = snapshot.markdownFiles.filter((file) => file.path === target + ".md");
  const byName = target.includes("/") ? [] : snapshot.markdownFiles
    .filter((file) => file.basename === target && !isAuxiliaryPath(file.path));
  const matches = exact.length ? exact : byName;
  if (matches.length > 1) return "ambiguous:" + target;
  const id = matches.length ? snapshot.frontmatterByPath.get(matches[0].path)?.id : null;
  return id ? String(id) : "unresolved:" + target;
}

function recipeSignature(snapshot, markdown) {
  const frontmatter = parseFrontmatter(markdown);
  const allLines = markdown.replace(/\r\n/g, "\n").split("\n");
  const start = allLines.findIndex((line) => line.trim() === "### 常規");
  let end = allLines.length;
  for (let index = start + 1; start !== -1 && index < allLines.length; index += 1) {
    if (/^###\s+/.test(allLines[index])) { end = index; break; }
  }
  const lines = start === -1 ? [] : allLines.slice(start + 1, end).map((line) => line.trim());
  const machine = lines.map((line) => line.match(/\(Machine::\s*(.+?)\)\s*$/)?.[1]).find(Boolean);
  const materials = lines
    .map((line) => line.match(/^-\s*\[(item|drop|GEO)::\s*(.+?)\]\s*\(qty::\s*(\d+)\)/))
    .filter(Boolean)
    .map(([, field, reference, qty]) => [field, resolveReference(snapshot, reference), Number(qty)]);
  const routeOutput = lines.map((line) => line.match(/\[output::\s*(\d+)\]/)?.[1]).find(Boolean);
  return {
    type: frontmatter.type ?? "",
    id: frontmatter.id ?? "",
    level: frontmatter.level ?? "",
    
    output: routeOutput != null ? Number(routeOutput) : (frontmatter.output ?? ""),
    aliases: Array.isArray(frontmatter.aliases) ? [...frontmatter.aliases].map(String).sort()
      : frontmatter.aliases ? [String(frontmatter.aliases)] : [],
    machine: machine ? resolveReference(snapshot, machine) : "",
    materials,
  };
}

function compareRecipeSignatures(existing, generated) {
  return ["type", "id", "level", "output", "aliases", "machine", "materials"]
    .filter((key) => JSON.stringify(existing[key]) !== JSON.stringify(generated[key]))
    .map((key) => ({ key, existing: existing[key], generated: generated[key] }));
}

function findMarkdownById(snapshot, itemId) {
  for (const file of snapshot.markdownFiles) {
    const frontmatter = snapshot.frontmatterByPath.get(file.path) || {};
    if (frontmatter.id === itemId) {
      return {
        content: snapshot.contentByPath.get(file.path),
        file,
        frontmatter,
      };
    }
  }
  return null;
}

function parserOwnedSignature(markdown) {
  const frontmatter = parseFrontmatter(markdown);
  const normalized = markdown.replace(/\r\n/g, "\n");
  const allLines = normalized.split("\n");
  const regularHeading = allLines.findIndex((line) => line.trim() === "### 常規");
  let ownedLines = allLines;
  if (regularHeading !== -1) {
    let sectionEnd = allLines.length;
    for (let index = regularHeading + 1; index < allLines.length; index += 1) {
      if (/^###\s+/.test(allLines[index])) {
        sectionEnd = index;
        break;
      }
    }
    ownedLines = allLines.slice(regularHeading + 1, sectionEnd);
  }

  const significantLines = ownedLines
    .map((line) => line.trim())
    .filter((line) =>
      /(?:Machine|item|GEO|drop|qty|energy|interval|tickRate|capacity|entity|chance|environment|supply|deviation)::/.test(
        line,
      ),
    );

  return {
    type: frontmatter.type ?? "",
    id: frontmatter.id ?? "",
    level: frontmatter.level ?? "",
    output: frontmatter.output ?? "",
    aliases: Array.isArray(frontmatter.aliases)
      ? [...frontmatter.aliases].map(String).sort()
      : frontmatter.aliases
        ? [String(frontmatter.aliases)]
        : [],
    significantLines,
  };
}

function compareSignatures(existing, generated) {
  const keys = ["type", "id", "level", "output", "aliases", "significantLines"];
  const differences = [];
  for (const key of keys) {
    if (JSON.stringify(existing[key]) !== JSON.stringify(generated[key])) {
      differences.push({ key, existing: existing[key], generated: generated[key] });
    }
  }
  return differences;
}

module.exports = {
  MINI_PARSER_TEMPLATE,
  compareRecipeSignatures,
  compareSignatures,
  createTemplaterHarness,
  recipeSignature,
  findMarkdownById,
  parseFrontmatter,
  parserOwnedSignature,
};
