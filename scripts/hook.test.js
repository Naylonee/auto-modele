// Tests : node --test hook.test.js  (isolés : faux HOME et faux TEMP, rien n'est touché sur ta machine)
const test = require("node:test"), assert = require("node:assert/strict");
const fs = require("fs"), path = require("path"), os = require("os"), crypto = require("crypto"), { spawnSync } = require("child_process");

const HOOK = path.join(__dirname, "hook.js");
const REAL_PLUGINS = path.join(os.homedir(), ".claude", "plugins", "cache", "context-relay", "context-relay");
const relayJs = (() => { try { return fs.readdirSync(REAL_PLUGINS).sort().reverse().map((v) => path.join(REAL_PLUGINS, v, "scripts", "relay.js")).find(fs.existsSync); } catch {} })();

// Environnement vierge par test.
function monde(limite = "1000", nomVar = null) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "am-test-")), tmp = path.join(home, "tmp");
  fs.mkdirSync(tmp);
  const dossier = path.join(home, ".claude", "projects", "proj");
  fs.mkdirSync(dossier, { recursive: true });
  // les deux noms par défaut : context-relay lit CONTEXT_RELAY_LIMIT depuis 1.6.3, CONTEXT_RELAY_TOKENS avant
  const env = { ...process.env, HOME: home, USERPROFILE: home, TEMP: tmp, TMP: tmp };
  delete env.CONTEXT_RELAY_LIMIT; delete env.CONTEXT_RELAY_TOKENS;
  for (const n of nomVar ? [nomVar] : ["CONTEXT_RELAY_LIMIT", "CONTEXT_RELAY_TOKENS"]) env[n] = limite;
  const transcript = (tokens) => {
    const f = path.join(dossier, "s.jsonl");
    fs.writeFileSync(f, JSON.stringify({ type: "assistant", message: { usage: { input_tokens: tokens, output_tokens: 1 } } }) + "\n");
    return f;
  };
  const run = (script, ev, session, tr, args = []) => {
    const r = spawnSync("node", [script, ...args], { env, encoding: "utf8", input: JSON.stringify({ hook_event_name: ev, session_id: session, transcript_path: tr }) });
    assert.equal(r.status, 0, r.stderr);
    return r.stdout ? JSON.parse(r.stdout).hookSpecificOutput : null;
  };
  const relayDir = path.join(home, ".claude", "context-relay");
  const prefixe = (tr) => "handoff-" + crypto.createHash("md5").update(path.dirname(path.resolve(tr)).toLowerCase()).digest("hex").slice(0, 12) + "-";
  return { home, tmp, dossier, relayDir, transcript, prefixe, hook: (ev, s, tr) => run(HOOK, ev, s, tr), relay: (ev, s, tr) => run(relayJs, ev, s, tr, ["check"]) };
}

test("1er message : consigne une seule fois, JSON valide", () => {
  const m = monde(), tr = m.transcript(10);
  const a = m.hook("UserPromptSubmit", "A", tr);
  assert.equal(a.hookEventName, "UserPromptSubmit");
  assert.match(a.additionalContext, /1er message/);
  assert.match(a.additionalContext, /🎛️/); // ligne d'en-tête
  const b = m.hook("UserPromptSubmit", "A", tr); // 2e message : seulement la ligne d'en-tête
  assert.match(b.additionalContext, /🎛️/);
  assert.doesNotMatch(b.additionalContext, /1er message/);
  assert.ok(b.additionalContext.length < 400, "la ligne d'en-tête doit rester courte (coût par message)");
  assert.match(m.hook("UserPromptSubmit", "B", tr).additionalContext, /1er message/); // autre session
});

test("PostToolUse sous le seuil : silence, pas de consigne de début", () => {
  const m = monde(), tr = m.transcript(10);
  assert.equal(m.hook("PostToolUse", "A", tr), null);
});

test("session de reprise : détectée par la note .used récente, pas par une ancienne", () => {
  const m = monde(), tr = m.transcript(10);
  fs.mkdirSync(m.relayDir, { recursive: true });
  const note = path.join(m.relayDir, `${m.prefixe(tr)}vieux.md.used`);
  fs.writeFileSync(note, "");
  const vieux = new Date(Date.now() - 36e5); fs.utimesSync(note, vieux, vieux);
  assert.match(m.hook("UserPromptSubmit", "A", tr).additionalContext, /1er message/); // note d'il y a 1 h : ignorée
  fs.writeFileSync(path.join(m.relayDir, `${m.prefixe(tr)}recent.md.used`), "");
  assert.match(m.hook("UserPromptSubmit", "B", tr).additionalContext, /Session de reprise/);
});

