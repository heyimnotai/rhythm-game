/**
 * Tunnel Tiles - A Rhythm Game
 * Tiles flow from center outward through a perspective tunnel
 */

class RhythmGame {
    constructor() {
        // Canvas setup
        this.canvas = document.getElementById('game-canvas');
        this.ctx = this.canvas.getContext('2d');

        // Game state
        this.isRunning = false;
        this.isPaused = false;
        this.score = 0;
        this.combo = 0;
        this.maxCombo = 0;
        this.multiplier = 1;
        this.totalHits = 0;
        this.totalMisses = 0;
        this.lives = 5;

        // Game settings
        this.speedMultiplier = 1;
        this.baseSpeed = 0.4; // Smooth playable speed
        this.spawnRate = 700; // ms between spawns - faster for continuous rhythm
        this.lastSpawnTime = 0;

        // Tile visual settings
        this.tileLength = 0.15; // How long each tile is (in progress units)

        // Lane configuration (6 lanes)
        this.numLanes = 6;
        // Lane colors are now dynamic - use getLaneColors() method

        // Tiles array
        this.tiles = [];

        // Perspective settings
        this.vanishingPoint = { x: 0.5, y: 0.3 }; // Relative to canvas
        this.hitZoneY = 0.78; // Where tiles should be hit (relative to canvas height)

        // Timing windows (in terms of tile progress 0-1)
        this.timingWindows = {
            perfect: 0.03,
            great: 0.06,
            good: 0.10
        };

        // Animation frame ID
        this.animationId = null;

        // Tunnel visual elements
        this.tunnelLines = [];
        this.particles = [];

        // Coin system
        this.coins = 0;
        this.coinsEarnedThisRound = 0;
        this.continueCost = 100;

        // Audio system
        this.audio = new AudioManager();

        // Theme system
        this.currentTheme = 'neon';
        this.themes = {
            neon: {
                name: 'Neon',
                icon: '🌈',
                colors: ['#ff00ff', '#00ffff', '#ff00ff', '#00ff00', '#ffff00', '#ff6600'],
                glow: true
            },
            ocean: {
                name: 'Ocean',
                icon: '🌊',
                colors: ['#0077be', '#00a8cc', '#40e0d0', '#20b2aa', '#5f9ea0', '#87ceeb'],
                glow: false
            },
            sunset: {
                name: 'Sunset',
                icon: '🌅',
                colors: ['#ff6b6b', '#ff8e53', '#ffa500', '#ffd93d', '#ffec8b', '#ffe4b5'],
                glow: true
            },
            forest: {
                name: 'Forest',
                icon: '🌲',
                colors: ['#228b22', '#2e8b57', '#32cd32', '#3cb371', '#66cdaa', '#98fb98'],
                glow: false
            },
            pastel: {
                name: 'Pastel',
                icon: '🎀',
                colors: ['#ffb6c1', '#dda0dd', '#b19cd9', '#87ceeb', '#98fb98', '#ffdab9'],
                glow: false
            },
            mono: {
                name: 'Mono',
                icon: '⬛',
                colors: ['#ffffff', '#cccccc', '#999999', '#666666', '#cccccc', '#ffffff'],
                glow: false
            }
        };

        // Initialize
        this.init();
    }

    init() {
        this.setupCanvas();
        this.setupEventListeners();
        this.createTunnelLines();
        this.loadHighScores();
        this.loadCoins();
        this.loadInstruments();
        this.loadThemes();

        // Handle window resize
        window.addEventListener('resize', () => this.setupCanvas());

        // Initialize audio on first user interaction
        const initAudio = async () => {
            await this.audio.init();
            document.removeEventListener('click', initAudio);
            document.removeEventListener('touchstart', initAudio);
        };
        document.addEventListener('click', initAudio);
        document.addEventListener('touchstart', initAudio);
    }

    // High Score Management
    loadHighScores() {
        const defaultScores = { easy: 0, medium: 0, hard: 0 };
        try {
            const saved = localStorage.getItem('tunnelTilesHighScores');
            this.highScores = saved ? JSON.parse(saved) : defaultScores;
        } catch (e) {
            this.highScores = defaultScores;
        }
        this.updateHighScoreDisplay();
    }

    saveHighScore() {
        const difficultyMap = { 1: 'easy', 1.5: 'medium', 2: 'hard' };
        const difficulty = difficultyMap[this.speedMultiplier] || 'easy';

        if (this.score > this.highScores[difficulty]) {
            this.highScores[difficulty] = this.score;
            try {
                localStorage.setItem('tunnelTilesHighScores', JSON.stringify(this.highScores));
            } catch (e) {
                console.warn('Could not save high score');
            }
            this.updateHighScoreDisplay();
            return true; // New high score!
        }
        return false;
    }

