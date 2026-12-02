# auto-modele: the cheapest Claude model that gets the job done

**Every reply starts with the model in use and why. Claude delegates to cheaper subagents only when it actually saves usage, and tells you when the session's model doesn't fit the task.**

[Français](README.fr.md)

```
🎛️ opus 5.5 · subtle bug, design work
🎛️ opus 5.5 · simple settings change ⚠ switch to sonnet with /model
```

## Install

You need Claude Code and Node.js.

```bash
claude plugin marketplace add Naylonee/auto-modele
```

```bash
claude plugin install auto-modele@auto-modele
```

Then open a new session. Sessions already open only load the plugin when they restart.

## How it works

1. **Header on every reply.** A `UserPromptSubmit` hook asks Claude to open each reply with `🎛️ <model> · <why>` (about 45 tokens per message).
2. **First message.** A trivial request is handled directly. A bigger one loads the `auto-modele` skill: Claude rates complexity and volume, then picks where each piece runs.
3. **Cheap delegation only.** Heavy reading goes to a `haiku` subagent at low effort, so only its summary enters your context. Small tasks stay in the main session, since a subagent starts cold and would cost more.
4. **Model warning.** A session can't change its own model (the app refuses it). When the model clearly doesn't fit, Claude adds `⚠ switch to <model> with /model` and delegates in the meantime.

## With context-relay

[context-relay](https://github.com/Naylonee/context-relay) moves the work to a new session at 400k tokens of context. auto-modele hooks into it:

- At the relay, Claude writes a `Recommended model` line in the handoff, judged on the next steps only, and starts the new session on it. A new session has an empty cache, so that's the one moment switching model is free. The app only allows the same model or a cheaper one.
- The new session reads that line instead of re-evaluating the whole request.
- Subagent tokens don't count toward the relay limit, so delegating heavy reading also delays the relay.

Both plugins read the same threshold variable, `CONTEXT_RELAY_LIMIT` (the old name `CONTEXT_RELAY_TOKENS` still works). auto-modele works fine without context-relay.

## Which model to start with

A session's model is a ceiling: subagents and relays can only go cheaper. Start on the strongest model the work might need (Opus for hard work), and follow the ⚠ when the plugin tells you to go down.

## Limits

- **The header is an instruction, not a guarantee.** Claude usually follows it, but may skip it. Add the rule to your `~/.claude/CLAUDE.md` to make it stick.
- **The "why" is Claude's own judgment** and can be wrong.
- **Relay detection mirrors context-relay's file naming.** If that changes, detection fails silently; the tests catch it.

## Privacy

No network calls, no dependencies, one script: [`scripts/hook.js`](scripts/hook.js). It only writes empty marker files in your temp folder (deleted after 7 days).

## Test

```bash
node --test scripts/hook.test.js
```

## License

[MIT](LICENSE)
