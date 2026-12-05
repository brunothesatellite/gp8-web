# TESTLOG.md — Journal de test d'écoute (validation humaine)

> **Objet** : valider **à l'oreille** les correctifs audio/synchro du plan
> `BUGFIX-TOTAL.md` (phases **P2, P3, P4, P6**). Ce journal est **vierge** : il
> est pré-rempli avec les morceaux, les **mesures/repères précis** à observer et
> les critères attendus ; les colonnes *Relevé / Verdict* sont à remplir.
>
> **Référence du plan** : `BUGFIX-TOTAL.md` §5.2 (points d'écoute) et §5.3
> (journal). Ce fichier est la version **opérationnelle** à remplir.
>
> **Numérotation des mesures** : toutes les mesures sont notées **M. n**, où *n*
> est le numéro **affiché par l'app** (indicateur `M. n/N` en haut de la
> partition) ; il vaut *index de mesure + 1*. Une éventuelle **anacrouse**
> (mesure d'intro incomplète, présente sur ACDC, Blink, F-Zero, For Whom,
> **Nirvana**, Offspring et **Dr. Stein**) est donc **M. 1** — jamais « M. 0 ».
> Les horodatages (*≈ mm:ss*) sont ceux de l'app.

---

## 0. Ce qui est déjà prouvé automatiquement (ne pas re-tester sans doute)

| Invariant | Preuve |
|---|---|
| `playbackSpeed` **jamais écrit en lecture** (⇒ 0 coupure de synthé) | banc `mix-sync-harness` **18/18** (`tempoWrites = 0`) + navigateur réel |
| 0 erreur console | navigateur réel, chaque morceau |
| dérive de croisière bornée par la zone morte | **0-11 ms** (banc), **10-79 ms** (navigateur) |
| anacrouses alignées sur l'audio | **7/7 ≤ 0,04 %** |
| fin de webapp **jamais** au-delà du MP3 | **18/18** |
| plan GPIF : **0 clé manquante** sur les 18 | `tools/sync-coherence.js --strict` (exit 0) |
| P2 : audio dans l'AudioContext du synthé | `browser/p2-check` — 0 rate/seek, dérive 2-8 ms |
| P2b : vitesses ×0,5/×1,5 sans transposition | `browser/p2-check` — `preservesPitch`, dérive < 25 ms |
| P3 : curseur des mesures vides répétées | `browser/p3-check` - toutes les occurrences de M.2, retour au début à chaque passage |
| P1.5 : durées répétées | `tools/tempo-strict-check.js` - budget global (28 mesures / 37 occurrences, plafond par fichier) |
| `node tools/test-all.js` | **11/11**, exit 0 (dont `sync-coherence --strict`). |
| audit de cohérence `tools/sync-coherence.js` | **18 fichiers : 0 clé manquante, 0 axe, 0 pente hors plage, 0 tail ; `--strict` passe (P1)** |

**Question posée à l'oreille** : le **ressenti** (timbre, « colle » MIDI↔MP3,
nature des sauts, transitions de tempo). Les chiffres disent *« pas de
régression mesurée »* ; l'oreille dit *« c'est bon à jouer »*.

**Piège à éviter** : sur **ACDC, Renaud et The Offspring**, il existe des écarts
**donnée GP** documentés (clés de synchro « H2 »). Ce sont des **désaccords du
fichier `.gp` lui-même**, pas des défauts de la webapp. Ne les signaler que s'ils
produisent un **saut parasite** (voir les zones listées par fiche).

---

## 1. Mode d'emploi

1. Une **fiche par morceau** (§5). Remplir le tableau *spécifique*, la ligne
   *grille commune*, la ligne *console*, le *verdict* et les *notes*.
2. Écouter chaque morceau **en entier une fois** (contrôle global), puis faire
   les **réécoutes ciblées** indiquées (contrôle local).
3. Noter pour toute anomalie : **l'horodatage** (mm:ss) et la **mesure**.
4. Cocher ensuite la **synthèse** (§7) et remplir le **journal des anomalies** (§8).

## 2. Vocabulaire & barème