    updateHighScoreDisplay() {
        document.getElementById('hs-easy').textContent = this.highScores.easy.toLocaleString();
        document.getElementById('hs-medium').textContent = this.highScores.medium.toLocaleString();
        document.getElementById('hs-hard').textContent = this.highScores.hard.toLocaleString();
    }

    setupCanvas() {
        const container = document.getElementById('game-container');
        this.canvas.width = container.offsetWidth;
        this.canvas.height = container.offsetHeight;

        // Update vanishing point position
        this.vpX = this.canvas.width * this.vanishingPoint.x;
        this.vpY = this.canvas.height * this.vanishingPoint.y;

        // Calculate lane end positions (curved at bottom)
        this.calculateLanePositions();

        // Recreate tunnel lines
        this.createTunnelLines();
    }

    calculateLanePositions() {
        const hitY = this.canvas.height * this.hitZoneY;
        const curveRadius = this.canvas.width * 0.45;
        const curveCenter = { x: this.canvas.width / 2, y: hitY + curveRadius * 0.3 };

        this.laneEndPositions = [];

        for (let i = 0; i < this.numLanes; i++) {
            // Distribute lanes along a curved arc - LEFT to RIGHT (lane 0 = leftmost)
            // Angle goes from right side (0.8) to left side (0.2) so we reverse i
            const angle = Math.PI * (0.8 - (i / (this.numLanes - 1)) * 0.6);
            const x = curveCenter.x + Math.cos(angle) * curveRadius;
            const y = curveCenter.y - Math.sin(angle) * curveRadius * 0.3;

            this.laneEndPositions.push({ x, y });
        }
    }

    getLaneColors() {
        // Return colors from current theme, fallback to neon
        const theme = this.themes[this.currentTheme] || this.themes.neon;
        return theme.colors;
    }

    createTunnelLines() {
        this.tunnelLines = [];
        const numLines = 12;

        for (let i = 0; i < numLines; i++) {
            const angle = (i / numLines) * Math.PI * 2;
            this.tunnelLines.push({
                angle,
                speed: 0.001 + Math.random() * 0.002
            });
        }
    }

    setupEventListeners() {
        // Touch zones
        const touchZones = document.querySelectorAll('.touch-zone');
        touchZones.forEach(zone => {
            const lane = parseInt(zone.dataset.lane);

            // Touch events
            zone.addEventListener('touchstart', (e) => {
                e.preventDefault();
                this.handleLanePress(lane);
            });

            // Mouse events (for desktop testing)
            zone.addEventListener('mousedown', (e) => {
                e.preventDefault();
                this.handleLanePress(lane);
            });
        });

        // Keyboard support (keys 1-6)
        document.addEventListener('keydown', (e) => {
            if (!this.isRunning || this.isPaused) return;

            const keyMap = { '1': 0, '2': 1, '3': 2, '4': 3, '5': 4, '6': 5 };
            if (keyMap.hasOwnProperty(e.key)) {
                this.handleLanePress(keyMap[e.key]);
            }
        });

        // Button events
        document.getElementById('start-btn').addEventListener('click', () => this.startGame());
        document.getElementById('pause-btn').addEventListener('click', () => this.togglePause());
        document.getElementById('resume-btn').addEventListener('click', () => this.togglePause());
        document.getElementById('restart-btn').addEventListener('click', () => this.restartGame());
        document.getElementById('quit-btn').addEventListener('click', () => this.quitToMenu());
        document.getElementById('retry-btn').addEventListener('click', () => this.restartGame());
        document.getElementById('menu-btn').addEventListener('click', () => this.quitToMenu());

        // Difficulty buttons
        const diffButtons = document.querySelectorAll('.diff-btn');
        diffButtons.forEach(btn => {
            btn.addEventListener('click', () => {
                diffButtons.forEach(b => b.classList.remove('active'));
                btn.classList.add('active');
                this.speedMultiplier = parseFloat(btn.dataset.speed);
            });
        });

        // Coin shop handlers
        document.getElementById('coin-display').addEventListener('click', () => this.openCoinShop());
        document.getElementById('close-shop-btn').addEventListener('click', () => this.closeCoinShop());
        document.getElementById('watch-ad-btn').addEventListener('click', () => this.watchAd(50));
        document.getElementById('watch-ad-btn-2').addEventListener('click', () => this.watchAd(150));

        // Continue screen handlers
        document.getElementById('continue-coins-btn').addEventListener('click', () => this.continueWithCoins());
        document.getElementById('continue-ad-btn').addEventListener('click', () => this.continueWithAd());
        document.getElementById('end-game-btn').addEventListener('click', () => this.endGameFromContinue());

        // Sound toggle
        document.getElementById('sound-toggle').addEventListener('click', () => this.toggleSound());

        // Collection modal
        document.getElementById('collection-btn').addEventListener('click', () => this.openCollection());
        document.getElementById('close-collection-btn').addEventListener('click', () => this.closeCollection());

        // Collection tabs
        document.querySelectorAll('.tab-btn').forEach(btn => {
            btn.addEventListener('click', () => this.switchTab(btn.dataset.tab));
        });

        // Instrument selection in collection
        document.querySelectorAll('[data-instrument]').forEach(btn => {
            btn.addEventListener('click', () => this.handleInstrumentClick(btn));
        });

        // Theme selection in collection
        document.querySelectorAll('[data-theme]').forEach(btn => {
            btn.addEventListener('click', () => this.handleThemeClick(btn));
        });
    }

