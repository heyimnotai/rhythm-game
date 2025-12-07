/**
 * Interactive Audio Manager for Tunnel Tiles
 * Player hits play notes of their selected instrument
 * Instruments can be unlocked and selected before playing
 */

class AudioManager {
    constructor() {
        this.audioContext = null;
        this.isInitialized = false;
        this.isMuted = false;
        this.masterGain = null;
        this.musicGain = null;
        this.playerGain = null;

        // Music state
        this.isPlaying = false;
        this.bpm = 120;
        this.beatInterval = null;
        this.currentBeat = 0;
        this.currentBar = 0;
        this.difficulty = 'easy';

        // Current instrument
        this.currentInstrument = 'piano';

        // Player tracking
        this.hitStreak = 0;
        this.playerEnergy = 0;

        // Instrument definitions - each has unique sound characteristics
        this.instruments = {
            piano: {
                name: 'Piano',
                icon: '🎹',
                unlockCost: 0, // Free (default)
                waveform: 'triangle',
                attack: 0.01,
                decay: 0.3,
                sustain: 0.4,
                release: 0.5,
                filterFreq: 2000,
                hasHarmonics: true
            },
            synth: {
                name: 'Synth',
                icon: '🎛️',
                unlockCost: 500,
                waveform: 'sawtooth',
                attack: 0.02,
                decay: 0.2,
                sustain: 0.6,
                release: 0.3,
                filterFreq: 1500,
                hasHarmonics: false
            },
            bells: {
                name: 'Bells',
                icon: '🔔',
                unlockCost: 750,
                waveform: 'sine',
                attack: 0.001,
                decay: 0.1,
                sustain: 0.2,
                release: 1.0,
                filterFreq: 4000,
                hasHarmonics: true
            },
            organ: {
                name: 'Organ',
                icon: '🎵',
                unlockCost: 1000,
                waveform: 'square',
                attack: 0.05,
                decay: 0.1,
                sustain: 0.8,
                release: 0.2,
                filterFreq: 1200,
                hasHarmonics: true
            },
            guitar: {
                name: 'Guitar',
                icon: '🎸',
                unlockCost: 1500,
                waveform: 'triangle',
                attack: 0.005,
                decay: 0.4,
                sustain: 0.3,
                release: 0.4,
                filterFreq: 2500,
                hasHarmonics: true
            },
            harp: {
                name: 'Harp',
                icon: '🪕',
                unlockCost: 2000,
                waveform: 'sine',
                attack: 0.01,
                decay: 0.5,
                sustain: 0.2,
                release: 1.5,
                filterFreq: 3000,
                hasHarmonics: true
            }
        };

        // Lane notes - each lane plays a different note in the scale
        // Maps to scale degrees for current chord
        this.laneNotes = [0, 2, 4, 5, 7, 9]; // Scale degrees for 6 lanes

        // Music profiles per difficulty
        this.musicProfiles = {
            easy: {
                bpm: 110,
                rootNote: 130.81, // C3
                style: 'upbeat',
                bassPattern: [0, 0, 4, 5, 0, 0, 4, 7],
                drumIntensity: 0.7
            },
            medium: {
                bpm: 128,
                rootNote: 110, // A2
                style: 'electronic',
                bassPattern: [0, 0, 5, 0, 7, 0, 5, 3],
                drumIntensity: 0.9
            },
            hard: {
                bpm: 140,
                rootNote: 98, // G2
                style: 'intense',
                bassPattern: [0, 3, 5, 0, 7, 3, 5, 0],
                drumIntensity: 1.0
            }
        };

        // Chord progression (semitone offsets)
        this.chordProgression = [
            [0, 4, 7],   // I (major)
            [5, 9, 12],  // IV
            [7, 11, 14], // V
            [5, 9, 12]   // IV
        ];
        this.currentChordIndex = 0;
    }

