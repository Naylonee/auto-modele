# auto-modele : le modèle Claude le moins cher qui réussit la tâche

**Chaque réponse commence par le modèle utilisé et pourquoi. Claude ne délègue à des sous-agents moins chers que quand ça économise vraiment, et te prévient quand le modèle de la session ne convient pas à la tâche.**

[English](README.md)

```
🎛️ opus 5.5 · bug subtil, conception
🎛️ opus 5.5 · simple échange de réglages ⚠ passe sur sonnet avec /model
```

## Installation

Il faut Claude Code et Node.js.

```bash
claude plugin marketplace add Naylonee/auto-modele
```

```bash
claude plugin install auto-modele@auto-modele
```

Ouvre ensuite une nouvelle session. Les sessions déjà ouvertes ne chargent le plugin qu'à leur redémarrage.

## Fonctionnement

1. **En-tête à chaque réponse.** Un hook `UserPromptSubmit` demande à Claude d'ouvrir chaque réponse par `🎛️ <modèle> · <pourquoi>` (environ 45 tokens par message).
2. **Premier message.** Une demande triviale est traitée directement. Une plus grosse charge le skill `auto-modele` : Claude note la complexité et le volume, puis choisit où tourne chaque morceau.
3. **Délégation seulement si elle économise.** Les grosses lectures vont à un sous-agent `haiku` en effort bas, et seul son résumé entre dans ton contexte. Les petites tâches restent dans la session, car un sous-agent démarre à froid et coûterait plus cher.
4. **Alerte de modèle.** Une session ne peut pas changer son propre modèle (l'appli le refuse). Quand le modèle est clairement mal adapté, Claude ajoute `⚠ passe sur <modèle> avec /model` et délègue en attendant.

## Avec context-relay

[context-relay](https://github.com/Naylonee/context-relay) passe le travail dans une nouvelle session à 400k tokens de contexte. auto-modele s'y accorde :

- Au relais, Claude écrit une ligne « Modèle conseillé » dans la note, jugée sur les prochaines étapes seulement, et démarre la nouvelle session dessus. Une nouvelle session a un cache vide : c'est le seul moment où changer de modèle est gratuit. L'appli n'accepte qu'un modèle égal ou moins cher.
- La nouvelle session lit cette ligne au lieu de réévaluer toute la demande.
- Les tokens des sous-agents ne comptent pas dans le seuil du relais : déléguer les grosses lectures repousse aussi le relais.

Les deux plugins lisent la même variable de seuil, `CONTEXT_RELAY_LIMIT` (l'ancien nom `CONTEXT_RELAY_TOKENS` marche encore). auto-modele marche très bien sans context-relay.

## Avec quel modèle démarrer

Le modèle d'une session est un plafond : sous-agents et relais ne peuvent que descendre. Démarre sur le modèle le plus fort dont le travail pourrait avoir besoin (Opus pour le travail difficile), puis suis le ⚠ quand le plugin te dit de descendre.

## Limites

- **L'en-tête est une consigne, pas une garantie.** Claude la suit en général, mais peut l'oublier. Ajoute la règle à ton `~/.claude/CLAUDE.md` pour qu'elle tienne mieux.
- **Le « pourquoi » est le jugement de Claude** et peut être faux.
- **La détection du relais recopie le nommage des fichiers de context-relay.** S'il change, la détection échoue en silence ; les tests le repèrent.

## Confidentialité

Aucun appel réseau, aucune dépendance, un seul script : [`scripts/hook.js`](scripts/hook.js). Il écrit seulement des fichiers-marques vides dans ton dossier temporaire (effacés après 7 jours).

## Test

```bash
node --test scripts/hook.test.js
```

## Licence

[MIT](LICENSE)
