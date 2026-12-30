#!/usr/bin/env node
// Team chat channel shared by the agents (and shown live in tools/agent-monitor).
// Messages are appended as JSON lines to .team/channels/<channel>.jsonl (git-ignored).
//
// Usage (through npm so it is allowed for every agent):
//   npm run -s chat -- post <from> "<message>"            post to #geral
//   npm run -s chat -- post <from> --channel geral "<message>"
//   npm run -s chat -- read [count]                       last messages (default 30)
//   npm run -s chat -- read --for <name> [count]          only messages that mention @<name> or @todos

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const CHANNELS_DIR = path.join(REPO_ROOT, ".team", "channels");
const MEMBERS = ["lider", "produto", "design", "backend", "frontend", "qa", "seguranca", "devops", "seo", "mobile", "android", "ios", "push", "dba"];
const MAX_LENGTH = 2000;

const channelFile = (channel) => path.join(CHANNELS_DIR, `${channel}.jsonl`);

function fail(message) {
  console.error(`chat: ${message}`);
  process.exit(1);
}

function takeOption(args, name) {
  const index = args.indexOf(name);
  if (index === -1) return undefined;
  const value = args[index + 1];
  args.splice(index, 2);
  return value;
}

function readMessages(channel) {
  try {
    return fs
      .readFileSync(channelFile(channel), "utf8")
      .split("\n")
      .filter(Boolean)
      .map((line) => JSON.parse(line));
  } catch {
    return [];
  }
}

function post(args) {
  const channel = takeOption(args, "--channel") ?? "geral";
  const [from, ...rest] = args;
  if (!MEMBERS.includes(from)) fail(`unknown sender "${from}". Use one of: ${MEMBERS.join(", ")}`);
  const text = rest.join(" ").trim();
  if (!text) fail("empty message");
  if (text.length > MAX_LENGTH) fail(`message longer than ${MAX_LENGTH} characters; summarize it`);
  const mentions = [...new Set([...text.matchAll(/@([a-z]+)/g)].map((m) => m[1]))].filter(
    (name) => MEMBERS.includes(name) || name === "todos",
  );
  const message = { at: new Date().toISOString(), channel, from, text, mentions };
  fs.mkdirSync(CHANNELS_DIR, { recursive: true });
  fs.appendFileSync(channelFile(channel), `${JSON.stringify(message)}\n`);
  console.log(`posted to #${channel}`);
}

function read(args) {
  const channel = takeOption(args, "--channel") ?? "geral";
  const forName = takeOption(args, "--for");
  const count = Number(args[0] ?? 30);
  let messages = readMessages(channel);
  if (forName) {
    messages = messages.filter(
      (m) => m.from !== forName && (m.mentions?.includes(forName) || m.mentions?.includes("todos")),
    );
  }
  const lines = messages.slice(-count).map((m) => {
    const time = new Date(m.at).toLocaleTimeString("pt-BR", { hour12: false, timeZone: "America/Sao_Paulo" });
    return `[${time}] ${m.from}: ${m.text}`;
  });
  console.log(lines.length ? lines.join("\n") : `(#${channel} has no messages)`);
}

const [command, ...args] = process.argv.slice(2);
if (command === "post") post(args);
else if (command === "read") read(args);
else fail('usage: chat post <from> "<message>" | chat read [--for <name>] [count]');
