// Weekly leaderboard. Stored in a JSON file so it survives restarts without a database.
// Swap this module for Redis sorted sets (ZINCRBY / ZREVRANGE) when you add accounts.
import fs from 'node:fs';
import path from 'node:path';

const DATA_DIR = process.env.DATA_DIR ?? path.join(import.meta.dirname, '..', 'data');
const FILE = path.join(DATA_DIR, 'leaderboard.json');

type Board = Record<string, Record<string, number>>; // week -> name -> points

/** ISO week key, e.g. "2026-W53". */
export function weekKey(d = new Date()): string {
  const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  const day = t.getUTCDay() || 7;
  t.setUTCDate(t.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(t.getUTCFullYear(), 0, 1));
  const week = Math.ceil(((t.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return `${t.getUTCFullYear()}-W${String(week).padStart(2, '0')}`;
}

let board: Board = {};
try {
  board = JSON.parse(fs.readFileSync(FILE, 'utf8'));
} catch {
  board = {};
}

let saveTimer: NodeJS.Timeout | null = null;
function save() {
  if (saveTimer) return;
  saveTimer = setTimeout(() => {
    saveTimer = null;
    try {
      fs.mkdirSync(DATA_DIR, { recursive: true });
      fs.writeFileSync(FILE, JSON.stringify(board));
    } catch (e) {
      console.error('leaderboard save failed', e);
    }
  }, 1000);
}

export function addPoints(name: string, points: number) {
  const key = name.trim().slice(0, 20);
  if (!key || !points) return;
  const week = (board[weekKey()] ??= {});
  week[key] = (week[key] ?? 0) + points;
  save();
}

export function topThisWeek(limit = 20) {
  const week = board[weekKey()] ?? {};
  return {
    week: weekKey(),
    entries: Object.entries(week)
      .sort((a, b) => b[1] - a[1])
      .slice(0, limit)
      .map(([name, points]) => ({ name, points })),
  };
}

export function appendReport(entry: unknown) {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.appendFileSync(path.join(DATA_DIR, 'reports.jsonl'), JSON.stringify(entry) + '\n');
  } catch (e) {
    console.error('report save failed', e);
  }
}