    async init() {
        if (this.isInitialized) return;

        try {
            this.audioContext = new (window.AudioContext || window.webkitAudioContext)();

            this.masterGain = this.audioContext.createGain();
            this.masterGain.gain.value = 0.6;
            this.masterGain.connect(this.audioContext.destination);

            this.musicGain = this.audioContext.createGain();
            this.musicGain.gain.value = 0.2;
            this.musicGain.connect(this.masterGain);

            this.playerGain = this.audioContext.createGain();
            this.playerGain.gain.value = 0.5;
            this.playerGain.connect(this.masterGain);

            this.isInitialized = true;
        } catch (e) {
            console.warn('Could not initialize audio:', e);
        }
    }

    async resume() {
        if (this.audioContext && this.audioContext.state === 'suspended') {
            await this.audioContext.resume();
        }
    }

    setInstrument(instrumentId) {
        if (this.instruments[instrumentId]) {
            this.currentInstrument = instrumentId;
        }
    }

    getInstruments() {
        return this.instruments;
    }

    setDifficulty(speedMultiplier) {
        if (speedMultiplier <= 1) {
            this.difficulty = 'easy';
        } else if (speedMultiplier <= 1.5) {
            this.difficulty = 'medium';
        } else {
            this.difficulty = 'hard';
        }
    }

    noteToFreq(semitones) {
        const profile = this.musicProfiles[this.difficulty];
        return profile.rootNote * Math.pow(2, semitones / 12);
    }

    // Pentatonic scale - these notes ALWAYS sound good together
    // No dissonance possible with pentatonic!
    getPentatonicNote(degree) {
        // Major pentatonic: 1, 2, 3, 5, 6 (in semitones: 0, 2, 4, 7, 9)
        const pentatonic = [0, 2, 4, 7, 9];
        const octave = Math.floor(degree / 5);
        const noteIndex = ((degree % 5) + 5) % 5; // Handle negative
        return pentatonic[noteIndex] + (octave * 12);
    }

    // Get the note for a lane - always harmonious
    getLaneNote(lane, rating) {
        // Each lane maps to a pentatonic degree (0-5 maps to degrees 0-5)
        // This creates a natural ascending scale across lanes
        const baseDegree = lane;

        // Add octave based on hit streak for variety
        let octaveBoost = 0;
        if (this.hitStreak > 8 && rating === 'perfect') {
            octaveBoost = 1;
        }

        // Get the pentatonic note
        const semitones = this.getPentatonicNote(baseDegree + octaveBoost * 5);

        // Add the current chord root for chord-following
        const chord = this.chordProgression[this.currentChordIndex];
        const chordRoot = chord[0];

        return this.noteToFreq(semitones + chordRoot);
    }

    // Determine what extra notes to play
    getNoteEnhancements(rating, lane) {
        const enhancements = {
            addOctave: false,
            addFifth: false,
            addThird: false,
            volume: 0.3
        };

        if (rating === 'perfect') {
            enhancements.volume = 0.4;
            enhancements.addOctave = true; // Always add octave doubling for fullness
            if (this.hitStreak > 5) {
                enhancements.addFifth = true; // Add fifth for power
            }
            if (this.hitStreak > 12) {
                enhancements.addThird = true; // Full chord on high streaks
            }
        } else if (rating === 'great') {
            enhancements.volume = 0.35;
            if (this.hitStreak > 8) {
                enhancements.addOctave = true;
            }
        } else {
            enhancements.volume = 0.25;
        }

        return enhancements;
    }

