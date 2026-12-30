#!/usr/bin/env node
// Live monitor for the Claude Code agents working in this repository.
// Tails the session transcripts in ~/.claude/projects/<repo>/ and the git working tree,
// and streams both to a local web page over Server-Sent Events. No dependencies.
//
// Usage: node tools/agent-monitor/server.mjs   then open http://localhost:4545

import http from "node:http";
import crypto from "node:crypto";
import net from "node:net";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { execFile } from "node:child_process";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(HERE, "..", "..");
const PORT = Number(process.env.MONITOR_PORT || 4545);
const HOST = process.env.MONITOR_HOST || "0.0.0.0";
const PROJECTS_DIR = path.join(
  os.homedir(),
  ".claude",
  "projects",
  REPO_ROOT.replace(/[^a-zA-Z0-9]/g, "-"),
);
const AGY_BRAIN_DIR = path.join(os.homedir(), ".gemini", "antigravity", "brain");
const LOOKBACK_MS = Number(process.env.MONITOR_LOOKBACK_HOURS || 12) * 3_600_000;
const ACTIVE_MS = 25_000;
const TURN_ACTIVE_MS = 180_000;
const MAX_EVENTS = 1500;
const SNAPSHOT_EVENTS = 400;
const MAX_DIFF_BYTES = 200_000;

/** @type {Map<string, {offset: number, partial: string, agentKey: string}>} */
const tailedFiles = new Map();
/** @type {Map<string, any>} */
const agents = new Map();
const events = [];
const pendingTools = new Map();
const seenToolIds = new Set();
const clients = new Set();
let eventSeq = 0;
let gitFiles = [];
let gitSignature = "";
const CHAT_FILE = path.join(REPO_ROOT, ".team", "channels", "geral.jsonl");
const MAX_CHAT = 500;
const chat = [];
const chatState = { offset: 0, partial: "" };

const clip = (text, max) => {
  const flat = String(text ?? "").replace(/\s+/g, " ").trim();
  return flat.length > max ? `${flat.slice(0, max - 1)}…` : flat;
};
// Like clip, but keeps line breaks (tool output) and caps the number of lines.
const clipBlock = (text, max, maxLines = 25) => {
  let lines = String(text ?? "").replace(/\r/g, "").trim().split("\n");
  const extra = lines.length > maxLines ? lines.length - maxLines : 0;
  lines = lines.slice(0, maxLines);
  let out = lines.join("\n");
  if (out.length > max) out = `${out.slice(0, max - 1)}…`;
  return extra ? `${out}\n… (+${extra} linhas)` : out;
};

const displayPath = (filePath) => {
  if (!filePath) return "";
  const rel = path.relative(REPO_ROOT, filePath);
  if (!rel.startsWith("..") && !path.isAbsolute(rel)) return rel || ".";
  return filePath.replace(os.homedir(), "~");
};

const isRepoPath = (filePath) => {
  if (!filePath) return false;
  const rel = path.relative(REPO_ROOT, filePath);
  return !rel.startsWith("..") && !path.isAbsolute(rel);
};

function describeTool(name, input = {}) {
  switch (name) {
    case "Read":
    case "read_file":
      return { verb: "lendo", target: displayPath(input.file_path || input.Path) };
    case "Write":
    case "write_file":
      return { verb: "escrevendo", target: displayPath(input.file_path || input.Path) };
    case "Edit":
    case "MultiEdit":
    case "NotebookEdit":
    case "edit_file":
      return { verb: "editando", target: displayPath(input.file_path || input.notebook_path || input.Path) };
    case "Bash":
    case "run_command":
      return { verb: "rodando", target: clip(input.command || input.CommandLine, 300), note: input.description || input.toolSummary };
    case "Glob":
      return { verb: "procurando arquivos", target: input.pattern };
    case "Grep":
      return { verb: "buscando no código", target: input.pattern };
    case "WebSearch":
    case "search_web":
      return { verb: "pesquisando na web", target: input.query };
    case "WebFetch":
      return { verb: "abrindo página", target: input.url };
    case "Agent":
    case "Task":
    case "invoke_subagent":
      return {
        verb: "chamando agente",
        target: `${input.subagent_type || input.TypeName || "agente"} — ${input.description || input.Role || ""}`,
      };
    case "SendMessage":
    case "send_message":
      return { verb: "mandando mensagem para", target: input.to || input.Recipient };
    case "SubagentHandback":
      return { verb: "entregou o resultado", target: "" };
    case "TodoWrite":
    case "TaskCreate":
    case "TaskUpdate":
    case "update_steps":
      return { verb: "atualizando tarefas", target: "" };
    case "update_focus":
      return { verb: "focado em", target: clip(input.focus, 140) };
    case "manage_subagents":
      return { verb: "verificando subagentes", target: input.Action || "" };
    default:
      return { verb: name, target: clip(JSON.stringify(input), 160) };
  }
}

