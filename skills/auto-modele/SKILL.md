---
name: auto-modele
description: Choisit le modèle le moins cher qui réussit la tâche (haiku, sonnet, opus, fable), règle l'effort et délègue aux sous-agents seulement quand ça économise. À utiliser au premier message d'une session, ou quand l'utilisateur dit « auto-modèle », « choisis le modèle », « économise ».
---

# Auto-modèle : le meilleur résultat pour le moins d'utilisation

L'utilisateur t'autorise, via ce skill, à lancer des sous-agents avec les paramètres `model` et `effort` choisis ici.

Chaque réponse s'ouvre par `🎛️ <modèle> [+ sous-agent] · <pourquoi>` (une ligne, demandée par le hook à chaque message). Le modèle affiché est le vrai modèle de la session ; le « pourquoi » résume l'évaluation ci-dessous.

## 1. Évaluer (en silence)

- **Complexité** 1-3 : 1 mécanique (chercher, lister, renommer, traduire, résumer) · 2 normale (fonction, bug clair, tests) · 3 difficile (architecture, bug subtil, ROM, sécurité, données à ne pas perdre).
- **Volume** 1-3 : 1 = quelques appels d'outils · 2 = quelques fichiers · 3 = beaucoup de lecture ou de fichiers.

Affiche une seule ligne : `🎛️ complexité Y/3, volume X/3 → <plan>` (ex. « tout ici », « recherche → haiku »).

## 2. Ce qui coûte vraiment

- Chaque tour renvoie **tout le contexte** : ce qui entre dans la conversation principale se paie à chaque message suivant. Garder le contexte principal petit est la plus grosse économie.
- Un sous-agent démarre **à froid** et relit ce qu'il lui faut : pour une petite tâche, il coûte plus cher que de la faire soi-même.
- Changer le modèle de la session en cours de route **casse le cache** : on choisit une fois, au début.
- Les tokens de sortie coûtent plus que ceux d'entrée : réponses et rapports courts.

## 3. Décider

| Cas | Action |
|---|---|
| Volume 1, toute complexité | Tout faire ici. Aucun sous-agent. |
| Beaucoup de lecture/recherche pour une petite conclusion | `Agent` `Explore`, `model: "haiku"`, `effort: "low"` : seul le résumé entre dans le contexte. |
| Travail mécanique en masse (traductions, renommages, extraction) | `general-purpose`, `model: "haiku"`, `effort: "low"`. |
| Code normal bien délimité, gros volume, session sur opus/fable | `general-purpose`, `model: "sonnet"`, `effort: "medium"`. |
| Partie difficile, session sur sonnet/haiku | `Plan` ou `general-purpose`, `model: "opus"`, `effort: "high"`, pour cette partie seule. |
| Très dur et critique, **après** un échec d'opus | `model: "fable"`. Jamais en premier choix. |

Modèle de la session principale : une session ne peut pas changer son propre modèle. Si la tâche entière est clairement d'un autre niveau que la session, dis-le en une ligne (« Pour ce genre de tâche, une session sur sonnet suffit ») sans insister, et continue.

## 4. Règles des sous-agents

- **3 sous-agents max** par tâche ; en parallèle seulement s'ils sont indépendants. Jamais deux sur les mêmes fichiers.
- **Brief court et complet** : chemins exacts, ce qui est attendu, ce qu'il ne faut pas faire, ce que tu sais déjà (pour qu'il ne le recherche pas).
- **Rapport imposé** : « Réponds en français, 15 lignes max : résultat, fichiers touchés, ce qui n'a pas été vérifié. Pas de contenu de fichier recopié. »
- **Escalade** : un sous-agent haiku ou sonnet qui échoue ou se trompe → refaire ce morceau un cran au-dessus, une seule fois, avec ce qu'on a appris.
- **Vérifier** soi-même le résultat (diff, `node --check`, test) avant de dire que c'est fait : un rapport n'est pas une preuve.

## 5. Avec context-relay (relais à 400k de contexte)

Le plugin tiers context-relay ouvre une nouvelle session quand le contexte atteint `CONTEXT_RELAY_LIMIT` (ancien nom `CONTEXT_RELAY_TOKENS`, 400000 par défaut). Le hook `hook.js` s'y accorde :

- **Les tokens des sous-agents ne comptent pas** dans ce seuil : déléguer les grosses lectures repousse aussi le relais.
- **Au relais**, le contexte neuf ne casse aucun cache : c'est le seul moment où changer de modèle est gratuit. Écris dans la note « Modèle conseillé : X, effort Y » (jugé sur les prochaines étapes seulement) et passe `model` et `effort` à `start_session`. L'outil ignore un modèle ou un effort **plus fort** que celui de la session : on ne peut que garder ou baisser. Si la suite demande plus fort, l'écrire dans la note et le dire à l'utilisateur.
- **Session de reprise** : ne pas réévaluer la demande d'origine, lire « Modèle conseillé » dans la note.
- Le relais est un filet : mieux vaut ne pas l'atteindre (sous-agents, lectures partielles).

## 6. Économies ici-même

- Grep avec `head_limit` et Read avec `offset`/`limit` plutôt que lire des fichiers entiers.
- Ne pas relire un fichier qu'on vient d'éditer ; regrouper les appels indépendants dans un même message.
- Pas de résumé de ce qu'on va faire avant de le faire ; réponse finale courte.
- Si la conversation devient longue et le sujet change, proposer une nouvelle session plutôt que de traîner le vieux contexte.

Réévaluer seulement si le sujet change.