| Verdict | Définition |
|---|---|
| **✅ conforme** | aucun écart perceptible |
| **🟡 conforme avec réserve** | écart audible mais **non bloquant** (≤ seuil machine ou gênant à peine) |
| **❌ défaut** | écart **audible bloquant** : coupure, saut parasite, décalage franc, transition ratée, erreur console |
| **?** | doute — à re-tester (noter l'horodatage) |

**Seuils machine pour interpréter la console** (contexte) :
- `playbackSpeed` écrit **0×** en lecture ;
- dérive de croisière < **40 ms** (toléré 🟡 jusqu'à ~100 ms, zone morte) ;
- **0** erreur console ;
- `[oracle] … résidu H2` **normal et attendu** sur ACDC / Renaud / Offspring.

## 3. Environnement de test (à préparer une fois)

- [ ] Serveur local : `python -m http.server 8777 --bind 127.0.0.1` → ouvrir
      `http://localhost:8777/` (ou `deploy/start.bat`).
- [ ] Navigateur **Chrome/Edge**, **casque** (la phase fine s'entend au casque).
- [ ] Mode **mix** (MIDI **+** MP3), volume MIDI ≈ volume audio.
- [ ] Vitesse **×1,0**.
- [ ] **Console ouverte** (F12) — recopier les lignes `[mix]`, `[mix-stats]`,
      `[oracle]` dans chaque fiche.
- [ ] Version testée : commit `__________` · Navigateur/OS : `__________`
      · Date : `__________`

## 4. Grille commune (définie une fois, appliquée à chaque morceau)

| Id | Critère | Ce qu'on écoute |
|---|---|---|
| **T1** | Tempo | le MIDI suit-il le **tempo de l'enregistrement** sur toute la durée ? |
| **T2** | Phase | MIDI et MP3 restent-ils **collés** (pas de flam, pas de traîne) ? |
| **T3** | Continuité | aucune **coupure** de synthé / note hachée / trou ? |
| **T4** | Renvois & reprises | passages dans le **bon ordre** et le **bon nombre** ? |
| **T5** | Sauts | un **seul** saut net par discontinuité voulue, **0 saut parasite** ? |
| **T6** | Fin de morceau | fin webapp = fin du MP3 (ni troncature, ni dépassement) ? |
| **T7** | Console | **0 erreur** ; dérive `[mix-stats]` ; `[oracle]` ; `[mix]` cohérents ? |

### Contrôles transverses

- **X1 — Vitesse utilisateur** (sur **Iron Maiden, Dr. Stein, AC/DC,
  Offspring**) : pendant la lecture, passer **×0,5 puis ×1,5** → le moteur doit
  composer vitesse × tempo pré-cuit **sans trou ni décalage**.
  → X1 : ☐ conforme ☐ réserve ☐ défaut · notes : ______________________
- **X2 — Isolation A/B** (si un artefact persiste) : couper la **piste audio**
  → s'il persiste ⇒ **MIDI** ; couper le **master MIDI** → s'il persiste ⇒
  **MP3** ; ne subsiste que séparément ⇒ **causes cumulatives**.
  → X2 : non requis ☐ · résultat : ______________________

---

## 5. Fiches par morceau

> Rappel par fiche : **Angle** = ce que ce morceau met à l'épreuve ·
> **Machine** = mesures / points de synchro / résidu · *Repère* = où regarder.

### 5.1 · ACDC — Highway to Hell
`ACDC (1979 - Highway to Hell) - Highway to Hell.gp`
**Angle** : **anacrouse** + reprises imbriquées + divergence de données GP (H2).
**Machine** : 43 mesures · 68 points · résidu **12 clés / 6 mesures H2 (M.6-9, M.13-14)** · anacrouse **M.1** (≈ 2,26 s)

| # | Repère | Où (mesure) | Attendu | Relevé | Verdict |
|---|---|---|---|---|---|
| 1 | ≈ 00:00 | **M.1** (anacrouse) | la mesure d'intro (réelle dans le `.gp`) dure une mesure pleine ≈ **2,26 s** : le MIDI démarre **en phase** | | |
| 2 | continu | M.6-9, M.13-14 | **aucun saut parasite** ajouté (l'écart auditeur = **donnée GP** : Guitar Pro décrit plus de traversées que la partition n'en joue) | | |
| 3 | ≈ 01:18 | M.9 (fin de volta) → M.10 | le saut de fin de volta est **net et unique** (pas de double déclenchement) | | |
| 4 | ≈ 01:49 | M.14 (fin de reprise) → M.15 | saut de reprise **net et unique** | | |
| 5 | ≈ 03:14 | M.41 → M.42 | dernier saut (fin du dernier groupe ×3) : **net** | | |

**Grille commune** : T1 ☐ · T2 ☐ · T3 ☐ · T4 ☐ · T5 ☐ · T6 ☐ · T7 ☐
**Console** : `[mix]` ____________ · dérive max `[mix-stats]` ______ ms · `[oracle]` ____________
**Verdict morceau** : ☐ ✅ ☐ 🟡 ☐ ❌ ☐ ? — **Anomalie(s)** n° ____________
**Notes** : ________________________________________________________________

---

### 5.2 · Blink 182 — All the Small Things
`Blink 182 (1999 - Enema Of The State) - All the Small Things v2.gp`
**Angle** : **volta à fins multiples** (4 fins : M.9 = fins 1→3, M.10 = fin 4) — le cas où alphaTab était fautif.
**Machine** : 53 mesures · 147 points · résidu **0** · points **M10**

| # | Repère | Où (mesure) | Attendu | Relevé | Verdict |
|---|---|---|---|---|---|
| 1 | continu | M.6-10 | séquence **`M.6-7-8-9` ×3 puis `M.6-7-8-10`** | | |
| 2 | 3ᵉ passage | **M.9 → M.10** | la **fin 4 (M.10)** arrive **après** le 3ᵉ passage, pas avant | | |
| 3 | continu | M.6-10 | **aucune fin escamotée**, aucun passage en trop (⚠ le nombre de traversées a **changé** avec le correctif → **à écouter en priorité**) | | |
| 4 | continu | M.6-10 | le MIDI ne **se dédouble pas** au passage fin 3 → fin 4 | | |

**Grille commune** : T1 ☐ · T2 ☐ · T3 ☐ · T4 ☐ · T5 ☐ · T6 ☐ · T7 ☐
**Console** : `[mix]` ____________ · dérive max `[mix-stats]` ______ ms · `[oracle]` ____________
**Verdict morceau** : ☐ ✅ ☐ 🟡 ☐ ❌ ☐ ? — **Anomalie(s)** n° ____________
**Notes** : ________________________________________________________________

---

### 5.3 · Europe — The Final Countdown  *(témoin)*
`Europe (1986 - The Final Countdown) - The Final Countdown v3.gp`
**Angle** : **témoin sans renvoi** — aucune régression attendue.
**Machine** : 103 mesures · 58 points · résidu **0** · points **M15**

| # | Repère | Où | Attendu | Relevé | Verdict |
|---|---|---|---|---|---|
| 1 | continu | tout | rendu **identique** à la référence, tempo régulier | | |
| 2 | continu | tout | 0 coupure, 0 décalage | | |

**Grille commune** : T1 ☐ · T2 ☐ · T3 ☐ · T4 ☐ · T5 ☐ · T6 ☐ · T7 ☐
**Console** : `[mix]` ____________ · dérive max `[mix-stats]` ______ ms · `[oracle]` ____________
**Verdict morceau** : ☐ ✅ ☐ 🟡 ☐ ❌ ☐ ? — **Anomalie(s)** n° ____________
**Notes** : ________________________________________________________________

---

### 5.4 · F-Zero X — Goal BGM  *(témoin + fin de morceau)*
`F-Zero X (1998) - Goal BGM.gp`
**Angle** : **morceau très court** — la **fin** tombe pendant l'écoute.
**Machine** : 10 mesures · 14 points · résidu **0** · durée ≈ **15 s** · points **M15**

| # | Repère | Où | Attendu | Relevé | Verdict |
|---|---|---|---|---|---|
| 1 | ≈ 00:15 | fin | l'app **s'arrête proprement** (pas de boucle, pas de retour audible à 0) | | |
| 2 | ≈ 00:15 | fin | le MIDI et le MP3 se terminent **ensemble** (ni clic, ni silence résiduel) | | |
| 3 | continu | tout | identique à la référence | | |

**Grille commune** : T1 ☐ · T2 ☐ · T3 ☐ · T4 ☐ · T5 ☐ · T6 ☐ · T7 ☐
**Console** : `[mix]` ____________ · dérive max `[mix-stats]` ______ ms · `[oracle]` ____________
**Verdict morceau** : ☐ ✅ ☐ 🟡 ☐ ❌ ☐ ? — **Anomalie(s)** n° ____________
**Notes** : ________________________________________________________________

---

### 5.5 · Helloween — Dr. Stein
`Helloween (1988 - Keeper of the Seven Keys - Part II) - Dr. Stein.gp`
**Angle** : **anacrouse vide** (pickup escamotée — affichée **M. 1**) + écart de tempo **permanent** (symptôme d'origine n°1).
**Machine** : 114 mesures · 112 points · résidu **0** · anacrouse **M.1** (mesure **VIDE** dans le `.gp`)

| # | Repère | Où (mesure) | Attendu | Relevé | Verdict |
|---|---|---|---|---|---|
| 1 | ≈ 00:00 | **M.1** (anacrouse) | la mesure est **VIDE** dans le `.gp` (seul l'audio dit sa durée) : elle doit durer **une mesure pleine ≈ 1 599 ms** et **ne pas être escamotée** → le MIDI démarre **en phase** | | |
| 2 | aux reprises | M.16-19 | à la jonction des groupes (M.10-17, puis M.18-32) : **plus aucun retour en arrière** audio (le symptôme d'origine) | | |
| 3 | continu | tout | tempo constant ≈ **1,22×**, **0 coupure** | | |
| 4 | — | — | **X1** (×0,5 / ×1,5) appliqué | | |

**Grille commune** : T1 ☐ · T2 ☐ · T3 ☐ · T4 ☐ · T5 ☐ · T6 ☐ · T7 ☐
**Console** : `[mix]` ____________ · dérive max `[mix-stats]` ______ ms · `[oracle]` ____________
**Verdict morceau** : ☐ ✅ ☐ 🟡 ☐ ❌ ☐ ? — **Anomalie(s)** n° ____________
**Notes** : ________________________________________________________________

---

### 5.6 · Igorrr — Blastbeat Falafel  *(témoin)*
`Igorrr (2025 - Amen) - Blastbeat Falafel.gp`
**Angle** : témoin (peu de points de synchro).
**Machine** : 97 mesures · 4 points · résidu **0** · points **M15**

| # | Repère | Où | Attendu | Relevé | Verdict |
|---|---|---|---|---|---|
| 1 | continu | tout | identique à la référence, 0 coupure | | |

**Grille commune** : T1 ☐ · T2 ☐ · T3 ☐ · T4 ☐ · T5 ☐ · T6 ☐ · T7 ☐
**Console** : `[mix]` ____________ · dérive max `[mix-stats]` ______ ms · `[oracle]` ____________
**Verdict morceau** : ☐ ✅ ☐ 🟡 ☐ ❌ ☐ ? — **Anomalie(s)** n° ____________
**Notes** : ________________________________________________________________

---

### 5.7 · Igorrr — Headbutt  *(témoin)*
`Igorrr (2025 - Amen) - Headbutt.gp`
**Angle** : témoin.
**Machine** : 159 mesures · 18 points · résidu **0** · points **M15**

| # | Repère | Où | Attendu | Relevé | Verdict |
|---|---|---|---|---|---|
| 1 | continu | tout | identique à la référence, 0 coupure | | |

**Grille commune** : T1 ☐ · T2 ☐ · T3 ☐ · T4 ☐ · T5 ☐ · T6 ☐ · T7 ☐
**Console** : `[mix]` ____________ · dérive max `[mix-stats]` ______ ms · `[oracle]` ____________
**Verdict morceau** : ☐ ✅ ☐ 🟡 ☐ ❌ ☐ ? — **Anomalie(s)** n° ____________
**Notes** : ________________________________________________________________

---

### 5.8 · Iron Maiden — Fear of the Dark
`Iron Maiden (1992 - Fear of the Dark) - Fear of the Dark.gp`
**Angle** : **tempos très variables** (intro lente ↔ riff rapide) et leur **transition**.
**Machine** : 127 mesures · 137 points · résidu **0** · points **M1, M2, M3**

| # | Repère | Où (mesure) | Attendu | Relevé | Verdict |
|---|---|---|---|---|---|
| 1 | ≈ 00:25 | **M.4-M.6** | bascule intro lente → riff : **ni trou ni décalage**. C'est là que se concentrent les **3 sauts volontaires** et les **2 pentes hors tolérance** mesurées du fichier | | |
| 2 | 01:00-04:11 | riffs | le MIDI reste **collé** au MP3 : **pas de « début trop rapide »** (symptôme d'origine) | | |
| 3 | — | voltes **M.4/5** · **M.15-17** · **M.21/22** | les fins de répétition sont jouées **dans l'ordre** — dont la **fin 3 (M.16)**, qu'alphaTab seul ne jouait **jamais**, et les **4 passages de M.14** | | |
| 4 | fin | M.127 | fin de morceau **propre** | | |
| 5 | — | — | **X1** (×0,5 / ×1,5) appliqué | | |

**Grille commune** : T1 ☐ · T2 ☐ · T3 ☐ · T4 ☐ · T5 ☐ · T6 ☐ · T7 ☐
**Console** : `[mix]` ____________ · dérive max `[mix-stats]` ______ ms · `[oracle]` ____________
**Verdict morceau** : ☐ ✅ ☐ 🟡 ☐ ❌ ☐ ? — **Anomalie(s)** n° ____________
**Notes** : ________________________________________________________________

---

### 5.9 · Led Zeppelin — Immigrant Song  *(témoin)*
`Led Zeppelin (1970 - Led Zeppelin III) - Immigrant Song.gp`
**Angle** : témoin.
**Machine** : 38 mesures · 64 points · résidu **0** · points **M15**

| # | Repère | Où | Attendu | Relevé | Verdict |
|---|---|---|---|---|---|
| 1 | ≈ 00:00 | début | le riff démarre **au bon tempo** dès la 1ʳᵉ note | | |
| 2 | continu | tout | identique à la référence | | |

**Grille commune** : T1 ☐ · T2 ☐ · T3 ☐ · T4 ☐ · T5 ☐ · T6 ☐ · T7 ☐
**Console** : `[mix]` ____________ · dérive max `[mix-stats]` ______ ms · `[oracle]` ____________
**Verdict morceau** : ☐ ✅ ☐ 🟡 ☐ ❌ ☐ ? — **Anomalie(s)** n° ____________
**Notes** : ________________________________________________________________

---

### 5.10 · Metallica — The Four Horsemen  *(témoin P6 + renvois denses)*
`Metallica (1983 - Kill 'Em All) - The Four Horsemen.gp`
**Angle** : **3 grandes discontinuités** de renvoi + thème repris **8×** + **volta à 2 fins** ; c'est aussi le **témoin du manifeste** (absent de la liste avant P6).
**Machine** : 179 mesures · 240 points · résidu **0** · anacrouse : aucune
**Structure jouée (mesurée)** : M.23-29 **×8** · M.30-39 ×3 · M.44-49 ×2 (volta M.50/M.51) · M.56-62 ×2 · M.65 **×6** · M.67-70 ×4 · M.74-77 **×8** · M.105-108 ×4 · M.128-134 ×2 · M.136-139 ×4

| # | Repère | Où (mesure) | Attendu | Relevé | Verdict |
|---|---|---|---|---|---|
| 1 | — | liste des exemples | le morceau **apparaît** dans la liste et **se charge** (correctif P6) | | |
| 2 | ≈ 00:41 | **M.29 → M.23** (2ᵉ passage du thème) | reprise du thème : **un seul** saut, net, le MIDI se recolle aussitôt | | |
| 3 | ≈ 01:30 | **M.29 → M.23** (4ᵉ passage) | **grande discontinuité** : un seul saut, **sans double lecture** | | |
| 4 | ≈ 05:30 | **M.29 → M.30** (6ᵉ passage) | **recul** de l'audio — le seul du morceau : saut **propre**, pas de hoquet | | |
| 5 | ≈ 01:06 | **M.50 / M.51** | **volta à 2 fins** (groupe M.44-49 ×2) : la **fin 2 (M.51)** arrive au **2ᵉ** passage, **jamais avant** | | |
| 6 | ≈ 02:05 · ≈ 02:38 | **M.65 (×6)** · **M.74-77 (×8)** | riffs courts **très répétés** : le **nombre de passages** doit être exact (6, puis 8) — point le plus sensible du morceau | | |
| 7 | ≈ 06:04 | **M.136-139 ×4** | dernière reprise longue (44 mesures du `.gp`) : **4 passages**, dans l'ordre | | |
| 8 | fin | fin | l'app s'arrête ≈ **3 s** avant la fin de l'audio (partition **429,1 s** / MP3 **432,6 s**) : la fin **ne doit pas couper** | | |
| 9 | continu | tout | identique à la référence, 0 coupure | | |

> **Note de correctif (27/11/2026)** : le 2ᵉ passage du thème (M.23, ≈ 0:34)
> jouait à **0,48 mesure/s** (moitié du tempo) dans la v1.3 : le plan avait
> perdu une passe de notation et le pré-cuit étirait la mesure précédente.
> Corrigé : **0,84 mesure/s** (3 234 tk/s) après correctif. Le 3ᵉ passage
> (M.23 occ#2, ≈ 1:14) reste lent (ancres GPIF espacées, passe audio sans
> notation) : point consigné dans **`RESTE-A-ANALYSER.md`** §1, distinct de la
> régression.

**Grille commune** : T1 ☐ · T2 ☐ · T3 ☐ · T4 ☐ · T5 ☐ · T6 ☐ · T7 ☐
**Console** : `[mix]` ____________ · dérive max `[mix-stats]` ______ ms · `[oracle]` ____________
**Verdict morceau** : ☐ ✅ ☐ 🟡 ☐ ❌ ☐ ? — **Anomalie(s)** n° ____________
**Notes** : ________________________________________________________________

---

### 5.11 · Metallica — For Whom the Bell Tolls  *(témoin)*
`Metallica (1984 - Ride the Lightning) - For Whom the Bell Tolls v4.gp`
**Angle** : témoin — **à écouter en entier**, y compris **après le chant** (l'écoute précédente s'arrêtait au chant).
**Machine** : 66 mesures · 141 points · résidu **0** · points **M15**

| # | Repère | Où | Attendu | Relevé | Verdict |
|---|---|---|---|---|---|
| 1 | continu | tout **dont après le chant** | tempo et phase tenus de bout en bout | | |
| 2 | continu | tout | identique à la référence | | |

> **Note de correctif (27/11/2026)** : après M.2, le plan avait perdu la
> 2ᵉ passe de M.3 ; le pré-cuit jouait M.2 sur deux mesures (≈ 1 287 tk/s au
> lieu de 1 887, soit 0,68×). Corrigé : **1 887 tk/s** (tempo natif).

**Grille commune** : T1 ☐ · T2 ☐ · T3 ☐ · T4 ☐ · T5 ☐ · T6 ☐ · T7 ☐
**Console** : `[mix]` ____________ · dérive max `[mix-stats]` ______ ms · `[oracle]` ____________
**Verdict morceau** : ☐ ✅ ☐ 🟡 ☐ ❌ ☐ ? — **Anomalie(s)** n° ____________
**Notes** : ________________________________________________________________

---

### 5.12 · Renaud — Morgane de toi  ⚠ *fiche critique*
`Renaud (1983 - Morgane de toi) - Morgane de toi (amoureux de toi).gp`
**Angle** : renvois **complexes** (reprises imbriquées, voltes à fins multiples) + **4 mesures H1 refusées** + forte divergence (55 clés).
**Machine** : 50 mesures jouées · 100 points · résidu **55 clés (33 H2 + 4 H1 refusées : M.9, M.10, M.12, M.43)** · points **M8, M9**

| # | Repère | Où (mesure) | Attendu | Relevé | Verdict |
|---|---|---|---|---|---|
| 1 | ≈ 00:00 | M.1-5 | première reprise : **fin 1 (M.4)** puis **fin 2 (M.5)** — les fins tombent **dans l'ordre** | | |
| 2 | — | **M.18-21** | **volta à 4 fins** (groupe M.15-17) : les 4 fins **dans l'ordre**, aucun passage sauté | | |
| 3 | ≈ 03:42 | **M.37 → M.38** | **grand saut de renvoi** (l'audio avance d'≈ **94 s**) : un seul saut, **sans double lecture** | | |
| 4 | — | **M.9, M.10, M.12, M.43** | mesures **H1 refusées** par la garde : **aucun saut parasite** (l'écart MIDI/audio = **donnée GP**) | | |
| 5 | — | — | un **pic de dérive** au moment d'un saut de renvoi est **attendu** ; seule la **médiane** compte | | |

**Grille commune** : T1 ☐ · T2 ☐ · T3 ☐ · T4 ☐ · T5 ☐ · T6 ☐ · T7 ☐
**Console** : `[mix]` ____________ · dérive max `[mix-stats]` ______ ms · `[oracle]` ____________
**Verdict morceau** : ☐ ✅ ☐ 🟡 ☐ ❌ ☐ ? — **Anomalie(s)** n° ____________
**Notes** : ________________________________________________________________

---

### 5.13 · Sepultura — Amen  *(témoin, couverture 100 %)*
`Sepultura (1993 - Chaos A.D.) - Amen.gp`
**Angle** : seul fichier à couvrir **100 %** des sync-points → la fin de la partition = fin du MP3.
**Machine** : 63 mesures · 168 points · résidu **0** · points **M15**

| # | Repère | Où | Attendu | Relevé | Verdict |
|---|---|---|---|---|---|
| 1 | fin | fin | **arrêt final** propre (fin partition = fin MP3) | | |
| 2 | continu | tout | identique à la référence | | |

**Grille commune** : T1 ☐ · T2 ☐ · T3 ☐ · T4 ☐ · T5 ☐ · T6 ☐ · T7 ☐
**Console** : `[mix]` ____________ · dérive max `[mix-stats]` ______ ms · `[oracle]` ____________
**Verdict morceau** : ☐ ✅ ☐ 🟡 ☐ ❌ ☐ ? — **Anomalie(s)** n° ____________
**Notes** : ________________________________________________________________

---

### 5.14 · Slayer — Hell Awaits  ⚠ *fiche critique*
`Slayer (1985 - Hell Awaits) - Hell Awaits.gp`
**Angle** : **saccades / micro-sauts d'origine** (RC-1 + RC-2) — le fichier le plus « relevé » par l'oracle (4 groupes).
**Machine** : 138 mesures · 149 points · résidu **0** · points **M11, M12**

| # | Repère | Où (mesure) | Attendu | Relevé | Verdict |
|---|---|---|---|---|---|
| 1 | ≈ 01:00 | zone des saccades | **plus aucun micro-saut** ni note coupée | | |
| 2 | continu | tout | le MIDI reste **collé** au MP3 (l'oracle a relevé **4 groupes** : clés manquantes **8 → 0**) | | |
| 3 | — | voltes **M.48/49 · M.55/56 · M.61/62 · M.108/109 · M.114/115 · M.119/120** | chaque fin de répétition au **bon passage** | | |
| 4 | — | groupes joués **4×** (M.32-33, M.57, M.67-68, M.73-74, M.110, M.116-118) | **4 passages** chacun, dans l'ordre | | |

**Grille commune** : T1 ☐ · T2 ☐ · T3 ☐ · T4 ☐ · T5 ☐ · T6 ☐ · T7 ☐
**Console** : `[mix]` ____________ · dérive max `[mix-stats]` ______ ms · `[oracle]` ____________
**Verdict morceau** : ☐ ✅ ☐ 🟡 ☐ ❌ ☐ ? — **Anomalie(s)** n° ____________
**Notes** : ________________________________________________________________

---

### 5.15 · The Offspring — Self Esteem
`The Offspring (1994 - Smash) - Self Esteem.gp`
**Angle** : **saut historique de 6,9 s** (≈ 0:51) + divergence de données GP (H2).
**Machine** : 51 mesures · 251 points · résidu **5 clés / 2 mesures H2 (M.19, M.20)** · points **M13, M14**

| # | Repère | Où (mesure) | Attendu | Relevé | Verdict |
|---|---|---|---|---|---|
| 1 | ≈ 00:51 | — | **plus de saut parasite** (les 6,9 s historiques) | | |
| 2 | — | **M.19-20** | écart auditeur = **donnée GP** : **aucun saut ajouté** | | |
| 3 | continu | tout | **0 coupure** | | |
| 4 | — | — | **X1** (×0,5 / ×1,5) appliqué | | |

**Grille commune** : T1 ☐ · T2 ☐ · T3 ☐ · T4 ☐ · T5 ☐ · T6 ☐ · T7 ☐
**Console** : `[mix]` ____________ · dérive max `[mix-stats]` ______ ms · `[oracle]` ____________
**Verdict morceau** : ☐ ✅ ☐ 🟡 ☐ ❌ ☐ ? — **Anomalie(s)** n° ____________
**Notes** : ________________________________________________________________

---

### 5.16 · Nirvana — Come as you are  ⚠ *fiche critique (ajoutée après le plan)*
`Nirvana (1991 - Nevermind) - Come as you are.gp`
**Angle** : **anacrouse** + **volta à 8 fins** (M.5 = fins 1→7, M.6 = fin 8) — la structure de renvoi la plus chargée des 16 morceaux ; c'est elle qui a montré que l'oracle doit **itérer** (voir `BUGFIX-TOTAL.md` §5.1.1).
**Machine** : 43 mesures · 65 points · résidu **0** · anacrouse **M.1** (≈ 2,07 s)
**Structure jouée (mesurée)** : M.2-3 ×4 · **M.4 ×8, M.5 ×7, M.6 ×1** · M.7-9 ×2 · M.10-11 ×1 · M.12 ×4, M.13 ×3, M.14 ×1 · M.15-17 ×2 · M.18-19 ×1 · M.20 ×4, M.21 ×3, M.22 ×1 · M.23 ×2 · M.24-25 ×1 · M.26-29 ×4 · M.30-37 ×1 · **M.38-39 ×5, M.40 ×1** · M.41-42 ×4 · M.43 ×1

| # | Repère | Où (mesure) | Attendu | Relevé | Verdict |
|---|---|---|---|---|---|
| 1 | ≈ 00:00 | **M.1** (anacrouse) | la mesure d'intro est **réelle** dans le `.gp` : elle dure **une mesure pleine ≈ 2,07 s** → le MIDI démarre **en phase** (pas d'intro escamotée) | | |
| 2 | ≈ 00:01 | M.2-3 ×4 | riff d'entrée joué **4 fois** : MIDI et audio restent **collés** | | |
| 3 | ≈ 00:17 | **M.4-6** | **volta à 8 fins** : le couplet est joué **8 fois** (7 fins sur M.5, la 8ᵉ sur M.6). C'est le point **le plus sensible** du fichier : un mauvais comptage décale tout le morceau | | |
| 4 | 00:49-01:35 | M.10/11 · M.13/14 · M.18/19 · M.21/22 · M.24/25 | les **5 voltes à 2 fins** : chaque fin tombe au **bon passage**, aucune escamotée | | |
| 5 | ≈ 02:01 | M.26-29 ×4 | reprise du refrain : **4 passages**, dans l'ordre | | |
| 6 | ≈ 02:50 | **M.38-40** | **volta à 6 fins** (M.39 = fins 1→5, M.40 = fin 6) : 5 passages puis la **sortie** | | |
| 7 | ≈ 03:27 | M.43 (dernière reprise) | le saut de fin de renvoi est **net**, puis **arrêt propre** | | |
| 8 | fin | fin | l'app s'arrête ≈ **03:36** alors que la musique va jusqu'à ≈ **03:39** (le MP3 fait 4:16 mais ses **36,6 dernières secondes sont du silence**) : la fin **ne doit pas couper** | | |

**Note de correctif (16/10/2026)** : ce morceau a révélé que l'oracle de renvoi
n'atteignait pas son optimum en **une** passe (2 clés GPIF non couvertes sur M.4).
`js/repeat-oracle.js` itère désormais **jusqu'au point fixe** : Nirvana passe de
**13 → 0** clés manquantes, **sans aucun changement** sur les 15 autres morceaux.

**Grille commune** : T1 ☐ · T2 ☐ · T3 ☐ · T4 ☐ · T5 ☐ · T6 ☐ · T7 ☐
**Console** : `[mix]` ____________ · dérive max `[mix-stats]` ______ ms · `[oracle]` ____________
**Verdict morceau** : ☐ ✅ ☐ 🟡 ☐ ❌ ☐ ? — **Anomalie(s)** n° ____________
**Notes** : ________________________________________________________________

---

### 5.17 · Nirvana — Mr. Moustache  ⚠ *fiche critique (ajoutée le 26/11/2026)*
`Nirvana (1989 - Bleach) - Mr. Moustache.gp`
**Angle** : **deux voltes à fins adjacentes** (M.30-32 et M.42-45) + **D.S. al Coda** + tempo audio très différent du tempo noté (120 → ≈167 BPM) + outro longue. C'est le premier fichier où l'oracle ne lève **aucun** groupe et où `gotoBar()` est prouvé faux.
**Machine** : 45 mesures · 2 pistes · 121 points GPIF · **121 générés (plan GPIF)** · **0 clé manquante** · 1 saut structurel · 0 pente hors plage · H1 sans objet · MIDI plan 224,0 s → pré-cuit 200,8 s · audio 201,1 s.

| # | Repère | Où (mesure) | Attendu | Relevé | Verdict |
|---|---|---|---|---|---|
| 1 | continu | M.1-3 (4 passes) | tempo ≈167 BPM, aucune dérive | | |
| 2 | continu | M.6-M.7 (5 passes jouées ; GP jusqu'à 7) | aucun saut, aucun ralentissement/accélération | | |
| 3 | ≈ 01:23-01:26 | **M.30-M.32** (fin 1 M.31, fin 2 M.32 + D.S. al Coda) | M.31 **et** M.32 jouées ; une seule transition | | |
| 4 | ≈ 02:58-03:21 | **M.42-M.45** (2 fins) | les fins dans l'ordre, M.45 puis l'outro | | |
| 5 | ≈ 03:21 (201,1 s) | fin | l'audio va jusqu'au bout ; pas de coupure | | |
| 6 | seek | **M.27** | le seek doit arriver à **1:18** (77,99 s), pas à 0:36 | | |
| 7 | boucle | **M.12-M.13** | boucle ≈ 49,3-50,7 s, un seul seek | | |
| 8 | global | tout | audio natif (pas de voix accélérée), MIDI collé | | |

**Note d'analyse (26/11/2026)** : **avant P0**, `gotoBar(26)` (M.27) écrivait le tick **partition** `99 840` dans `api.tickPosition`, qui attend un tick **performance** : le lecteur allait à **35,96 s / M.12** au lieu de **77,99 s / M.27**. Sur AC/DC, le même bug envoyait M.27 à **53,44 s** au lieu de **142,49 s**. **Corrigé en P0** (`perfStartOfBar` + `isSeek`) ; vérifié par `tools/browser/p0-check.js`. Voir `ANALYSE-AUDIO-SYNC-2026-11-26.md` §3.2 et §7.

**Note de correctif (27/11/2026) — première itération de M.1-M.3** : la 1ʳᵉ passe de M.2/M.3 jouait à **1 394 tk/s** (0,36 mesure/s) contre **2 789 tk/s** (0,73) pour les suivantes. Cause : les ancres GPIF sont espacées (M.2.0 à 5,80 s, M.2.1 à 11,32 s) et le LCS, qui ne regarde que l'indice de mesure, appariait la 2ᵉ ancre à la **2ᵉ** passe de notation alors que l'audio contient **deux paires** (4 mesures) dans l'intervalle. Le pré-cuit étirait donc la 1ʳᵉ paire sur 4 mesures. L'appariement est maintenant **affiné par programmation dynamique temporelle** (`refinePairs`) : toutes les occurrences de M.2/M.3 mesurent **2 777-2 829 tk/s** (0,72-0,74 mesure/s), soit la même durée. La M.1 (même phénomène) est corrigée aussi. Les mesures **M.10, M.29, M.42** restent à analyser (durées d'occurrences anormales) : détail, mesures et pistes dans **`RESTE-A-ANALYSER.md`** §2.

**Grille commune** : T1 ☐ · T2 ☐ · T3 ☐ · T4 ☐ · T5 ☐ · T6 ☐ · T7 ☐
**Console** : `[mix]` ____________ · dérive max `[mix-stats]` ______ ms · `[oracle]` ____________
**Verdict morceau** : ☐ ✅ ☐ 🟡 ☐ ❌ ☐ ? — **Anomalie(s)** n° ____________
**Notes** : ________________________________________________________________

---

### 5.18 · Billy Idol — Mony Mony  *(ajouté le 28/11/2026)*
`Billy Idol (1981 - Don't Stop) - Mony Mony.gp`
**Angle** : **mesures vides répétées** (M.2 ×12) + curseur ; a révélé que le tickLookup gardait le tempo noté au lieu du tempo pré-cuit et que le curseur ne revenait pas au début d'une reprise de beat identique.
**Machine** : 39 mesures · 1 piste · 70 points GPIF · plan 105 · notation 74 · **0 clé manquante** · 4 sauts structurels · 0 axe · 0 tail · pré-cuit 276,9 s · audio 288,1 s.

| # | Repère | Où (mesure) | Attendu | Relevé | Verdict |
|---|---|---|---|---|---|
| 1 | ≈ 00:09 | **M.2 ×12** (mesure vide) | le curseur traverse la mesure à chaque passage et **revient au début** au passage suivant ; pas d'attente à la fin | | |
| 2 | ≈ 00:11 | **M.2 2ᵉ passage** (étiré ×2 par le pré-cuit) | le curseur avance au tempo réellement joué (≈ 3,55 s), pas au tempo noté (≈ 1,78 s) | | |
| 3 | ≈ 00:30 | **M.3** (notes tenues) | curseur et audio collés, aucun saut | | |
| 4 | continu | tout | MIDI + MP3 ensemble, 0 erreur console | | |

**Note de correctif (28/11/2026)** : `js/player.js` aligne désormais les `tempoChanges` du `tickLookup` sur la carte **pré-cuite** (`syncTickLookupTempo`) et force `placeBeatCursor` quand un même `Beat` change d'occurrence (`installCursorRepeatFix`). Test navigateur **`p3-check`** : échoue sur l'ancien code (curseur rel=0,80 au 2ᵉ passage au lieu de 0,33), passe après. Depuis la v1.3.2, `p3-check` vérifie les **23 occurrences** de M.2 et est intégré à `npm test` / `npm run test:all`. **Fin de morceau** : la webapp s'arrête à **288,1 s** (dernier GPIF) alors que le MP3 fait **302,7 s** ; **14,6 s** ne sont pas jouées. **Tempo** : 13 mesures / 32 occurrences restent hors tolérance (M.5, M.6, M.7, M.9, M.10, M.12, M.18…), consignées dans `RESTE-A-ANALYSER.md` §3.

**Note v1.4.0 (28/11/2026)** : la traversée structurelle générique rejoue les **3 passes** ; le plan Mony passe à **168 mesures**, **70/70 ancres**, **0 durée anormale** (contre 13 mesures / 32 occurrences en v1.3.2), et `p3-check` couvre désormais **36 occurrences** de M.2.

**Note v1.4.1 (29/11/2026)** : l'export **MIDI GP8** donne **168 mesures à 135 BPM** (partition, toutes les xN) ; l'export **MP3 GP8 à 100 %** dure **292,975 s**, avec la coda audio compressée comme les ancres GPIF. La webapp garde le plan **168 mesures/xN**, cale le MIDI sur l'audio et ajoute un **ring-out de 5 s** : fin **293,138 s** (0,16 s de plus que GP8). Le **synthé MIDI est muet par défaut** quand une piste audio existe (lecture comme GP8), réactivable dans le mélangeur. `duration-check` : pas de dépassement ; `sync-coherence --strict`, `tempo-strict-check` et navigateur verts. Les queues > 20 s restent hors périmètre.

**Grille commune** : T1 ☐ · T2 ☐ · T3 ☐ · T4 ☐ · T5 ☐ · T6 ☐ · T7 ☐
**Console** : `[mix]` ____________ · dérive max `[mix-stats]` ______ ms · `[oracle]` ____________
**Verdict morceau** : ☐ ✅ ☐ 🟡 ☐ ❌ ☐ ? — **Anomalie(s)** n° ____________
**Notes** : ________________________________________________________________

---

## 6. Fiche vierge (pour un nouveau morceau)

```
### 5.x · <Artiste> — <Titre>
`<nom du fichier .gp>`
**Angle** : ...
**Machine** : __ mesures · __ points · résidu __ · points **M__**

| # | Repère | Où (mesure) | Attendu | Relevé | Verdict |
|---|---|---|---|---|---|
| 1 | | | | | |

**Grille commune** : T1 ☐ · T2 ☐ · T3 ☐ · T4 ☐ · T5 ☐ · T6 ☐ · T7 ☐
**Console** : `[mix]` ____________ · dérive max `[mix-stats]` ______ ms · `[oracle]` ____________
**Verdict morceau** : ☐ ✅ ☐ 🟡 ☐ ❌ ☐ ? — **Anomalie(s)** n° ____________
**Notes** : ________________________________________________________________
```

---

## 7. Synthèse de campagne

| # | Morceau | Verdict | Réserve / anomalie | Écouté le |
|---|---|---|---|---|
| 1 | ACDC — Highway to Hell | | | |
| 2 | Blink 182 — All the Small Things | | | |
| 3 | Europe — The Final Countdown | | | |
| 4 | F-Zero X — Goal BGM | | | |
| 5 | Helloween — Dr. Stein | | | |
| 6 | Igorrr — Blastbeat Falafel | | | |
| 7 | Igorrr — Headbutt | | | |
| 8 | Iron Maiden — Fear of the Dark | | | |
| 9 | Led Zeppelin — Immigrant Song | | | |
| 10 | Metallica — The Four Horsemen | | | |
| 11 | Metallica — For Whom the Bell Tolls | | | |
| 12 | Renaud — Morgane de toi | | | |
| 13 | Sepultura — Amen | | | |
| 14 | Slayer — Hell Awaits | | | |
| 15 | The Offspring — Self Esteem | | | |
| 16 | Nirvana — Come as you are | | | |
| 17 | Nirvana — Mr. Moustache | | | |
| 18 | Billy Idol — Mony Mony | | | |
| — | **X1** Vitesse ×0,5 / ×1,5 | | | |
| — | **X2** Isolation A/B *(si requis)* | | | |
| — | **Mobile** (Pixel 7a, voir BUGFIX-TOTAL §7) | | | |

**Décision de campagne** : ☐ **validée** · ☐ validée **avec réserves** · ☐ **défauts à corriger**
**Testeur** : ______________ **Date** : ____ / ____ / ______

---

## 8. Journal des anomalies

| N° | Morceau | Horodatage | Mesure | Description | Reproductible | Chemin (MIDI / MP3 / mix) | Gravité |
|---|---|---|---|---|---|---|---|
| 1 | | | | | ☐ oui ☐ non | | ☐ bloquant ☐ majeur ☐ mineur |
| 2 | | | | | ☐ oui ☐ non | | ☐ bloquant ☐ majeur ☐ mineur |
| 3 | | | | | ☐ oui ☐ non | | ☐ bloquant ☐ majeur ☐ mineur |
| 4 | | | | | ☐ oui ☐ non | | ☐ bloquant ☐ majeur ☐ mineur |
| 5 | | | | | ☐ oui ☐ non | | ☐ bloquant ☐ majeur ☐ mineur |

> Pour chaque anomalie **bloquante** ou **majeure**, joindre si possible le
> **mois de `[mix-stats]`** correspondant (dérive, écritures de taux) — c'est ce
> qui permet de trancher entre **défaut de code** et **donnée GP**.