    handleLanePress(lane) {
        if (!this.isRunning || this.isPaused) return;

        // Visual feedback on lane indicator
        const indicator = document.querySelector(`.lane-indicator[data-lane="${lane}"]`);
        indicator.classList.add('hit');
        setTimeout(() => indicator.classList.remove('hit'), 100);

        // Find the closest tile in this lane within hit range
        const hitTile = this.findHitTile(lane);

        if (hitTile) {
            this.processTileHit(hitTile);
        } else {
            // Pressed wrong lane or no tile - small penalty
            this.processMiss(lane, true);
        }
    }

    findHitTile(lane) {
        // Find tiles in this lane that are within hit range
        const hitRange = this.hitZoneY;
        const tolerance = 0.15; // How far from hit zone is acceptable

        let closestTile = null;
        let closestDistance = Infinity;

        for (const tile of this.tiles) {
            if (tile.lane !== lane || tile.hit) continue;

            const distance = Math.abs(tile.progress - hitRange);
            if (distance < tolerance && distance < closestDistance) {
                closestTile = tile;
                closestDistance = distance;
            }
        }

        return closestTile;
    }

    processTileHit(tile) {
        tile.hit = true;

        const distance = Math.abs(tile.progress - this.hitZoneY);
        let rating, points;

        if (distance <= this.timingWindows.perfect) {
            rating = 'perfect';
            points = 100;
        } else if (distance <= this.timingWindows.great) {
            rating = 'great';
            points = 75;
        } else {
            rating = 'good';
            points = 50;
        }

        // Update combo
        this.combo++;
        this.totalHits++;

        if (this.combo > this.maxCombo) {
            this.maxCombo = this.combo;
        }

        // Update multiplier based on combo
        this.updateMultiplier();

        // Calculate final score
        const finalPoints = points * this.multiplier;
        this.score += finalPoints;

        // Update display
        this.updateScoreDisplay();

        // Show feedback
        this.showFeedback(tile, rating);

        // Create particles
        this.createHitParticles(tile);

        // Play hit sound - pass lane for lane-specific instrument
        this.audio.playHitSound(rating, tile.lane);
    }

    processMiss(lane, isWrongPress = false) {
        this.combo = 0;
        this.multiplier = 1;
        this.totalMisses++;

        if (!isWrongPress) {
            this.lives--;
        }

        this.updateScoreDisplay();
        this.updateLivesDisplay();

        // Show miss feedback
        const pos = this.laneEndPositions[lane];
        this.showFeedbackAt(pos.x, pos.y, 'miss');

        // Check if out of lives - show continue screen instead of immediate game over
        if (this.lives <= 0) {
            this.isRunning = false;
            if (this.animationId) {
                cancelAnimationFrame(this.animationId);
            }
            this.showContinueScreen();
        }
    }

    updateMultiplier() {
        if (this.combo >= 50) {
            this.multiplier = 4;
        } else if (this.combo >= 30) {
            this.multiplier = 3;
        } else if (this.combo >= 10) {
            this.multiplier = 2;
        } else {
            this.multiplier = 1;
        }

        const multiplierEl = document.getElementById('multiplier-display');
        multiplierEl.textContent = `x${this.multiplier}`;
        multiplierEl.classList.toggle('visible', this.multiplier > 1);
    }

    updateScoreDisplay() {
        document.getElementById('score').textContent = this.score.toLocaleString();
        document.getElementById('combo').textContent = this.combo;
    }

    updateLivesDisplay() {
        const hearts = document.querySelectorAll('.heart');
        hearts.forEach((heart, index) => {
            const lifeNumber = index + 1;
            if (lifeNumber <= this.lives) {
                heart.classList.add('active');
                heart.classList.remove('lost');
            } else {
                if (heart.classList.contains('active')) {
                    heart.classList.remove('active');
                    heart.classList.add('lost');
                }
            }
        });
    }