const contentBlocks = (record) =>
  Array.isArray(record?.message?.content) ? record.message.content : [];

const resultText = (block) => {
  if (typeof block.content === "string") return block.content;
  if (Array.isArray(block.content)) {
    return block.content.map((part) => (part.type === "text" ? part.text : "")).join(" ");
  }
  return "";
};

function broadcast(payload) {
  const frame = `data: ${JSON.stringify(payload)}\n\n`;
  for (const res of clients) res.write(frame);
}

function pushEvent(agent, at, fields) {
  const event = { id: ++eventSeq, at, agent: agent.key, ...fields };
  events.push(event);
  if (events.length > MAX_EVENTS) events.splice(0, events.length - MAX_EVENTS);
  broadcast({ type: "event", event });
  return event;
}

function touchAgent(agent, at) {
  agent.lastAt = Math.max(agent.lastAt || 0, at);
  agent.startedAt = Math.min(agent.startedAt || at, at);
}

function unwrapArg(val) {
  if (typeof val !== "string") return val;
  if (val.startsWith('"') && val.endsWith('"')) {
    try { return JSON.parse(val); } catch { return val; }
  }
  return val;
}

function cleanArgs(raw = {}) {
  const out = {};
  for (const [k, v] of Object.entries(raw)) out[k] = unwrapArg(v);
  return out;
}

const agyRoles = new Map();

function inferRoleFromText(text) {
  if (!text) return null;
  const s = String(text);
  const m1 = /agente\s+`?(produto|design|backend|frontend|qa|seguranca|devops|seo|mobile|android|ios|push|dba)`?/i.exec(s);
  if (m1) return m1[1].toLowerCase();
  const m2 = /\(`(produto|design|backend|frontend|qa|seguranca|devops|seo|mobile|android|ios|push|dba)`\)/i.exec(s);
  if (m2) return m2[1].toLowerCase();
  const m3 = /chat\s+--\s+post\s+(produto|design|backend|frontend|qa|seguranca|devops|seo|mobile|android|ios|push|dba)\b/i.exec(s);
  if (m3) return m3[1].toLowerCase();
  const m4 = /\.claude\/agents\/(produto|design|backend|frontend|qa|seguranca|devops|seo|mobile|android|ios|push|dba)\.md/i.exec(s);
  if (m4) return m4[1].toLowerCase();
  return null;
}

