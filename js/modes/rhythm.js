// リズム（おんがくのへや）
//   4しょうせつ ぜんぶ 見える がくふを、拍ごとに すすむ たての せんに 合わせて おす（問題の進め方は js/engines/rhythm.js、設計は docs/rhythm-design.md）
//   ① はく（★。おした しゅんかんだけ。♩=60・80・120 の スタンプ）→ ② 4ぶおんぷ → ③ 8ぶおんぷ（シンコペーションも。ふつう・はやい）→ ④ ひょうし → ⑤ はってん
//   → ⑥ つくる（カードを ならべて じぶんの リズムを つくり、えんそう する）
//   音符は のばして おす（長さの はんぶん まで おさないと「もう少し！」、休符まで おしつづけると「おしい！」）
//   ドロップは せいかくさ（%）で きめる：入りの ミス なし・90% いじょう → 金、80% いじょう → そのレベルの 色（つぎの もんだい）
//   入りの ミス 1こ まで・70% いじょう → はいいろ（べた塗り）、それ いがい → ドロップ なし（どちらも おなじ もんだいを もういちど）
(function () {
    const judge = { perfect: 0.10, good: 0.18 };  // ぴったり・いいね の はば（秒）
    // つくる の カードに 出る セル（がくふの はばを きめる ため。16ぶ・3れんぷは 出ない）
    const makeCells = ['q', 'r', 'h', 'hr', 'e', 're', 'er', 'syn', 'tqe', 'tqq', 'tee', 'dq'];

    MODES.rhythm = {
        id: 'rhythm',
        name: 'リズム',
        pageTitle: 'タマの【リズム】ドロップス',
        engine: 'rhythm',
        music: true,
        backTo: '#/music',
        inRecords: false,
        dataVersion: 4,                   // レベルの ならびを かえたら 1つ 上げる（まえの ドロップ・きろく・スタンプを 消す。js/app.js）
        // 版 3 → 4：シンコペーションを ⑤ はってん（Lv13）から ③ 8ぶおんぷ（Lv9）へ。ドロップ・タイム・きろくを うつす（消さない）
        upgradeData(from) {
            if (from !== 3) return false;
            const moves = { 13: 9, 9: 10, 10: 11, 11: 12, 12: 13 };
            const coins = {};
            const best = {};
            Object.entries(moves).forEach(([old, to]) => {
                coins[to] = localStorage.getItem(`rhythm_coins_${old}`);
                best[to] = localStorage.getItem(`rhythm_level_${old}_best_time`);
            });
            Object.keys(moves).forEach(old => {
                localStorage.removeItem(`rhythm_coins_${old}`);
                localStorage.removeItem(`rhythm_level_${old}_best_time`);
            });
            Object.entries(coins).forEach(([to, v]) => { if (v !== null) localStorage.setItem(`rhythm_coins_${to}`, v); });
            Object.entries(best).forEach(([to, v]) => { if (v !== null) localStorage.setItem(`rhythm_level_${to}_best_time`, v); });
            const log = History.getLog().map(entry =>
                (entry.mode === 'rhythm' && moves[entry.level] ? { ...entry, level: moves[entry.level] } : entry));
            TamaStore.writeJSON(History.LOG_KEY, log);
            // スタンプ（はやさを えらべる レベル。うごく レベルには ない）は そのまま あたらしい 版へ
            const stamps = TamaStore.readJSON('tamadoro.rhythm.stamps', null);
            if (stamps && stamps.v === 3) TamaStore.writeJSON('tamadoro.rhythm.stamps', { ...stamps, v: 4 });
            return true;
        },
        storagePrefix: 'rhythm',          // ドロップの保存キー rhythm_coins_3 など
        bestTimePrefix: 'rhythm',
        menuCoinSize: '25px',
        deleteMessage: 'リズムのデータを消去しました',
        rescue: { type: 'slider', max: 18 },
        maxMistakes: 2,                   // 入りの ミス 2こ いじょうは ドロップ なし（ドロップの 色は せいかくさで きめる。js/engines/rhythm.js の RHYTHM_GRADES）
        perfectClear: {},
        existingCoinsLevels: [],
        texts: {
            unit: 'しょうせつ',
            clearTitle: level => `${MODES.rhythm.levels[level - 1].label}、クリア！`,
            best: '',
        },

        // レベル選びの タブ（js/level-select.js）
        groups: [
            { id: 'prep', label: 'じゅんび' },
            { id: 'beat', label: '① はく ★' },
            { id: 'quarter', label: '② 4ぶおんぷ ♩' },
            { id: 'eighth', label: '③ 8ぶおんぷ ♪' },
            { id: 'meter', label: '④ ひょうし' },
            { id: 'more', label: '⑤ はってん' },
            { id: 'make', label: '⑥ つくる' },
        ],

        // 楽器（段4。js/engines/rhythm.js の rhythmDrawInstruments）：その まとまりが ひらくと えらべる 楽器が ふえる
        instruments: {
            beat: ['claves', 'maracas', 'snare', 'cymbal'],
            quarter: ['violin', 'viola', 'cello', 'contrabass'],
            eighth: ['flute', 'oboe', 'clarinet', 'bassoon'],
            meter: ['horn', 'trumpet', 'trombone'],
            more: ['xylophone', 'glockenspiel', 'celesta', 'pipeorgan'],
        },
        // レベル選びの タブを かえた・レベル選びに もどった とき（js/level-select.js）：楽器を 引きなおす
        onLevelTabs: () => rhythmDrawInstruments(),

        // ちょうせい → はく は ドロップ1こ、ほかは 3こで つぎが ひらく
        // ただし はくの レベル（stampUnlock）は、ぜんぶの はやさの スタンプで つぎが ひらく（js/engines/rhythm.js）
        coinsToUnlock: level => (level === 2 ? 1 : 3),
        isUnlocked(level) {
            const prev = MODES.rhythm.levels[level - 2];
            if (prev && prev.stampUnlock) return rhythmStampsComplete(level - 1);
            return TamaStore.getCoins(level - 1).length >= MODES.rhythm.coinsToUnlock(level);
        },
        // レベル選びの ボタンの 下に スタンプ（♩=60 ✓ など）
        refreshLevelExtras: () => rhythmShowLevelStamps(),
        // rescue：えらんだ レベルの 手前までは ドロップと スタンプを そろえる
        restoreLevels: () => rhythmRestoreLevels(),
        onDeleteData: () => rhythmClearStamps(),

        // beat：★の レベル（おした しゅんかんだけ）。cells：つかう セル（js/engines/rhythm.js の RHYTHM_CELLS）
        // required：かならず 入れる セル、meter：4/4（ないとき）・2/4・3/4・6/8、bpm：1ぷんに 何パルス（6/8 は ♩.）
        // tempos：えらべる はやさ（はじめが きほん。きほんを クリアすると ほかも えらべる。クリアした はやさに スタンプ）
        //   stampUnlock：ぜんぶの はやさの スタンプで つぎが ひらき、そのあとは はやさが ランダム。tempoNames：はやさの なまえ（ふつう・はやい）
        // silent：ピッと ★が きえる しょうせつ（0から）、backing：うしろで 鳴る リズムの セル（つられない）
        // endRest：さいごの 拍は 休符、cards：2はくの カード（2びょうし）、make：つくる（カードを ならべる。sizes：カードの しょうせつの 数）
        // flood：その セルだらけの もんだい（はじめて の うちは いつも、ドロップを とった あとも ときどき。floodNote：その ときの ことば）
        // accent：1拍めの ピに ドンを かさねる（ひょうしが うかびあがる）、subdivide：8ぶの うらに 小さく テ（16ぶ・6/8）
        levels: [
            { group: 'prep', label: 'ちょうせい', comment: 'さいしょに やってね', drop: 'L',
              beat: true, calibrate: true, bars: 2, bpm: 90,
              hint: 'ピッと いっしょに ★を おすと、この端末の ずれを はかって おぼえるよ' },

            { group: 'beat', label: 'はく', comment: 'ピッと いっしょに ★', drop: 'M',
              beat: true, bars: 4, bpm: 80, tempos: [80, 60, 120], stampUnlock: true, ...judge,
              done: 'はやくても おそくても、はくは いつも おなじ 間かく！',
              hint: 'はくは 音楽の しんぞう。ずっと おなじ 間かくで つづくよ' },
            { group: 'beat', label: 'こころの はく', comment: 'ピッが きえても', drop: 'M',
              beat: true, bars: 5, bpm: 80, tempos: [80, 60, 120], stampUnlock: true, silent: [2, 3], ...judge,
              done: 'きこえなくても、はくは こころの 中で つづいている！',
              hint: 'ピッが きえても、こころの 中で 1・2・3・4' },
            { group: 'beat', label: 'つられない', comment: 'リズムを ききながら ★', drop: 'M',
              beat: true, bars: 4, bpm: 80, tempos: [80, 60, 120], stampUnlock: true, backing: ['q', 'e', 'r', 're', 'er'], ...judge,
              done: 'リズムが かわっても、はくは かわらない！',
              hint: 'リズムが かわっても、はくは かわらないよ' },

            { group: 'quarter', label: 'タン・ウン', comment: '4ぶおんぷ・4ぶきゅうふ', drop: 'B',
              cells: ['q', 'r'], required: ['r'], bars: 4, bpm: 80, tempos: [80, 112], tempoNames: ['ふつう', 'はやい'], endRest: true, ...judge,
              hint: 'タンは ★から つぎの ★まで のばす。ウンは はなす' },
            { group: 'quarter', label: 'ターアー', comment: '2ぶおんぷ・2ぶきゅうふ', drop: 'B',
              cells: ['q', 'r', 'h', 'hr'], required: ['h', 'hr'], bars: 4, bpm: 80, tempos: [80, 112], tempoNames: ['ふつう', 'はやい'], endRest: true, ...judge,
              hint: 'ターアーは 2はく ぶん のばす' },

            { group: 'eighth', label: 'タタ', comment: '8ぶおんぷ', drop: 'A',
              cells: ['q', 'e', 'r'], required: ['e'], bars: 4, bpm: 76, tempos: [76, 104], tempoNames: ['ふつう', 'はやい'], endRest: true, ...judge,
              hint: 'タタは 1はくに 2かい。はんぶんずつ おす' },
            { group: 'eighth', label: 'ウタ・タウ', comment: '8ぶきゅうふ', drop: 'A',
              cells: ['q', 'e', 'r', 're', 'er'], required: ['re', 'er'], bars: 4, bpm: 72, tempos: [72, 100], tempoNames: ['ふつう', 'はやい'], endRest: true, ...judge,
              hint: 'ウタは うしろの はんぶんだけ、タウは まえの はんぶんだけ' },
            { group: 'eighth', label: 'シンコペーション', comment: 'タ ターン タ', drop: 'A',
              cells: ['q', 'e', 'r', 'syn'], required: ['syn'], flood: 'syn', bars: 4, bpm: 72, tempos: [72, 100], tempoNames: ['ふつう', 'はやい'], endRest: true, ...judge,
              floodNote: 'シンコペーション だらけ！ タ ターン タ の うごきを おぼえよう',
              hint: 'ターンは はくの あいだから はじまるよ' },

            { group: 'meter', label: '2びょうし', comment: 'つよい・よわい', drop: 'K',
              meter: '2/4', accent: true, cards: true, cells: ['q', 'e', 'r', 're', 'er'], required: ['e', 'r'], bars: 6, bpm: 88, endRest: true, ...judge,
              hint: '1はくめが つよい（ピと ドン）。1・2、1・2' },
            { group: 'meter', label: '3びょうし', comment: 'つよい・よわい・よわい', drop: 'K',
              meter: '3/4', accent: true, cells: ['q', 'e', 'r', 'dh'], required: ['e', 'dh'], bars: 4, bpm: 96, endRest: true, ...judge,
              hint: '1・2・3、1・2・3。ターアーアーは 3はく' },

            { group: 'more', label: 'タイ', comment: 'つないで のばす', drop: 'P',
              cells: ['q', 'e', 'r', 'tqe', 'tqq', 'tee'], required: ['tqe'], bars: 4, bpm: 76, endRest: true, ...judge,
              hint: 'タイで つないだ 音は、はなさないで のばす' },
            { group: 'more', label: 'ふてん', comment: 'ターン タ', drop: 'P',
              cells: ['q', 'e', 'r', 'dq'], required: ['dq'], bars: 4, bpm: 80, endRest: true, ...judge,
              hint: '・（ふてん）は もとの 長さの はんぶんを たす' },
            { group: 'more', label: '16ぶおんぷ', comment: 'タカタカ', drop: 'Y',
              subdivide: true, cells: ['q', 'e', 's4', 'es', 'se'], required: ['s4'], bars: 4, bpm: 66, endRest: true, ...judge,
              hint: 'タカタカは 1はくに 4かい' },
            { group: 'more', label: 'タッカ', comment: 'ふてん8ぶ＋16ぶ', drop: 'C',
              subdivide: true, cells: ['q', 'e', 's4', 'dE'], required: ['dE'], bars: 4, bpm: 66, endRest: true, ...judge,
              hint: 'タッカは はねる リズム' },
            { group: 'more', label: '16ぶきゅうふ', comment: 'ウカタカ', drop: 'C',
              subdivide: true, cells: ['q', 'e', 's4', 'rs3', 's2rs', 'ses'], required: ['rs3'], bars: 4, bpm: 63, endRest: true, ...judge,
              hint: 'ウは おやすみ。カから おす' },
            { group: 'more', label: '3れんぷ', comment: '1はくを 3つに', drop: 'O',
              cells: ['q', 'e', 'r', 't3'], required: ['t3'], bars: 4, bpm: 72, endRest: true, ...judge,
              hint: '1はくを 3つに わけて タタタ' },
            { group: 'more', label: '8ぶの6びょうし', comment: '♩. が 1はく', drop: 'S',
              meter: '6/8', accent: true, subdivide: true, cells: ['d6', 'qe6', 'e36', 'r6'], required: ['qe6', 'e36'], bars: 4, bpm: 56, endCell: 'd6', ...judge,
              hint: '♩.（ふてん4ぶ）が 1はく。1しょうせつに 2はく' },

            // つくる（段5。js/engines/rhythm.js の rhythmShowMaker）：make.sizes の カードを ならべて リズムを つくる
            //   cells は がくふの はば（rhythmPpt）の ため。カードの 中身は RHYTHM_MAKE_FROM の レベルで つくる
            { group: 'make', label: 'つくる', comment: '1しょうせつの カードで 4しょうせつ', drop: 'R',
              make: { sizes: [1] }, cells: makeCells, bars: 4, bpm: 80, tempos: [80, 108], tempoNames: ['ふつう', 'はやい'], ...judge,
              hint: 'じぶんで つくった リズムを えんそう しよう' },
            { group: 'make', label: 'つくる 8しょうせつ', comment: '2しょうせつと 1しょうせつの カード', drop: 'R',
              make: { sizes: [2, 1] }, cells: makeCells, bars: 8, bpm: 80, tempos: [80, 108], tempoNames: ['ふつう', 'はやい'], ...judge,
              hint: 'じぶんで つくった 8しょうせつを えんそう しよう' },
        ],
    };
})();