    showFeedback(tile, rating) {
        const pos = this.laneEndPositions[tile.lane];
        this.showFeedbackAt(pos.x, pos.y, rating);
    }

    showFeedbackAt(x, y, rating) {
        const container = document.getElementById('feedback-container');
        const feedback = document.createElement('div');
        feedback.className = `feedback ${rating}`;
        feedback.textContent = rating.toUpperCase();
        feedback.style.left = `${x}px`;
        feedback.style.top = `${y - 50}px`;

        container.appendChild(feedback);

        setTimeout(() => feedback.remove(), 600);
    }

    createHitParticles(tile) {
        const pos = this.laneEndPositions[tile.lane];
        const color = this.getLaneColors()[tile.lane];
        const numParticles = 12;

        for (let i = 0; i < numParticles; i++) {
            const angle = (i / numParticles) * Math.PI * 2;
            const speed = 50 + Math.random() * 50;

            this.particles.push({
                x: pos.x,
                y: pos.y,
                vx: Math.cos(angle) * speed,
                vy: Math.sin(angle) * speed,
                color,
                life: 1,
                decay: 0.02 + Math.random() * 0.02
            });
        }
    }

    spawnTile() {
        // Randomly choose a lane
        const lane = Math.floor(Math.random() * this.numLanes);

        this.tiles.push({
            lane,
            progress: 0, // 0 = at vanishing point, 1 = past hit zone
            hit: false,
            missed: false
        });
    }

    update(deltaTime) {
        if (!this.isRunning || this.isPaused) return;

        const currentTime = performance.now();

        // Spawn new tiles - continuous stream for rhythm feel
        if (currentTime - this.lastSpawnTime > this.spawnRate / this.speedMultiplier) {
            this.spawnTile();
            this.lastSpawnTime = currentTime;
        }

        // Update tiles
        const speed = (this.baseSpeed * this.speedMultiplier * deltaTime) / 1000;

        for (let i = this.tiles.length - 1; i >= 0; i--) {
            const tile = this.tiles[i];

            tile.progress += speed;

            // Check if tile passed hit zone without being hit
            if (!tile.hit && !tile.missed && tile.progress > this.hitZoneY + 0.1) {
                tile.missed = true;
                this.processMiss(tile.lane);
            }

            // Remove tiles that are off screen
            if (tile.progress > 1.2 || tile.hit) {
                this.tiles.splice(i, 1);
            }
        }

        // Update particles
        for (let i = this.particles.length - 1; i >= 0; i--) {
            const p = this.particles[i];
            p.x += p.vx * deltaTime / 1000;
            p.y += p.vy * deltaTime / 1000;
            p.life -= p.decay;

            if (p.life <= 0) {
                this.particles.splice(i, 1);
            }
        }

        // Update tunnel rotation
        for (const line of this.tunnelLines) {
            line.angle += line.speed * deltaTime;
        }
    }

    render() {
        const ctx = this.ctx;
        const w = this.canvas.width;
        const h = this.canvas.height;

        // Clear canvas
        ctx.fillStyle = '#0a0a0f';
        ctx.fillRect(0, 0, w, h);

        // Draw tunnel background
        this.drawTunnel();

        // Draw lane guides
        this.drawLaneGuides();

        // Draw hit zone curve
        this.drawHitZone();

        // Draw tiles
        this.drawTiles();

        // Draw particles
        this.drawParticles();
    }

    drawTunnel() {
        const ctx = this.ctx;
        const w = this.canvas.width;
        const h = this.canvas.height;

        // Radial gradient background
        const gradient = ctx.createRadialGradient(
            this.vpX, this.vpY, 0,
            this.vpX, this.vpY, h * 0.8
        );
        gradient.addColorStop(0, '#1a1a2e');
        gradient.addColorStop(0.5, '#16213e');
        gradient.addColorStop(1, '#0a0a0f');

        ctx.fillStyle = gradient;
        ctx.fillRect(0, 0, w, h);

        // Draw rotating tunnel lines
        ctx.save();
        ctx.translate(this.vpX, this.vpY);

        for (const line of this.tunnelLines) {
            const length = h * 0.9;
            const x = Math.cos(line.angle) * length;
            const y = Math.sin(line.angle) * length * 0.7;

            ctx.beginPath();
            ctx.moveTo(0, 0);
            ctx.lineTo(x, y);
            ctx.strokeStyle = 'rgba(0, 245, 255, 0.1)';
            ctx.lineWidth = 1;
            ctx.stroke();
        }

        ctx.restore();

        // Draw concentric perspective circles
        for (let i = 1; i <= 8; i++) {
            const progress = i / 8;
            const radius = progress * h * 0.5;
            const alpha = (1 - progress) * 0.2;

            ctx.beginPath();
            ctx.ellipse(
                this.vpX,
                this.vpY + progress * h * 0.3,
                radius,
                radius * 0.4,
                0, 0, Math.PI * 2
            );
            ctx.strokeStyle = `rgba(0, 245, 255, ${alpha})`;
            ctx.lineWidth = 1;
            ctx.stroke();
        }
    }

