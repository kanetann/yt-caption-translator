// content-main.js
// メインワールド(MAIN world)で動作。YouTubeのページ内部プレーヤー(movie_player)を
// 直接操作して、字幕の自動翻訳・表示スタイルのリセットを行う。
// chrome.* APIはここでは使えないため、設定はcontent-bridge.jsからpostMessageで受け取る。

(() => {
  const MSG_SOURCE = "yt-subtitle-ext";
  const CAPTION_STYLE_KEY = "yt-player-caption-display-settings";
  const POLL_INTERVAL_MS = 300;
  const POLL_TIMEOUT_MS = 20000;
  // setOption('captions','track', ...) は呼ぶたびにYouTube側へ字幕データの
  // 再取得リクエスト(/api/timedtext)が飛ぶ。300ms間隔でポーリングのたびに
  // 呼んでしまうとすぐにレート制限(429)へ達し、字幕そのものが読み込めなく
  // なる。setOptionの実呼び出しだけは間隔を空け、かつ最大試行回数を設ける。
  // 連続で反映確認に失敗した場合は間隔を指数的に伸ばし、さらに負荷を抑える。
  const MIN_SET_OPTION_INTERVAL_MS = 1500;
  const MAX_SET_OPTION_INTERVAL_MS = 8000;
  const MAX_SET_OPTION_ATTEMPTS = 6;
  // 広告(ミッドロール)等でYouTube側が字幕状態をリセットした場合の再適用回数の上限。
  // ユーザーの手動変更とリセットは完全には区別できないため、無制限に再適用して
  // 「ユーザーの操作と戦い続ける」事態を避ける。
  const MAX_REAPPLY_PER_VIDEO = 3;
  // ユーザーが再生中に手動でCCをON/OFFした変化を拾うための監視間隔。
  // setOption等は呼ばず状態確認のみなので、この頻度でも429等のリスクはない。
  const OFF_WATCH_INTERVAL_MS = 2000;
  // setOption自体は成功(トラック選択状態はすぐ反映される)しても、その裏で
  // 実際の字幕テキストを取得する非同期通信(/api/timedtext)がレート制限
  // (429)等で失敗し、テキストが一切描画されないことがある。トラック選択の
  // 成否だけでは検知できないため、DOM上に実際にテキストが出るかを別途監視する。
  const RENDER_CHECK_INTERVAL_MS = 1000;
  const RENDER_CHECK_TIMEOUT_MS = 20000;
  const RENDER_CHECK_MIN_PLAYING_MS = 4000;

  let config = null;
  let lastAppliedVideoId = null;
  let lastAppliedState = null; // 直近の適用結果 (translated / native / excluded / ...)
  let reapplyVideoId = null;
  let reapplyCount = 0;
  let applyInFlight = false;
  let pendingTimeoutState = null; // ポーリング打ち切り時に通知する暫定状態
  let lastSetOptionAt = 0;
  let setOptionAttemptVideoId = null;
  let setOptionAttempts = 0;
  // 動画を連続で切り替えるとその都度カウンタがリセットされ、動画をまたいで
  // 立て続けにsetOptionが呼ばれてしまう（＝レート制限の主因）。それを防ぐため
  // 直近で規定回数失敗した場合は動画が変わっても一定時間setOption自体を止める。
  let globalCooldownUntil = 0;
  const GLOBAL_COOLDOWN_MS = 30000;
  let stopRenderCheck = null; // 実行中の描画監視を止めるための関数

  // --- 設定の受信 -----------------------------------------------------

  window.addEventListener("message", (event) => {
    if (event.source !== window) return;
    const data = event.data;
    if (!data || data.source !== MSG_SOURCE) return;
    if (data.type === "config") {
      const prev = config;
      config = data.config;
      if (!config) return;

      if (!config.enabled) {
        // 有効→無効へ切り替わったら、適用済みの翻訳を解除して元の字幕に戻す
        if (!prev || prev.enabled) {
          restoreOriginalTrack();
          reportStatus("disabled");
        }
        cancelRenderCheck();
        lastAppliedVideoId = null;
        lastAppliedState = null;
        return;
      }

      // 翻訳先言語・品質関連・チャンネル除外の設定が変わったら、現在の動画に再適用する
      const changed =
        !prev ||
        !prev.enabled ||
        prev.targetLang !== config.targetLang ||
        prev.skipSameLanguage !== config.skipSameLanguage ||
        prev.forceOn !== config.forceOn ||
        JSON.stringify(prev.excludedChannels || []) !== JSON.stringify(config.excludedChannels || []);
      if (changed) {
        lastAppliedVideoId = null;
        scheduleApply();
      }
    }
  });

  // 起動直後、bridgeより先に走った場合に備えて設定の再送を要求
  window.postMessage({ source: MSG_SOURCE, type: "request-config" }, "*");

  // --- プレーヤー取得 ---------------------------------------------------

  function getPlayer() {
    const el = document.getElementById("movie_player");
    if (el && typeof el.getOption === "function" && typeof el.setOption === "function") {
      return el;
    }
    return null;
  }

  function getCurrentVideoId() {
    try {
      const url = new URL(location.href);
      return url.searchParams.get("v") || location.pathname;
    } catch {
      return location.href;
    }
  }

  function getVideoDetails(player) {
    try {
      const resp = player && typeof player.getPlayerResponse === "function"
        ? player.getPlayerResponse()
        : null;
      return (resp && resp.videoDetails) || null;
    } catch {
      return null;
    }
  }

  // --- 状態通知 ----------------------------------------------------------
  // 適用結果をbridge経由でバックグラウンドへ送り、バッジ・ポップアップに表示する。
  // state: translated / native / no-captions / unavailable / failed /
  //        disabled / excluded / none

  function reportStatus(state) {
    const details = getVideoDetails(getPlayer());
    lastAppliedState = state;
    window.postMessage(
      {
        source: MSG_SOURCE,
        type: "status",
        status: {
          state,
          videoId: getCurrentVideoId(),
          targetLang: config ? config.targetLang : null,
          channelId: (details && details.channelId) || null,
          channelName: (details && details.author) || null,
        },
      },
      "*"
    );
  }

  // --- 字幕トラックの選定 -------------------------------------------------

  function pickBaseTrack(tracklist) {
    if (!Array.isArray(tracklist) || tracklist.length === 0) return null;
    // is_default / isDefault のようなフラグを優先。無ければ先頭。
    const withFlag = tracklist.find((t) => t && (t.is_default || t.isDefault));
    return withFlag || tracklist[0];
  }

  function isAsrTrack(track) {
    return !!(track && (track.kind === "asr" || track.is_asr || track.isAsr));
  }

  // 現在プレーヤー上で字幕表示がON(何らかのトラックが選択されている)かどうか。
  // OFFの場合、getOption('captions','track')は空オブジェクト等を返す。
  function isTrackOn(track) {
    if (!track) return false;
    return !!(typeof track.languageCode === "string" && track.languageCode) || !!track.translationLanguage;
  }

  // ターゲット言語の字幕トラックが元から用意されている場合、それを返す。
  // 人力字幕(非ASR)があればASRより優先する。
  function findNativeTrack(tracklist, targetLangCode) {
    if (!Array.isArray(tracklist)) return null;
    const candidates = tracklist.filter(
      (t) => t && typeof t.languageCode === "string" && t.languageCode.startsWith(targetLangCode)
    );
    if (candidates.length === 0) return null;
    const humanMade = candidates.find((t) => !isAsrTrack(t));
    return humanMade || candidates[0];
  }

  // YouTubeの内部メニューはtranslationLanguageの languageName (simpleText等) を
  // 使ってラベルを描画するため、languageCodeだけを渡すと "undefined" と表示されてしまう。
  // getOption('captions','translationLanguages') が返す一覧から該当言語のオブジェクトを
  // そのまま使うことで、正しいラベル付きの翻訳言語オブジェクトを渡す。
  // 候補に無い言語は捏造せず null を返す（呼び出し側は翻訳を諦める）。
  function resolveTranslationLanguage(player, targetLangCode) {
    let list = null;
    try {
      list = player.getOption("captions", "translationLanguages");
    } catch {
      list = null;
    }
    if (!Array.isArray(list)) return null;
    const exact = list.find((l) => l && l.languageCode === targetLangCode);
    if (exact) return exact;
    // "en" 指定に対して "en-US" しか無い場合など、前方一致でも拾う
    const prefixMatch = list.find(
      (l) => l && typeof l.languageCode === "string" && l.languageCode.startsWith(targetLangCode)
    );
    return prefixMatch || null;
  }

  // 現在適用したいトラックを決定する。
  // - skipSameLanguage有効時: 元言語が既にターゲットと同じ、または母国語の
  //   正規字幕が存在するなら、翻訳せずそのまま表示する（品質優先）。
  // - それ以外は翻訳を試みる。翻訳候補に無い言語なら諦める（null）。
  function determineDesiredTrack(player, baseTrack, tracklist, cfg) {
    const targetLang = cfg.targetLang;

    if (cfg.skipSameLanguage) {
      if (typeof baseTrack.languageCode === "string" && baseTrack.languageCode.startsWith(targetLang)) {
        return { track: baseTrack, isTranslated: false };
      }
      const native = findNativeTrack(tracklist, targetLang);
      if (native) {
        return { track: native, isTranslated: false };
      }
    }

    const translationLanguage = resolveTranslationLanguage(player, targetLang);
    if (!translationLanguage) {
      return null;
    }
    return { track: { ...baseTrack, translationLanguage }, isTranslated: true };
  }

  // 現在プレーヤーに適用されているトラックが、狙った言語と一致しているか判定する。
  // 翻訳トラック(translationLanguage)・母国語の生トラック(languageCode)どちらにも対応。
  function currentMatchesTarget(current, targetLang) {
    if (!current) return false;
    if (current.translationLanguage && current.translationLanguage.languageCode) {
      return current.translationLanguage.languageCode.startsWith(targetLang);
    }
    return typeof current.languageCode === "string" && current.languageCode.startsWith(targetLang);
  }

  // --- 字幕テキストの実描画監視 --------------------------------------------
  // トラックの選択状態(getOption)は成功していても、裏で走る字幕データ取得
  // (/api/timedtext)がレート制限等で失敗し、テキストが一切表示されない
  // ケースがある。再生が一定時間進んでも一度もテキストが描画されなければ、
  // 「成功」として通知済みのステータスを取得失敗に訂正する。
  function cancelRenderCheck() {
    if (stopRenderCheck) {
      stopRenderCheck();
      stopRenderCheck = null;
    }
  }

  function scheduleRenderCheck(videoId) {
    cancelRenderCheck();
    const startedAt = Date.now();
    let playingMs = 0;
    let sawText = false;

    const intervalId = setInterval(() => {
      if (getCurrentVideoId() !== videoId) {
        cancelRenderCheck();
        return;
      }

      const videoEl = document.querySelector("#movie_player video");
      if (videoEl && !videoEl.paused && !videoEl.ended) {
        playingMs += RENDER_CHECK_INTERVAL_MS;
      }

      // コンテナのクラス名はYouTube側の実装変更に備え、複数候補を見る
      const captionEl = document.querySelector(
        ".ytp-caption-window-container, .captions-text"
      );
      const text = captionEl && captionEl.textContent ? captionEl.textContent.trim() : "";
      if (text) {
        sawText = true;
        cancelRenderCheck();
        return;
      }

      const elapsed = Date.now() - startedAt;
      const done = playingMs >= RENDER_CHECK_MIN_PLAYING_MS || elapsed >= RENDER_CHECK_TIMEOUT_MS;
      if (done) {
        cancelRenderCheck();
        if (!sawText && playingMs >= RENDER_CHECK_MIN_PLAYING_MS && lastAppliedVideoId === videoId) {
          console.warn("[yt-subtitle-ext] caption text never rendered, marking as failed");
          reportStatus("failed");
        }
      }
    }, RENDER_CHECK_INTERVAL_MS);

    stopRenderCheck = () => clearInterval(intervalId);
  }

  // --- チャンネル除外・翻訳の解除 -----------------------------------------

  function isChannelExcluded(channelId) {
    if (!channelId || !config || !Array.isArray(config.excludedChannels)) return false;
    return config.excludedChannels.some((c) => c && c.id === channelId);
  }

  // 適用済みの翻訳を解除して元のトラックに戻す。
  // 字幕表示自体のON/OFFは変更しない（ユーザーの手動操作を尊重する）。
  function restoreOriginalTrack() {
    const player = getPlayer();
    if (!player) return;
    try {
      const current = player.getOption("captions", "track");
      if (current && current.translationLanguage) {
        const restored = { ...current };
        delete restored.translationLanguage;
        player.setOption("captions", "track", restored);
      }
    } catch (err) {
      console.debug("[yt-subtitle-ext] restoreOriginalTrack failed", err);
    }
  }

  // --- 字幕の適用処理 ----------------------------------------------------

  function applyCaptions() {
    if (!config || !config.enabled) return false;
    const player = getPlayer();
    if (!player) return false;

    const videoId = getCurrentVideoId();
    if (videoId === lastAppliedVideoId) {
      if (lastAppliedState === "translated" || lastAppliedState === "native") {
        // 適用済みでも、広告(ミッドロール)等でYouTube側が字幕状態をリセット
        // していることがある。現在のトラックを確認し、崩れていれば再適用
        // フローへ入り直す。ただし、ユーザーが手動でCCをOFFにした場合は
        // 「崩れ」ではなくユーザーの意思なので、以後この動画では触らない。
        let current = null;
        try {
          current = player.getOption("captions", "track");
        } catch {
          return true;
        }
        if (!isTrackOn(current)) {
          reportStatus("off");
          return true;
        }
        if (currentMatchesTarget(current, config.targetLang)) return true;
        // ユーザーが手動で別の翻訳言語を選んだ場合は、その選択を尊重して触らない
        if (current && current.translationLanguage) return true;
        // 回数カウンタは動画単位。再適用の途中経過(ポーリング)ではリセットしない
        if (reapplyVideoId !== videoId) {
          reapplyVideoId = videoId;
          reapplyCount = 0;
        }
        if (reapplyCount >= MAX_REAPPLY_PER_VIDEO) return true;
        reapplyCount += 1;
        setOptionAttempts = 0;
        lastAppliedVideoId = null;
      } else if (lastAppliedState === "off") {
        // もともと字幕がOFF、またはユーザーがOFFにした動画。
        // ユーザーが後から手動でONにした場合のみ追いかけて翻訳を適用する。
        let current = null;
        try {
          current = player.getOption("captions", "track");
        } catch {
          return true;
        }
        if (!isTrackOn(current)) return true;
        lastAppliedVideoId = null;
      } else {
        return true;
      }
    }

    try {
      // チャンネル除外: 該当チャンネルの動画では一切干渉しない。
      // getPlayerResponseがSPA遷移直後に前の動画の情報を返すことがあるため、
      // videoIdの一致を確認できた場合のみ判定する。
      const details = getVideoDetails(player);
      if (
        details &&
        details.videoId &&
        details.videoId === videoId &&
        isChannelExcluded(details.channelId)
      ) {
        restoreOriginalTrack();
        lastAppliedVideoId = videoId;
        reportStatus("excluded");
        return true;
      }

      if (typeof player.loadModule === "function") {
        player.loadModule("captions");
      }

      const tracklist = player.getOption("captions", "tracklist", { includeAsr: true });
      if (!tracklist || tracklist.length === 0) {
        // 字幕トラックが存在しない動画（またはキャプションモジュール初期化前）。
        // ポーリング打ち切りまで待って確定しなければ「字幕なし」として通知する。
        pendingTimeoutState = "no-captions";
        return false;
      }

      const baseTrack = pickBaseTrack(tracklist);
      if (!baseTrack) {
        pendingTimeoutState = "no-captions";
        return false;
      }

      // スタイルのリセットは、字幕トラック設定より先に行う。
      // 「reload」は内部的にキャプション表示を再構築する操作であり、
      // これをトラック設定の後に呼ぶと反映が上書き・不安定化するおそれが
      // あるため、先に済ませてから最後にトラックを確定させる。
      if (config.resetStyle) {
        let hadCustomStyle = false;
        try {
          hadCustomStyle = window.localStorage.getItem(CAPTION_STYLE_KEY) !== null;
          if (hadCustomStyle) window.localStorage.removeItem(CAPTION_STYLE_KEY);
        } catch {
          /* localStorageアクセス不可でも致命的ではないので無視 */
        }
        // 変更が無い場合にreloadを呼ぶと、無用にキャプション状態へ
        // 干渉するリスクがあるため、実際にキーが存在した時だけ呼ぶ。
        if (hadCustomStyle) {
          player.setOption("captions", "reload", true);
        }
      }

      if (config.forceOn) {
        // もともと字幕がOFF(未表示)の動画では、自動でONにはしない。
        // 既に何らかのトラックが表示されている場合のみ、翻訳言語への
        // 切り替えを行う。ユーザーが後から手動でONにした場合は、
        // 上の「適用済み」分岐が拾って改めてここに入り直す。
        let currentTrack = null;
        try {
          currentTrack = player.getOption("captions", "track");
        } catch {
          currentTrack = null;
        }
        if (!isTrackOn(currentTrack)) {
          lastAppliedVideoId = videoId;
          reportStatus("off");
          return true;
        }

        const desired = determineDesiredTrack(player, baseTrack, tracklist, config);
        if (!desired) {
          // ターゲット言語の母国語字幕も翻訳候補も無い。捏造せず諦める。
          lastAppliedVideoId = videoId;
          reportStatus("unavailable");
          return true;
        }

        // 既に狙った言語が設定済み（YouTube側が前回の状態を復元済み等）の
        // 場合、同じ内容で再度setOptionを呼ぶと選択トグルとして働き、
        // 字幕がOFFになってしまうことがある。既に正しければ何もしない。
        const before = player.getOption("captions", "track");
        if (!currentMatchesTarget(before, config.targetLang)) {
          if (Date.now() < globalCooldownUntil) {
            // 直近でレート制限が疑われる失敗をしているため、動画が変わっても
            // クールダウン明けまではsetOptionを試みない
            pendingTimeoutState = "failed";
            return false;
          }

          // 動画が変わったら試行回数をリセット（lastSetOptionAtは動画をまたいだ
          // 最小間隔を保つためリセットしない）
          if (setOptionAttemptVideoId !== videoId) {
            setOptionAttemptVideoId = videoId;
            setOptionAttempts = 0;
          }

          if (setOptionAttempts >= MAX_SET_OPTION_ATTEMPTS) {
            // レート制限(429)を招かないよう、諦めてこの動画への適用を打ち切る
            console.debug("[yt-subtitle-ext] setOption max attempts reached, giving up");
            globalCooldownUntil = Date.now() + GLOBAL_COOLDOWN_MS;
            lastAppliedVideoId = videoId;
            reportStatus("failed");
            return true;
          }

          // 連続で反映確認に失敗するほど間隔を伸ばす簡易バックオフ
          const backoffMs = Math.min(
            MIN_SET_OPTION_INTERVAL_MS * Math.pow(2, setOptionAttempts),
            MAX_SET_OPTION_INTERVAL_MS
          );
          if (Date.now() - lastSetOptionAt < backoffMs) {
            // 直近でsetOptionを試したばかりなので、間隔を空けて次のポーリングに委ねる
            return false;
          }

          lastSetOptionAt = Date.now();
          setOptionAttempts += 1;

          player.setOption("captions", "track", desired.track);

          // コールドロード直後はキャプションモジュールの初期化が終わっておらず、
          // setOptionが黙って無視されることがある。読み戻して実際に反映されたか
          // 検証し、反映できていなければ「未完了」として次のポーリングに委ねる。
          const current = player.getOption("captions", "track");
          if (!currentMatchesTarget(current, config.targetLang)) {
            pendingTimeoutState = "failed";
            return false;
          }
        }

        lastAppliedVideoId = videoId;
        // 実際に適用されているトラックにtranslationLanguageが付いているかで
        // 翻訳/母国語のどちらだったかを判定する（既に正しかった場合も含む）
        const applied = player.getOption("captions", "track");
        reportStatus(applied && applied.translationLanguage ? "translated" : "native");
        scheduleRenderCheck(videoId);
        return true;
      }

      lastAppliedVideoId = videoId;
      reportStatus("none");
      return true;
    } catch (err) {
      // 非公式APIのため、YouTube側の仕様変更等で失敗しても静かに諦める
      console.debug("[yt-subtitle-ext] applyCaptions failed", err);
      return false;
    }
  }

  // --- 適用のスケジューリング（プレーヤー準備待ち＋SPA遷移対応） -------------

  function scheduleApply() {
    if (applyInFlight) return;
    applyInFlight = true;
    pendingTimeoutState = null;
    const startedAt = Date.now();

    const tick = () => {
      const done = applyCaptions();
      if (done) {
        applyInFlight = false;
        return;
      }
      if (Date.now() - startedAt > POLL_TIMEOUT_MS) {
        applyInFlight = false;
        // 確定できないままタイムアウトした場合、把握できている暫定状態を通知する
        if (pendingTimeoutState) {
          reportStatus(pendingTimeoutState);
        }
        return;
      }
      setTimeout(tick, POLL_INTERVAL_MS);
    };
    tick();
  }

  // 初回
  scheduleApply();

  // YouTubeはSPAのため、動画切替時にページ遷移イベントを購読する
  document.addEventListener("yt-navigate-finish", () => {
    lastAppliedVideoId = null;
    cancelRenderCheck();
    // 動画ページ以外へ遷移したら、前の動画の状態表示（バッジ）を消す
    if (!/^\/(watch|shorts|live)\b/.test(location.pathname)) {
      reportStatus("none");
      return;
    }
    scheduleApply();
  });
  document.addEventListener("yt-page-data-updated", () => {
    scheduleApply();
  });

  // URLを直接開いた場合（SPA遷移ではないコールドロード）は、上記イベントが
  // 発火しない、または初回scheduleApply()より前後にプレーヤー準備が完了する
  // タイミングになりやすい。<video>要素の読み込み進行イベントを拾って
  // 追加の再試行機会を作る（captureフェーズで拾う: videoはイベントバブリングしないため）。
  document.addEventListener(
    "loadeddata",
    (event) => {
      if (event.target && event.target.tagName === "VIDEO") {
        scheduleApply();
      }
    },
    true
  );
  document.addEventListener(
    "playing",
    (event) => {
      if (event.target && event.target.tagName === "VIDEO") {
        scheduleApply();
      }
    },
    true
  );

  // 再生中にユーザーがCCボタンを手動でON/OFFした場合に追従するための監視。
  // イベント駆動のscheduleApply()呼び出しだけでは、動画を変えずに手動で
  // 切り替えた操作を検知できないため、低頻度のポーリングで補う。
  setInterval(() => {
    if (!config || !config.enabled || !config.forceOn) return;
    if (!/^\/(watch|shorts|live)\b/.test(location.pathname)) return;
    if (lastAppliedState !== "translated" && lastAppliedState !== "native" && lastAppliedState !== "off") return;
    scheduleApply();
  }, OFF_WATCH_INTERVAL_MS);
})();