function ingestRecord(agent, record) {
  const at = record.timestamp ? Date.parse(record.timestamp)
    : record.created_at ? Date.parse(record.created_at) : Date.now();

  if (record.type === "SYSTEM_MESSAGE" || record.type === "USER_INPUT") {
    touchAgent(agent, at);
    agent.inTurn = true;
    agent._runningBgTask = false;
    if (typeof record.content === "string") {
      if (/sender=[a-f0-9-]{36}/i.test(record.content) && !/sender=[a-f0-9-]{36}\/task-/i.test(record.content)) {
        agent.kind = "subagent";
      }
      const role = inferRoleFromText(record.content);
      if (role && (agent.name === "lider" || agent.name === "subagente")) {
        agent.kind = "subagent";
        agent.name = role;
      }
    }
    if (!agent.current || agent.current === "escreveu uma resposta") {
      agent.current = "analisando instrução…";
    }
    return;
  }

  if (record.type === "PLANNER_RESPONSE") {
    touchAgent(agent, at);
    if (record.model && !agent.model) agent.model = record.model;
    const calls = Array.isArray(record.tool_calls) ? record.tool_calls : [];
    if (calls.length > 0) {
      agent.inTurn = true;
      for (const call of calls) {
        const input = cleanArgs(call.args);
        const description = describeTool(call.name, input);
        agent.toolCount += 1;
        agent.current = `${description.verb} ${description.target}`.trim();
        agent.lastKind = "tool";
        if (agent.name === "lider" && agent.kind === "subagent") {
          const inferred = inferRoleFromText(input.CommandLine || input.Path || "");
          if (inferred) agent.name = inferred;
        }
        if (["write_file", "edit_file"].includes(call.name) && isRepoPath(input.Path)) {
          agent.filesTouched.add(displayPath(input.Path));
        }
        if (call.name === "invoke_subagent" && input.TypeName) {
          agent._pendingSubagents = agent._pendingSubagents || [];
          agent._pendingSubagents.push({ name: String(input.TypeName).toLowerCase(), task: input.Role || "" });
        }
        if (call.name === "send_message" && input.Recipient) {
          const convId = String(input.Recipient).trim();
          const role = inferRoleFromText(input.Message);
          if (role) {
            agyRoles.set(convId, { name: role, task: agyRoles.get(convId)?.task || "" });
            const sub = agents.get(`agy:${convId}`);
            if (sub) {
              sub.kind = "subagent";
              sub.name = role;
            }
          }
        }
        const toolLabel = call.name === "edit_file" ? "Edit" : call.name === "write_file" ? "Write" : call.name;
        pushEvent(agent, at, { kind: "tool", tool: toolLabel, ...description, status: "ok" });
      }
    } else if (agent._runningBgTask) {
      agent.inTurn = true;
      agent.lastKind = "tool";
    } else {
      agent.inTurn = false;
      agent.lastKind = "text";
      agent.current = "escreveu uma resposta";
    }
    return;
  }

  if (record.type === "GENERIC") {
    touchAgent(agent, at);
    agent.inTurn = true;
    agent._runningBgTask = record.status === "RUNNING";
    if (agent._pendingSubagents?.length && typeof record.content === "string") {
      const match = /"conversationId":\s*"([a-f0-9-]+)"/.exec(record.content);
      if (match) {
        const meta = agent._pendingSubagents.shift();
        const convId = match[1];
        agyRoles.set(convId, meta);
        const sub = agents.get(`agy:${convId}`);
        if (sub) {
          sub.kind = "subagent";
          sub.name = meta.name;
          sub.task = meta.task;
        }
      }
    }
    return;
  }

  if (record.type === "assistant") {
    touchAgent(agent, at);
    if (record.message?.model && !agent.model) agent.model = record.message.model;
    for (const block of contentBlocks(record)) {
      if (block.type === "tool_use") {
        if (seenToolIds.has(block.id)) continue;
        seenToolIds.add(block.id);
        const description = describeTool(block.name, block.input);
        agent.toolCount += 1;
        agent.current = `${description.verb} ${description.target}`.trim();
        agent.lastKind = block.name === "SubagentHandback" ? "handback" : "tool";
        if (block.name === "SubagentHandback" && block.input?.message) {
          pushEvent(agent, at, { kind: "text", text: clip(block.input.message, 1200) });
        }
        if (["Write", "Edit", "MultiEdit"].includes(block.name) && isRepoPath(block.input?.file_path)) {
          agent.filesTouched.add(displayPath(block.input.file_path));
        }
        const event = pushEvent(agent, at, {
          kind: "tool",
          tool: block.name,
          ...description,
          status: "pending",
        });
        pendingTools.set(block.id, event);
      } else if (block.type === "text" && block.text?.trim()) {
        agent.lastKind = "text";
        agent.current = "escreveu uma resposta";
        pushEvent(agent, at, { kind: "text", text: clip(block.text, 600) });
      } else if (block.type === "thinking") {
        agent.lastKind = "thinking";
        agent.current = "pensando…";
      }
    }
    return;
  }

  if (record.type === "user") {
    for (const block of contentBlocks(record)) {
      if (block.type !== "tool_result") continue;
      touchAgent(agent, at);
      const event = pendingTools.get(block.tool_use_id);
      if (!event) continue;
      pendingTools.delete(block.tool_use_id);
      const text = resultText(block);
      if (block.is_error) {
        const denied = /permission|denied|not allowed|rejected/i.test(text);
        event.status = denied ? "denied" : "error";
        event.detail = clip(text, 400);
        agent.errors += 1;
      } else {
        event.status = "ok";
        if (text.trim()) event.output = clipBlock(text, 1200);
      }
      event.doneAt = at;
      broadcast({ type: "event-update", event });
    }
  }
}