    drawLaneGuides() {
        const ctx = this.ctx;

        for (let i = 0; i < this.numLanes; i++) {
            const endPos = this.laneEndPositions[i];
            const color = this.getLaneColors()[i];

            // Draw lane line from vanishing point to end position
            ctx.beginPath();
            ctx.moveTo(this.vpX, this.vpY);
            ctx.lineTo(endPos.x, endPos.y);

            const gradient = ctx.createLinearGradient(
                this.vpX, this.vpY,
                endPos.x, endPos.y
            );
            gradient.addColorStop(0, 'transparent');
            gradient.addColorStop(0.7, color + '33');
            gradient.addColorStop(1, color + '66');

            ctx.strokeStyle = gradient;
            ctx.lineWidth = 2;
            ctx.stroke();
        }
    }

    drawHitZone() {
        const ctx = this.ctx;

        // Draw curved hit zone connecting all lane end points
        ctx.beginPath();
        ctx.moveTo(this.laneEndPositions[0].x, this.laneEndPositions[0].y);

        for (let i = 1; i < this.numLanes; i++) {
            const prev = this.laneEndPositions[i - 1];
            const curr = this.laneEndPositions[i];
            const cpX = (prev.x + curr.x) / 2;
            const cpY = Math.min(prev.y, curr.y) - 10;

            ctx.quadraticCurveTo(cpX, cpY, curr.x, curr.y);
        }

        ctx.strokeStyle = 'rgba(255, 255, 255, 0.3)';
        ctx.lineWidth = 3;
        ctx.stroke();

        // Draw glow effect
        ctx.strokeStyle = 'rgba(0, 245, 255, 0.2)';
        ctx.lineWidth = 10;
        ctx.stroke();
    }

    drawTiles() {
        const ctx = this.ctx;

        // Get lane boundaries for proper tile width calculation
        const getLaneBoundaries = (laneIndex, progress) => {
            const t = progress / this.hitZoneY;
            const clampedT = Math.min(Math.max(t, 0), 1);

            // Calculate positions for this lane and adjacent lanes
            const thisEnd = this.laneEndPositions[laneIndex];
            const leftEnd = laneIndex > 0 ? this.laneEndPositions[laneIndex - 1] : null;
            const rightEnd = laneIndex < this.numLanes - 1 ? this.laneEndPositions[laneIndex + 1] : null;

            // Current lane center position
            const centerX = this.vpX + (thisEnd.x - this.vpX) * clampedT;
            const centerY = this.vpY + (thisEnd.y - this.vpY) * clampedT;

            // Calculate width based on distance between lanes at this progress
            let leftX, rightX;

            if (leftEnd) {
                const leftCenterX = this.vpX + (leftEnd.x - this.vpX) * clampedT;
                leftX = (centerX + leftCenterX) / 2;
            } else {
                // First lane - mirror from right side
                const rightCenterX = this.vpX + (rightEnd.x - this.vpX) * clampedT;
                const halfWidth = (rightCenterX - centerX) / 2;
                leftX = centerX - halfWidth;
            }

            if (rightEnd) {
                const rightCenterX = this.vpX + (rightEnd.x - this.vpX) * clampedT;
                rightX = (centerX + rightCenterX) / 2;
            } else {
                // Last lane - mirror from left side
                const leftCenterX = this.vpX + (leftEnd.x - this.vpX) * clampedT;
                const halfWidth = (centerX - leftCenterX) / 2;
                rightX = centerX + halfWidth;
            }

            return { leftX, rightX, centerX, centerY };
        };

        for (const tile of this.tiles) {
            if (tile.hit) continue;

            const color = this.getLaneColors()[tile.lane];

            // Calculate front and back edges of the tile
            const frontProgress = tile.progress;
            const backProgress = Math.max(0, tile.progress - this.tileLength);

            // Get boundaries at front and back of tile
            const front = getLaneBoundaries(tile.lane, frontProgress);
            const back = getLaneBoundaries(tile.lane, backProgress);

            // Only draw if tile is visible
            if (frontProgress < 0) continue;

            ctx.save();

            // Glow effect
            ctx.shadowColor = color;
            ctx.shadowBlur = 15;

            // Draw trapezoid tile
            ctx.beginPath();
            ctx.moveTo(back.leftX, back.centerY);      // Back left
            ctx.lineTo(back.rightX, back.centerY);     // Back right
            ctx.lineTo(front.rightX, front.centerY);   // Front right
            ctx.lineTo(front.leftX, front.centerY);    // Front left
            ctx.closePath();

            // Create gradient for depth effect
            const gradient = ctx.createLinearGradient(
                back.centerX, back.centerY,
                front.centerX, front.centerY
            );
            gradient.addColorStop(0, color + '88');  // Darker at back
            gradient.addColorStop(0.5, color);       // Full color in middle
            gradient.addColorStop(1, color + 'cc');  // Slightly transparent at front

            ctx.fillStyle = gradient;
            ctx.fill();

            // Draw border/outline
            ctx.strokeStyle = color;
            ctx.lineWidth = 2;
            ctx.stroke();

            // Add highlight stripe
            const highlightY = (front.centerY + back.centerY) / 2;
            const highlightLeftX = (front.leftX + back.leftX) / 2;
            const highlightRightX = (front.rightX + back.rightX) / 2;

            ctx.beginPath();
            ctx.moveTo(highlightLeftX + 5, highlightY);
            ctx.lineTo(highlightRightX - 5, highlightY);
            ctx.strokeStyle = 'rgba(255, 255, 255, 0.4)';
            ctx.lineWidth = 3;
            ctx.stroke();

            ctx.restore();
        }
    }

