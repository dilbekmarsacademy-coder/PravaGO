// Ekranda ko'rinmaydigan kiritish (TTY raw rejim) yoki stdin'dan (fayl/pipe: har qiymat alohida qatorda).
// Qiymat hech qayerga yozilmaydi va buyruq argumentiga qo'yilmaydi.
import { readFileSync } from "node:fs";

let piped: string[] | null = null;

export function readHidden(prompt: string): Promise<string> {
  const stdin = process.stdin;
  if (!stdin.isTTY) {
    piped ??= readFileSync(0, "utf8").split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    const value = piped.shift();
    return value ? Promise.resolve(value) : Promise.reject(new Error("stdin'da qiymat yo'q"));
  }
  process.stderr.write(prompt);
  return new Promise((resolve, reject) => {
    let value = "";
    stdin.setRawMode(true);
    stdin.resume();
    stdin.setEncoding("utf8");
    const done = (err?: Error) => {
      stdin.setRawMode(false);
      stdin.pause();
      stdin.removeListener("data", onData);
      process.stderr.write("\n");
      if (err) reject(err);
      else resolve(value.trim());
    };
    const onData = (chunk: string) => {
      for (const ch of chunk) {
        if (ch === "\r" || ch === "\n") return done();
        if (ch === "\u0003") return done(new Error("Bekor qilindi"));
        if (ch === "\u007f" || ch === "\b") value = value.slice(0, -1);
        else value += ch;
      }
    };
    stdin.on("data", onData);
  });
}

/** Bot API chaqiruvi — xato xabarida token chiqmaydi. */
export async function botApi<T>(token: string, method: string, payload: Record<string, unknown> = {}): Promise<T> {
  const res = await fetch(`https://api.telegram.org/bot${token}/${method}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
  const body = (await res.json().catch(() => ({}))) as { ok?: boolean; result?: T; description?: string };
  if (!body.ok) throw new Error(`${method}: ${body.description ?? res.status}`);
  return body.result as T;
}
