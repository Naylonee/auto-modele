// Hook auto-modele (UserPromptSubmit + PostToolUse), en synergie avec le plugin context-relay :
// 1) 1er message d'une session : consigne courte (ou consigne de reprise si la session vient d'un relais) ;
// 2) au seuil de context-relay : rappel de choisir le modèle de la session suivante.
const fs = require("fs"), path = require("path"), os = require("os"), crypto = require("crypto");

const LIMIT = Number(process.env.CONTEXT_RELAY_LIMIT || process.env.CONTEXT_RELAY_TOKENS) || 400000; // même variable et même défaut que context-relay (LIMIT depuis 1.6.3, TOKENS avant)
const TMP = os.tmpdir();
const RELAY_DIR = path.join(os.homedir(), ".claude", "context-relay");

const TXT_DEBUT = "[auto-modele] 1er message. Si la demande est triviale (question courte, une petite modif), travaille directement sans charger de skill. Sinon charge le skill auto-modele : il choisit le modèle le moins cher qui réussit et délègue aux sous-agents seulement si ça économise.";
const TXT_REPRISE = "[auto-modele] Session de reprise (context-relay). Ne réévalue pas la demande d'origine : lis la ligne « Modèle conseillé » de la note. Si elle diffère de ton modèle, dis-le en une ligne (le menu des modèles se règle à la main). Ne charge le skill auto-modele que si les prochaines étapes sont lourdes.";
const TXT_RELAIS = "[auto-modele] Relais en cours. Dans la note de reprise, ajoute une ligne « Modèle conseillé : haiku|sonnet|opus|fable, effort low|medium|high », jugée sur les PROCHAINES étapes seulement : le moins cher qui réussit (travail restant mécanique → haiku/sonnet ; conception ou bug subtil → garde opus). Passe ce `model` et cet `effort` à start_session. Limite de l'outil : un modèle ou un effort plus fort que le tien est ignoré ; si la suite en demande un, écris-le dans la note et dis à l'utilisateur de le choisir dans le menu. Le contexte du nouveau est vide : changer de modèle ne casse aucun cache.";

// ~45 tokens par message : la ligne d'en-tête que l'utilisateur veut voir à chaque réponse.
const TXT_LIGNE = "[auto-modele] RÈGLE OBLIGATOIRE, voulue par l'utilisateur : le tout premier texte de ta réponse, avant tout appel d'outil et avant la liste de tâches, est la ligne `🎛️ <ton modèle>[ + <sous-agent>] · <pourquoi, 8 mots max>` (ex. `🎛️ opus 5.5 · bug subtil, conception`). Si ton modèle est clairement mal adapté, ajoute ` ⚠ passe sur <modèle> avec /model` (tu ne peux pas le changer toi-même).";

// Même mesure que context-relay : usage du dernier message assistant du fil principal (sous-agents exclus).
function contextTokens(file) {
  let fd;
  try { fd = fs.openSync(file, "r"); } catch { return 0; }
  try {
    const size = fs.fstatSync(fd).size, len = Math.min(size, 8 * 1024 * 1024), buf = Buffer.alloc(len);
    fs.readSync(fd, buf, 0, len, size - len);
    const lines = buf.toString("utf8").split("\n");
    for (let i = lines.length - 1; i >= 0; i--) {
      if (!lines[i].includes('"usage"')) continue;
      let e; try { e = JSON.parse(lines[i]); } catch { continue; }
      const u = e.message && e.message.usage;
      if (e.type !== "assistant" || e.isSidechain || !u) continue;
      return (u.input_tokens || 0) + (u.cache_read_input_tokens || 0) + (u.cache_creation_input_tokens || 0) + (u.output_tokens || 0);
    }
    return 0;
  } finally { fs.closeSync(fd); }
}

// shortcut: recopie le nommage de context-relay (md5 du dossier du transcript) ; si le plugin le change, la détection échoue en silence, upgrade quand ça casse.
const prefixe = (transcript) =>
  "handoff-" + crypto.createHash("md5").update(path.dirname(path.resolve(transcript)).toLowerCase()).digest("hex").slice(0, 12) + "-";

// Reprise = une note de ce projet marquée « .used » il y a moins de 10 min (le SessionStart de context-relay vient de la lire).
function estReprise(transcript) {
  try {
    const p = prefixe(transcript);
    return fs.readdirSync(RELAY_DIR).some((f) => f.startsWith(p) && f.endsWith(".md.used") && Date.now() - fs.statSync(path.join(RELAY_DIR, f)).mtimeMs < 6e5);
  } catch { return false; }
}

// Vrai une seule fois par fichier-marque.
function unefois(nom) {
  const f = path.join(TMP, nom);
  if (fs.existsSync(f)) return false;
  try { fs.writeFileSync(f, ""); } catch {}
  return true;
}

function nettoyer() {
  try {
    const vieux = Date.now() - 7 * 864e5;
    for (const f of fs.readdirSync(TMP)) if (f.startsWith("auto-modele-") && fs.statSync(path.join(TMP, f)).mtimeMs < vieux) fs.unlinkSync(path.join(TMP, f));
  } catch {}
}

let raw = "";
process.stdin.on("data", (d) => (raw += d));
process.stdin.on("end", () => {
  let i; try { i = JSON.parse(raw); } catch { return; }
  const ev = i.hook_event_name || "UserPromptSubmit", id = String(i.session_id || "inconnu").replace(/[^\w-]/g, "");
  const tr = i.transcript_path, out = [];
  if (ev === "UserPromptSubmit") {
    if (unefois(`auto-modele-${id}`)) out.push(tr && estReprise(tr) ? TXT_REPRISE : TXT_DEBUT);
    out.push(TXT_LIGNE);
  }
  // Même condition que le déclenchement de context-relay : actif, pas déjà relayé, seuil atteint.
  if (tr && !fs.existsSync(path.join(RELAY_DIR, "disabled")) && !fs.existsSync(path.join(RELAY_DIR, `${prefixe(tr)}${i.session_id}.md`))
      && contextTokens(tr) >= LIMIT && unefois(`auto-modele-relais-${id}`)) out.push(TXT_RELAIS);
  if (out.length) process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: ev, additionalContext: out.join("\n") } }));
  nettoyer();
});