    drawParticles() {
        const ctx = this.ctx;

        for (const p of this.particles) {
            ctx.beginPath();
            ctx.arc(p.x, p.y, 4 * p.life, 0, Math.PI * 2);
            ctx.fillStyle = p.color + Math.floor(p.life * 255).toString(16).padStart(2, '0');
            ctx.fill();
        }
    }

    gameLoop(timestamp) {
        if (!this.lastFrameTime) {
            this.lastFrameTime = timestamp;
        }

        const deltaTime = timestamp - this.lastFrameTime;
        this.lastFrameTime = timestamp;

        this.update(deltaTime);
        this.render();

        if (this.isRunning) {
            this.animationId = requestAnimationFrame((t) => this.gameLoop(t));
        }
    }

    startGame() {
        this.resetGameState();
        this.showScreen('game-screen');
        this.isRunning = true;
        this.lastFrameTime = null;
        this.lastSpawnTime = performance.now();

        // Start music with current difficulty
        this.audio.resume();
        this.audio.startMusic(this.speedMultiplier);

        this.animationId = requestAnimationFrame((t) => this.gameLoop(t));
    }

    resetGameState() {
        this.score = 0;
        this.combo = 0;
        this.maxCombo = 0;
        this.multiplier = 1;
        this.totalHits = 0;
        this.totalMisses = 0;
        this.lives = 5;
        this.tiles = [];
        this.particles = [];

        this.updateScoreDisplay();
        this.updateLivesDisplay();
        document.getElementById('multiplier-display').classList.remove('visible');
    }

    togglePause() {
        this.isPaused = !this.isPaused;

        if (this.isPaused) {
            this.showScreen('pause-screen');
        } else {
            this.hideScreen('pause-screen');
            this.lastFrameTime = null;
        }
    }

    restartGame() {
        this.hideScreen('pause-screen');
        this.hideScreen('gameover-screen');
        this.startGame();
    }

    quitToMenu() {
        this.isRunning = false;
        this.isPaused = false;

        // Stop music
        this.audio.stopMusic();

        if (this.animationId) {
            cancelAnimationFrame(this.animationId);
        }

        this.hideScreen('pause-screen');
        this.hideScreen('gameover-screen');
        this.hideScreen('game-screen');
        this.showScreen('start-screen');
    }

    toggleSound() {
        const isMuted = this.audio.toggleMute();
        const icon = document.getElementById('sound-icon');
        const btn = document.getElementById('sound-toggle');

        icon.textContent = isMuted ? '🔇' : '🔊';
        btn.classList.toggle('muted', isMuted);
    }

    gameOver() {
        this.isRunning = false;

        // Stop music and play game over sound
        this.audio.stopMusic();
        this.audio.playGameOverSound();

        if (this.animationId) {
            cancelAnimationFrame(this.animationId);
        }

        // Calculate accuracy
        const totalAttempts = this.totalHits + this.totalMisses;
        const accuracy = totalAttempts > 0 ? Math.round((this.totalHits / totalAttempts) * 100) : 0;

        // Calculate and award coins (1 coin per 10 points)
        this.coinsEarnedThisRound = Math.floor(this.score / 10);
        this.coins += this.coinsEarnedThisRound;
        this.saveCoins();

        // Save high score
        const isNewHighScore = this.saveHighScore();

        // Update game over screen
        document.getElementById('final-score').textContent = this.score.toLocaleString();
        document.getElementById('max-combo').textContent = this.maxCombo;
        document.getElementById('accuracy').textContent = `${accuracy}%`;
        document.getElementById('coins-earned').textContent = `+${this.coinsEarnedThisRound} 🪙`;

        setTimeout(() => {
            this.hideScreen('game-screen');
            this.showScreen('gameover-screen');
        }, 500);
    }