function agentFor(filePath) {
  if (filePath.startsWith(AGY_BRAIN_DIR + path.sep)) {
    const convId = path.basename(path.dirname(path.dirname(path.dirname(filePath))));
    const key = `agy:${convId}`;
    if (agents.has(key)) return agents.get(key);
    const meta = agyRoles.get(convId);
    const agent = {
      key,
      kind: meta ? "subagent" : "lead",
      name: meta?.name || "lider",
      task: meta?.task || `sessão ${convId.slice(0, 8)}`,
      model: "",
      startedAt: 0,
      lastAt: 0,
      toolCount: 0,
      errors: 0,
      current: "",
      lastKind: "",
      filesTouched: new Set(),
    };
    agents.set(key, agent);
    return agent;
  }

  const base = path.basename(filePath, ".jsonl");
  const isSubagent = path.basename(path.dirname(filePath)) === "subagents";
  const key = isSubagent ? `sub:${base.replace(/^agent-/, "")}` : `main:${base}`;
  if (agents.has(key)) return agents.get(key);

  const agent = {
    key,
    kind: isSubagent ? "subagent" : "lead",
    name: isSubagent ? "subagente" : "líder (Claude)",
    task: isSubagent ? "" : `sessão ${base.slice(0, 8)}`,
    model: "",
    startedAt: 0,
    lastAt: 0,
    toolCount: 0,
    errors: 0,
    current: "",
    lastKind: "",
    filesTouched: new Set(),
  };
  if (isSubagent) {
    try {
      const meta = JSON.parse(fs.readFileSync(filePath.replace(/\.jsonl$/, ".meta.json"), "utf8"));
      agent.name = meta.agentType || agent.name;
      agent.task = meta.description || "";
      agent.model = meta.model || "";
      // Generic agents playing a team role are launched with a "role: task" description.
      const role = /^([a-z]+):\s*(.+)$/.exec(agent.task);
      if (role && ["general-purpose", "claude"].includes(meta.agentType)) {
        agent.name = role[1];
        agent.task = role[2];
      }
    } catch {
      // Meta file not written yet; keep defaults.
    }
  }
  agents.set(key, agent);
  return agent;
}

function tailFile(filePath) {
  let state = tailedFiles.get(filePath);
  if (!state) {
    state = { offset: 0, partial: "", agentKey: agentFor(filePath).key };
    tailedFiles.set(filePath, state);
  }
  let size;
  try {
    size = fs.statSync(filePath).size;
  } catch {
    return;
  }
  if (size < state.offset) state.offset = 0; // File was rewritten.
  if (size === state.offset) return;

  const fd = fs.openSync(filePath, "r");
  const buffer = Buffer.alloc(size - state.offset);
  fs.readSync(fd, buffer, 0, buffer.length, state.offset);
  fs.closeSync(fd);
  state.offset = size;

  const lines = (state.partial + buffer.toString("utf8")).split("\n");
  state.partial = lines.pop() ?? "";
  const agent = agents.get(state.agentKey);
  for (const line of lines) {
    if (!line.trim()) continue;
    try {
      ingestRecord(agent, JSON.parse(line));
    } catch {
      // Ignore malformed or partial lines.
    }
  }
}