test("seuil : rappel « Modèle conseillé » une seule fois, puis silence", () => {
  const m = monde(), tr = m.transcript(1500);
  const a = m.hook("PostToolUse", "A", tr);
  assert.equal(a.hookEventName, "PostToolUse");
  assert.match(a.additionalContext, /Modèle conseillé/);
  assert.match(a.additionalContext, /start_session/);
  assert.equal(m.hook("PostToolUse", "A", tr), null);
});

test("seuil : lu dans CONTEXT_RELAY_LIMIT (nouveau nom) comme dans CONTEXT_RELAY_TOKENS (ancien)", () => {
  for (const nom of ["CONTEXT_RELAY_LIMIT", "CONTEXT_RELAY_TOKENS"]) {
    const m = monde("1000", nom);
    assert.ok(m.hook("PostToolUse", "A", m.transcript(1500)), nom);
  }
});

test("seuil : silence si déjà relayée ou si le relais est désactivé", () => {
  const m = monde(), tr = m.transcript(1500);
  fs.mkdirSync(m.relayDir, { recursive: true });
  fs.writeFileSync(path.join(m.relayDir, `${m.prefixe(tr)}A.md`), "note");
  assert.equal(m.hook("PostToolUse", "A", tr), null); // note déjà écrite pour A
  fs.writeFileSync(path.join(m.relayDir, "disabled"), "");
  assert.equal(m.hook("PostToolUse", "B", tr), null); // /context-relay-off
});

test("seuil : les sous-agents ne comptent pas (comme context-relay)", () => {
  const m = monde(), f = path.join(m.dossier, "s.jsonl");
  fs.writeFileSync(f, JSON.stringify({ type: "assistant", message: { usage: { input_tokens: 10 } } }) + "\n" +
    JSON.stringify({ type: "assistant", isSidechain: true, message: { usage: { input_tokens: 99999 } } }) + "\n");
  assert.equal(m.hook("PostToolUse", "A", f), null);
});

test("nettoyage : les marques de plus de 7 jours disparaissent", () => {
  const m = monde(), tr = m.transcript(10), vieux = path.join(m.tmp, "auto-modele-vieux");
  fs.writeFileSync(vieux, ""); const d = new Date(Date.now() - 10 * 864e5); fs.utimesSync(vieux, d, d);
  m.hook("UserPromptSubmit", "A", tr);
  assert.equal(fs.existsSync(vieux), false);
});

test("synergie avec le VRAI relay.js : même condition de déclenchement", { skip: !relayJs && "context-relay introuvable" }, () => {
  const m = monde("1000");
  const haut = m.transcript(1500);
  assert.ok(m.relay("PostToolUse", "R1", haut), "relay.js doit se déclencher");
  assert.ok(m.hook("PostToolUse", "R1", haut), "auto-modele doit se déclencher avec lui");
  const bas = m.transcript(500);
  assert.equal(m.relay("PostToolUse", "R2", bas), null);
  assert.equal(m.hook("PostToolUse", "R2", bas), null);
  // déjà relayée : les deux se taisent
  fs.mkdirSync(m.relayDir, { recursive: true });
  fs.writeFileSync(path.join(m.relayDir, `${m.prefixe(haut)}R3.md`), "note");
  m.transcript(1500);
  assert.equal(m.relay("PostToolUse", "R3", haut), null);
  assert.equal(m.hook("PostToolUse", "R3", haut), null);
  // désactivé : les deux se taisent
  fs.writeFileSync(path.join(m.relayDir, "disabled"), "");
  assert.equal(m.relay("PostToolUse", "R4", haut), null);
  assert.equal(m.hook("PostToolUse", "R4", haut), null);
});

test("synergie avec le VRAI relay.js : sa note .used est reconnue comme reprise", { skip: !relayJs && "context-relay introuvable" }, () => {
  const m = monde("1000"), tr = m.transcript(10);
  fs.mkdirSync(m.relayDir, { recursive: true });
  fs.writeFileSync(path.join(m.relayDir, `${m.prefixe(tr)}ancien.md`), "Old transcript: x\nObjectif : test");
  // le SessionStart réel de relay.js consomme la note et écrit le .used
  const r = spawnSync("node", [relayJs, "start"], { env: { ...process.env, HOME: m.home, USERPROFILE: m.home }, encoding: "utf8",
    input: JSON.stringify({ hook_event_name: "SessionStart", source: "startup", session_id: "nouveau", transcript_path: tr }) });
  assert.match(r.stdout, /continues a previous one/);
  assert.match(m.hook("UserPromptSubmit", "nouveau", tr).additionalContext, /Session de reprise/);
});
