// 音の部品（Web Audio API）
//   テンキーの音・百マスの音・けんばんの音は、ぜんぶここを通して鳴らす
//   「おとを けす」（TamaSound.setMuted）は、ぜんぶの音に効く
//
//   TamaSound.note(midi)        けんばんの音（ピアノふう）を鳴らす。返り値の release() で はなす
//     { voice: 'organ' } で 音色を かえる（TamaSound.VOICES。きょくふう の 曲調ごとの 音色）。
//     hold：はなしても さいていこれだけ 鳴らす 秒（のびる 音色を 拍の ながさ だけ 鳴らす ときに）
//   TamaSound.chord(name)       正解したときの、小さな ばんそう（C・F・G・G7）
//   TamaSound.loadSE(url)       効果音（mp3 など）を読みこむ → TamaSound.playSE(読みこんだもの)
//   TamaSound.musicSession(on)  iPhone のマナーモードでも 音が出るようにする（おんがくの画面だけ）
//   TamaSound.click・drum・heardTime  リズムの メトロノーム（ピッ）・たいこ・タップの 時刻（音の時計で）
//   TamaSound.toneStart・tone   リズムの のびる 音（おしている あいだ・おてほん）
//   TamaSound.applause()        拍手（マスタークラスの えんそうの おわり）
//   TamaSound.instrumentStart・instrumentNote  リズムの 楽器（INSTRUMENTS。おしている あいだ・おてほん）