function discoverTranscripts() {
  const found = [];
  const recent = (file) => {
    try {
      return Date.now() - fs.statSync(file).mtimeMs < LOOKBACK_MS;
    } catch {
      return false;
    }
  };
  let entries = [];
  try {
    entries = fs.readdirSync(PROJECTS_DIR, { withFileTypes: true });
  } catch {
    return found;
  }
  for (const entry of entries) {
    const full = path.join(PROJECTS_DIR, entry.name);
    if (entry.isFile() && entry.name.endsWith(".jsonl") && recent(full)) found.push(full);
    if (entry.isDirectory()) {
      const subDir = path.join(full, "subagents");
      try {
        for (const name of fs.readdirSync(subDir)) {
          const sub = path.join(subDir, name);
          if (name.endsWith(".jsonl") && (tailedFiles.has(sub) || recent(sub))) found.push(sub);
        }
      } catch {
        // No subagents for this session.
      }
    }
  }

  try {
    for (const entry of fs.readdirSync(AGY_BRAIN_DIR, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const transcript = path.join(AGY_BRAIN_DIR, entry.name, ".system_generated", "logs", "transcript.jsonl");
      if (!tailedFiles.has(transcript) && !recent(transcript)) continue;
      if (agyRoles.has(entry.name) || tailedFiles.has(transcript)) {
        found.push(transcript);
        continue;
      }
      try {
        const fd = fs.openSync(transcript, "r");
        const buf = Buffer.alloc(4096);
        const bytes = fs.readSync(fd, buf, 0, buf.length, 0);
        fs.closeSync(fd);
        if (buf.subarray(0, bytes).toString("utf8").includes(REPO_ROOT)) found.push(transcript);
      } catch {
        // Ignore unreadable transcripts.
      }
    }
  } catch {
    // No Antigravity brain directory.
  }

  return found;
}

function readBoardTasks() {
  try {
    const board = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, ".team", "tasks.json"), "utf8"));
    return Array.isArray(board.tasks) ? board.tasks : [];
  } catch {
    return [];
  }
}

function agentStatus(agent, doingByOwner) {
  const age = Date.now() - agent.lastAt;
  const idle = age > ACTIVE_MS;
  const inTurnActive = Boolean(agent.inTurn && age < TURN_ACTIVE_MS);
  const role = agent.kind === "lead" ? "lider" : String(agent.name || "").toLowerCase();
  const hasDoingTask = doingByOwner?.has(role) && age < TURN_ACTIVE_MS;
  const waiting = [...pendingTools.values()].some((event) => event.agent === agent.key);
  if (!idle || inTurnActive || hasDoingTask) return "active";
  if (waiting) return "waiting";
  return ["text", "handback"].includes(agent.lastKind) ? "done" : "idle";
}

const serializeAgents = () => {
  const tasks = readBoardTasks();
  const doingByOwner = new Map();
  for (const t of tasks) {
    if (t.state === "doing" && t.owner) {
      doingByOwner.set(String(t.owner).toLowerCase(), t);
    }
  }
  return [...agents.values()]
    .filter((agent) => agent.lastAt > 0)
    .map((agent) => {
      const role = agent.kind === "lead" ? "lider" : String(agent.name || "").toLowerCase();
      const doingTask = doingByOwner.get(role);
      const status = agentStatus(agent, doingByOwner);
      const current =
        status === "active" && (!agent.current || agent.current === "escreveu uma resposta") && doingTask
          ? `executando #${doingTask.id}: ${doingTask.title}`
          : agent.current;
      return {
        ...agent,
        current,
        activeTask: doingTask ? `#${doingTask.id} ${doingTask.title}` : "",
        filesTouched: [...agent.filesTouched],
        status,
      };
    });
};

function pollGit() {
  execFile(
    "git",
    ["status", "--porcelain=v1", "-uall"],
    { cwd: REPO_ROOT, maxBuffer: 4_000_000 },
    (error, stdout) => {
      if (error) return;
      const files = stdout
        .split("\n")
        .filter(Boolean)
        .map((line) => {
          const file = line.slice(3).replace(/^"|"$/g, "");
          let mtime = 0;
          try {
            mtime = fs.statSync(path.join(REPO_ROOT, file)).mtimeMs;
          } catch {
            // Deleted file.
          }
          return { code: line.slice(0, 2).trim() || "M", path: file, mtime };
        })
        .sort((a, b) => b.mtime - a.mtime);
      const signature = JSON.stringify(files);
      if (signature === gitSignature) return;
      gitSignature = signature;
      gitFiles = files;
      broadcast({ type: "git", files });
    },
  );
}