    // Coin System Methods
    loadCoins() {
        try {
            const saved = localStorage.getItem('tunnelTilesCoins');
            this.coins = saved ? parseInt(saved) : 0;
        } catch (e) {
            this.coins = 0;
        }
        this.updateCoinDisplay();
    }

    saveCoins() {
        try {
            localStorage.setItem('tunnelTilesCoins', this.coins.toString());
        } catch (e) {
            console.warn('Could not save coins');
        }
        this.updateCoinDisplay();
    }

    updateCoinDisplay() {
        document.getElementById('coin-amount').textContent = this.coins.toLocaleString();
        document.getElementById('shop-coin-amount').textContent = this.coins.toLocaleString();

        // Update continue button state
        const continueBtn = document.getElementById('continue-coins-btn');
        if (continueBtn) {
            continueBtn.disabled = this.coins < this.continueCost;
        }
    }

    openCoinShop() {
        this.updateCoinDisplay();
        this.showScreen('coin-shop');
    }

    closeCoinShop() {
        this.hideScreen('coin-shop');
    }

    watchAd(reward) {
        // Simulate watching an ad (in production, this would integrate with an ad SDK)
        const adDuration = reward === 50 ? 2000 : 4000; // Simulate ad time

        // Show loading state
        const btn = reward === 50 ? document.getElementById('watch-ad-btn') : document.getElementById('watch-ad-btn-2');
        const originalText = btn.querySelector('.shop-btn-text').textContent;
        btn.querySelector('.shop-btn-text').textContent = 'Watching...';
        btn.disabled = true;

        setTimeout(() => {
            this.coins += reward;
            this.saveCoins();
            btn.querySelector('.shop-btn-text').textContent = originalText;
            btn.disabled = false;

            // Show reward feedback
            this.showCoinReward(reward);
        }, adDuration);
    }

    showCoinReward(amount) {
        const shopAmount = document.getElementById('shop-coin-amount');
        shopAmount.style.transform = 'scale(1.3)';
        shopAmount.style.color = '#00ff88';
        setTimeout(() => {
            shopAmount.style.transform = 'scale(1)';
            shopAmount.style.color = '#ffd700';
        }, 300);
    }

    // Continue System
    showContinueScreen() {
        document.getElementById('continue-score').textContent = this.score.toLocaleString();
        this.updateCoinDisplay();
        this.showScreen('continue-screen');
    }

    continueWithCoins() {
        if (this.coins >= this.continueCost) {
            this.coins -= this.continueCost;
            this.saveCoins();
            this.continueGame();
        }
    }

    continueWithAd() {
        // Simulate watching an ad
        const btn = document.getElementById('continue-ad-btn');
        btn.querySelector('.continue-text').textContent = 'Watching...';
        btn.disabled = true;

        setTimeout(() => {
            this.continueGame();
        }, 2500);
    }

    continueGame() {
        this.hideScreen('continue-screen');
        this.lives = 3; // Restore some lives
        this.isPaused = false;
        this.isRunning = true;
        this.lastFrameTime = null;
        this.animationId = requestAnimationFrame((t) => this.gameLoop(t));
    }

    endGameFromContinue() {
        this.hideScreen('continue-screen');
        this.gameOver();
    }

    // Instrument System
    loadInstruments() {
        try {
            const saved = localStorage.getItem('tunnelTilesInstruments');
            this.unlockedInstruments = saved ? JSON.parse(saved) : ['piano'];
        } catch (e) {
            this.unlockedInstruments = ['piano'];
        }
        this.updateInstrumentUI();
    }

    saveInstruments() {
        try {
            localStorage.setItem('tunnelTilesInstruments', JSON.stringify(this.unlockedInstruments));
        } catch (e) {
            console.warn('Could not save instruments');
        }
    }

    handleInstrumentClick(btn) {
        const instrumentId = btn.dataset.instrument;
        const cost = parseInt(btn.dataset.cost) || 0;

        // If already unlocked, select it
        if (this.unlockedInstruments.includes(instrumentId)) {
            this.selectInstrument(instrumentId);
            return;
        }

        // Try to purchase
        if (this.coins >= cost) {
            if (confirm(`Unlock ${instrumentId.charAt(0).toUpperCase() + instrumentId.slice(1)} for ${cost} coins?`)) {
                this.coins -= cost;
                this.saveCoins();
                this.unlockedInstruments.push(instrumentId);
                this.saveInstruments();
                this.selectInstrument(instrumentId);
            }
        } else {
            // Not enough coins - flash the coin display
            const coinDisplay = document.getElementById('coin-display');
            coinDisplay.style.animation = 'none';
            coinDisplay.offsetHeight; // Trigger reflow
            coinDisplay.style.animation = 'shake 0.3s ease';
        }
    }