const TamaSound = {
    MUTE_KEY: 'tamadoro.sound.muted',

    ctx: null,
    master: null,
    wave: null,

    // ---------- じゅんび ----------

    // AudioContext は、はじめて使うときにつくる（つくれないブラウザでは null）
    context() {
        if (this.ctx) return this.ctx;
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return null;
        try {
            this.ctx = new AC({ latencyHint: 'interactive' }); // おしてから鳴るまでを みじかく
        } catch (error) {
            this.ctx = new AC();
        }
        // 音が重なっても われないように、さいごに コンプレッサーをとおす
        const compressor = this.ctx.createDynamicsCompressor();
        compressor.threshold.value = -12;
        compressor.ratio.value = 6;
        this.master = this.ctx.createGain();
        this.master.gain.value = 0.9;
        this.master.connect(compressor);
        compressor.connect(this.ctx.destination);
        return this.ctx;
    },

    // スマホ・タブレットでは、画面にさわったときでないと 音を使えるようにできない
    unlock() {
        const ctx = this.context();
        if (!ctx) return;
        if (ctx.state !== 'running') {
            ctx.resume();
            // iPhone・iPad は、音のない音を1つ鳴らすと たしかに鳴るようになる
            const buffer = ctx.createBuffer(1, 1, 22050);
            const source = ctx.createBufferSource();
            source.buffer = buffer;
            source.connect(ctx.destination);
            source.start(0);
        }
    },

    // iPhone のマナーモード（横のスイッチ）でも 音が出るようにする（Safari 16.4 から）
    //   おんがくの画面に いるあいだだけ 'playback'。ほかの画面では 'auto'（いままでどおり）
    musicSession(on) {
        try {
            if (navigator.audioSession) {
                navigator.audioSession.type = on ? 'playback' : 'auto';
            }
        } catch (error) {
            // 使えないブラウザでは なにもしない
        }
    },

    // ---------- おとを けす ----------

    get muted() {
        return TamaStore.readJSON(this.MUTE_KEY, false) === true;
    },

    setMuted(muted) {
        TamaStore.writeJSON(this.MUTE_KEY, !!muted);
    },

    // 鳴らせるときだけ AudioContext を返す
    live() {
        if (this.muted) return null;
        const ctx = this.context();
        if (!ctx) return null;
        if (ctx.state !== 'running') ctx.resume();
        return ctx;
    },

    // ---------- 効果音（ファイル） ----------

    loadSE(url) {
        const ctx = this.context();
        const se = { buffer: null };
        if (!ctx) return se;
        fetch(url)
            .then(response => response.arrayBuffer())
            .then(data => new Promise((resolve, reject) => ctx.decodeAudioData(data, resolve, reject)))
            .then(buffer => { se.buffer = buffer; })
            .catch(() => {}); // 読みこめなくても、音が出ないだけ
        return se;
    },

    playSE(se) {
        const ctx = this.live();
        if (!ctx || !se || !se.buffer) return; // けしている・まだ読みこみ中
        const source = ctx.createBufferSource();
        source.buffer = se.buffer;
        source.connect(this.master);
        source.start(0);
    },

    // ---------- けんばんの音 ----------

    // MIDI の番号（60 が まんなかのド）→ 周波数
    frequency(midi) {
        return 440 * Math.pow(2, (midi - 69) / 12);
    },

    // ピアノふうの音色（倍音の強さ）。1回だけつくって 使いまわす
    pianoWave(ctx) {
        if (!this.wave) {
            const harmonics = [0, 1, 0.42, 0.22, 0.12, 0.08, 0.05, 0.03, 0.02];
            const real = new Float32Array(harmonics.length);
            const imag = new Float32Array(harmonics);
            this.wave = ctx.createPeriodicWave(real, imag);
        }
        return this.wave;
    },

    // 音を1つ鳴らす。返り値の release() で 指を はなしたことにする（すこし のこって 消える）
    //   gain: 大きさ（0〜1）、when: 何秒あとに鳴らすか、bus: 音の みち（TamaSound.bus()。とちゅうで まとめて 止めるとき）
    //   voice: 音色（'piano' 以外は synth）、hold: はなしても さいていこれだけ 鳴らす 秒
    note(midi, { gain = 0.5, when = 0, bus = null, voice = 'piano', hold = 0.35 } = {}) {
        const silent = { release() {} };
        const ctx = this.live();
        if (!ctx) return silent;
        if (voice !== 'piano' && this.VOICES[voice]) return this.synth(ctx, midi, voice, { gain, when, bus, hold });

        const t = ctx.currentTime + when;
        const freq = this.frequency(midi);

        const osc = ctx.createOscillator();
        osc.setPeriodicWave(this.pianoWave(ctx));
        osc.frequency.value = freq;

        // たたいた直後は明るく、だんだん まるい音に
        const filter = ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.Q.value = 0.6;
        filter.frequency.setValueAtTime(Math.min(freq * 9, 12000), t);
        filter.frequency.setTargetAtTime(Math.min(freq * 2.5, 6000), t + 0.02, 0.35);

        // 大きさ：すぐに大きくなって、ひくい音ほど ながく のこる
        const amp = ctx.createGain();
        const sustain = 1.1 * Math.sqrt(261.6 / freq);
        amp.gain.setValueAtTime(0.0001, t);
        amp.gain.linearRampToValueAtTime(gain, t + 0.006);
        amp.gain.setTargetAtTime(gain * 0.35, t + 0.006, 0.18);
        amp.gain.setTargetAtTime(0.0001, t + 0.35, sustain);

        osc.connect(filter);
        filter.connect(amp);
        amp.connect(bus || this.master);
        osc.start(t);
        const end = t + 0.35 + sustain * 6;
        osc.stop(end);

        let released = false;
        return {
            release() {
                if (released) return;
                released = true;
                // みじかく おしても、音の高さが わかるくらいは のこす
                const at = Math.max(ctx.currentTime, t + hold);
                if (at >= end) return;
                if (amp.gain.cancelAndHoldAtTime) {
                    amp.gain.cancelAndHoldAtTime(at);
                } else {
                    amp.gain.cancelScheduledValues(at);
                }
                amp.gain.setTargetAtTime(0.0001, at, 0.12);
                osc.stop(Math.min(end, at + 1));
            },
        };
    },

    // ---------- 音色（きょくふう の 曲調ごと。ピアノ いがい） ----------
    //   harmonics：倍音の 強さ（1ばんめが もとの 音）。attack：立ちあがり、sustain：のこる 大きさ（0〜1）、
    //   decay：sustain まで へる はやさ、fade：のこった 音が きえる はやさ（null は 押している あいだ のびる）、
    //   release：はなしてから きえる はやさ、bright：明るさ（フィルター。音の 高さの 何ばいまで）、
    //   level：大きさの そろえ、detune：2つの 音を すこし ずらして ひろがりを（セント）、vibrato：[はやさ Hz, ふかさ]
    //   breath：息の 音の 大きさ（ノイズを 音の 高さの あたりだけ とおす）、scoop：はじめに 下から ずりあげる（半音の 何わり）
    //   pluck：はじく 音（琴。Karplus-Strong で 一度 つくって つかいまわす）。はじく 音は 伴奏には つかわない（ひびかない）
    VOICES: {
        epiano: { harmonics: [0, 1, 0.12, 0.05, 0.12, 0.02, 0.01], attack: 0.004, sustain: 0.35, decay: 0.25, fade: 1.4, release: 0.25, bright: 5, level: 1.1 },
        organ: { harmonics: [0, 1, 0.75, 0.45, 0.55, 0, 0.25, 0, 0.2], attack: 0.012, sustain: 0.85, decay: 0.08, fade: null, release: 0.06, bright: 10, level: 0.6, detune: 4 },
        strings: { harmonics: [0, 1, 0.5, 0.33, 0.25, 0.2, 0.16, 0.14, 0.12, 0.1], attack: 0.14, sustain: 0.8, decay: 0.3, fade: null, release: 0.3, bright: 4, level: 0.55, detune: 7, vibrato: [5.2, 0.004] },
        chip: { harmonics: [0, 1, 0.71, 0.33, 0, 0.2, 0.24, 0.1, 0, 0.11, 0.14, 0.06], attack: 0.002, sustain: 0.55, decay: 0.08, fade: 2.5, release: 0.05, bright: 40, level: 0.42 },
        musicbox: { harmonics: [0, 1, 0, 0.08, 0.32, 0, 0, 0, 0.08], attack: 0.002, sustain: 0.05, decay: 0.55, fade: 0.6, release: 0.5, bright: 12, level: 1.0 },
        koto: { pluck: true, bright: 0.65, length: 2.4, decay: 1.6, release: 0.25, level: 1.25 },
        shakuhachi: { harmonics: [0, 1, 0.25, 0.1, 0.04, 0.02], attack: 0.09, sustain: 0.8, decay: 0.25, fade: null, release: 0.25, bright: 4, level: 0.7, vibrato: [4.3, 0.005], breath: 0.35, scoop: 0.4 },
    },

    // 倍音の 表 → PeriodicWave（AudioContext ごとに つくって つかいまわす）
    periodicWave(ctx, name, harmonics) {
        if (this.waveCtx !== ctx) {
            this.waveCtx = ctx;
            this.waves = {};
        }
        if (!this.waves[name]) {
            this.waves[name] = ctx.createPeriodicWave(new Float32Array(harmonics.length), new Float32Array(harmonics));
        }
        return this.waves[name];
    },

    // 息の 音の もと（1びょうの ノイズ。AudioContext ごとに つくって ループで つかう）
    noiseBuffer(ctx) {
        if (this.noiseCtx !== ctx) {
            this.noiseCtx = ctx;
            const length = ctx.sampleRate;
            this.noise = ctx.createBuffer(1, length, ctx.sampleRate);
            const data = this.noise.getChannelData(0);
            for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;
        }
        return this.noise;
    },

    // はじく 音（Karplus-Strong）：みじかい ノイズを くりかえし なまらせると 弦の 音に なる
    //   bright：はじめの ノイズの 明るさ（0〜1）、decay：音が 1000分の1に なるまでの 秒
    //   かえすのは { buffer, rate（再生の はやさ。高さの ずれを なおす）}
    pluckBuffer(ctx, midi, spec) {
        this.plucks = this.plucks || {};
        const key = `${spec.bright}:${spec.decay}:${midi}:${ctx.sampleRate}`;
        if (this.plucks[key]) return this.plucks[key];
        const rate = ctx.sampleRate;
        const period = rate / this.frequency(midi);
        const n = Math.max(2, Math.round(period));
        const length = Math.floor(rate * spec.length);
        const data = new Float32Array(length);
        const ring = new Float32Array(n);
        let smooth = 0;
        for (let i = 0; i < n; i++) {
            const noise = Math.random() * 2 - 1;
            smooth += (noise - smooth) * spec.bright; // くらい 音は ノイズを なめらかに
            ring[i] = smooth;
        }
        const loss = Math.pow(0.001, 1 / (spec.decay * rate / n)); // 1しゅう ごとに へる わりあい
        let peak = 0;
        for (let i = 0, k = 0; i < length; i++) {
            const next = (k + 1) % n;
            const value = ring[k];
            data[i] = value;
            ring[k] = (value + ring[next]) * 0.5 * loss;
            k = next;
            peak = Math.max(peak, Math.abs(value));
        }
        const buffer = ctx.createBuffer(1, length, rate);
        const scale = peak > 0 ? 1 / peak : 1;
        buffer.getChannelData(0).set(data.map(v => v * scale));
        // くりかえしの ながさは n − 0.5（つぎの 値と ならして もどすので 半分 みじかい）。
        //   ほんとうの 高さに なるよう 再生の はやさを なおす（なおさないと たかいソで 20セントほど 高い）
        this.plucks[key] = { buffer, rate: (n - 0.5) / period };
        return this.plucks[key];
    },

    // ピアノ いがいの 音色を 1つ 鳴らす（返り値の release() で はなす）
    synth(ctx, midi, name, { gain, when, bus, hold }) {
        const spec = this.VOICES[name] || this.INSTRUMENT_VOICES[name];
        const t = ctx.currentTime + when;
        const freq = this.frequency(midi);
        const level = gain * (spec.level || 1);
        const amp = ctx.createGain();
        amp.connect(bus || this.master);
        const sources = [];
        let end;
        if (spec.pluck) {
            const source = ctx.createBufferSource();
            const pluck = this.pluckBuffer(ctx, midi, spec);
            source.buffer = pluck.buffer;
            source.playbackRate.value = pluck.rate;
            source.connect(amp);
            amp.gain.setValueAtTime(level, t);
            sources.push(source);
            end = t + spec.length;
        } else {
            const filter = ctx.createBiquadFilter();
            filter.type = 'lowpass';
            filter.Q.value = 0.5;
            filter.frequency.value = Math.min(freq * spec.bright, 14000);
            filter.connect(amp);
            const detunes = spec.detune ? [-spec.detune, spec.detune] : [0];
            detunes.forEach(cents => {
                const osc = ctx.createOscillator();
                osc.setPeriodicWave(this.periodicWave(ctx, name, spec.harmonics));
                osc.frequency.value = freq;
                if (spec.scoop) {
                    // 下から ずりあげる（尺八の「メリ」から 「カリ」へ）
                    osc.frequency.setValueAtTime(freq * Math.pow(2, -spec.scoop / 12), t);
                    osc.frequency.exponentialRampToValueAtTime(freq, t + spec.attack * 1.6);
                }
                osc.detune.value = cents;
                if (spec.vibrato) {
                    const lfo = ctx.createOscillator();
                    const depth = ctx.createGain();
                    lfo.frequency.value = spec.vibrato[0];
                    depth.gain.value = freq * spec.vibrato[1];
                    lfo.connect(depth);
                    depth.connect(osc.frequency);
                    sources.push(lfo); // start・stop は 下で まとめて
                }
                osc.connect(filter);
                sources.push(osc);
            });
            if (spec.breath) {
                // 息の 音：ノイズを 音の 高さの あたりだけ とおして まぜる
                const noise = ctx.createBufferSource();
                noise.buffer = this.noiseBuffer(ctx);
                noise.loop = true;
                const band = ctx.createBiquadFilter();
                band.type = 'bandpass';
                band.frequency.value = Math.min(freq * 2, 12000);
                band.Q.value = 1.2;
                const breath = ctx.createGain();
                breath.gain.value = spec.breath;
                noise.connect(band);
                band.connect(breath);
                breath.connect(filter);
                sources.push(noise);
            }
            const each = level / detunes.length;
            amp.gain.setValueAtTime(0.0001, t);
            amp.gain.linearRampToValueAtTime(each, t + spec.attack);
            amp.gain.setTargetAtTime(each * spec.sustain, t + spec.attack, spec.decay);
            if (spec.fade) amp.gain.setTargetAtTime(0.0001, t + spec.attack + spec.decay * 2, spec.fade);
            end = t + (spec.fade ? spec.attack + spec.decay * 2 + spec.fade * 6 : 8);
        }
        sources.forEach(source => {
            source.start(t);
            source.stop(end);
        });
        let released = false;
        return {
            release() {
                if (released) return;
                released = true;
                const at = Math.max(ctx.currentTime, t + hold);
                if (at >= end) return;
                if (amp.gain.cancelAndHoldAtTime) {
                    amp.gain.cancelAndHoldAtTime(at);
                } else {
                    amp.gain.cancelScheduledValues(at);
                }
                amp.gain.setTargetAtTime(0.0001, at, spec.release);
                const stop = Math.min(end, at + spec.release * 8);
                sources.forEach(source => source.stop(stop));
            },
        };
    },

    // ---------- リズムの 楽器（段4。js/engines/rhythm.js） ----------

    // のびる 楽器の 音色（VOICES と おなじ かきかた。きょくふう では つかわないので わけて おく）
    //   octave：倍音の もとを なんオクターブ ずらすか（パイプオルガンの 16'）
    INSTRUMENT_VOICES: {
        flute: { harmonics: [0, 1, 0.32, 0.1, 0.04, 0.02], attack: 0.07, sustain: 0.85, decay: 0.2, fade: null, release: 0.08, bright: 6, level: 0.5, vibrato: [5, 0.005], breath: 0.1 },
        oboe: { harmonics: [0, 0.45, 0.85, 1, 0.7, 0.5, 0.38, 0.25, 0.16, 0.1, 0.06], attack: 0.03, sustain: 0.85, decay: 0.15, fade: null, release: 0.06, bright: 12, level: 0.92, vibrato: [5.5, 0.004] },
        clarinet: { harmonics: [0, 1, 0.04, 0.55, 0.04, 0.32, 0.03, 0.18, 0.02, 0.1, 0.01, 0.05], attack: 0.04, sustain: 0.9, decay: 0.15, fade: null, release: 0.06, bright: 8, level: 0.51 },
        bassoon: { harmonics: [0, 0.55, 1, 0.75, 0.55, 0.42, 0.3, 0.18, 0.1], attack: 0.05, sustain: 0.85, decay: 0.15, fade: null, release: 0.07, bright: 7, level: 0.83 },
        horn: { harmonics: [0, 1, 0.55, 0.28, 0.14, 0.07, 0.03], attack: 0.08, sustain: 0.85, decay: 0.2, fade: null, release: 0.1, bright: 3.5, level: 0.56, vibrato: [4.8, 0.002], scoop: 0.15 },
        trumpet: { harmonics: [0, 1, 0.9, 0.8, 0.68, 0.55, 0.42, 0.32, 0.22, 0.15, 0.1, 0.06], attack: 0.03, sustain: 0.8, decay: 0.12, fade: null, release: 0.06, bright: 14, level: 0.95, vibrato: [5.5, 0.003], scoop: 0.2 },
        trombone: { harmonics: [0, 1, 0.85, 0.62, 0.45, 0.3, 0.2, 0.12, 0.07], attack: 0.05, sustain: 0.85, decay: 0.15, fade: null, release: 0.08, bright: 7, level: 0.74, scoop: 0.2 },
        // パイプオルガン：1オクターブ 下を もとに した 倍音（16'＋8'＋4'＋…）
        pipeorgan: { harmonics: [0, 0.55, 1, 0.25, 0.7, 0.1, 0.3, 0, 0.35, 0, 0.1, 0, 0.15], attack: 0.05, sustain: 0.95, decay: 0.1, fade: null, release: 0.18, bright: 14, level: 0.94, detune: 3, octave: -1 },
        violin: { harmonics: [0, 1, 0.6, 0.45, 0.35, 0.28, 0.22, 0.17, 0.13, 0.1, 0.08, 0.06], attack: 0.07, sustain: 0.85, decay: 0.2, fade: null, release: 0.12, bright: 9, level: 1.02, detune: 5, vibrato: [5.8, 0.006] },
        viola: { harmonics: [0, 1, 0.65, 0.5, 0.35, 0.25, 0.18, 0.12, 0.08], attack: 0.08, sustain: 0.85, decay: 0.2, fade: null, release: 0.14, bright: 6, level: 1.0, detune: 5, vibrato: [5.4, 0.005] },
        cello: { harmonics: [0, 1, 0.7, 0.5, 0.35, 0.25, 0.16, 0.1, 0.06], attack: 0.09, sustain: 0.85, decay: 0.22, fade: null, release: 0.16, bright: 5, level: 1.03, detune: 4, vibrato: [5.0, 0.004] },
        contrabass: { harmonics: [0, 1, 0.8, 0.55, 0.35, 0.2, 0.12, 0.06], attack: 0.1, sustain: 0.85, decay: 0.25, fade: null, release: 0.18, bright: 5, level: 0.84, detune: 3, vibrato: [4.6, 0.003] },
    },

    // 楽器（リズム 段4）。voice：のびる 楽器（INSTRUMENT_VOICES）（VOICES）。hit：たたく・ふる 楽器（1かい 鳴って へる）
    //   midi：その 楽器の 高さ（画面には 出さない）。roll：2分音符 いじょうで トレモロ（ロール）する ときの あいだ（秒）
    INSTRUMENTS: {
        flute: { name: 'フルート', voice: 'flute', midi: 79 },
        oboe: { name: 'オーボエ', voice: 'oboe', midi: 72 },
        clarinet: { name: 'クラリネット', voice: 'clarinet', midi: 67 },
        bassoon: { name: 'ファゴット', voice: 'bassoon', midi: 50 },
        horn: { name: 'ホルン', voice: 'horn', midi: 60 },
        trumpet: { name: 'トランペット', voice: 'trumpet', midi: 72 },
        trombone: { name: 'トロンボーン', voice: 'trombone', midi: 55 },
        pipeorgan: { name: 'パイプオルガン', voice: 'pipeorgan', midi: 60 },
        violin: { name: 'ヴァイオリン', voice: 'violin', midi: 76 },
        viola: { name: 'ヴィオラ', voice: 'viola', midi: 67 },
        cello: { name: 'チェロ', voice: 'cello', midi: 55 },
        contrabass: { name: 'コントラバス', voice: 'contrabass', midi: 43 },
        xylophone: { name: 'シロフォン', hit: 'bar', midi: 84, partials: [[1, 1], [3.93, 0.3], [9.2, 0.06]], decay: 0.16, level: 0.96, roll: 0.07 },
        glockenspiel: { name: 'グロッケン', hit: 'bar', midi: 91, partials: [[1, 1], [2.76, 0.25], [5.4, 0.12], [8.93, 0.05]], decay: 1.1, level: 0.34 },
        celesta: { name: 'チェレスタ', hit: 'bar', midi: 84, partials: [[1, 1], [2, 0.12], [4, 0.2], [6.3, 0.04]], decay: 0.7, attack: 0.004, level: 0.5 },
        claves: { name: 'クラベス', hit: 'bar', midi: 99, partials: [[1, 1], [2.71, 0.08]], decay: 0.035, level: 1.31 },
        cymbal: { name: 'シンバル', hit: 'cymbal', level: 0.31 },
        maracas: { name: 'マラカス', hit: 'shaker', level: 0.44, roll: 0.06 },
        snare: { name: 'スネアドラム', hit: 'snare', level: 1.1, roll: 0.05 },
    },

    // 楽器を 1かい たたく（たたく 楽器）。t は 音の時計の 時刻、out は つなぐ さき
    instrumentHit(ctx, spec, t, gain, out) {
        const level = gain * (spec.level || 1);
        const stops = [];
        const env = (node, peak, attack, tc, len) => {
            const amp = ctx.createGain();
            amp.gain.setValueAtTime(0.0001, t);
            amp.gain.linearRampToValueAtTime(peak, t + attack);
            amp.gain.setTargetAtTime(0.0001, t + attack, tc);
            node.connect(amp);
            amp.connect(out);
            stops.push([node, t + attack + tc * 8 + (len || 0)]);
            return amp;
        };
        const noise = () => {
            const src = ctx.createBufferSource();
            src.buffer = this.noiseBuffer(ctx);
            src.loop = true;
            src.loopStart = 0;
            return src;
        };
        if (spec.hit === 'bar') {
            const freq = this.frequency(spec.midi);
            spec.partials.forEach(([ratio, amount]) => {
                const osc = ctx.createOscillator();
                osc.frequency.value = Math.min(freq * ratio, 18000);
                env(osc, level * amount, spec.attack || 0.002, spec.decay / Math.pow(ratio, 0.6));
            });
        } else if (spec.hit === 'snare') {
            const src = noise();
            const band = ctx.createBiquadFilter();
            band.type = 'bandpass'; band.frequency.value = 3200; band.Q.value = 0.6;
            src.connect(band);
            env(band, level, 0.002, 0.055);
            stops.push([src, t + 0.6]);
            const body = ctx.createOscillator();
            body.type = 'triangle';
            body.frequency.setValueAtTime(200, t);
            body.frequency.exponentialRampToValueAtTime(150, t + 0.08);
            env(body, level * 0.7, 0.002, 0.035);
            src.start(t, Math.random() * 0.5);
        } else if (spec.hit === 'shaker') {
            const src = noise();
            const high = ctx.createBiquadFilter();
            high.type = 'highpass'; high.frequency.value = 4500;
            src.connect(high);
            env(high, level, 0.01, 0.025);
            stops.push([src, t + 0.4]);
            src.start(t, Math.random() * 0.5);
        } else if (spec.hit === 'cymbal') {
            const src = noise();
            const high = ctx.createBiquadFilter();
            high.type = 'highpass'; high.frequency.value = 5000;
            const peak = ctx.createBiquadFilter();
            peak.type = 'peaking'; peak.frequency.value = 8500; peak.Q.value = 1; peak.gain.value = 8;
            src.connect(high); high.connect(peak);
            env(peak, level, 0.002, 0.55);
            stops.push([src, t + 5]);
            src.start(t, Math.random() * 0.5);
        }
        stops.forEach(([node, end]) => {
            if (node.start && node instanceof OscillatorNode) node.start(t);
            if (node.stop) node.stop(end);
        });
    },

    // 楽器の 音を 予約して 鳴らす（おてほん・ためし聞き）。roll：トレモロ する（2分音符 いじょう）
    instrumentNote(id, when, seconds, { bus = null, gain = 0.3, roll = false } = {}) {
        const ctx = this.live();
        const spec = this.INSTRUMENTS[id];
        if (!ctx || !spec) return;
        const out = bus || this.master;
        if (spec.voice) {
            // hold を 長さに して すぐ release ＝ when から seconds びょう 鳴らす
            this.synth(ctx, this.instrumentMidi(spec), spec.voice, { gain, when: Math.max(0, when - ctx.currentTime), bus: out, hold: Math.max(0.05, seconds) }).release();
            return;
        }
        if (roll && spec.roll) {
            for (let t = when; t < when + seconds - spec.roll * 0.5; t += spec.roll) {
                this.instrumentHit(ctx, spec, t, gain * (t === when ? 1 : 0.6 + Math.random() * 0.2), out);
            }
            return;
        }
        this.instrumentHit(ctx, spec, when, gain, out);
    },

    // 楽器を おしている あいだ 鳴らす（返り値の release() で はなす）
    instrumentStart(id, { bus = null, gain = 0.3, roll = false } = {}) {
        const ctx = this.live();
        const spec = this.INSTRUMENTS[id];
        if (!ctx || !spec) return { release() {} };
        const out = bus || this.master;
        const t = ctx.currentTime;
        if (spec.voice) return this.synth(ctx, this.instrumentMidi(spec), spec.voice, { gain, when: 0, bus: out, hold: 0.02 });
        this.instrumentHit(ctx, spec, t, gain, out);
        if (!(roll && spec.roll)) return { release() {} };
        // ロール：おしている あいだ すこし さきまで 予約しつづける。はなすと 大きさを 0 に
        const rollBus = ctx.createGain();
        rollBus.connect(out);
        let next = t + spec.roll;
        const fill = () => {
            while (next < ctx.currentTime + 0.15) {
                this.instrumentHit(ctx, spec, next, gain * (0.6 + Math.random() * 0.2), rollBus);
                next += spec.roll;
            }
        };
        fill();
        const timer = setInterval(fill, 40);
        return {
            release() {
                clearInterval(timer);
                const at = ctx.currentTime;
                rollBus.gain.setValueAtTime(1, at);
                rollBus.gain.setTargetAtTime(0.0001, at, 0.02);
            },
        };
    },

    // のびる 楽器の 音色に わたす 高さ（パイプオルガンは 1オクターブ 下を もとに した 倍音）
    instrumentMidi(spec) {
        return spec.midi + (this.INSTRUMENT_VOICES[spec.voice].octave || 0) * 12;
    },

    // ---------- リズム（js/engines/rhythm.js） ----------

    // 音の時計の いま（秒）。「おと なし」でも 時計は すすむ（リズムの 拍は この時計で きめる）
    now() {
        const ctx = this.context();
        return ctx ? ctx.currentTime : performance.now() / 1000;
    },

    // 画面に さわった しゅんかん（event.timeStamp）→ そのとき スピーカーから 出ていた 音の時計の 時刻
    //   スピーカーから 音が出るまでの おくれ（outputLatency）も ふくめて、「聞こえた 音」と くらべられるように
    heardTime(eventTimeStamp = performance.now()) {
        const ctx = this.context();
        if (!ctx) return eventTimeStamp / 1000;
        const ts = ctx.getOutputTimestamp ? ctx.getOutputTimestamp() : null;
        if (ts && ts.performanceTime > 0) {
            return ts.contextTime + (eventTimeStamp - ts.performanceTime) / 1000;
        }
        const latency = ctx.outputLatency || ctx.baseLatency || 0;
        return ctx.currentTime - latency - (performance.now() - eventTimeStamp) / 1000;
    },

    // とちゅうで やめたとき まとめて 止められる 音の みち（disconnect() で ぜんぶ きえる）
    bus() {
        const ctx = this.context();
        if (!ctx) return null;
        const gain = ctx.createGain();
        gain.connect(this.master);
        return gain;
    },

    // メトロノーム。when は 音の時計の 時刻
    //   kind：'first'・true 1拍めの ピ（高い）、false・'beat' ほかの 拍の ト、'sub' 8ぶの うらの テ（小さく）
    //   'strong' ピ ＋ ひくい ドン（ひょうしの レベル）。8ぶの うらが あると「ピ テ ト テ ト テ ト テ」、ないと「ピ ト ト ト」
    click(when, kind = false, bus = null) {
        const ctx = this.live();
        if (!ctx) return;
        const out = bus || this.master;
        const { freq, gain } = kind === 'strong' ? { freq: 1760, gain: 0.26 }
            : kind === true || kind === 'first' ? { freq: 1760, gain: 0.2 }
            : kind === 'sub' ? { freq: 1318, gain: 0.05 }
            : { freq: 880, gain: 0.16 };
        const osc = ctx.createOscillator();
        osc.type = 'square';
        osc.frequency.value = freq;
        const amp = ctx.createGain();
        amp.gain.setValueAtTime(0.0001, when);
        amp.gain.linearRampToValueAtTime(gain, when + 0.002);
        amp.gain.setTargetAtTime(0.0001, when + 0.004, kind === 'sub' ? 0.012 : 0.018);
        osc.connect(amp);
        amp.connect(out);
        osc.start(when);
        osc.stop(when + 0.12);
        if (kind !== 'strong') return;
        const low = ctx.createOscillator();
        low.type = 'triangle';
        low.frequency.setValueAtTime(330, when);
        low.frequency.exponentialRampToValueAtTime(140, when + 0.08);
        const lowAmp = ctx.createGain();
        lowAmp.gain.setValueAtTime(0.0001, when);
        lowAmp.gain.linearRampToValueAtTime(0.45, when + 0.003);
        lowAmp.gain.setTargetAtTime(0.0001, when + 0.01, 0.04);
        low.connect(lowAmp);
        lowAmp.connect(out);
        low.start(when);
        low.stop(when + 0.3);
    },

    // たいこの ポン（タップしたとき・おてほん）
    drum(when = 0, bus = null) {
        const ctx = this.live();
        if (!ctx) return;
        const t = when || ctx.currentTime;
        const osc = ctx.createOscillator();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(260, t);
        osc.frequency.exponentialRampToValueAtTime(110, t + 0.12);
        const amp = ctx.createGain();
        amp.gain.setValueAtTime(0.0001, t);
        amp.gain.linearRampToValueAtTime(0.7, t + 0.004);
        amp.gain.setTargetAtTime(0.0001, t + 0.01, 0.07);
        osc.connect(amp);
        amp.connect(bus || this.master);
        osc.start(t);
        osc.stop(t + 0.5);
    },

    // リズムの のびる 音（おしている あいだ 鳴る。おてほんは when・seconds で 予約）
    //   toneStart() は 返り値の release() で 止める。tone(when, seconds) は 音の時計の when から seconds びょう
    toneStart(midi = 67, { gain = 0.3, bus = null } = {}) {
        const ctx = this.live();
        if (!ctx) return { release() {} };
        const voice = this.toneVoice(ctx, midi, ctx.currentTime, gain, bus);
        let released = false;
        return {
            release() {
                if (released) return;
                released = true;
                voice.stop(ctx.currentTime);
            },
        };
    },

    tone(when, seconds, bus = null, midi = 67, gain = 0.3) {
        const ctx = this.live();
        if (!ctx) return;
        this.toneVoice(ctx, midi, when, gain, bus).stop(when + Math.max(0.05, seconds));
    },

    // 三角波＋すこしの 矩形波（木の 笛のような、長さが よく わかる 音）
    toneVoice(ctx, midi, t, gain, bus) {
        const freq = this.frequency(midi);
        const amp = ctx.createGain();
        amp.gain.setValueAtTime(0.0001, t);
        amp.gain.linearRampToValueAtTime(gain, t + 0.008);
        amp.gain.setTargetAtTime(gain * 0.7, t + 0.01, 0.08);
        const filter = ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.value = freq * 6;
        const oscs = [['triangle', 1], ['square', 0.12]].map(([type, level]) => {
            const osc = ctx.createOscillator();
            osc.type = type;
            osc.frequency.value = freq;
            const g = ctx.createGain();
            g.gain.value = level;
            osc.connect(g);
            g.connect(filter);
            osc.start(t);
            return osc;
        });
        filter.connect(amp);
        amp.connect(bus || this.master);
        return {
            stop(at) {
                const end = Math.max(at, t + 0.02);
                if (amp.gain.cancelAndHoldAtTime) amp.gain.cancelAndHoldAtTime(end);
                else amp.gain.cancelScheduledValues(end);
                amp.gain.setTargetAtTime(0.0001, end, 0.025);
                oscs.forEach(osc => osc.stop(end + 0.2));
            },
        };
    },

    // 拍手（パチパチパチ…）。when 秒あとから、seconds 秒。かえすのは 鳴っている 長さ（秒）
    //   1回の パチ ＝ みじかい ノイズを 帯域フィルタ（人の 手の 高さ）に とおして すぐ きえる 音。
    //   おおぜい（30人）が ばらばらの はやさで たたく。はじめに ふわっと 大きく なって（クレッシェンド）、
    //   そのあと すーっと 小さく なって きえる（デクレシェンド。たたく 人も まばらに なる）
    APPLAUSE_SECONDS: 3.2,
    APPLAUSE_PEOPLE: 30,
    APPLAUSE_RISE: 0.3, // ふわっと 大きく なる までの びょう

    applause({ when = 0, gain = 1, bus = null, seconds = this.APPLAUSE_SECONDS } = {}) {
        const ctx = this.live();
        if (!ctx) return seconds;
        const source = ctx.createBufferSource();
        source.buffer = this.applauseBuffer(ctx, seconds);
        const amp = ctx.createGain();
        amp.gain.value = gain;
        source.connect(amp);
        amp.connect(bus || this.master);
        source.start(when || ctx.currentTime);
        return seconds;
    },

    // 拍手の 大きさの うつりかわり（0〜1）：ふわっと 大きく → すーっと 小さく
    applauseLevel(t, seconds) {
        const rise = Math.min(this.APPLAUSE_RISE, seconds / 4);
        if (t < rise) return Math.sin((t / rise) * Math.PI / 2); // ふわっと
        const fall = (t - rise) / (seconds - rise);               // 0 → 1
        return Math.pow(1 - fall, 1.6);                           // すーっと（さいごは ゆっくり 0 へ）
    },

    // 拍手の 音を つくる（毎回 すこし ちがう 拍手に なる）
    applauseBuffer(ctx, seconds) {
        const rate = ctx.sampleRate;
        const length = Math.ceil(seconds * rate);
        const buffer = ctx.createBuffer(2, length, rate);
        const left = buffer.getChannelData(0);
        const right = buffer.getChannelData(1);
        const people = this.APPLAUSE_PEOPLE;
        const each = 0.6 * Math.sqrt(14 / people); // 人が ふえても 大きさは だいたい おなじに
        for (let p = 0; p < people; p++) {
            const pan = Math.random();                   // 0 ＝ 左、1 ＝ 右
            const interval = 0.16 + Math.random() * 0.12; // この 人が たたく あいだ（びょう）
            const pitch = 800 + Math.random() * 1700;     // この 人の 手の 音の 高さ（Hz）
            let t = Math.random() * 0.12;                 // ほぼ いっせいに はじまる
            while (t < seconds - 0.05) {
                const level = this.applauseLevel(t, seconds);
                // 小さく なるほど、たたく 人も まばらに
                if (Math.random() < 0.3 + 0.7 * Math.min(1, level * 1.5)) {
                    this.addClap(left, right, rate, Math.floor(t * rate), pitch * (0.9 + Math.random() * 0.2),
                        (0.5 + Math.random() * 0.5) * level * each, pan);
                }
                t += interval * (0.85 + Math.random() * 0.3);
            }
        }
        return buffer;
    },

    // パチ 1回：ノイズ → 帯域フィルタ（biquad）、1ミリびょうで たちあがって すぐ きえる
    addClap(left, right, rate, start, freq, level, pan) {
        const length = Math.min(Math.floor(0.09 * rate), left.length - start);
        const w = 2 * Math.PI * freq / rate;
        const alpha = Math.sin(w) / (2 * 1.4); // Q 1.4
        const a0 = 1 + alpha;
        const b0 = alpha / a0, b2 = -alpha / a0;
        const a1 = -2 * Math.cos(w) / a0, a2 = (1 - alpha) / a0;
        const decay = 0.008 + Math.random() * 0.01;
        const gainL = level * Math.sqrt(1 - pan);
        const gainR = level * Math.sqrt(pan);
        let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
        for (let i = 0; i < length; i++) {
            const t = i / rate;
            const env = Math.min(1, t / 0.001) * Math.exp(-t / decay);
            const x = (Math.random() * 2 - 1) * env;
            const y = b0 * x + b2 * x2 - a1 * y1 - a2 * y2;
            x2 = x1; x1 = x; y2 = y1; y1 = y;
            left[start + i] += y * gainL;
            right[start + i] += y * gainR;
        }
    },

    // ばんそうの和音（ひくめの音で、やさしく）
    CHORDS: {
        C: [48, 52, 55],      // ド・ミ・ソ
        F: [48, 53, 57],      // ド・ファ・ラ
        G: [47, 50, 55],      // シ・レ・ソ
        G7: [47, 50, 53, 55], // シ・レ・ファ・ソ
        Dm: [50, 53, 57],     // レ・ファ・ラ（おんぷよみ Lv2 の おだんご）
        Cmaj7: [48, 52, 55, 59], // ド・ミ・ソ・シ（おんぷよみ Lv4：せんの おだんごに シ）
        Dm7: [50, 53, 57, 60],   // レ・ファ・ラ・ド（おんぷよみ Lv4：あいだの おだんごに たかいド）
        Em: [52, 55, 59],        // ミ・ソ・シ（おんぷよみ Lv4：シの 1おん。ドミソシ だんごの 上 3つ）
        // おんぷよみの メロディ（Lv8）
        Am: [45, 48, 52],        // ラ・ド・ミ（1の和音の かわりの 6の和音）
        C7: [48, 52, 55, 58],    // ド・ミ・ソ・シ♭（つぎの F へ いきたくなる）
        Fm: [48, 53, 56],        // ド・ファ・ラ♭（借用和音。すこし せつない）
        // 黒いけんばんの音が いちばん下の 和音（くろいけんばんの レッスン）
        Db: [49, 53, 56],     // ド♯・ファ・ソ♯
        Eb: [51, 55, 58],     // ミ♭・ソ・シ♭
        Gb: [54, 58, 61],     // ソ♭・シ♭・レ♭
        Ab: [44, 48, 51],     // ラ♭・ド・ミ♭
        Bb: [46, 50, 53],     // シ♭・レ・ファ
    },

    // 和音を ポロロンと鳴らす（when 秒あとから、strum 秒ずつ ずらして）
    //   voice：音色、hold：のびる 音色を 何秒 のばすか
    chord(name, { gain = 0.16, when = 0.12, strum = 0.035, bus = null, voice = 'piano', hold = 0.35 } = {}) {
        const notes = this.CHORDS[name];
        if (!notes) return;
        notes.forEach((midi, i) => {
            this.note(midi, { gain, when: when + i * strum, bus, voice, hold }).release();
        });
    },
};

// はじめて画面にさわったときに、音を使えるようにする（iPhone は touchend・click でないと だめなことがある）
['pointerdown', 'touchend', 'click', 'keydown'].forEach(type => {
    document.addEventListener(type, () => TamaSound.unlock(), { capture: true, passive: true });
});