    // Play the selected instrument for a specific lane - always harmonious!
    playHitSound(rating = 'good', lane = 0) {
        if (!this.isInitialized || this.isMuted) return;

        if (rating === 'miss') {
            this.playMissSound();
            this.hitStreak = 0;
            return;
        }

        this.hitStreak++;
        const time = this.audioContext.currentTime;
        const instrument = this.instruments[this.currentInstrument];

        // Get the harmonious pentatonic note for this lane
        const freq = this.getLaneNote(lane, rating);

        // Get enhancements based on rating and streak
        const enhancements = this.getNoteEnhancements(rating, lane);

        // Play main note with appropriate volume
        this.playInstrumentNote(freq, time, instrument, enhancements.volume * 3, rating === 'perfect');

        // Add octave doubling for fullness (sounds richer)
        if (enhancements.addOctave) {
            this.playInstrumentNote(freq * 2, time + 0.005, instrument, enhancements.volume * 1.5, false);
        }

        // Add fifth for power (always harmonious)
        if (enhancements.addFifth) {
            this.playInstrumentNote(freq * 1.5, time + 0.01, instrument, enhancements.volume * 1.2, false);
        }

        // Add major third for full chord (sounds triumphant)
        if (enhancements.addThird) {
            this.playInstrumentNote(freq * 1.26, time + 0.015, instrument, enhancements.volume * 1.0, false);
        }

        // Combo bonus sounds
        if (this.hitStreak % 10 === 0 && this.hitStreak > 0) {
            this.playComboBonus(time);
        }
    }

    playGraceNote(freq, time, instrument) {
        const osc = this.audioContext.createOscillator();
        const gain = this.audioContext.createGain();

        osc.type = instrument.waveform;
        osc.frequency.value = freq;

        gain.gain.setValueAtTime(0.15, time);
        gain.gain.exponentialRampToValueAtTime(0.01, time + 0.05);

        osc.connect(gain);
        gain.connect(this.playerGain);

        osc.start(time);
        osc.stop(time + 0.06);
    }

    playInstrumentNote(freq, time, instrument, mod, isPerfect) {
        const duration = (instrument.attack + instrument.decay + instrument.release) * mod;

        // Main oscillator
        const osc = this.audioContext.createOscillator();
        osc.type = instrument.waveform;
        osc.frequency.value = freq;

        // Filter for tone shaping
        const filter = this.audioContext.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.value = instrument.filterFreq * mod;
        filter.Q.value = isPerfect ? 3 : 1;

        // ADSR envelope
        const gain = this.audioContext.createGain();
        const attackEnd = time + instrument.attack;
        const decayEnd = attackEnd + instrument.decay;
        const sustainLevel = 0.3 * instrument.sustain * mod;

        gain.gain.setValueAtTime(0, time);
        gain.gain.linearRampToValueAtTime(0.4 * mod, attackEnd);
        gain.gain.linearRampToValueAtTime(sustainLevel, decayEnd);
        gain.gain.exponentialRampToValueAtTime(0.01, decayEnd + instrument.release * mod);

        osc.connect(filter);
        filter.connect(gain);
        gain.connect(this.playerGain);

        osc.start(time);
        osc.stop(time + duration + 0.1);

        // Add harmonics for richer sound
        if (instrument.hasHarmonics && isPerfect) {
            this.addHarmonics(freq, time, instrument, mod);
        }
    }

    addHarmonics(baseFreq, time, instrument, mod) {
        // Add upper harmonics for richer sound
        [2, 3, 4].forEach((harmonic, i) => {
            const osc = this.audioContext.createOscillator();
            const gain = this.audioContext.createGain();

            osc.type = 'sine';
            osc.frequency.value = baseFreq * harmonic;

            const vol = 0.08 / harmonic * mod;
            gain.gain.setValueAtTime(vol, time);
            gain.gain.exponentialRampToValueAtTime(0.01, time + instrument.release * 0.5);

            osc.connect(gain);
            gain.connect(this.playerGain);

            osc.start(time);
            osc.stop(time + instrument.release);
        });
    }

    playMissSound() {
        const time = this.audioContext.currentTime;
        const osc = this.audioContext.createOscillator();
        const gain = this.audioContext.createGain();

        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(120, time);
        osc.frequency.exponentialRampToValueAtTime(60, time + 0.2);

        gain.gain.setValueAtTime(0.12, time);
        gain.gain.exponentialRampToValueAtTime(0.01, time + 0.25);

        const filter = this.audioContext.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.value = 300;

        osc.connect(filter);
        filter.connect(gain);
        gain.connect(this.playerGain);

        osc.start(time);
        osc.stop(time + 0.3);
    }

