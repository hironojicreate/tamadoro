// リズム（おんがくのへや）
//   流れてくる がくふに 合わせて おす（問題の進め方は js/engines/rhythm.js、設計は docs/rhythm-design.md）
//   ① はく（★。おした しゅんかんだけ）→ ② 4ぶおんぷ → ③ 8ぶおんぷ → ④ くみあわせ → ⑤ ひょうし → ⑥ はってん
//   音符は のばして おす（ゲージが 75% に とどく まえに はなすと「もう少し！」、休符まで おしつづけると「おしい！」。どちらも ミスでは ない）
(function () {
    const judge = { perfect: 0.08, good: 0.18 };  // ぴったり・いいね の はば（秒）

    MODES.rhythm = {
        id: 'rhythm',
        name: 'リズム',
        pageTitle: 'タマの【リズム】ドロップス',
        engine: 'rhythm',
        music: true,
        backTo: '#/music',
        inRecords: false,
        dataVersion: 2,                   // レベルの ならびを かえたら 1つ 上げる（まえの ドロップ・きろくを 消す。js/app.js）
        storagePrefix: 'rhythm',          // ドロップの保存キー rhythm_coins_3 など
        bestTimePrefix: 'rhythm',
        menuCoinSize: '25px',
        deleteMessage: 'リズムのデータを消去しました',
        rescue: { type: 'slider', max: 21 },
        maxMistakes: 4,                   // ミス 4こで ざんねん（3こ までなら クリア）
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
            { id: 'mix', label: '④ くみあわせ' },
            { id: 'meter', label: '⑤ ひょうし' },
            { id: 'more', label: '⑥ はってん' },
        ],

        // ちょうせい → はく は ドロップ1こ、ほかは 3こで つぎが ひらく
        coinsToUnlock: level => (level === 2 ? 1 : 3),

        // beat：★の レベル（おした しゅんかんだけ）。cells：つかう セル（js/engines/rhythm.js の RHYTHM_CELLS）
        // required：かならず 入れる セル、meter：4/4（ないとき）・2/4・3/4・6/8、bpm：1ぷんに 何パルス（6/8 は ♩.）
        // tempo：しょうせつごとの 速度（はやさ）、silent：ピッと ★が きえる しょうせつ（0から）
        // backing：うしろで 鳴る リズムの セル（つられない）、endRest：さいごの 拍は 休符、phrase：2しょうせつ ずつ
        // accent：1拍めの ピッを つよく（ひょうしが うかびあがる）、subdivide：8ぶの うらも 小さく ピッ（16ぶ・6/8 の タトト ティトト）
        levels: [
            { group: 'prep', label: 'ちょうせい', comment: 'さいしょに やってね', drop: 'L',
              beat: true, calibrate: true, bars: 2, bpm: 90,
              hint: 'ピッと いっしょに ★を おすと、この端末の ずれを はかって おぼえるよ' },

            { group: 'beat', label: 'はく', comment: 'ピッと いっしょに ★', drop: 'M',
              beat: true, bars: 4, bpm: 80, ...judge,
              hint: 'はくは 音楽の しんぞう。ずっと おなじ 間かくで つづくよ' },
            { group: 'beat', label: 'はやさ', comment: 'はやい・おそい', drop: 'M',
              beat: true, bars: 6, bpm: 60, tempo: [60, 60, 90, 90, 120, 120], ...judge,
              hint: 'はくの はやさが「速度」。♩=60 は 1ぷんに 60かい' },
            { group: 'beat', label: 'こころの はく', comment: 'ピッが きえても', drop: 'M',
              beat: true, bars: 5, bpm: 80, silent: [2, 3], ...judge,
              hint: 'ピッが きえても、こころの 中で 1・2・3・4' },
            { group: 'beat', label: 'つられない', comment: 'リズムを ききながら ★', drop: 'M',
              beat: true, bars: 4, bpm: 84, backing: ['q', 'e', 'r', 're', 'er'], ...judge,
              hint: 'リズムが かわっても、はくは かわらないよ' },

            { group: 'quarter', label: 'タン・ウン', comment: '4ぶおんぷ・4ぶきゅうふ', drop: 'B',
              cells: ['q', 'r'], required: ['r'], bars: 4, bpm: 80, endRest: true, ...judge,
              hint: 'タンは ★から つぎの ★まで おしつづける。ウンは はなす' },
            { group: 'quarter', label: 'ターアー', comment: '2ぶおんぷ・2ぶきゅうふ', drop: 'B',
              cells: ['q', 'r', 'h', 'hr'], required: ['h', 'hr'], bars: 4, bpm: 80, endRest: true, ...judge,
              hint: 'ターアーは 2はく ぶん おしつづける' },

            { group: 'eighth', label: 'タタ', comment: '8ぶおんぷ', drop: 'A',
              cells: ['q', 'e', 'r'], required: ['e'], bars: 4, bpm: 76, endRest: true, ...judge,
              hint: 'タタは 1はくに 2かい。はんぶんずつ おす' },
            { group: 'eighth', label: 'ウタ・タウ', comment: '8ぶきゅうふ', drop: 'A',
              cells: ['q', 'e', 'r', 're', 'er'], required: ['re', 'er'], bars: 4, bpm: 72, endRest: true, ...judge,
              hint: 'ウタは うしろの はんぶんだけ、タウは まえの はんぶんだけ' },

            { group: 'mix', label: '2はくの カード', comment: 'タン・タタ・ウン', drop: 'R',
              cards: true, cells: ['q', 'e', 'r', 're', 'er', 'h'], required: ['e', 're'], bars: 4, bpm: 84, endRest: true, ...judge,
              hint: '2はくの カードを 2まい ならべて 1しょうせつ' },
            { group: 'mix', label: '2しょうせつ', comment: '4はく × 2', drop: 'R',
              phrase: true, cells: ['q', 'e', 'r', 're', 'er', 'h'], required: ['e'], bars: 4, bpm: 92, ...judge,
              hint: '2しょうせつで ひとまとまり。おわりは ウンで いきつぎ' },

            { group: 'meter', label: '2びょうし', comment: 'つよい・よわい', drop: 'K',
              meter: '2/4', accent: true, cards: true, cells: ['q', 'e', 'r', 're', 'er'], required: ['e', 'r'], bars: 6, bpm: 88, endRest: true, ...judge,
              hint: '1はくめが つよい（ドンと 高い ピッ）。1・2、1・2' },
            { group: 'meter', label: '3びょうし', comment: 'つよい・よわい・よわい', drop: 'K',
              meter: '3/4', accent: true, cells: ['q', 'e', 'r', 'dh'], required: ['e', 'dh'], bars: 4, bpm: 96, endRest: true, ...judge,
              hint: '1・2・3、1・2・3。ターアーアーは 3はく' },

            { group: 'more', label: 'タイ', comment: 'つないで のばす', drop: 'P',
              cells: ['q', 'e', 'r', 'tqe', 'tqq', 'tee'], required: ['tqe'], bars: 4, bpm: 76, endRest: true, ...judge,
              hint: 'タイで つないだ 音は、はなさないで のばす' },
            { group: 'more', label: 'ふてん', comment: 'ターン タ', drop: 'P',
              cells: ['q', 'e', 'r', 'dq'], required: ['dq'], bars: 4, bpm: 80, endRest: true, ...judge,
              hint: '・（ふてん）は もとの 長さの はんぶんを たす' },
            { group: 'more', label: 'シンコペーション', comment: 'タ ターン タ', drop: 'Y',
              cells: ['q', 'e', 'r', 'syn'], required: ['syn'], bars: 4, bpm: 80, endRest: true, ...judge,
              hint: 'ターンは はくの あいだから はじまるよ' },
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
        ],
    };
})();
