#!/usr/bin/env node
// Autopilot switch and task board for the agent team.
// State lives in .team/autopilot.json and .team/tasks.json (git-ignored with the rest of .team/).
//
//   npm run -s autopilot -- on [--agents-per-hour N] [--hours H]   enable the autonomous loop
//   npm run -s autopilot -- off                                     kill switch: loop stops on its next tick
//   npm run -s autopilot -- status                                  show switch, budget and board
//   npm run -s autopilot -- spend <agent>                           record one agent launch (used by the lead)
//   npm run -s tasks -- add <owner> "<title>" [--after <id>]        add a task to the board
//   npm run -s tasks -- move <id> <todo|doing|review|done|blocked> [note]
//   npm run -s tasks -- list [owner]

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const DIR = path.join(ROOT, ".team");
const SWITCH = path.join(DIR, "autopilot.json");
const BOARD = path.join(DIR, "tasks.json");
const OWNERS = ["lider", "produto", "design", "backend", "frontend", "qa", "seguranca", "devops", "seo", "mobile", "android", "ios", "push", "dba"];
const STATES = ["todo", "doing", "review", "done", "blocked"];

const readJson = (file, fallback) => {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch {
    return fallback;
  }
};
const writeJson = (file, value) => {
  fs.mkdirSync(DIR, { recursive: true });
  fs.writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`);
};
const fail = (message) => {
  console.error(`autopilot: ${message}`);
  process.exit(1);
};
const takeOption = (args, name) => {
  const i = args.indexOf(name);
  if (i === -1) return undefined;
  const value = args[i + 1];
  args.splice(i, 2);
  return value;
};

export function readSwitch() {
  return readJson(SWITCH, { enabled: false, agentsPerHour: 3, until: null, launches: [] });
}

function launchesLastHour(state) {
  return (state.launches || []).filter((l) => Date.now() - Date.parse(l.at) < 3_600_000);
}

function status() {
  const state = readSwitch();
  const expired = state.until && Date.now() > Date.parse(state.until);
  const used = launchesLastHour(state).length;
  console.log(
    `autopilot: ${state.enabled && !expired ? "ON" : "OFF"}${expired ? " (expired)" : ""}` +
      ` | budget ${used}/${state.agentsPerHour} agents in the last hour` +
      (state.until ? ` | until ${new Date(state.until).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })}` : ""),
  );
  listTasks([]);
}

function setSwitch(args, enabled) {
  const state = readSwitch();
  state.enabled = enabled;
  if (enabled) {
    const perHour = Number(takeOption(args, "--agents-per-hour") ?? state.agentsPerHour ?? 3);
    const hours = Number(takeOption(args, "--hours") ?? 8);
    state.agentsPerHour = Math.max(1, Math.min(10, perHour));
    state.until = new Date(Date.now() + hours * 3_600_000).toISOString();
  }
  state.changedAt = new Date().toISOString();
  writeJson(SWITCH, state);
  status();
}

function spend(args) {
  const state = readSwitch();
  const used = launchesLastHour(state).length;
  if (used >= state.agentsPerHour) fail(`budget exhausted (${used}/${state.agentsPerHour} this hour)`);
  state.launches = [...launchesLastHour(state), { at: new Date().toISOString(), agent: args[0] || "?" }];
  writeJson(SWITCH, state);
  console.log(`ok (${used + 1}/${state.agentsPerHour})`);
}

function listTasks(args) {
  const board = readJson(BOARD, { seq: 0, tasks: [] });
  const owner = args[0];
  const rows = board.tasks.filter((t) => t.state !== "done" && (!owner || t.owner === owner));
  if (!rows.length) return console.log("(board empty)");
  for (const t of rows) {
    const deps = t.after?.length ? ` after #${t.after.join(",#")}` : "";
    console.log(`#${t.id} [${t.state}] ${t.owner}: ${t.title}${deps}${t.note ? ` — ${t.note}` : ""}`);
  }
}

function tasks(args) {
  const [command, ...rest] = args;
  const board = readJson(BOARD, { seq: 0, tasks: [] });
  if (command === "add") {
    const after = takeOption(rest, "--after");
    const [owner, ...title] = rest;
    if (!OWNERS.includes(owner)) fail(`unknown owner "${owner}"`);
    if (!title.join(" ").trim()) fail("empty title");
    const task = {
      id: ++board.seq,
      owner,
      title: title.join(" ").trim(),
      state: "todo",
      after: after ? after.split(",").map(Number) : [],
      createdAt: new Date().toISOString(),
    };
    board.tasks.push(task);
    writeJson(BOARD, board);
    console.log(`added #${task.id}`);
  } else if (command === "move") {
    const [id, state, ...note] = rest;
    if (!STATES.includes(state)) fail(`state must be one of ${STATES.join(", ")}`);
    const task = board.tasks.find((t) => t.id === Number(id));
    if (!task) fail(`task #${id} not found`);
    task.state = state;
    task.note = note.join(" ").trim() || task.note;
    task.updatedAt = new Date().toISOString();
    writeJson(BOARD, board);
    console.log(`#${task.id} -> ${state}`);
  } else {
    listTasks(rest);
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [mode, command, ...args] = process.argv.slice(2);
  if (mode === "tasks") tasks([command, ...args].filter((a) => a !== undefined));
  else if (mode === "on") setSwitch([command, ...args].filter(Boolean), true);
  else if (mode === "off") setSwitch([], false);
  else if (mode === "spend") spend([command]);
  else status();
}