    playComboBonus(time) {
        const chord = this.chordProgression[this.currentChordIndex];

        chord.forEach((note, i) => {
            const osc = this.audioContext.createOscillator();
            const gain = this.audioContext.createGain();

            osc.type = 'sine';
            osc.frequency.value = this.noteToFreq(note + 12);

            const startTime = time + i * 0.05;
            gain.gain.setValueAtTime(0.12, startTime);
            gain.gain.exponentialRampToValueAtTime(0.01, startTime + 0.2);

            osc.connect(gain);
            gain.connect(this.playerGain);

            osc.start(startTime);
            osc.stop(startTime + 0.25);
        });
    }

    // Background music
    startMusic(speedMultiplier = 1) {
        if (!this.isInitialized || this.isPlaying || this.isMuted) return;

        this.setDifficulty(speedMultiplier);
        const profile = this.musicProfiles[this.difficulty];
        this.bpm = profile.bpm;

        this.isPlaying = true;
        this.currentBeat = 0;
        this.currentBar = 0;
        this.hitStreak = 0;

        const beatDuration = 60000 / this.bpm;

        this.beatInterval = setInterval(() => {
            this.playBackgroundBeat();
            this.currentBeat = (this.currentBeat + 1) % 16;
            if (this.currentBeat === 0) {
                this.currentBar++;
                this.currentChordIndex = (this.currentChordIndex + 1) % this.chordProgression.length;
            }
        }, beatDuration / 4);
    }

    playBackgroundBeat() {
        if (this.isMuted || !this.isInitialized) return;

        const time = this.audioContext.currentTime;
        const profile = this.musicProfiles[this.difficulty];

        // Kick on 1 and 3
        if (this.currentBeat === 0 || this.currentBeat === 8) {
            this.playKick(time, profile.drumIntensity);
        }

        // Snare on 2 and 4
        if (this.currentBeat === 4 || this.currentBeat === 12) {
            this.playSnare(time, profile.drumIntensity * 0.7);
        }

        // Hi-hat pattern
        if (this.difficulty === 'easy') {
            if (this.currentBeat % 4 === 0) this.playHiHat(time, 0.08);
        } else if (this.difficulty === 'medium') {
            if (this.currentBeat % 2 === 0) this.playHiHat(time, 0.06);
        } else {
            this.playHiHat(time, this.currentBeat % 4 === 0 ? 0.07 : 0.03);
        }

        // Bass on beat 1
        if (this.currentBeat === 0) {
            const bassNote = profile.bassPattern[this.currentBar % 8];
            this.playBass(time, bassNote);
        }

        // Subtle chord pad
        if (this.currentBeat === 0 && this.currentBar % 2 === 0) {
            this.playBackgroundChord(time);
        }
    }

    playKick(time, intensity) {
        const osc = this.audioContext.createOscillator();
        const gain = this.audioContext.createGain();

        osc.type = 'sine';
        osc.frequency.setValueAtTime(150, time);
        osc.frequency.exponentialRampToValueAtTime(40, time + 0.1);

        gain.gain.setValueAtTime(0.35 * intensity, time);
        gain.gain.exponentialRampToValueAtTime(0.01, time + 0.2);

        osc.connect(gain);
        gain.connect(this.musicGain);

        osc.start(time);
        osc.stop(time + 0.25);
    }