    selectInstrument(instrumentId) {
        this.audio.setInstrument(instrumentId);
        this.updateInstrumentUI();
        this.updateCurrentSelections();
    }

    updateInstrumentUI() {
        const buttons = document.querySelectorAll('.inst-btn');
        buttons.forEach(btn => {
            const instId = btn.dataset.instrument;
            const isUnlocked = this.unlockedInstruments.includes(instId);
            const isSelected = this.audio.currentInstrument === instId;

            btn.classList.toggle('locked', !isUnlocked);
            btn.classList.toggle('active', isSelected);
        });
    }

    // Collection System
    openCollection() {
        document.getElementById('collection-coin-amount').textContent = this.coins;
        this.showScreen('collection-modal');
    }

    closeCollection() {
        this.hideScreen('collection-modal');
    }

    switchTab(tabName) {
        // Update tab buttons
        document.querySelectorAll('.tab-btn').forEach(btn => {
            btn.classList.toggle('active', btn.dataset.tab === tabName);
        });

        // Update tab content
        document.querySelectorAll('.tab-content').forEach(content => {
            content.classList.toggle('active', content.id === `${tabName}-tab`);
        });
    }

    // Theme System
    loadThemes() {
        try {
            const saved = localStorage.getItem('tunnelTilesThemes');
            this.unlockedThemes = saved ? JSON.parse(saved) : ['neon'];

            const currentSaved = localStorage.getItem('tunnelTilesCurrentTheme');
            this.currentTheme = currentSaved || 'neon';
        } catch (e) {
            this.unlockedThemes = ['neon'];
            this.currentTheme = 'neon';
        }
        this.updateThemeUI();
        this.updateCurrentSelections();
    }

    saveThemes() {
        try {
            localStorage.setItem('tunnelTilesThemes', JSON.stringify(this.unlockedThemes));
            localStorage.setItem('tunnelTilesCurrentTheme', this.currentTheme);
        } catch (e) {
            console.warn('Could not save themes');
        }
    }

    handleThemeClick(btn) {
        const themeId = btn.dataset.theme;
        const cost = parseInt(btn.dataset.cost) || 0;

        // If already unlocked, select it
        if (this.unlockedThemes.includes(themeId)) {
            this.selectTheme(themeId);
            return;
        }

        // Try to purchase
        if (this.coins >= cost) {
            if (confirm(`Unlock ${this.themes[themeId].name} theme for ${cost} coins?`)) {
                this.coins -= cost;
                this.saveCoins();
                this.unlockedThemes.push(themeId);
                this.saveThemes();
                this.selectTheme(themeId);
                document.getElementById('collection-coin-amount').textContent = this.coins;
            }
        } else {
            // Not enough coins
            const coinDisplay = document.getElementById('collection-coin-amount');
            coinDisplay.style.animation = 'none';
            coinDisplay.offsetHeight;
            coinDisplay.style.animation = 'shake 0.3s ease';
        }
    }

    selectTheme(themeId) {
        this.currentTheme = themeId;
        this.saveThemes();
        this.updateThemeUI();
        this.updateCurrentSelections();
    }

    updateThemeUI() {
        const buttons = document.querySelectorAll('[data-theme]');
        buttons.forEach(btn => {
            const themeId = btn.dataset.theme;
            const isUnlocked = this.unlockedThemes.includes(themeId);
            const isSelected = this.currentTheme === themeId;

            btn.classList.toggle('locked', !isUnlocked);
            btn.classList.toggle('active', isSelected);
        });
    }

    updateCurrentSelections() {
        // Update instrument icon
        const instIcon = document.getElementById('current-instrument');
        const instruments = this.audio.getInstruments();
        if (instIcon && instruments[this.audio.currentInstrument]) {
            instIcon.textContent = instruments[this.audio.currentInstrument].icon;
        }

        // Update theme icon
        const themeIcon = document.getElementById('current-theme');
        if (themeIcon && this.themes[this.currentTheme]) {
            themeIcon.textContent = this.themes[this.currentTheme].icon;
        }
    }

    showScreen(id) {
        document.getElementById(id).classList.add('active');
    }

    hideScreen(id) {
        document.getElementById(id).classList.remove('active');
    }
}

// Initialize game when DOM is loaded
document.addEventListener('DOMContentLoaded', () => {
    window.game = new RhythmGame();
});
