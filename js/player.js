/* ==================================================================
   GP8 PLAYER — js/player.js
   5. PLAYER — Wrapper alphaTab : chargement, lecture, mélangeur, boucle, affichage.
   ------------------------------------------------------------------
   Chargé en <script classique> par index.html, dans l'ordre de l'ancien
   app.js monolithique. Le partage se fait par les bindings lexicographiques
   globaux (CFG, AT, $, safe, Player, App…), PAS par des imports : un module
   ES est impossible ici car l'application doit s'ouvrir depuis file://.
   ================================================================== */
'use strict';
  /* ======================= 5. PLAYER ============================== */
  const Player = (() => {
    const S = {
      api: null,
      score: null,
      currentFile: null,
      master: 0.85,        // Master (synthé MIDI)
      audioVolume: 1.0,    // fader « Audio Track »
      metronomeVolume: 0.6,
      metronomeOn: false,
      countInOn: false,
      playing: false,
      loopOn: false,
      warming: false,        // préparation audio silencieuse sous le loader
      userSpeed: 1.0,      // vitesse utilisateur (seule écriture de playbackSpeed)
      midiTempo0: null,    // 1er tempo du MIDI PRÉ-CUIT (base de l'overlay de décompte)
      loopRange: null,       // plage A→B en cours (modèle local = vérité)
      currentBar: 0,
      externalReady: false,
      mix: null,           // modèle du mélangeur (source de vérité)
      perf: null           // chronomètre de chargement (journal console)
    };

    /* -------- Modèle du mélangeur --------
     *  Une SEULE structure pilote l'affichage ET l'écoute. Le DOM du tiroir
     *  n'est qu'un reflet (App.refreshMixStates()) : aucune décision n'est
     *  prise à partir d'une classe CSS. */
    function createMix() {
      /* Un fichier avec piste audio embarquée est joué comme dans Guitar Pro :
         l'enregistrement est la référence, le synthé MIDI ne double pas la
         piste par défaut (il peut être réactivé dans le mélangeur). Cela évite
         aussi que le synthé, calé sur les ancres GPIF, ne double la coda. */
      const muteSynth = !!(S.score && hasEmbeddedAudio(S.score));
      S.mix = {
        display:  'all',      // 'all' | Set des index AFFICHÉS (jamais vide)
        solo:     null,       // null   | index de piste | 'audio'  → UN seul
        muted:    new Set(muteSynth ? S.score.tracks.map(t => t.index) : []),
        vol:      new Map(),  // index -> niveau 0..1.5
        audioMute: false
      };
    }

    /* -------- Initialisation alphaTab -------- */
    /* ======== TRACE DE CHARGEMENT (diagnostic) =====================
       `renderFinished` peut ne JAMAIS arriver sans qu'aucune erreur ne
       soit levée : le layout d'une grande partition est asynchrone
       (worker) et alphaTab ne prévient pas entre le moment où il reçoit
       la partition et celui où il a fini d'agencer la dernière mesure.
       Ces lignes horodatées (t0 = appel de loadFile) montrent OU le
       chargement s'arrête :
         +at scoreLoaded        → analyse du .gp terminée
         +at midiLoaded         → génération MIDI terminée
         +at preRender          → le worker a reçu l'ordre d'agencer
         +at partialLayout #n   → n systèmes agencés (la progression)
         +at renderFinished     → agencement complet
       Sans `preRender` : le message n'est jamais parti (largeur 0).
       Avec `preRender` mais sans suite : le layout est le coût réel.   */
    function trace(label, extra) {
      const t = S.perf ? Math.round(performance.now() - S.perf.t0) : Math.round(performance.now());
      console.log(`[at +${t}ms] ${label}${extra ? ' · ' + extra : ''}`);
    }
    let nLayout = 0, nPaint = 0;

    /* ================ CORRECTIF VENDOR (alphaTab 1.8.4) =============
       Le bundle CDN contient, dans `AlphaSynthWebWorkerApi` (l.33576) :

           get loadedMidiInfo() { return this.loadedMidiInfo; }

       …le getter s'APPELLE LUI-MÊME → `RangeError: Maximum call stack size
       exceeded`. Et comme `EventEmitterOfT.on()` évalue son fournisseur AU
       MOMENT DE L'ENREGISTREMENT (l.24729), la simple ligne
       `api.midiLoaded.on(…)` faisait exploser `wireEvents()` en son milieu :
       tout ce qui venait après — `error`, `renderFinished`,
       `postRenderFinished`, `partialLayout`, position, mesure, état — n'était
       JAMAIS branché. Le rendu alphaTab, lui, était parfait : d'où une
       partition peinte et un loader qui ne se levait JAMAIS, quel que soit le
       temps d'agencement.

       On répare le getter exactement comme la classe saine d'alphaTab
       (`return this._loadedMidiInfo`, l.39852), y compris si l'instance du
       synthé n'existe pas encore au démarrage (on s'intercale alors sur son
       affectation). Sans jamais lever d'exception : échec → on continue.     */
    function patchVendorMidiInfo(player) {
      if (!player) return;
      const fix = (obj) => {
        if (!obj) return;
        const proto = Object.getPrototypeOf(obj);
        const d = Object.getOwnPropertyDescriptor(proto, 'loadedMidiInfo');
        if (!d || typeof d.get !== 'function') return;
        // On ne touche qu'au getter auto-récursif, pas à celui déjà sain.
        if (Function.prototype.toString.call(d.get).indexOf('return this.loadedMidiInfo;') === -1) return;
        Object.defineProperty(proto, 'loadedMidiInfo', {
          configurable: true,
          enumerable: d.enumerable,
          get() { return this._loadedMidiInfo; }
        });
        console.log('[vendor] getter `loadedMidiInfo` réparé (auto-récursion supprimée)');
      };

      try {
        let inst = player._instance;
        fix(inst);
        // `_instance` est un champ de classe (configurable) : on le remplace
        // par un accesseur qui répare le futur synthé dès qu'il est créé.
        Object.defineProperty(player, '_instance', {
          configurable: true,
          enumerable: true,
          get() { return inst; },
          set(v) { inst = v; fix(v); }
        });
      } catch (e) {
        console.warn('[vendor] réparation de loadedMidiInfo impossible', e);
      }
    }

    function init(container) {
      createMix();                   // modèle de mixage vide, dispo tout de suite
      installRepeatNormalization();  // AVANT toute génération MIDI/synchro
      installTempoPrebake();         // tempo de l'enregistrement écrit dans le MIDI
      S.api = new alphaTab.AlphaTabApi(container, CFG.alphatab);
      installCursorRepeatFix(S.api); // reprises d'une mesure vide : le curseur revient au début
      /* `api.player` renvoie NULL tant que `_player.instance` n'est pas prêt
         (l.46264) : on cible l'objet interne `api._player`, le
         `AlphaSynthWrapper` qui porte réellement `_instance`. */
      patchVendorMidiInfo(S.api._player || S.api.player);
      patchVendorClickKeepsLoop();
      wireEvents();
      applyScrollOffsets();
      watchScrollSize();
      return S.api;
    }

    /* -------- Décalage du défilement --------
       Tous les scroll handlers d'alphaTab ciblent `barX + scrollOffsetX`
       (et `cursorX + scrollOffsetX` en Smooth, l.44941/44947) : avec
       l'offset par défaut (0) la mesure courante est calée PILE sur le
       bord gauche du conteneur, et la barre du curseur — quelques pixels —
       tombe en x=0 : elle disparaît. Un offset NÉGATIF arrête le défilement
       plus tôt, la mesure reste visible et décalée vers la droite ; en
       Smooth le curseur devient alors parfaitement fixe (la feuille
       défile sous une tête de lecture immobile). */
    function applyScrollOffsets() {
      const api = S.api;
      if (!api) return;
      const el = $(CFG.scrollElement);
      const w = el ? el.clientWidth  : 0;
      const h = el ? el.clientHeight : 0;
      api.settings.player.scrollOffsetX = w > 0 ? -Math.round(w * 0.30) : 0;
      api.settings.player.scrollOffsetY = h > 0 ? -Math.round(h * 0.15) : 0;
    }

    /* le conteneur change aussi quand le tiroir s'ouvre : ResizeObserver
       plutôt que `resize` (qui ne voit que la fenêtre) */
    let scrollWatchBound = false;
    function watchScrollSize() {
      if (scrollWatchBound) return;
      scrollWatchBound = true;
      const el = $(CFG.scrollElement);
      if (typeof ResizeObserver === 'function' && el) {
        let raf = 0;
        new ResizeObserver(() => {
          if (raf) return;
          raf = requestAnimationFrame(() => { raf = 0; applyScrollOffsets(); });
        }).observe(el);
      } else {
        window.addEventListener('resize', () => applyScrollOffsets());
      }
    }

    /* ---- alphaTab : un clic ne doit PAS effacer la boucle ----
       `_onBeatMouseUp` appelle `applyPlaybackRangeFromHighlight()`
       (alphaTab.js l.47661) à CHAQUE relâcher ; sans sélection étendue,
       celle-ci fait `_selectionStart = void 0` + `playbackRange = null`
       (l.47840-47841) — et le `set playbackRange` worker remet `tickPosition`
       sur le début de plage (l.39880), ce qui annulerait le positionnement.
       Décision produit : la boucle se CONSERVE ; un clic ne sert qu'à se
       positionner. On shunte la méthode sur l'instance : un vrai glisser
       reste du ressort d'alphaTab, un clic simple se contente de bouger. */
    function patchVendorClickKeepsLoop() {
      try {
        const api = S.api;
        const orig = api.applyPlaybackRangeFromHighlight;
        if (typeof orig !== 'function') return;
        api.applyPlaybackRangeFromHighlight = function () {
          const sel = this._selectionStart, end = this._selectionEnd;
          const dragging = !!sel && !!end && sel.beat !== end.beat;
          if (dragging || !S.loopRange) return orig.call(this);
          const tc = this.tickCache;
          if (tc && sel && sel.beat) seekTick(tc.getBeatStart(sel.beat));
        };
      } catch (e) {
        console.warn('[vendor] conservation de la boucle au clic impossible', e);
      }
    }

    /* Chaque enregistrement passe par là : si un fournisseur vendor lève au
       moment de l'enregistrement, on l'isole. `EventEmitterOfT.on()` pousse
       l'écouteur AVANT d'évaluer le fournisseur, donc l'événement reste
       branché même quand l'évaluation échoue. */
    function reg(fn) {
      try { fn(); } catch (e) { console.error('[at] enregistrement impossible', e); }
    }

    function wireEvents() {
      const api = S.api;

      api.scoreLoaded.on(score => safe(() => {
        const t0 = performance.now();
        if (S.perf) S.perf.scoreLoaded = Math.round(performance.now() - S.perf.t0);
        nLayout = 0; nPaint = 0;
        trace('scoreLoaded', `${score.tracks.length} pistes · ${score.masterBars.length} mesures`);
        S.score = score;
        S.midiTempo0 = null;            // relevé à la génération du MIDI pré-cuit
        fixEmptyAnacrusis(score);       // mesures vides/pickup remises sur la timeline
        /* NB : deux interventions sur les répétitions, et TOUTES deux dictées
           par le .gp lui-même (voir BUGFIX-TOTAL.md §2.1) :
             · les fins multiples sont normalisées, mais seulement le temps
               d'une passe de génération (installRepeatNormalization) ;
             · `repeatCount` peut être relevé une fois pour toutes, quand
               Guitar Pro a enregistré PLUS de traversées que la partition n'en
               joue. Sans cela la marche saute des passages existant dans
               l'enregistrement, le pont étire un segment court sur une longue
               plage d'audio et plaque le MIDI à 0,5×.
           Le reste du déroulé reste celui d'alphaTab, seul maître. */
        if (hasEmbeddedAudio(score)) {
          RepeatOracle.raise(score,
            alphaTab.midi && alphaTab.midi.MidiFileGenerator, trace);
        } else {
          App.holdLoader(false);
        }
        createMix();                 // un modèle neuf pour ce score
        MixSync.suspend();
        App.onScoreLoaded(score);    // DOM du tiroir (léger)
        seedMixVolumes();            // niveaux d'origine dans le modèle
        refreshModeDependentUI();    // Master + volume audio
        App.refreshMixStates();      // reflet du modèle (DOM seulement)
        if (S.perf) S.perf.handler = Math.round(performance.now() - t0);

        /* ⚠ PIÈGE DE CHARGEMENT — `_internalRenderTracks()` fait, EN SYNCHRONE
           et dans CET ordre :
               scoreLoaded  →  loadMidiForScore()  →  render()
           donc TOUT ce qu'on fait ici s'exécute AVANT le premier dessin de la
           partition.  On ne garde donc sur le chemin critique que le DOM ; le
           pont audio (1 passe complète du score) et les canaux MIDI partent
           en setTimeout(0), qui ne s'exécute qu'une fois la tâche courante —
           donc le MIDI ET le rendu — entièrement terminés. */
        deferAudioWork(score);
      })());

      /* `loadMidiFile()` recrée l'état des canaux côté worker : on repasse le
         modèle juste après (le moteur ne retient ni mute ni volume par piste).
         NB : `readyForPlayback` (déclenché APRÈS `midiLoaded`) réécrit TOUS
         les volumes à `playbackInfo.volume / 16` — d'où le 2ᵉ réflexe.
         ⚠ Enregistrés plus BAS, une fois le rendu branché : chez alphaTab
         1.8.4 leur fournisseur lit le getter `loadedMidiInfo` défectueux. */

      api.error.on(err => safe(() => {
        console.error('[alphaTab]', err);
        App.toast('Erreur alphaTab : ' + (err && err.message ? err.message : err), 'error');
        App.loader(false);
      })());

      // `renderFinished` = layout+agencement terminés ; `postRenderFinished`
      // = gestionnaires suivants exécutés.
      api.renderFinished.on(e => safe(() => {
        trace('renderFinished', `${e.totalWidth}×${e.totalHeight}px · ${nLayout} partial(s) layouté(s)`);
        App.loader(false); markPaint();
      })());
      api.postRenderFinished.on(() => safe(() => { trace('postRenderFinished'); App.loader(false); markRender(); })());

      /* ---- Révélation PROGRESSIVE + sonde de layout ----
         `enableLazyLoading` est VRAI par défaut : alphaTab ne peint que les
         portions visibles. `renderFinished` n'attend donc que la FIN DU
         LAYOUT, qui est le vrai coût sur une grande partition multi-pistes.
         On se branche sur les événements bas niveau de `api.renderer` pour
         (a) reveals la feuille dès la première portion peinte — le loader ne
         peut plus jamais masquer une partition déjà lisible — et (b) compter
         les partials : si le compteur monte, le layout AVANCE (c'est long,
         pas bloqué) ; s'il reste à 0, le worker n'a rien reçu. */
      const rd = api.renderer;
      if (rd && rd.partialLayoutFinished) {
        rd.partialLayoutFinished.on(() => safe(() => {
          nLayout++;
          if (nLayout === 1 || nLayout % 25 === 0) trace(`partialLayout #${nLayout}`);
          App.loader(false); markPaint();        // du contenu est posé → on révèle
        })());
      }
      if (rd && rd.partialRenderFinished) {
        rd.partialRenderFinished.on(() => safe(() => {
          nPaint++;
          if (nPaint === 1) trace(`partialRender #1 (1ʳᵉ portion peinte)`);
          App.loader(false); markPaint();
        })());
      }
      console.log('[init] hooks renderer :',
        !rd ? 'api.renderer ABSENT'
            : `partialLayout=${!!rd.partialLayoutFinished} partialRender=${!!rd.partialRenderFinished} preRender=${!!rd.preRender}`);
      if (rd && rd.preRender) {
        rd.preRender.on(resize => safe(() => trace('preRender', resize ? 'resize (re-layout complet relancé !)' : 'nouveau rendu')));
      }

      /* --- mixage : on repasse le modèle dès que les canaux existent.
             Enregistrés en DERNIER et isolés par `reg()` : ce sont eux qui,
             chez alphaTab 1.8.4, lisent le getter vendor défectueux.
             ⚠ `api.player` vaut NULL au démarrage (getter conditionné à
             `_player.instance`) : on s'adresse au wrapper `api._player`,
             qui expose `readyForPlayback` quel que soit l'état du synthé.  */
      reg(() => api.midiLoaded.on(() => safe(() => { trace('midiLoaded'); applyMix(); })()));
      const wrapper = api._player || api.player;
      if (wrapper && wrapper.readyForPlayback) {
        reg(() => wrapper.readyForPlayback.on(() => safe(() => { trace('readyForPlayback'); applyMix(); })()));
      }

      /* --- position / progression + calage de l'audio (mode Mix) --- */
      api.playerPositionChanged.on(e => safe(() => {
        App.updatePosition(e);
        MixSync.onPosition(e);       // e.isSeek = seek/loop immédiat
      })());

      /* --- mesure courante --- */
      api.playedBeatChanged.on(beat => safe(() => {
        const mb = beat && beat.voice && beat.voice.bar ? beat.voice.bar.masterBar : null;
        if (mb) {
          S.currentBar = mb.index;
          $('#barLabel').textContent = `M. ${mb.index + 1}/${S.score ? S.score.masterBars.length : '?'}`;
        }
      })());

      /* --- état lecture --- */
      api.playerStateChanged.on(e => safe(() => {
        const playing = e.state === AT.PlayerState.Playing;
        S.playing = playing;
        $('#icPlay').classList.toggle('hidden', playing);
        $('#icPause').classList.toggle('hidden', !playing);
        App.syncPlayBadge(playing);
        if (!playing) App.hideCountIn();   // stop/pause pendant le décompte
        MixSync.onState(e.state);
      })());

      /* --- fin de morceau ---
         alphaTab déclenche `finished` À CHAQUE fin de passage d'une boucle
         (AlphaSynth.checkForFinish, branche `isLooping` — alphaTab.js
         l.40121-40124), pas seulement en fin de morceau. Traiter ça comme
         une fin couperait la lecture au second passage : MixSync.onState(null)
         mettrait en pause la piste audio embarquée (elle ne sonnerait plus
         qu'à la 1re boucle) et l'icône basculerait sur « lecture » alors que
         tout continue. `isLooping` est vrai exactement dans ce cas-là. */
      api.playerFinished.on(() => safe(() => {
        if (S.api && S.api.isLooping) return;   // fin de passage, pas fin de morceau
        $('#icPlay').classList.remove('hidden');
        $('#icPause').classList.add('hidden');
        App.syncPlayBadge(false);
        MixSync.onState(null);
      })());

      /* --- zone de boucle (souris ou code) --- */
      api.playbackRangeChanged.on(range => safe(() => App.onPlaybackRange(range))());
    }

    /* -------- Chargement d'un fichier -------- */
    async function loadFile(file, label) {
      S.perf = { t0: performance.now(), name: label || file.name, reported: false };
      App.holdLoader(true);
      App.loader(true, `Analyse de « ${label || file.name} »…`);
      App.armLoaderWatchdog(label || file.name);
      // On révèle #scoreArea AVANT le render pour qu'alphaTab mesure
      // immédiatement sa largeur réelle (l'état vide est un overlay absolu,
      // il n'influence pas cette mesure).
      App.hideEmptyState();
      try {
        const buffer = await file.arrayBuffer();
        S.currentFile = file;
        // Le mode de lecture est DÉFINITIF (CFG → enabledSynthesizer) : on ne
        // le touche plus jamais, sinon alphaTab recrée le player et perd la
        // position. `enabledAutomatic` couperait le synthé dès qu'il y a de
        // l'audio embarqué — plus de métronome, ni de mute/solo, ni de volumes.
        // [-1] = toutes les pistes (comportement Guitar Pro par défaut)
        const ok = S.api.load(new Uint8Array(buffer), [-1]);
        if (!ok) throw new Error('Format non reconnu');
      } catch (e) {
        console.error(e);
        App.showEmptyState();
        App.toast('Impossible de charger ce fichier : ' + e.message, 'error');
        App.holdLoader(false);
        App.loader(false);
      }
    }

    /* -------- Transport -------- */
    let pendingPlay = false;      // play demandé pendant la préparation audio
    const play      = () => {
      if (!S.api) return;
      if (S.warming) { pendingPlay = true; return; }
      /* alphaTab ne lance le count-in QUE depuis AlphaSynth.play()
         (l.39959) : un passage de boucle passe par checkForFinish et
         n'y revient jamais → l'overlay ne s'affiche qu'au lancement. */
      const willCountIn = S.countInOn && !S.playing;
      S.api.play();
      if (willCountIn) App.showCountIn(countInBeats(), countInBeatMs());
    };
    const pause     = () => { if (S.api) S.api.pause(); };
    const toggle    = () => { if (S.warming) return; if (S.playing) pause(); else play(); };
    /* alphaTab.stop() pose DÉJÀ le curseur sur `playbackRange.startTick ?? 0`
       (AlphaSynth.stop, l.39999) : forcer `tickPosition = 0` envoyait un
       tick HORS plage A→B. */
    const stop      = () => { if (S.api) S.api.stop(); };

    /* -------- Positionnement sûr --------
       alphaTab BORNE la position interne dans la plage A→B (`mainSeek`,
       l.35041-35044) mais rapporte ensuite la valeur BRUTE reçue
       (`set timePosition` → `updateTimePosition`, l.39866-39869). Écrire un
       tick hors plage a donc deux effets :
         1. le curseur rapporté ne correspond plus à la position jouée —
            la désynchro visuelle « le curseur est au début alors que la
            boucle tourne » ;
         2. `_timePosition` (axe réel) diverge de `state.currentTime`
            (axe musical) : le prochain re-claquage recalcule depuis la
            valeur fausse. Un changement de vitesse en est un —
            `updatePlaybackSpeed` fait `timePosition *= old / new`
            (l.39846-39850), soit un `mainSeek` complet — d'où un second
            saut du curseur à ce moment-là.
       On borne donc TOUTES nos écrits exactement comme `mainSeek`, pour que
       son clamp devienne neutre (aucune écriture hors plage => invariant
       réel/musical jamais cassé). */
    /* -------- Correspondance tick partition ↔ tick performance --------
       `masterBar.start` est un tick de PARTITION ; `api.tickPosition` et
       `playbackRange` sont des ticks de PERFORMANCE (reprises/renvois
       inclus). Les confondre décale tout seek/boucle dès qu'une mesure est
       répétée : M.27 de Mr. Moustache partait à 0:36 au lieu de 1:18.
       `tickCache.masterBars` donne la première occurrence jouée de chaque
       mesure, avec son `start`/`end` performance. */
    function perfEntryOfBar(idx) {
      const tc = S.api && S.api.tickCache;
      const entries = tc && tc.masterBars;
      if (!entries || !entries.length) return null;
      for (const e of entries) {
        if (e && e.masterBar && e.masterBar.index === idx) return e;
      }
      return null;
    }
    function perfStartOfBar(idx) {
      const e = perfEntryOfBar(idx);
      return e ? e.start : null;
    }
    function perfEndOfBar(idx) {
      const e = perfEntryOfBar(idx);
      return e ? e.end : null;
    }
    /* tick performance → index de mesure affiché (boucle A/B, progression) */
    function perfBarIndexAt(tick) {
      const tc = S.api && S.api.tickCache;
      const entries = tc && tc.masterBars;
      if (!entries || !entries.length || !isFinite(tick)) return null;
      if (tick < entries[0].start) return entries[0].masterBar.index;
      let lo = 0, hi = entries.length - 1;
      while (lo < hi) {
        const mid = (lo + hi + 1) >> 1;
        if (entries[mid].start <= tick) lo = mid; else hi = mid - 1;
      }
      return entries[lo].masterBar.index;
    }

    function seekTick(tick) {
      if (!S.api || !isFinite(tick)) return;
      const r = S.api.playbackRange;
      let t = Math.round(tick);
      if (r) t = Math.min(Math.max(t, r.startTick), r.endTick);
      S.api.tickPosition = Math.max(0, t);
    }

    function seekRatio(r) {
      if (!S.api) return;
      const range = S.api.playbackRange;
      const from  = range ? range.startTick : 0;
      const to    = range ? range.endTick   : S.api.endTick;
      if (to <= from) return;
      seekTick(from + (to - from) * clamp(r, 0, 1));
      /* Pas de MixSync.resync() ici : le setter tickPosition ne recalcule pas
         encore timePosition. C'est playerPositionChanged(isSeek) qui recale
         l'audio, avec la position réellement calculée par le worker. */
    }

    function gotoBar(delta) {
      if (!S.score || !S.api) return;
      const count = S.score.masterBars.length;
      let next  = clamp(S.currentBar + delta, 0, count - 1);
      let start = perfStartOfBar(next);

      /* Mesure jamais jouée (ex. M.32 de Mr. Moustache, masquée par une
         volta) : chercher la première mesure jouée dans le sens du geste,
         puis dans l'autre sens. On ne seeke jamais un tick performance 0
         par accident. */
      if (start == null) {
        const dir = delta < 0 ? -1 : 1;
        let scan = next + dir;
        while (scan >= 0 && scan < count && perfStartOfBar(scan) == null) scan += dir;
        if (scan < 0 || scan >= count) {
          scan = next - dir;
          while (scan >= 0 && scan < count && perfStartOfBar(scan) == null) scan -= dir;
        }
        if (scan < 0 || scan >= count) {
          App.toast('Aucune mesure jouable dans cette direction.', 'info');
          return;
        }
        next = scan;
        start = perfStartOfBar(next);
      }

      // borné par la plage A→B quand une boucle est armée : alphaTab ferait
      // le clamp de son côté et le curseur affiché partirait ailleurs
      seekTick(start);
      S.currentBar = next;
      $('#barLabel').textContent = `M. ${next + 1}/${count}`;
      /* idem seekRatio : pas de resync sur un timePosition périmé. */
    }

    /* -------- Métronome --------
     *  Le métronome natif d'alphaTab est un événement MIDI : il n'existe
     *  donc QUAND le synthé est actif (pas en mode piste audio). */
    function setMetronome(on) {
      S.metronomeOn = !!on;
      S.api.metronomeVolume = S.metronomeOn ? S.metronomeVolume : 0;
      App.syncMetronome(S.metronomeOn, isSynthMode());
    }
    function setMetronomeVolume(v) {
      S.metronomeVolume = clamp(v, 0, 1);
      if (S.metronomeOn) S.api.metronomeVolume = S.metronomeVolume;
      applyCountInVolume();          // le clic du décompte suit le même fader
    }

    /* -------- Délai de 4 temps (count-in) --------
     *  alphaTab ne déclenche le count-in QUE dans `AlphaSynth.play()`
     *  (l.39959, via `sequencer.startCountIn()`) : un passage de boucle
     *  passe par `checkForFinish` (branche `isLooping`, l.40121) et n'y
     *  touche JAMAIS — le délai est donc bien appliqué au lancement
     *  uniquement, jamais à chaque boucle. On ne fait que brancher le
     *  réglage `countInVolume`, qui est INDEPENDANT de `metronomeVolume`
     *  (l.39829) : le décompte sonne même le métronome éteint, et se tait
     *  dès qu'on force 0. */
    function setCountIn(on) {
      S.countInOn = !!on;
      applyCountInVolume();
      App.syncCountIn(S.countInOn, isSynthMode());
    }
    function applyCountInVolume() {
      if (!S.api) return;
      S.api.countInVolume = S.countInOn ? S.metronomeVolume : 0;
    }
    /* base du compte à rebours visuel : alphaTab génère le count-in avec
     * `tempoChanges[0].tempo` (l.35368) — le 1er tempo du MIDI PRÉ-CUIT, relevé
     * par installTempoPrebake (`S.midiTempo0`) — et le nombre de temps de la
     * signature (l.35130), puis le joue au `playbackSpeed` courant (désormais
     * la simple vitesse utilisateur). On suit le tempo RÉELLEMENT joué : sinon
     * l'overlay dériverait du décompte sonore. */
    function countInBeats() {
      const mb = S.score && S.score.masterBars[0];
      return (mb && mb.timeSignatureNumerator > 0) ? mb.timeSignatureNumerator : 4;
    }
    function countInBeatMs() {
      const bpm = (S.midiTempo0 && isFinite(S.midiTempo0) && S.midiTempo0 > 0)
        ? S.midiTempo0
        : (S.score && isFinite(S.score.tempo) && S.score.tempo > 0 ? S.score.tempo : 120);
      const sp  = S.api && isFinite(S.api.playbackSpeed) && S.api.playbackSpeed > 0 ? S.api.playbackSpeed : 1;
      return 60000 / (bpm * sp);
    }

    /* -------- Volumes --------
     *  • Master      → masterVolume du synthé MIDI
     *  • Audio Track → volume de NOTRE <audio> (recadré par MixSync)
     *  • Métronome   → métronome alphaTab (événement MIDI)
     *  Il n'y a plus de « source » à router : le mode de lecture est fixe. */
    function setMasterVolume(v) { S.master = clamp(v, 0, 1); applyVolumes(); }
    function setAudioVolume(v)  { S.audioVolume = clamp(v, 0, 1); applyVolumes(); }

    function isSynthMode() {
      return S.api && S.api.actualPlayerMode === AT.PlayerMode.EnabledSynthesizer;
    }

    function applyVolumes() {
      if (!S.api) return;
      S.api.masterVolume = S.master;
      // L'audio embarqué suit le mute/solo du mélangeur : on coupe le VOLUME
      // (et pas le flux) pour que MixSync continue de piloter la position et
      // de corriger la dérive.
      AudioSync.element.volume = audioAudible() ? S.audioVolume : 0;
    }

    /* ================= MÉLANGEUR =================
     * alphaTab génère le MIDI de TOUTES les pistes du score : `renderTracks()`
     * ne touche qu'à l'affichage, jamais à l'écoute. Le seul levier est donc
     * les canaux (`changeTrackMute` / `changeTrackVolume`) — d'où un modèle
     * central unique d'où dérive TOUT : affichage, mute, solo, niveaux.
     *
     *   • un solo actif → seuls ce solo (piste OU audio) sonne
     *   • sinon         → tout sonne, sauf les pistes en mute
     *
     * ⚠ on ne passe JAMAIS par `changeTrackSolo()` d'alphaTab : son flag
     *   global `_isAnySolo` se superposerait à nos mutes. */
    function trackAudible(idx) {
      const m = S.mix;
      if (m.solo !== null) return m.solo === idx;   // solo unique gagne tout
      return !m.muted.has(idx);
    }
    function audioAudible() {
      const m = S.mix;
      if (!m) return true;
      if (m.solo !== null) return m.solo === 'audio';
      return !m.audioMute;
    }

    /* Le fichier contient-il une piste audio jouable ? */
    function hasEmbeddedAudio(score) {
      return !!(score && score.backingTrack && score.backingTrack.rawAudioFile);
    }

    /* Niveau d'origine de la piste (playbackInfo.volume = 0..16). */
    function defaultTrackVolume(t) {
      const v = t.playbackInfo ? t.playbackInfo.volume / 16 : 1;
      return clamp(isFinite(v) ? v : 1, 0, 1.5);
    }

    /* ---- Correctif mesures vides / pickup escamotées (ex-BUGMP3) ----
       Un « anacrusis » (mesure avant la n°1) est réduit à 0 tick par alphaTab
       (isAnacrusis → calculateDuration 0, et la mesure suivante repart au même
       tick). La mesure — et son audio — est alors escamotée, et la durée totale
       raccourcie. On la remet en mesure normale : elle prend sa durée complète
       et les ticks des mesures suivantes sont recalculés. Idem pour toute mesure
       « vide » (0 note) réduite à 0 tick. À appeler APRÈS le parse, AVANT la
       génération MIDI et le pont de synchro. */
    function fixEmptyAnacrusis(score) {
      const mbs = score && score.masterBars;
      if (!mbs || !mbs.length) return false;
      let changed = false;
      for (const mb of mbs) {
        if (mb.isAnacrusis && mb.calculateDuration() === 0) {
          mb.isAnacrusis = false;
          changed = true;
        }
      }
      if (!changed) return false;
      for (let i = 1; i < mbs.length; i++) {
        mbs[i].start = mbs[i - 1].start + mbs[i - 1].calculateDuration();
      }
      return true;
    }

    /* ---- Correctif fins alternées (ex-BUGRENVOI) : réparties sur PLUSIEURS
           fins de répétition ---------------------------------------------
       alphaTab fabrique `Repeat.iterations` comme un compteur PAR FIN
       (`closingIndex`), alors que `alternateEndings` est un masque ABSOLU
       (bit k = fin k+1). Les deux coïncident tant qu'il n'y a qu'UNE fin de
       répétition dans le groupe — tous nos échantillons, AC/DC compris.
       Dès qu'il y en a plusieurs, les fins se contredisent et le groupe
       ne se dépile plus : Renaud rend 61 mesures au lieu de 119.

       On ne touche PAS au contrôleur alphaTab (non exporté). On regroupe les
       fins de répétition AVANT chaque passe de génération :
         · les fins SAUF la dernière perdent `repeatCount` (donc
           `isRepeatEnd` → false) et deviennent de simples mesures à masque ;
         · la dernière garde son masque et prend `repeatCount` =
           max(fin la plus haute portée par une fin de répétition + 1,
               nbFins + 1, compte du groupe) → chaque fin jouée à son tour,
               plus UNE traversée de sortie ;
         · `repeatGroup.closings` est ramené à cette dernière fin.
       Le compteur redevient alors global (un seul élément), les masques
       absolus tombent sur la bonne traversée, et le groupe est déplacé de la
       pile à la traversée de sortie — exactement le comportement attendu
       (Renaud : 1 2 3 4 · 1 2 3 5 · 1 2 3 6 ; Iron Maiden : la fin 3, que
       alphaTab seul ne jouait JAMAIS, réapparaît et les 4 occurrences de m14
       enregistrées par Guitar Pro sont toutes retrouvées).

       Renvoie une fonction d'annulation (ou null si rien à faire). */
    function normalizeMultiClosingRepeats(score) {
      const mbs = score && score.masterBars;
      if (!mbs || !mbs.length) return null;

      // 1ᵉʳ passage : collecte, SANS mutation (l'itération ne doit pas
      // dépendre de ce qu'on vient de modifier).
      const groups = [];
      const seen = new Set();
      for (const mb of mbs) {
        if (!mb.isRepeatEnd) continue;
        const group = mb.repeatGroup;
        if (!group || !group.closings || group.closings.length < 2) continue;
        if (seen.has(group)) continue;
        seen.add(group);
        groups.push(group);
      }
      if (!groups.length) return null;

      // 2ᵉ passage : mutation.
      const endNum = mask => { let n = 0; for (let b = 0; b < 16; b++) if (mask & (1 << b)) n = b + 1; return n; };
      const undo = [];
      for (const group of groups) {
        const original = group.closings;               // référence d'origine
        const closings = original.slice();             // copie ordonnée de travail
        const last = closings[closings.length - 1];
        const entries = closings.map(c => ({ mb: c, rc: c.repeatCount }));
        const maxRc = entries.reduce((n, e) => Math.max(n, e.rc), 0);
        // Le compteur doit aller au-delà de la fin la plus haute PORTÉE par une
        // fin de répétition (une fin peut en porter plusieurs, ex. [1,2]) : la
        // dernière fin la joue à son tour, puis UNE traversée de sortie.
        const maxEnding = closings.reduce((n, c) => Math.max(n, endNum(c.alternateEndings)), 0);
        const target = Math.max(maxEnding + 1, closings.length + 1, maxRc);
        undo.push({ group, original, entries });
        for (let i = 0; i < closings.length - 1; i++) closings[i].repeatCount = 0;
        last.repeatCount = target;
        group.closings = [last];
      }

      return function restore() {
        for (const u of undo) {
          u.group.closings = u.original;
          for (const e of u.entries) e.mb.repeatCount = e.rc;
        }
      };
    }

    /* Pose l'enveloppe `MidiFileGenerator._playThroughSong`, décrite en tête
       de js/repeat-oracle.js : c'est le SEUL point par lequel alphaTab
       parcourt la chanson (génération MIDI, points de synchro ET table de
       tempo modifié s'y réunissent), donc le seul endroit où la normalisation
       des fins multiples peut s'appliquer — et le seul où l'on peut OBSERVER
       les traversées réellement jouées (l'oracle RC-1 s'en nourrit). */
    function installRepeatNormalization() {
      try {
        const MFG = alphaTab.midi && alphaTab.midi.MidiFileGenerator;
        const st = RepeatOracle.install(MFG, normalizeMultiClosingRepeats, trace);
        if (st === 'installed') trace('renvoi', 'normalisation fins multiples installée');
        else if (st === 'failed') console.warn('[renvoi] normalisation multi-fins impossible');
      } catch (e) {
        console.warn('[renvoi] normalisation multi-fins impossible', e);
      }
    }

    /* ============ CURSEUR : TEMPO PRÉ-CUIT DANS LE TICK LOOKUP =========
       `MixSync.prebake()` réécrit les `TempoChangeEvent` du MidiFile, mais le
       `tickLookup` d'alphaTab garde les tempos NOTÉS. Or `findBeat()` calcule
       la durée d'animation du curseur avec ces tempos : sur une mesure étirée
       par le pré-cuit (ex. M.2 de Mony Mony, 1 778 → 3 546 ms), le curseur
       atteint la fin de la mesure au bout de 1 778 ms puis attend. On aligne
       donc les `tempoChanges` du tickLookup sur la carte pré-cuite réelle. */
    function syncTickLookupTempo(tickLookup, midiFile, tickShift) {
      try {
        if (!tickLookup || !tickLookup.masterBars || !tickLookup.masterBars.length) return 0;
        const midi = alphaTab.midi || {};
        const TT = (midi.MidiEventType || {}).TempoChange;
        const TCL = midi.MasterBarTickLookupTempoChange;
        if (!TT || typeof TCL !== 'function') return 0;
        const shift = isFinite(tickShift) ? tickShift : 0;
        const evs = [];
        for (const tr of midiFile.tracks) for (const e of tr.events) {
          if (e.type === TT && e.beatsPerMinute > 0) {
            evs.push({ tick: e.tick - shift, bpm: e.beatsPerMinute });
          }
        }
        if (!evs.length) return 0;
        evs.sort((a, b) => a.tick - b.tick);
        let ei = 0, current = evs[0].bpm, n = 0;
        for (const mb of tickLookup.masterBars) {
          while (ei < evs.length && evs[ei].tick <= mb.start) {
            current = evs[ei].bpm;
            ei++;
          }
          const changes = [new TCL(mb.start, current)];
          let j = ei;
          while (j < evs.length && evs[j].tick < mb.end) {
            changes.push(new TCL(evs[j].tick, evs[j].bpm));
            j++;
          }
          mb.tempoChanges = changes;
          n++;
        }
        return n;
      } catch (e) {
        console.warn('[tempo] mise à jour du tickLookup impossible', e);
        return 0;
      }
    }

    /* ============ TEMPO PRÉ-CUIT (stratégie C, BUGFIX-TOTAL P2) =========
       `loadMidiForScore()` génère le MidiFile du score puis le passe au
       lecteur : `MidiFileGenerator.generate()` → `player.loadMidiFile(midi)`.
       On s'intercale SUR LA MÉTHODE DE GÉNÉRATION : une fois le fichier MIDI
       produit et les points de synchro calculés (même passe), on RÉÉCRIT ses
       `TempoChangeEvent` selon la règle de segment de MixSync — LA MÊME table
       que le pont audio (`segmentsFrom`). Le lecteur joue alors la partition
       au tempo de l'enregistrement avec `playbackSpeed = 1` : plus aucune
       écriture de `playbackSpeed` en lecture (RC-2/RC-3 supprimés à la
       source). Guardé sur l'audio embarqué : sans lui, aucun changement.

       Enveloppe de PROTOTYPE (comme la normalisation des renvois) : elle
       s'applique à toutes les générations, y compris une re-génération après
       `updateSettings`. Jamais d'exception : échec → on continue. */
    function installTempoPrebake() {
      try {
        const MFG = alphaTab.midi && alphaTab.midi.MidiFileGenerator;
        if (!MFG || !MFG.prototype || MFG.prototype.__gp8Prebake) return;
        const orig = MFG.prototype.generate;
        MFG.prototype.generate = function () {
          const r = orig.apply(this, arguments);
          try {
            const h = this._handler;
            const midiFile = h && h._midiFile;
            const sp = this.syncPoints;
            if (midiFile && sp && sp.length && hasEmbeddedAudio(this._score)) {
              const n = MixSync.prebake(midiFile,
                sp.map(p => ({ tick: p.synthTick, t: p.synthTime, a: p.syncTime, tail: !!p.tail })),
                h.tickShift);
              const nc = syncTickLookupTempo(this.tickLookup, midiFile, h.tickShift);
              trace('tempo', n + ' tempo(s) pré-cuit(s)' +
                (nc ? ' · curseur recalé sur ' + nc + ' mesure(s)' : ''));
              /* CURSEUR ANIMÉ. alphaTab ancre le curseur sur
                 `modifiedTempo / originalTempo` (`syncBpm × playbackSpeed` sur
                 le tempo courant du MIDI). Avant P2, `originalTempo` était le
                 tempo NOTÉ et `syncBpm` compensait l'écart audio : le rapport
                 était faussé par la pente. Maintenant que le MIDI EST au tempo
                 de l'enregistrement, plus aucune compensation n'est à faire :
                 on pose `syncBpm = synthBpm` (« aucun tempo modifié »), et le
                 rapport redevient exact. `updateSyncPoints` (appelé juste après
                 par `loadMidiForScore`, même tableau) reçoit ces points. */
              for (const p of sp) if (p.synthBpm > 0) p.syncBpm = p.synthBpm;
              /* 1er tempo du MIDI pré-cuit : base de l'overlay du décompte
                 (alphaTab génère le count-in avec `tempoChanges[0]`). */
              const TT = (alphaTab.midi.MidiEventType || {}).TempoChange;
              let first = null;
              for (const tr of midiFile.tracks) for (const e of tr.events) {
                if (e.type === TT && e.beatsPerMinute > 0 && (!first || e.tick < first.tick)) first = e;
              }
              S.midiTempo0 = first ? first.beatsPerMinute : null;
            }
          } catch (e) {
            console.warn('[tempo] pré-cuisson impossible', e);
          }
          return r;
        };
        MFG.prototype.__gp8Prebake = true;
      } catch (e) {
        console.warn('[tempo] installation de la pré-cuisson impossible', e);
      }
    }

    /* ============ CURSEUR : REPRISES D'UN MÊME BEAT =========
       Une mesure vide (ou un beat unique) répétée réutilise le MÊME objet
       `Beat` et les MÊMES bounds graphiques. Au début de la reprise,
       `startBeatX` égale `previousBeatBounds.onNotesX` : le renderer saute
       `placeBeatCursor`, et la transition part de la fin du passage précédent.
       Le curseur reste collé à la fin. On force la remise en place quand le
       résultat change d'occurrence (`start` différent) pour le même beat. */
    function installCursorRepeatFix(api) {
      if (!api || api.__gp8CursorRepeatFix) return;
      const orig = api._cursorUpdateBeat;
      if (typeof orig !== 'function') {
        trace('curseur', 'correctif reprises indisponible (_cursorUpdateBeat absent)');
        return;
      }
      api._cursorUpdateBeat = function (lookupResult, stop, shouldScroll, cursorSpeed, forceUpdate) {
        let force = forceUpdate;
        const prev = this._currentBeat;
        if (!force && prev && lookupResult && lookupResult.beat === prev.beat &&
            lookupResult.start !== prev.start) {
          force = true;
        }
        return orig.call(this, lookupResult, stop, shouldScroll, cursorSpeed, force);
      };
      api.__gp8CursorRepeatFix = true;
      trace('curseur', 'correctif reprises de mesures identiques installé');
    }

    /* Remplit le modèle avec les niveaux d'origine SANS toucher aux canaux
       (alphaTab les met déjà à jour lui-même sur `readyForPlayback`). */
    function seedMixVolumes() {
      const m = S.mix;
      if (!m || !S.score) return;
      S.score.tracks.forEach(t => {
        if (!m.vol.has(t.index)) m.vol.set(t.index, defaultTrackVolume(t));
      });
    }

    /* ---- Travaux lourds, DÉPORTÉS après le premier rendu ----
     * `MixSync.build()` refait une passe complète du score
     * (generateSyncPoints) et `ensureMixAudio()` copie le MP3 dans un Blob +
     * l'ouvre dans <audio>. Aucun des deux n'est nécessaire pour AFFICHER la
     * partition : les on met dans un setTimeout(0) planifié depuis
     * `scoreLoaded`, donc exécuté après `loadMidiForScore()` + `render()`.
     * Sans audio embarqué, on n'appelle rien du tout (gain majeur pour .gp5). */
    function deferAudioWork(score) {
      setTimeout(() => {
        if (S.score !== score) return;          // un autre fichier a pris le relais
        const t0 = performance.now();
        if (hasEmbeddedAudio(score)) {
          MixSync.build(score);                 // pont axe pré-cuit → axe audio
          applySpeed();                         // vitesse utilisateur (playbackSpeed)
          ensureMixAudio().then(ok => {         // branche le <audio> (async, sans toast)
            if (ok) warmUpFirstPlay(score);
            else App.holdLoader(false);
          });
          MixSync.onState(S.api && S.api.playerState);
        } else {
          App.holdLoader(false);
        }
        applyMix();                             // canaux : mute + volumes non-standard
        if (S.perf) {
          S.perf.deferred = Math.round(performance.now() - t0);
          reportPerf();
        }
      }, 0);
    }

    /* Chronomètre : une seule ligne en console pour savoir OÙ ça coûte. */
    function markPaint() {
      if (!S.perf || S.perf.paint !== undefined) return;
      S.perf.paint = Math.round(performance.now() - S.perf.t0);
    }
    function markRender() {
      if (!S.perf || S.perf.rendered !== undefined) return;
      S.perf.rendered = Math.round(performance.now() - S.perf.t0);
      reportPerf();
    }
    function reportPerf() {
      const p = S.perf;
      if (!p || p.reported) return;
      if (p.rendered === undefined || p.deferred === undefined) return;  // les 2 bouts
      p.reported = true;
      console.log(
        `[perf] « ${p.name} » → scoreLoaded +${p.scoreLoaded} ms ` +
        `(handler mélangeur ${p.handler} ms) · 1ᵉʳ affichage +${p.paint ?? p.rendered} ms · ` +
        `rendu complet +${p.rendered} ms · audio/canaux +${p.deferred} ms`
      );
    }

    /* Synthèse forcée, pour le garde-fou : ce qui MANQUE fait partie du
       diagnostic (un `rendered` indéfini == le worker n'a jamais fini).
       Retourne une phrase courte réutilisable dans un toast. */
    function flushPerf() {
      const p = S.perf;
      if (!p) return 'aucun chargement suivi';
      const msg =
        `scoreLoaded +${p.scoreLoaded ?? '—'} ms · layout ${nLayout} partial(s), ` +
        `${nPaint} peint(es) · agencement complet ${p.rendered === undefined ? 'JAMAIS terminé' : '+' + p.rendered + ' ms'}`;
      if (!p.reported) {
        p.reported = true;
        console.warn(`[perf] « ${p.name} » INCOMPLET → ${msg}`);
      }
      return msg;
    }

    /* Applique le modèle complet en une passe. Idempotent.
       Les appels alphaTab sont GROUPÉS : `changeTrackMute` refait un passage
       complet des tracks à chaque appel (parseTracks → _trackIndexesToTracks),
       on passe donc de 2N appels à 2 + autant de volumes non-standard. */
    function applyMix(forceVolumes) {
      if (!S.api || !S.score || !S.mix) return;
      const m = S.mix;
      const audible = [], silenced = [];
      const customVol = new Map();      // niveau personnalisé → [tracks]

      S.score.tracks.forEach(t => {
        if (!m.vol.has(t.index)) m.vol.set(t.index, defaultTrackVolume(t));
        (trackAudible(t.index) ? audible : silenced).push(t);

        const v = m.vol.get(t.index);
        if (forceVolumes || Math.abs(v - defaultTrackVolume(t)) > 1e-6) {
          let g = customVol.get(v);
          if (!g) { g = []; customVol.set(v, g); }
          g.push(t);
        }
      });

      if (audible.length)  S.api.changeTrackMute(audible, false);
      if (silenced.length) S.api.changeTrackMute(silenced, true);
      customVol.forEach((tracks, v) => S.api.changeTrackVolume(tracks, v));

      applyVolumes();               // Master + volume de l'audio (mute/solo audio)
      App.refreshMixStates();       // reflet DOM du modèle dans le tiroir
    }

    /* -------- Commandes du mélangeur --------
     * Elles modifient le MODÈLE puis rappellent applyMix(). Le DOM ne donne
     * jamais la réplique : il est re peint par refreshMixStates(). */

    /* --- AFFICHAGE : indépendant de l'ÉCOUTE ---
       Masquer une piste ne la met PAS en mute : alphaTab génère le MIDI de
       toutes les pistes (`loadMidiForScore`), `renderTracks()` ne fait que
       choisir celles qu'on DESSINE. D'où le choix de deux modèles séparés.

       `display` vaut 'all' (défaut) ou un Set d'index visibles. Il ne passe
       JAMAIS à vide : `renderTracks([])` est un no-op chez alphaTab (l.45831
       teste `tracks.length > 0`), l'écran resterait donc affiché à l'ancien
       contenu pendant que le modèle dirait « rien ». On garde au minimum une
       piste visible — c'est aussi la contrainte d'alphaTab. */
    function isDisplayed(idx) {
      const d = S.mix ? S.mix.display : 'all';
      return d === 'all' || (d instanceof Set && d.has(idx));
    }
    function displayedTracks() {
      if (!S.score || !S.mix) return [];
      if (S.mix.display === 'all') return S.score.tracks.slice();
      return S.score.tracks.filter(t => S.mix.display.has(t.index));
    }
    function applyDisplay() {
      const tracks = displayedTracks();
      if (!tracks.length || !S.api) return;      // jamais renderTracks([])
      S.api.renderTracks(tracks);                // re-dessin, MIDI intact
      App.refreshMixStates();                    // réallume les yeux allumés
    }

    /* « Tout afficher » (bouton du tiroir) — ou isolation d'une piste.
       Invariant du modèle : `display` est TOUJOURS 'all' ou un Set, jamais
       un nombre brut (sinon isDisplayed() ne saurait plus le lire). */
    function showTrack(index) {
      if (!S.score || !S.mix) return;
      if (index !== 'all' && !S.score.tracks[index]) return;
      S.mix.display = index === 'all' ? 'all' : new Set([index]);
      applyDisplay();
    }

    /* Oeil d'une ligne : bascule CETTE piste sans toucher aux autres.
       → 1 piste, plusieurs, ou toutes : le modèle accepte tout. */
    function toggleDisplay(idx) {
      const m = S.mix;
      if (!S.score || !m || !S.score.tracks[idx]) return;

      let set;
      // `'all'` ET toute valeur inattendue = tout affiché (jamais de crash)
      if (!(m.display instanceof Set)) {
        set = new Set(S.score.tracks.map(t => t.index));
        set.delete(idx);
      } else {
        set = new Set(m.display);                // copie : on ne mutle pas
        if (set.has(idx)) set.delete(idx); else set.add(idx);
      }

      if (set.size === 0) {                      // on n'affiche jamais « rien »
        App.toast('Une piste au minimum doit rester affichée.', 'info');
        return;
      }
      // forme canonique : tout affiché == 'all' (évite deux états identiques)
      m.display = set.size === S.score.tracks.length ? 'all' : set;
      applyDisplay();
    }
    function toggleTrackMute(idx) {
      const m = S.mix;
      if (m.muted.has(idx)) m.muted.delete(idx); else m.muted.add(idx);
      applyMix();
    }
    function toggleTrackSolo(idx) {
      const m = S.mix;
      m.solo = (m.solo === idx) ? null : idx;   // un seul solo : remplace l'autre
      applyMix();
    }
    function setTrackVolume(idx, v) {
      S.mix.vol.set(idx, clamp(v, 0, 1.5));
      applyMix();
    }
    function toggleAudioMute() {
      S.mix.audioMute = !S.mix.audioMute;
      applyMix();
    }
    function toggleAudioSolo() {
      const m = S.mix;
      m.solo = (m.solo === 'audio') ? null : 'audio';
      applyMix();
    }
    /* Bouton « Réinit. mix » du tiroir : on garde l'affichage, on remet à zéro
       l'écoute (mute / solo / niveaux). */
    function resetMix() {
      const display = S.mix ? S.mix.display : 'all';
      createMix();
      S.mix.display = display;
      seedMixVolumes();
      applyMix(true);   // forceVolumes : TOUS les niveaux reviennent à l'origine
    }

    /* Récupère le blob audio embarqué (sans le brancher).
       `quiet` = pas de toast (usage automatique au chargement d'un score). */
    async function getEmbeddedBlob(quiet) {
      let blob = null;
      // 3a. ce qu'alphaTab a déjà extrait du .gp
      if (S.score) blob = EmbeddedAudio.fromScore(S.score);
      // 3b. sinon on ouvre soi-même le zip avec JSZip (bonus)
      if (!blob && S.currentFile && typeof JSZip !== 'undefined') {
        if (!quiet) App.loader(true, 'Extraction de l\'audio embarqué (JSZip)…');
        try {
          const res = await EmbeddedAudio.extract(S.currentFile);
          if (res) blob = res.blob;
        } catch (e) { console.warn('JSZip', e); }
        if (!quiet) App.loader(false);
      }
      if (!blob && !quiet) App.toast('Aucun audio embarqué détecté dans ce fichier.', 'error');
      return blob;
    }

    async function prepareExternalAudio(quiet) {
      const blob = await getEmbeddedBlob(quiet);
      if (!blob) { AudioSync.setSource(null); return false; }
      return await AudioSync.setSource(blob);
    }
    /* Mode Mix : on branche l'audio dès qu'un score est chargé. */
    function ensureMixAudio() {
      return prepareExternalAudio(true).then(ok => {
        if (ok) { MixSync.start(); MixSync.onState(S.api && S.api.playerState); }
        return ok;
      }).catch(() => false);
    }

    /* ---------- Préparation silencieuse du premier play ----------
       Le premier play déclenche dans MixSync une calibration de latence :
       après ~1 s, si l'écart audio/synthé est de 5 à 150 ms, un seek unique
       recale la piste. Ce seek s'entend comme une petite saccade dans la
       première mesure. On le consomme ici, à volume nul, derrière le loader :
       l'utilisateur ne l'entend pas et son premier play est déjà calibré. */
    function warmUpFirstPlay(score) {
      if (!S.api || S.score !== score || !hasEmbeddedAudio(score) ||
          S.warming || S.playing) {
        App.holdLoader(false);
        return;
      }
      S.warming = true;
      App.holdLoader(true);
      App.loader(true, 'Préparation audio…');

      const master = S.master, audioVol = S.audioVolume;
      let metVol = 0, countVol = 0;
      try {
        metVol = S.api.metronomeVolume;
        countVol = S.api.countInVolume;
        S.api.metronomeVolume = 0;
        S.api.countInVolume = 0;
      } catch (e) {}
      S.master = 0;
      S.audioVolume = 0;
      applyVolumes();

      try { S.api.stop(); } catch (e) {}
      try { S.api.play(); } catch (e) {}

      const t0 = performance.now();
      const finish = () => {
        if (!S.warming) return;
        try { S.api.stop(); } catch (e) {}
        S.master = master;
        S.audioVolume = audioVol;
        applyVolumes();
        try {
          S.api.metronomeVolume = metVol;
          S.api.countInVolume = countVol;
        } catch (e) {}
        S.warming = false;
        App.holdLoader(false);
        App.loader(false);
        try { S.api.tickPosition = 0; } catch (e) {}
        trace('préparation audio', 'calibration ' +
          (MixSync._probe && MixSync._probe().biasCalibrated ? 'OK' : 'non concluante'));
        if (pendingPlay) {
          pendingPlay = false;
          setTimeout(play, 0);
        }
      };
      const check = () => {
        if (!S.warming) return;
        if (S.score !== score) { finish(); return; }
        let calibrated = false;
        try { calibrated = !!(MixSync._probe && MixSync._probe().biasCalibrated); } catch (e) {}
        if (calibrated || performance.now() - t0 >= 2000) finish();
        else setTimeout(check, 60);
      };
      setTimeout(check, 60);
    }

    /* -------- Boucle --------
       État DOUBLE et INDÉPENDANT :
         S.loopRange → la plage A→B (modèle local, source de vérité)
         S.loopOn    → l'icône « boucle A→B (L) » = alphaTab.isLooping
       Décocher L conserve la plage ET son surlignage : la lecture se fait
       alors une seule fois dedans.                                    */
    function setLoopOn(on) {
      S.loopOn = !!on;
      if (S.api) S.api.isLooping = !!on;
      App.syncLoop(!!on);
    }

    function toggleLoop() { setLoopOn(!S.loopOn); }

    function setLoopRange(startIdx, endIdx) {
      if (!S.score || !S.api || startIdx < 0 || endIdx < 0) return;
      const bars = S.score.masterBars;
      const a = Math.min(startIdx, endIdx), b = Math.max(startIdx, endIdx);
      const ea = perfEntryOfBar(a), eb = perfEntryOfBar(b);
      if (!ea || !eb) {
        const bad = !ea ? a : b;
        App.toast(`Mesure ${bad + 1} jamais jouée (masquée par une reprise) : boucle impossible.`, 'info');
        return;
      }
      const range = new (AT.PlaybackRange || Object)();
      /* Ticks PERFORMANCE : première occurrence jouée de a → fin de la
         première occurrence de b. Utiliser bars[a].start (partition) faisait
         boucler un autre passage dès qu'une reprise précédait la zone. */
      range.startTick = ea.start;
      range.endTick   = eb.end > ea.start ? eb.end : S.api.endTick;
      S.api.playbackRange = range;   // → playbackRangeChanged (asynchrone)
      setLoopOn(true);               // B2 : l'icône L s'allume tout de suite
      S.currentBar = a;
      $('#barLabel').textContent = `M. ${a + 1}/${bars.length}`;
      App.toast(`Boucle mesures ${a + 1} → ${b + 1}`, 'info');
    }

    function clearLoopRange() {
      if (!S.api) return;
      S.loopRange = null;            // AVANT, sinon l'événement `null` ci-dessous
      S.api.playbackRange = null;    // serait interprété comme un clic à la souris
      S.api.clearPlaybackRangeHighlight();
      /* alphaTab ne vide PAS _selectionStart/_selectionEnd ici (l.47877) :
         sans ça, le surlignage réapparaîtrait au prochain re-render. */
      try { S.api._selectionStart = void 0; S.api._selectionEnd = void 0; } catch (e) {}
      setLoopOn(false);
      App.onPlaybackRange(null);
    }

    /* -------- Affichage --------
       ⚠ enum → ENTIER : voir enumId(). Affecter 'horizontal' (string) ferait
       retomber silencieusement sur LayoutMode.Page. */
    function setLayout(mode) {
      S.api.settings.display.layoutMode = layoutId(mode);
      S.api.updateSettings();
      S.api.render();
    }
    function setScrollMode(mode) {
      S.api.settings.player.scrollMode = scrollId(mode);
      S.api.updateSettings();
    }
    function setSpeed(pct) { S.userSpeed = pct > 0 ? pct : 1; applySpeed(); }

    /* TEMPO PRÉ-CUIT (stratégie C) : le tempo de l'enregistrement est écrit
       dans le MidiFile (installTempoPrebake) — le synthé joue donc la
       partition au bon tempo SANS que l'on touche `playbackSpeed`. Cette
       fonction ne transmet plus que la VITESSE UTILISATEUR (1,0× = natif),
       seul écrivain de `playbackSpeed` avec le geste humain. Sans audio
       embarqué, MixSync retombe sur le simple userSpeed. */
    function applySpeed() {
      MixSync.setUserSpeed(S.userSpeed);
    }

    function refreshModeDependentUI() {
      App.syncMetronome(S.metronomeOn, isSynthMode());
      App.syncCountIn(S.countInOn, isSynthMode());
      applyVolumes();
    }

    return {
      S, init, loadFile,
      play, pause, toggle, stop, seekRatio, gotoBar,
      setMetronome, setMetronomeVolume, setCountIn,
      setMasterVolume, setAudioVolume,
      // mélangeur : tout part du modèle S.mix
      showTrack, toggleDisplay, isDisplayed, toggleTrackMute, toggleTrackSolo, setTrackVolume,
      toggleAudioMute, toggleAudioSolo, resetMix, applyMix,
      toggleLoop, setLoopOn, setLoopRange, clearLoopRange,
      perfBarIndexAt, perfStartOfBar, perfEndOfBar,
      setLayout, setScrollMode, setSpeed, applyVolumes, isSynthMode,
      flushPerf
    };
  })();