    playSnare(time, intensity) {
        const bufferSize = this.audioContext.sampleRate * 0.1;
        const buffer = this.audioContext.createBuffer(1, bufferSize, this.audioContext.sampleRate);
        const data = buffer.getChannelData(0);

        for (let i = 0; i < bufferSize; i++) {
            data[i] = Math.random() * 2 - 1;
        }

        const noise = this.audioContext.createBufferSource();
        noise.buffer = buffer;

        const gain = this.audioContext.createGain();
        gain.gain.setValueAtTime(0.2 * intensity, time);
        gain.gain.exponentialRampToValueAtTime(0.01, time + 0.1);

        const filter = this.audioContext.createBiquadFilter();
        filter.type = 'highpass';
        filter.frequency.value = 2000;

        noise.connect(filter);
        filter.connect(gain);
        gain.connect(this.musicGain);

        noise.start(time);
        noise.stop(time + 0.1);
    }

    playHiHat(time, volume) {
        const bufferSize = this.audioContext.sampleRate * 0.03;
        const buffer = this.audioContext.createBuffer(1, bufferSize, this.audioContext.sampleRate);
        const data = buffer.getChannelData(0);

        for (let i = 0; i < bufferSize; i++) {
            data[i] = Math.random() * 2 - 1;
        }

        const noise = this.audioContext.createBufferSource();
        noise.buffer = buffer;

        const gain = this.audioContext.createGain();
        gain.gain.setValueAtTime(volume, time);
        gain.gain.exponentialRampToValueAtTime(0.01, time + 0.02);

        const filter = this.audioContext.createBiquadFilter();
        filter.type = 'highpass';
        filter.frequency.value = 8000;

        noise.connect(filter);
        filter.connect(gain);
        gain.connect(this.musicGain);

        noise.start(time);
        noise.stop(time + 0.04);
    }

    playBass(time, semitones) {
        const osc = this.audioContext.createOscillator();
        const gain = this.audioContext.createGain();

        osc.type = 'sawtooth';
        osc.frequency.value = this.noteToFreq(semitones - 12);

        const filter = this.audioContext.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.value = 180;

        gain.gain.setValueAtTime(0.2, time);
        gain.gain.exponentialRampToValueAtTime(0.01, time + 0.4);

        osc.connect(filter);
        filter.connect(gain);
        gain.connect(this.musicGain);

        osc.start(time);
        osc.stop(time + 0.5);
    }

    playBackgroundChord(time) {
        const chord = this.chordProgression[this.currentChordIndex];

        chord.forEach(note => {
            const osc = this.audioContext.createOscillator();
            const gain = this.audioContext.createGain();

            osc.type = 'sine';
            osc.frequency.value = this.noteToFreq(note);

            gain.gain.setValueAtTime(0, time);
            gain.gain.linearRampToValueAtTime(0.04, time + 0.2);
            gain.gain.exponentialRampToValueAtTime(0.01, time + 1.5);

            osc.connect(gain);
            gain.connect(this.musicGain);

            osc.start(time);
            osc.stop(time + 1.6);
        });
    }

    stopMusic() {
        if (this.beatInterval) {
            clearInterval(this.beatInterval);
            this.beatInterval = null;
        }
        this.isPlaying = false;
        this.hitStreak = 0;
    }

    playGameOverSound() {
        if (!this.isInitialized || this.isMuted) return;

        const time = this.audioContext.currentTime;

        [0, -3, -5, -7].forEach((semitone, i) => {
            const osc = this.audioContext.createOscillator();
            const gain = this.audioContext.createGain();

            osc.type = 'triangle';
            osc.frequency.value = this.noteToFreq(12 + semitone);

            const start = time + i * 0.2;
            gain.gain.setValueAtTime(0.15, start);
            gain.gain.exponentialRampToValueAtTime(0.01, start + 0.4);

            osc.connect(gain);
            gain.connect(this.playerGain);

            osc.start(start);
            osc.stop(start + 0.5);
        });
    }

    toggleMute() {
        this.isMuted = !this.isMuted;
        if (this.masterGain) {
            this.masterGain.gain.value = this.isMuted ? 0 : 0.6;
        }
        return this.isMuted;
    }
}

window.AudioManager = AudioManager;