function sendDiff(res, requestedPath) {
  const absolute = path.resolve(REPO_ROOT, requestedPath || "");
  const rel = path.relative(REPO_ROOT, absolute);
  if (!requestedPath || rel.startsWith("..") || path.isAbsolute(rel) || /(^|\/)\.env/.test(rel)) {
    res.writeHead(400).end("invalid path");
    return;
  }
  const entry = gitFiles.find((file) => file.path === rel);
  const reply = (text) => {
    res.writeHead(200, { "content-type": "text/plain; charset=utf-8" });
    res.end(text.length > MAX_DIFF_BYTES ? `${text.slice(0, MAX_DIFF_BYTES)}\n… (cortado)` : text);
  };
  if (!entry || entry.code === "??") {
    fs.readFile(absolute, "utf8", (error, text) =>
      reply(error ? "(arquivo não encontrado)" : `+++ arquivo novo: ${rel}\n\n${text}`),
    );
    return;
  }
  execFile("git", ["diff", "HEAD", "--", rel], { cwd: REPO_ROOT, maxBuffer: 4_000_000 }, (_e, stdout) =>
    reply(stdout || "(sem diferenças)"),
  );
}

/** Tails the #geral channel written by tools/team-chat/chat.mjs. */
function pollChat() {
  let size;
  try {
    size = fs.statSync(CHAT_FILE).size;
  } catch {
    return;
  }
  if (size < chatState.offset) {
    chatState.offset = 0;
    chat.length = 0;
  }
  if (size === chatState.offset) return;
  const fd = fs.openSync(CHAT_FILE, "r");
  const buffer = Buffer.alloc(size - chatState.offset);
  fs.readSync(fd, buffer, 0, buffer.length, chatState.offset);
  fs.closeSync(fd);
  chatState.offset = size;
  const lines = (chatState.partial + buffer.toString("utf8")).split("\n");
  chatState.partial = lines.pop() ?? "";
  for (const line of lines) {
    if (!line.trim()) continue;
    try {
      const message = JSON.parse(line);
      chat.push(message);
      if (chat.length > MAX_CHAT) chat.shift();
      broadcast({ type: "chat", message });
    } catch {
      // Ignore malformed lines.
    }
  }
}

// Optional password (HTTP Basic, any user name) for when the monitor is exposed outside this machine.
const MONITOR_PASSWORD = process.env.MONITOR_PASSWORD || "";
const MONITOR_USER = process.env.MONITOR_USER || "";
const sameText = (x, y) => { const a = Buffer.from(x), b = Buffer.from(y); return a.length === b.length && crypto.timingSafeEqual(a, b); };
function authorized(req) {
  if (!MONITOR_PASSWORD) return true;
  const header = req.headers.authorization || "";
  if (!header.startsWith("Basic ")) return false;
  const [user, ...rest] = Buffer.from(header.slice(6), "base64").toString("utf8").split(":");
  const userOk = MONITOR_USER ? sameText(user, MONITOR_USER) : true;
  return sameText(rest.join(":"), MONITOR_PASSWORD) && userOk;
}

const server = http.createServer((req, res) => {
  if (!authorized(req)) {
    res.writeHead(401, { "WWW-Authenticate": 'Basic realm="Monitor Reservajato", charset="UTF-8"', "content-type": "text/plain; charset=utf-8" });
    res.end("Senha necessária.");
    return;
  }
  const url = new URL(req.url, `http://${req.headers.host}`);
  if (url.pathname === "/") {
    res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
    fs.createReadStream(path.join(HERE, "index.html")).pipe(res);
    return;
  }
  if (url.pathname === "/autopilot") {
    // Kill switch shared with tools/team-chat/autopilot.mjs. Only the local monitor page may toggle it.
    const file = path.join(REPO_ROOT, ".team", "autopilot.json");
    let state = { enabled: false, agentsPerHour: 3, until: null, launches: [] };
    try {
      state = JSON.parse(fs.readFileSync(file, "utf8"));
    } catch {
      // Not created yet: autopilot is off.
    }
    if (req.method === "POST") {
      const originHost = req.headers.origin ? (() => { try { return new URL(req.headers.origin).host; } catch { return ""; } })() : "";
      if (originHost && originHost !== req.headers.host) {
        res.writeHead(403).end("forbidden");
        return;
      }
      const enable = url.searchParams.get("enabled") === "1";
      state.enabled = enable;
      if (enable) state.until = new Date(Date.now() + 8 * 3_600_000).toISOString();
      state.changedAt = new Date().toISOString();
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, `${JSON.stringify(state, null, 2)}\n`);
    }
    const expired = state.until && Date.now() > Date.parse(state.until);
    const used = (state.launches || []).filter((l) => Date.now() - Date.parse(l.at) < 3_600_000).length;
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify({ enabled: Boolean(state.enabled && !expired), agentsPerHour: state.agentsPerHour, used, until: state.until }));
    return;
  }
  if (url.pathname === "/log") {
    res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
    fs.createReadStream(path.join(HERE, "log.html")).pipe(res);
    return;
  }
  if (url.pathname === "/fluxo") {
    res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
    fs.createReadStream(path.join(HERE, "flow.html")).pipe(res);
    return;
  }
  if (url.pathname === "/tasks") {
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify(readBoardTasks()));
    return;
  }
  if (url.pathname === "/health") {
    const checkPort = (port) =>
      new Promise((resolve) => {
        const sock = net.createConnection({ host: "127.0.0.1", port }, () => {
          sock.destroy();
          resolve(true);
        });
        sock.setTimeout(800);
        sock.on("error", () => resolve(false));
        sock.on("timeout", () => {
          sock.destroy();
          resolve(false);
        });
      });
    Promise.all([
      checkPort(3000),
      checkPort(5432),
      new Promise((resolve) =>
        execFile("git", ["log", "-1", "--format=%h · %s"], { cwd: REPO_ROOT }, (_e, out) =>
          resolve((out || "").trim()),
        ),
      ),
    ]).then(([appUp, dbUp, lastCommit]) => {
      const tasks = readBoardTasks();
      const counts = { todo: 0, doing: 0, review: 0, done: 0, total: tasks.length };
      for (const t of tasks) if (counts[t.state] !== undefined) counts[t.state]++;
      const recentErrors = events.filter(
        (e) => Date.now() - e.at < 600_000 && (e.status === "error" || e.status === "denied"),
      ).length;
      res.writeHead(200, { "content-type": "application/json" });
      res.end(
        JSON.stringify({
          ok: appUp && dbUp && recentErrors === 0,
          appUp,
          dbUp,
          lastCommit,
          modifiedFiles: gitFiles.length,
          tasks: counts,
          recentErrors,
          agents: serializeAgents(),
        }),
      );
    });
    return;
  }
  if (url.pathname === "/sala" || url.pathname === "/escritorio") {
    res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
    fs.createReadStream(path.join(HERE, "office-pixel.html")).pipe(res);
    return;
  }
  if (url.pathname === "/sala/vetor") {
    res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
    fs.createReadStream(path.join(HERE, "office.html")).pipe(res);
    return;
  }
  if (url.pathname === "/sala/cards") {
    res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
    fs.createReadStream(path.join(HERE, "room.html")).pipe(res);
    return;
  }
  if (url.pathname === "/events") {
    res.writeHead(200, {
      "content-type": "text/event-stream; charset=utf-8",
      "cache-control": "no-cache, no-transform",
      connection: "keep-alive",
      "x-accel-buffering": "no",
    });
    clients.add(res);
    const snapshot = {
      type: "snapshot",
      repo: path.basename(REPO_ROOT),
      agents: serializeAgents(),
      events: events.slice(-SNAPSHOT_EVENTS),
      files: gitFiles,
      chat,
    };
    res.write(`data: ${JSON.stringify(snapshot)}\n\n`);
    req.on("close", () => clients.delete(res));
    return;
  }
  if (url.pathname === "/diff") {
    sendDiff(res, url.searchParams.get("path"));
    return;
  }
  res.writeHead(404).end("not found");
});

setInterval(() => {
  for (const file of discoverTranscripts()) tailFile(file);
}, 1000);
setInterval(() => broadcast({ type: "agents", agents: serializeAgents() }), 1000);
setInterval(pollGit, 2000);
setInterval(pollChat, 700);
setInterval(() => {
  for (const res of clients) res.write(": ping\n\n");
}, 15_000);

for (const file of discoverTranscripts()) tailFile(file);
pollGit();
pollChat();
server.listen(PORT, HOST, () => {
  console.log(`Agent monitor: http://localhost:${PORT}/sala`);
  const nets = os.networkInterfaces();
  for (const list of Object.values(nets)) {
    for (const netInfo of list || []) {
      if (netInfo.family === "IPv4" && !netInfo.internal) {
        console.log(`LAN access:    http://${netInfo.address}:${PORT}/sala`);
      }
    }
  }
  console.log(`Watching transcripts in ${PROJECTS_DIR}`);
});
