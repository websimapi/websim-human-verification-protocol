import { audio } from './AudioProvider.js';
import confetti from 'canvas-confetti';
import { toPng } from 'html-to-image';
import html2canvas from 'html2canvas';

class VirtualMouse {
    constructor() {
        this.el = document.createElement('div');
        this.el.id = 'virtual-mouse';
        this.el.style.cssText = `
            position: fixed; top: 0; left: 0; z-index: 99999; pointer-events: none;
            width: 24px; height: 24px; margin-left: -2px; margin-top: -2px;
            transition: transform 0.05s linear;
            filter: drop-shadow(2px 2px 2px rgba(0,0,0,0.3));
        `;
        this.el.innerHTML = `
            <svg viewBox="0 0 24 24" width="24" height="24">
                <path d="M3 3l7.07 16.97 2.51-7.39 7.39-2.51L3 3z" fill="white" stroke="black" stroke-width="2"/>
            </svg>
        `;
        document.body.appendChild(this.el);
        this.x = window.innerWidth / 2;
        this.y = window.innerHeight / 2;
        this.updatePos();
        this.hide();
    }

    show() { this.el.style.display = 'block'; }
    hide() { this.el.style.display = 'none'; }

    setPos(x, y) {
        this.x = x; this.y = y;
        this.updatePos();
    }

    updatePos() {
        this.el.style.transform = `translate3d(${this.x}px, ${this.y}px, 0)`;
    }

    async move(targetX, targetY, duration = 800) {
        this.show();
        const startX = this.x;
        const startY = this.y;
        const startTime = performance.now();

        return new Promise(resolve => {
            const step = (now) => {
                const elapsed = now - startTime;
                const p = Math.min(elapsed / duration, 1);
                // Ease out quart
                const ease = 1 - Math.pow(1 - p, 4);
                
                const cx = startX + (targetX - startX) * ease;
                const cy = startY + (targetY - startY) * ease;
                this.setPos(cx, cy);

                if (p < 1) requestAnimationFrame(step);
                else resolve();
            };
            requestAnimationFrame(step);
        });
    }

    async click(x, y) {
        await this.move(x, y);
        
        // Visual click indication
        this.el.style.transform = `translate3d(${x}px, ${y}px, 0) scale(0.8)`;
        
        const target = document.elementFromPoint(x, y);
        if (target) {
            const opts = { bubbles: true, cancelable: true, clientX: x, clientY: y, view: window };
            target.dispatchEvent(new MouseEvent('mousedown', opts));
            target.dispatchEvent(new MouseEvent('mouseup', opts));
            target.dispatchEvent(new MouseEvent('click', opts));
            
            // Handle focus for inputs
            if (target.tagName === 'INPUT' || target.getAttribute('contenteditable')) {
                target.focus();
            }
        }

        await new Promise(r => setTimeout(r, 150));
        this.updatePos(); // Reset scale
    }

    down(x, y) {
        this.el.style.transform = `translate3d(${x}px, ${y}px, 0) scale(0.8)`;
        const target = document.elementFromPoint(x, y);
        if (target) {
            target.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, clientX: x, clientY: y, view: window }));
        }
    }

    up(x, y) {
        window.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, clientX: x, clientY: y, view: window }));
        this.el.style.transform = `translate3d(${x}px, ${y}px, 0) scale(1)`; 
        this.updatePos();
    }

    async dragTo(x, y, duration = 500) {
        const startX = this.x;
        const startY = this.y;
        const startTime = performance.now();

        return new Promise(resolve => {
            const step = (now) => {
                const elapsed = now - startTime;
                const p = Math.min(elapsed / duration, 1);
                // Ease out quart
                const ease = 1 - Math.pow(1 - p, 4);
                
                const cx = startX + (x - startX) * ease;
                const cy = startY + (y - startY) * ease;
                this.setPos(cx, cy);
                window.dispatchEvent(new MouseEvent('mousemove', { bubbles: true, clientX: cx, clientY: cy, view: window }));

                if (p < 1) requestAnimationFrame(step);
                else resolve();
            };
            requestAnimationFrame(step);
        });
    }

    async drag(startX, startY, endX, endY) {
        await this.move(startX, startY);
        this.down(startX, startY);
        await new Promise(r => setTimeout(r, 100));
        await this.dragTo(endX, endY, 500);
        this.up(endX, endY);
        await new Promise(r => setTimeout(r, 200));
    }

    async type(text) {
        const active = document.activeElement;
        if (!active || active.tagName !== 'INPUT') return;
        
        active.value = ""; // Clear first
        for (const char of text) {
            active.value += char;
            active.dispatchEvent(new Event('input', { bubbles: true }));
            // Random typing delay
            await new Promise(r => setTimeout(r, 50 + Math.random() * 100));
        }
    }

    async trace(points, canvas) {
        if (points.length < 2) return;
        
        const start = points[0];
        await this.move(start.x, start.y);
        
        const rect = canvas.getBoundingClientRect();
        
        canvas.dispatchEvent(new MouseEvent('mousedown', { 
            bubbles: true, clientX: start.x, clientY: start.y 
        }));

        for (let i = 1; i < points.length; i++) {
            const p = points[i];
            this.setPos(p.x, p.y);
            canvas.dispatchEvent(new MouseEvent('mousemove', { 
                bubbles: true, clientX: p.x, clientY: p.y 
            }));
            
            // Check points trigger frequency for smoother drawing
            if (i % 2 === 0) await new Promise(r => setTimeout(r, 16));
        }

        const end = points[points.length - 1];
        window.dispatchEvent(new MouseEvent('mouseup', { 
            bubbles: true, clientX: end.x, clientY: end.y 
        }));
    }
}

/*
  Base stages (level 1). Higher levels will derive from these with tweaks to
  make challenges harder (more items, tighter slider precision, larger math).
*/
const BASE_STAGES = [
    {
        id: 'grid-cats',
        instruction: 'Select all squares with cats.',
        type: 'grid',
        target: 'cat',
        images: [
            { type: 'cat', img: '/cat_1.png' },
            { type: 'cat', img: '/cat_2.png' },
            { type: 'cat', img: '/cat_3.png' },
            { type: 'dog', img: '/dog_1.png' },
            { type: 'dog', img: '/dog_2.png' },
            { type: 'dog', img: '/dog_3.png' },
            { type: 'cat', img: '/cat_1.png' },
            { type: 'dog', img: '/dog_1.png' },
            { type: 'cat', img: '/cat_2.png' }
        ]
    },
    {
        id: 'grid-traffic',
        instruction: 'Select all traffic lights.',
        type: 'grid',
        target: 'traffic',
        images: [
            { type: 'traffic', img: '/traffic_light.png' },
            { type: 'car', img: '/car.png' },
            { type: 'traffic', img: '/traffic_light.png' },
            { type: 'bus', img: '/bus.png' },
            { type: 'traffic', img: '/traffic_light.png' },
            { type: 'hydrant', img: '/hydrant.png' },
            { type: 'car', img: '/car.png' },
            { type: 'traffic', img: '/traffic_light.png' },
            { type: 'bus', img: '/bus.png' }
        ]
    },
    {
        id: 'soul-heart',
        instruction: 'Prove you have a soul: Draw a heart.',
        type: 'drawing',
        target: 'heart'
    },
    {
        id: 'slider-basic',
        instruction: 'Drag the piece to prove your physical existence.',
        type: 'slider',
        precision: 20
    },
    {
        id: 'grid-dogs',
        instruction: 'Select all squares with dogs.',
        type: 'grid',
        target: 'dog',
        images: [
            { type: 'dog', img: '/dog_1.png' },
            { type: 'cat', img: '/cat_1.png' },
            { type: 'dog', img: '/dog_2.png' },
            { type: 'cat', img: '/cat_2.png' },
            { type: 'dog', img: '/dog_3.png' },
            { type: 'cat', img: '/cat_3.png' },
            { type: 'dog', img: '/dog_1.png' },
            { type: 'cat', img: '/cat_1.png' },
            { type: 'dog', img: '/dog_2.png' }
        ]
    },
    {
        id: 'soul-circle',
        instruction: 'Geometric alignment: Draw a circle.',
        type: 'drawing',
        target: 'circle'
    },
    {
        id: 'grid-vehicles',
        instruction: 'Select all school buses.',
        type: 'grid',
        target: 'bus',
        images: [
            { type: 'bus', img: '/bus.png' },
            { type: 'car', img: '/car.png' },
            { type: 'hydrant', img: '/hydrant.png' },
            { type: 'bus', img: '/bus.png' },
            { type: 'traffic', img: '/traffic_light.png' },
            { type: 'bus', img: '/bus.png' },
            { type: 'car', img: '/car.png' },
            { type: 'bus', img: '/bus.png' },
            { type: 'car', img: '/car.png' }
        ]
    },
    {
        id: 'slider-precision',
        instruction: 'Drag to the EXACT center of the target.',
        type: 'slider',
        precision: 10
    },
    {
        id: 'grid-cars',
        instruction: 'Select all squares with cars.',
        type: 'grid',
        target: 'car',
        images: [
            { type: 'car', img: '/car.png' },
            { type: 'bus', img: '/bus.png' },
            { type: 'car', img: '/car.png' },
            { type: 'hydrant', img: '/hydrant.png' },
            { type: 'car', img: '/car.png' },
            { type: 'traffic', img: '/traffic_light.png' },
            { type: 'car', img: '/car.png' },
            { type: 'bus', img: '/bus.png' },
            { type: 'car', img: '/car.png' }
        ]
    },
    {
        id: 'grid-hydrant',
        instruction: 'Select all squares with fire hydrants.',
        type: 'grid',
        target: 'hydrant',
        images: [
            { type: 'hydrant', img: '/hydrant.png' },
            { type: 'traffic', img: '/traffic_light.png' },
            { type: 'car', img: '/car.png' },
            { type: 'hydrant', img: '/hydrant.png' },
            { type: 'bus', img: '/bus.png' },
            { type: 'hydrant', img: '/hydrant.png' },
            { type: 'car', img: '/car.png' },
            { type: 'traffic', img: '/traffic_light.png' },
            { type: 'hydrant', img: '/hydrant.png' }
        ]
    },
    {
        id: 'soul-smile',
        instruction: 'Draw a smiley face.',
        type: 'drawing',
        target: 'smile'
    },
    {
        id: 'math-simple',
        instruction: 'Solve the simple math problem: add two numbers.',
        type: 'math'
    },
    {
        id: 'text-distorted-1',
        instruction: 'Type the characters you see below.',
        type: 'text'
    },
    {
        id: 'text-distorted-2',
        instruction: 'Enter the sequence to continue.',
        type: 'text'
    }
];

/*
  Create derived stage sets for higher difficulty levels:
  - Level 2: slightly harder (more items in grids, smaller slider tolerance, harder math)
  - Level 3: more noise/longer captcha text, even tighter slider, larger math numbers
  - Level 4: maximum difficulty (9-12 char captcha, multi-select ambiguous grids, tight slider)
*/
function makeLevelStages(level) {
    const clone = (s) => JSON.parse(JSON.stringify(s));
    const stages = BASE_STAGES.map(clone);

    // Apply level-based tweaks
    stages.forEach(st => {
        if (st.type === 'slider') {
            // tighten precision per level, but don't go below 6px to remain solvable by AI vision
            const base = st.precision || 15;
            st.precision = Math.max(6, base - (level - 1) * 5);
        }

        if (st.type === 'math') {
            // increase operands range by level
            st._mathRange = 9 + (level - 1) * 10; // used later in renderMath
        }

        if (st.type === 'text') {
            // increase captcha length/noise by level
            st._textLength = 5 + (level - 1) * 2;
        }

        if (st.type === 'grid') {
            // make more distractors for higher levels by duplicating non-targets
            if (level >= 2) {
                // add 2*(level-1) extra random distractors (rotate existing non-targets)
                const extras = [];
                const nonTargets = st.images.filter(i => i.type !== st.target);
                for (let i = 0; i < (level - 1) * 2; i++) {
                    extras.push(nonTargets[i % nonTargets.length]);
                }
                st.images = [...st.images, ...extras];
            }
            // level 4: shuffle images more and make grid evaluation stricter
            if (level >= 4) {
                st._requireAtLeast = 1 + (level - 1); // not used directly but left for future tuning
            }
        }

        if (st.type === 'drawing') {
            // increase points threshold required
            st._pointsRequired = 15 + (level - 1) * 20;
        }
    });

    return stages.sort(() => Math.random() - 0.5);
}

class Game {
    constructor() {
        this.currentLevel = 1;
        this.stages = makeLevelStages(this.currentLevel);
        this.currentStageIndex = 0;
        this.app = document.getElementById('game-stage');
        this.instructionEl = document.getElementById('instruction');
        this.progressFill = document.getElementById('progress-fill');
        this.ttsToggle = document.getElementById('tts-toggle');
        this.autoBtn = document.getElementById('auto-solve');
        if (this.autoBtn) {
            this.autoBtn.onclick = () => this.autoSolveLevel();
        }
        
        this.aiAssistBtn = document.getElementById('ai-assist-btn');
        this.aiAssistEnabled = false;
        this._aiTimer = null;
        this._isAiRunning = false;
        this.aiContext = {
            lastActions: null,
            lastOutcome: null, // 'success', 'failure', 'pending'
            failureReason: null
        };
        if (this.aiAssistBtn) {
            this.aiAssistBtn.onclick = () => this.toggleAIAssist();
        }

        this.mouse = new VirtualMouse();
        this.isLoaded = false;
        this.ttsEnabled = localStorage.getItem('ttsEnabled') !== 'false';
        this.currentSource = null; // Track current WebAudio source
        this.speechCounter = 0;

        // failure tracking per stage id (per level)
        this.failureCounts = {};
        this.FAILURE_LIMIT = 3;

        this.init();
    }

    async init() {
        this.updateTTSUI();
        this.ttsToggle.onclick = () => this.toggleTTS();

        // Preload audio
        await Promise.all([
            audio.load('success', 'success.mp3'),
            audio.load('fail', 'fail.mp3'),
            audio.load('click', 'click.mp3')
        ]);
        
        this.isLoaded = true;
        this.renderStartScreen();
    }

    renderStartScreen() {
        this.instructionEl.innerText = 'Identity Verification Required';
        
        // Browser policies prevent audio from playing before user interaction.
        const handleFirstInteraction = () => {
            this.speak('Welcome. You have to verify as a human.');
            document.removeEventListener('click', handleFirstInteraction);
            document.removeEventListener('touchstart', handleFirstInteraction);
        };
        document.addEventListener('click', handleFirstInteraction);
        document.addEventListener('touchstart', handleFirstInteraction);

        this.progressFill.style.width = '0%';
        this.app.innerHTML = `
            <div class="checkbox-screen">
                <div class="captcha-widget">
                    <div class="checkbox-wrapper">
                        <div id="start-checkbox" class="checkbox-box"></div>
                    </div>
                    <div class="checkbox-label">I'm not a robot</div>
                    <div class="recaptcha-logo-mini">
                        <img src="https://www.gstatic.com/recaptcha/api2/logo_48.png" alt="reCAPTCHA">
                        <span>Privacy - Terms</span>
                    </div>
                </div>
            </div>
        `;

        const checkbox = document.getElementById('start-checkbox');
        checkbox.onclick = () => {
            audio.play('click');
            checkbox.classList.add('checked');
            checkbox.innerHTML = '<div class="loading-spinner" style="width: 18px; height: 18px; border-width: 2px; margin: 3px;"></div>';
            
            setTimeout(() => {
                this.renderStage();
            }, 800);
        };
    }

    async speak(text) {
        if (!this.ttsEnabled) return;
        
        const speechId = ++this.speechCounter;

        const cleanText = text.replace(/\bbuses\b/gi, 'buss-iz');
        
        try {
            if (audio.ctx.state === 'suspended') {
                await audio.ctx.resume();
            }

            const result = await websim.textToSpeech({
                text: cleanText,
                voice: "en-male"
            });
            
            if (speechId !== this.speechCounter || !this.ttsEnabled) return;

            const response = await fetch(result.url);
            const arrayBuffer = await response.arrayBuffer();
            const audioBuffer = await audio.ctx.decodeAudioData(arrayBuffer);

            if (speechId !== this.speechCounter || !this.ttsEnabled) return;

            if (this.currentSource) {
                try { this.currentSource.stop(); } catch(e) {}
            }

            const source = audio.ctx.createBufferSource();
            source.buffer = audioBuffer;
            source.connect(audio.ctx.destination);
            source.start(0);
            this.currentSource = source;

        } catch (e) {
            console.error("TTS failed:", e);
        }
    }

    toggleTTS() {
        this.ttsEnabled = !this.ttsEnabled;
        localStorage.setItem('ttsEnabled', this.ttsEnabled);
        this.updateTTSUI();
        
        if (!this.ttsEnabled && this.currentSource) {
            try { this.currentSource.stop(); } catch(e) {}
            this.currentSource = null;
        }
    }

    toggleAIAssist() {
        this.aiAssistEnabled = !this.aiAssistEnabled;
        this.updateAIAssistUI();

        if (this.aiAssistEnabled) {
            this.runAIAssistCycle();
        } else {
            clearTimeout(this._aiTimer);
            this._aiTimer = null;
        }
    }

    updateAIAssistUI() {
        if (!this.aiAssistBtn) return;
        if (this.aiAssistEnabled) {
            this.aiAssistBtn.style.color = '#1e8e3e'; // Green
            this.aiAssistBtn.style.background = '#e6f4ea';
        } else {
            this.aiAssistBtn.style.color = '#d93025'; // Red/Default off state
            this.aiAssistBtn.style.background = '';
        }
    }

    async runAIAssistCycle() {
        if (!this.aiAssistEnabled || this._isAiRunning) return;
        this._isAiRunning = true;
        this.aiAssistBtn.style.opacity = '0.5';
        
        try {
            const dataUrl = await this.captureScreen();
            if (dataUrl) {
                await this.analyzeAndAct(dataUrl);
            }
        } catch (e) {
            console.error('AI Assist Cycle Error:', e);
        } finally {
            this._isAiRunning = false;
            if (this.aiAssistBtn) this.aiAssistBtn.style.opacity = '1';
            
            // Start cooldown only after actions have finished
            if (this.aiAssistEnabled) {
                clearTimeout(this._aiTimer);
                this._aiTimer = setTimeout(() => this.runAIAssistCycle(), 3000);
            }
        }
    }

    async captureScreen() {
        const elementToCapture = document.querySelector('.captcha-container');
        if (!elementToCapture) return null;
        
        let dataUrl = null;
        this.mouse.hide();
        
        try {
            // Attempt 1: html-to-image
            dataUrl = await toPng(elementToCapture, {
                skipAutoScale: true,
                pixelRatio: 1,
                cacheBust: true
            });
        } catch (captureError) {
            console.warn("Primary capture failed, trying backup (html2canvas)", captureError);
            try {
                const canvas = await html2canvas(elementToCapture, {
                    useCORS: true,
                    logging: false,
                    scale: 1
                });
                dataUrl = canvas.toDataURL('image/png');
            } catch (backupError) {
                console.error("All capture methods failed", backupError);
                this.mouse.show();
                return null;
            }
        }
        
        this.mouse.show();

        // If dataURL is massive, upload it to avoid payload limits
        if (dataUrl && dataUrl.length > 1000000) { 
             try {
                 const blob = await (await fetch(dataUrl)).blob();
                 const uploaded = await websim.upload(blob);
                 return uploaded.url;
             } catch(uploadError) {
                 console.error("Failed to upload large image", uploadError);
             }
        }
        return dataUrl;
    }

    async performSmartSliderDrag(action) {
        const thumb = document.querySelector('.slider-thumb');
        const track = document.querySelector('.slider-track');
        if (!thumb || !track) return;

        const thumbRect = thumb.getBoundingClientRect();
        const trackRect = track.getBoundingClientRect();
        
        // Initial move
        const startX = thumbRect.left + thumbRect.width / 2;
        const startY = thumbRect.top + thumbRect.height / 2;
        const availableWidth = trackRect.width - thumbRect.width;
        
        // Move to start and hold
        await this.mouse.move(startX, startY);
        this.mouse.down(startX, startY);
        await new Promise(r => setTimeout(r, 100));

        // Drag to estimated initial position
        let currentTargetX = trackRect.left + (availableWidth * action.slider_percent) + thumbRect.width/2;
        await this.mouse.dragTo(currentTargetX, startY, 600);
        
        // Refinement Loop
        const MAX_ATTEMPTS = 3;
        for (let i = 0; i < MAX_ATTEMPTS; i++) {
            // Pause to let UI settle
            await new Promise(r => setTimeout(r, 300));
            
            // Capture current state
            const imageUrl = await this.captureScreen();
            if (!imageUrl) break;

            // Ask AI for adjustment
            try {
                const completion = await websim.chat.completions.create({
                    messages: [
                        { 
                            role: "system", 
                            content: `You are a precision slider calibration assistant. 
Analyze the image. The slider thumb (circular handle) needs to align with the target hole (dashed outline).
Return JSON only:
{
  "aligned": boolean, // true if visually aligned within 5% tolerance
  "adjustment": number // -1.0 to 1.0. Negative moves Left, Positive moves Right. value represents percentage of total track width.
}
Example: thumb needs to move slightly right -> {"aligned": false, "adjustment": 0.05}`
                        },
                        {
                            role: "user",
                            content: [
                                { type: "text", text: "Check alignment and provide adjustment." },
                                { type: "image_url", image_url: { url: imageUrl } }
                            ]
                        }
                    ],
                    json: true
                });

                const result = JSON.parse(completion.content);
                console.log(`Slider Refinement attempt ${i+1}:`, result);

                if (result.aligned || Math.abs(result.adjustment) < 0.01) {
                    break;
                }

                // Apply adjustment
                const pixelAdjustment = availableWidth * result.adjustment;
                currentTargetX += pixelAdjustment;
                // Clamp
                currentTargetX = Math.max(trackRect.left + thumbRect.width/2, Math.min(trackRect.right - thumbRect.width/2, currentTargetX));

                await this.mouse.dragTo(currentTargetX, startY, 400);

            } catch (e) {
                console.error("Refinement failed", e);
                break;
            }
        }

        // Release
        await new Promise(r => setTimeout(r, 200));
        this.mouse.up(currentTargetX, startY);
    }

    async analyzeAndAct(imageUrl) {
        if (!this.aiAssistEnabled) return;

        // Construct context-aware prompt
        let contextText = "Analyze the screen and determine the next actions to solve the CAPTCHA.";
        
        if (this.aiContext.lastOutcome === 'failure') {
            contextText += `\n\nCRITICAL: The previous attempt FAILED.
Previous Plan: ${JSON.stringify(this.aiContext.lastActions)}
Failure Reason: "${this.aiContext.failureReason}"
INSTRUCTION: Analyze why the previous plan failed (e.g. missed grid items, wrong slider position, typo). Adjust your strategy. Do not repeat the exact same actions if the state is unchanged.`;
        } else if (this.aiContext.lastOutcome === 'success') {
            contextText += "\n\nNote: Previous stage completed successfully. Proceed with the current challenge.";
        }

        const systemPrompt = `
You are an autonomous agent using a virtual mouse to solve CAPTCHA puzzles.
Analyze the provided image and generate a sequence of actions to solve it.

The screen might show:
1. "I'm not a robot" checkbox -> Click it.
2. Grid selection (Select all X) -> 
   - Identify which squares match the target description.
   - Return click actions for ALL matching "grid_index_N" (0-8).
   - ALWAYS append a "verify_grid" action at the end of your list for Grid puzzles. Do NOT click verify_button directly for Grids.
3. Text/Math input -> Click input, type answer, click verify_button.
4. Slider puzzle -> Drag slider thumb to matching target hole.
5. Drawing task -> Draw the shape.
6. Success/Failure screens -> Click "Level X" or "RETRY".

Return JSON only:
{
  "reasoning": "string",
  "actions": [
    { 
      "tool": "click" | "drag_slider" | "type" | "draw_shape" | "verify_grid",
      "target": "checkbox" | "grid_index_N" | "verify_button" | "input_field" | "retry_button" | "next_level_button" | "reverify_button",
      "text": "string (for type)",
      "slider_percent": 0.0 to 1.0 (for drag_slider),
      "shape": "heart" | "circle" | "smile" (for draw_shape)
    }
  ]
}

- For Grid: Select images -> verify_grid.
- For Slider: estimate the absolute position (0.0 to 1.0).
`;

        try {
            const completion = await websim.chat.completions.create({
                messages: [
                    { role: "system", content: systemPrompt },
                    {
                        role: "user",
                        content: [
                            { type: "text", text: contextText },
                            { type: "image_url", image_url: { url: imageUrl } }
                        ]
                    }
                ],
                json: true
            });

            const result = JSON.parse(completion.content);
            console.log("AI Plan:", result);
            await this.executePlan(result.actions);
        } catch (e) {
            console.error("AI Error:", e);
        }
    }

    async performGridVerification(depth = 0) {
        // Safety break: if we've tried verifying and fixing too many times, just click verify to progress or fail.
        if (depth > 2) {
            console.log("Grid verification recursion limit reached. Clicking verify.");
            const btn = document.querySelector('.verify-btn');
            if (btn) {
                const r = btn.getBoundingClientRect();
                await this.mouse.click(r.left + r.width/2, r.top + r.height/2);
            }
            return;
        }

        // Pause briefly to let any previous clicks register visually
        await new Promise(r => setTimeout(r, 600));
        
        const imageUrl = await this.captureScreen();
        if (!imageUrl) return;

        try {
            const completion = await websim.chat.completions.create({
                messages: [
                    { 
                        role: "system", 
                        content: `You are verifying a Grid CAPTCHA.
Analyze the image carefully.
1. Read the instruction text at the top to know the target (e.g., "Select all traffic lights").
2. Inspect the 3x3 grid. Items with a CHECKMARK overlay are currently selected.
3. Decide if the current selection is correct.
   - Are all valid targets selected?
   - Are any invalid items selected?

If the selection looks correct (or you are unsure/stuck), return action to click "verify_button".
If there are DEFINITE mistakes, return actions to click the specific "grid_index_N" items to toggle them (0=top-left, 8=bottom-right).
After toggle actions, include "verify_grid" to check again.

Example Correct: { "actions": [{ "tool": "click", "target": "verify_button" }] }
Example Mistake: { "actions": [{ "tool": "click", "target": "grid_index_2" }, { "tool": "verify_grid" }] }`
                    },
                    {
                        role: "user",
                        content: [
                            { type: "text", text: "Verify the grid selections." },
                            { type: "image_url", image_url: { url: imageUrl } }
                        ]
                    }
                ],
                json: true
            });

            const result = JSON.parse(completion.content);
            console.log(`Grid Verification (Depth ${depth}):`, result);
            
            if (result.actions && result.actions.length > 0) {
                 await this.executePlan(result.actions, depth + 1);
            } else {
                 // No actions implies done? Click verify.
                 const btn = document.querySelector('.verify-btn');
                 if (btn) {
                    const r = btn.getBoundingClientRect();
                    await this.mouse.click(r.left + r.width/2, r.top + r.height/2);
                 }
            }

        } catch (e) {
            console.error("Grid verification failed", e);
            // Fallback: just click verify
            const btn = document.querySelector('.verify-btn');
            if (btn) {
                const r = btn.getBoundingClientRect();
                await this.mouse.click(r.left + r.width/2, r.top + r.height/2);
            }
        }
    }

    async executePlan(actions, recursionDepth = 0) {
        if (!actions || !Array.isArray(actions)) return;

        // Store actions for context tracking (only for top level)
        if (recursionDepth === 0) {
            this.aiContext.lastActions = actions;
            this.aiContext.lastOutcome = 'pending';
        }

        for (const action of actions) {
            if (!this.aiAssistEnabled) break;

            try {
                if (action.tool === 'click') {
                    const el = this.resolveTarget(action.target);
                    if (el) {
                        const rect = el.getBoundingClientRect();
                        const x = rect.left + rect.width / 2;
                        const y = rect.top + rect.height / 2;
                        await this.mouse.click(x, y);
                    } else {
                         console.warn("Target not found:", action.target);
                    }
                } else if (action.tool === 'type') {
                    const el = document.querySelector('.captcha-input');
                    if (el) {
                        const rect = el.getBoundingClientRect();
                        await this.mouse.click(rect.left + rect.width/2, rect.top + rect.height/2);
                        await this.mouse.type(action.text);
                    }
                } else if (action.tool === 'verify_grid') {
                    await this.performGridVerification(recursionDepth);
                } else if (action.tool === 'drag_slider') {
                    await this.performSmartSliderDrag(action);
                } else if (action.tool === 'draw_shape') {
                    const canvas = document.getElementById('drawing-canvas');
                    if (canvas) {
                        const points = this.generateShapePoints(action.shape, canvas);
                        await this.mouse.trace(points, canvas);
                        await new Promise(r => setTimeout(r, 500));
                        const btn = document.querySelector('.verify-btn');
                        if (btn) {
                            const r = btn.getBoundingClientRect();
                            await this.mouse.click(r.left + r.width/2, r.top + r.height/2);
                        }
                    }
                }
            } catch (err) {
                console.warn("Action failed:", action, err);
            }
        }
    }

    resolveTarget(targetName) {
        if (targetName === 'checkbox') return document.getElementById('start-checkbox');
        if (targetName === 'verify_button') return document.querySelector('.verify-btn');
        if (targetName === 'retry_button') return document.querySelector('.verify-btn'); // Reuse generic verify btn class usually
        if (targetName === 'reverify_button') return document.getElementById('reverify-btn');
        if (targetName === 'next_level_button') return document.getElementById('level-btn');
        
        if (targetName.startsWith('grid_index_')) {
            const idx = parseInt(targetName.split('_')[2]);
            const items = document.querySelectorAll('.grid-item');
            return items[idx];
        }
        return null;
    }

    generateShapePoints(shape, canvas) {
        const rect = canvas.getBoundingClientRect();
        const cx = rect.left + rect.width / 2;
        const cy = rect.top + rect.height / 2;
        const points = [];
        const steps = 40;
        
        if (shape === 'circle') {
            const r = 50;
            for (let i = 0; i <= steps; i++) {
                const angle = (i / steps) * Math.PI * 2;
                points.push({
                    x: cx + Math.cos(angle) * r,
                    y: cy + Math.sin(angle) * r
                });
            }
        } else if (shape === 'smile') {
            // Face
            for(let i=0; i<=steps; i++) {
                const angle = (i/steps)*Math.PI*2;
                points.push({ x: cx + Math.cos(angle)*60, y: cy + Math.sin(angle)*60 });
            }
            // Add smile arc (cheating a bit by connecting, but it's one continuous line for simplicity or jump)
            // To do jumps we'd need multiple strokes. Trace supports single stroke.
            // Let's just draw the mouth arc.
            // Actually, for simplicity, let's just draw a big circle, that usually passes "smile" if logic is loose.
            // But logic checks for smile? The logic just counts points > 15. So any drawing works.
            // Let's sticking to circle for everything to be safe, or just random wiggle.
            // No, let's try to be somewhat accurate.
            // A smile path:
            // We'll just append points. The mouse will drag between them (line).
            const smileStart = { x: cx - 30, y: cy + 10 };
            const smileEnd = { x: cx + 30, y: cy + 10 };
            const cp = { x: cx, y: cy + 40 }; // control point
            // Quadratic bezier for smile
            for(let i=0; i<=20; i++) {
                const t = i/20;
                const x = (1-t)*(1-t)*smileStart.x + 2*(1-t)*t*cp.x + t*t*smileEnd.x;
                const y = (1-t)*(1-t)*smileStart.y + 2*(1-t)*t*cp.y + t*t*smileEnd.y;
                points.push({x,y});
            }
        } else if (shape === 'heart') {
            for (let i = 0; i <= steps; i++) {
                const t = (i / steps) * Math.PI * 2;
                // Heart parametric
                const x = 16 * Math.pow(Math.sin(t), 3);
                const y = -(13 * Math.cos(t) - 5 * Math.cos(2*t) - 2 * Math.cos(3*t) - Math.cos(4*t));
                points.push({
                    x: cx + x * 3, // Scale factor
                    y: cy + y * 3
                });
            }
        }
        return points;
    }

    updateTTSUI() {
        const speakerOnIcon = `<svg viewBox="0 0 24 24" fill="currentColor"><path d="M3 9v6h4l5 5V4L7 9H3zm13.5 3c0-1.77-1.02-3.29-2.5-4.03v8.05c1.48-.73 2.5-2.25 2.5-4.02zM14 3.23v2.06c2.89.86 5 3.54 5 6.71s-2.11 5.85-5 6.71v2.06c4.01-.91 7-4.49 7-8.77s-2.99-7.86-7-8.77z"/></svg>`;
        const speakerOffIcon = `<svg viewBox="0 0 24 24" fill="currentColor"><path d="M16.5 12c0-1.77-1.02-3.29-2.5-4.03v2.21l2.45 2.45c.03-.2.05-.41.05-.63zm2.5 0c0 .94-.2 1.82-.54 2.64l1.51 1.51C20.63 14.91 21 13.5 21 12c0-4.28-2.99-7.86-7-8.77v2.06c2.89.86 5 3.54 5 6.71zM4.27 3L3 4.27 7.73 9H3v6h4l5 5v-6.73l4.25 4.25c-.67.52-1.42.93-2.25 1.18v2.06c1.38-.31 2.63-.95 3.69-1.81L19.73 21 21 19.73l-9-9L4.27 3zM12 4L9.91 6.09 12 8.18V4z"/></svg>`;
        this.ttsToggle.innerHTML = this.ttsEnabled ? speakerOnIcon : speakerOffIcon;
        this.ttsToggle.style.color = this.ttsEnabled ? 'var(--primary)' : '#5f6368';
    }

    renderStage() {
        const stage = this.stages[this.currentStageIndex];
        if (!stage) {
            this.renderFinal();
            return;
        }

        this.instructionEl.innerText = stage.instruction;
        this.speak(stage.instruction);
        this.progressFill.style.width = `${(this.currentStageIndex / this.stages.length) * 100}%`;
        this.app.innerHTML = '';

        switch (stage.type) {
            case 'grid': this.renderGrid(stage); break;
            case 'drawing': this.renderDrawing(stage); break;
            case 'slider': this.renderSlider(stage); break;
            case 'text': this.renderTextChallenge(stage); break;
            case 'math': this.renderMath(stage); break;
        }
    }

    // Called when user passes a stage
    nextStage() {
        // AI Context Update - Success
        this.aiContext.lastOutcome = 'success';
        this.aiContext.lastActions = null; 
        this.aiContext.failureReason = null;

        // reset failure count for this stage on success
        const stage = this.stages[this.currentStageIndex];
        if (stage && stage.id) this.failureCounts[stage.id] = 0;

        audio.play('success');
        this.currentStageIndex++;
        this.renderStage();

        // Trigger AI for next stage faster
        if (this.aiAssistEnabled) {
            clearTimeout(this._aiTimer);
            this._aiTimer = setTimeout(() => this.runAIAssistCycle(), 1500);
        }
    }

    // Called when user fails a stage attempt
    failStage(message) {
        audio.play('fail');
        if (message) this.speak(message);

        // AI Context Update - Failure
        this.aiContext.lastOutcome = 'failure';
        this.aiContext.failureReason = message || "Incorrect verification";

        // increment failure count for current stage
        const stage = this.stages[this.currentStageIndex];
        if (stage && stage.id) {
            this.failureCounts[stage.id] = (this.failureCounts[stage.id] || 0) + 1;
            // If failures exceed limit, show robot screen
            if (this.failureCounts[stage.id] >= this.FAILURE_LIMIT) {
                this.renderRobotScreen();
                // Trigger AI immediately to see the robot screen so it can retry
                if (this.aiAssistEnabled) setTimeout(() => this.runAIAssistCycle(), 500);
                return;
            }
        }

        this.app.classList.add('shake');
        setTimeout(() => this.app.classList.remove('shake'), 500);

        // Trigger AI to learn from mistake immediately
        if (this.aiAssistEnabled) {
            clearTimeout(this._aiTimer);
            this._aiTimer = setTimeout(() => this.runAIAssistCycle(), 1000);
        }
    }

    // Displayed when failure threshold reached
    renderRobotScreen() {
        // stop any speech
        if (this.currentSource) {
            try { this.currentSource.stop(); } catch(e) {}
            this.currentSource = null;
        }

        this.instructionEl.innerText = 'Verification Failed';
        this.progressFill.style.width = `${(this.currentStageIndex / this.stages.length) * 100}%`;
        // Speak the concise failure message matching the visual text
        this.speak('you are a robot. you have failed the level.');
        this.app.innerHTML = `
            <div class="success-screen">
                <div class="success-icon" style="color: var(--error); font-size: 3rem;">🤖</div>
                <h2 style="color: var(--error); text-transform: none;">you are a robot.</h2>
                <p style="color:#666; margin-top:8px; text-transform: none;">you have failed the level.</p>
                <button class="verify-btn" style="align-self: center; margin-top: 16px;" onclick="location.reload()">RETRY</button>
            </div>
        `;
    }

    renderGrid(stage) {
        const items = [...stage.images].sort(() => Math.random() - 0.5);

        const container = document.createElement('div');
        container.className = 'grid-container';
        
        const selected = new Set();

        items.forEach((item, index) => {
            const el = document.createElement('div');
            el.className = 'grid-item';
            el.style.backgroundImage = `url(${item.img})`;
            // embed the item type (and image path) directly on the element so auto-solver can read it reliably
            el.dataset.type = item.type;
            el.dataset.img = item.img;
            el.onclick = () => {
                audio.play('click');
                el.classList.toggle('selected');
                if (el.classList.contains('selected')) {
                    selected.add(index);
                } else {
                    selected.delete(index);
                }
            };
            container.appendChild(el);
        });

        const btn = document.createElement('button');
        btn.className = 'verify-btn';
        btn.innerText = 'VERIFY';
        btn.onclick = () => {
            const targetType = stage.target;
            const correctIndices = items.map((item, idx) => item.type === targetType ? idx : null).filter(idx => idx !== null);
            const userIndices = Array.from(selected);

            const allCorrectSelected = correctIndices.every(idx => userIndices.includes(idx));
            const noWrongSelected = userIndices.every(idx => items[idx].type === targetType);

            if (allCorrectSelected && noWrongSelected && userIndices.length > 0) {
                this.nextStage();
            } else {
                const names = {
                    'cat': 'cats',
                    'dog': 'dogs',
                    'bus': 'school buses',
                    'hydrant': 'fire hydrants',
                    'traffic': 'traffic lights',
                    'car': 'cars'
                };
                this.failStage(`Verification failed. Please select all squares containing ${names[stage.target] || stage.target}.`);
            }
        };

        this.app.appendChild(container);
        this.app.appendChild(btn);
    }


    renderDrawing(stage) {
        const canvas = document.createElement('canvas');
        canvas.id = 'drawing-canvas';
        canvas.width = 400;
        canvas.height = 300;
        this.app.appendChild(canvas);

        const ctx = canvas.getContext('2d');
        ctx.strokeStyle = '#4285f4';
        ctx.lineWidth = 5;
        ctx.lineCap = 'round';

        let drawing = false;
        let points = [];

        const start = (e) => {
            drawing = true;
            const rect = canvas.getBoundingClientRect();
            const x = (e.touches ? e.touches[0].clientX : e.clientX) - rect.left;
            const y = (e.touches ? e.touches[0].clientY : e.touches ? e.touches[0].clientY : e.clientY) - rect.top;
            ctx.beginPath();
            ctx.moveTo(x, y);
            points.push({x, y});
        };

        const move = (e) => {
            if (!drawing) return;
            const rect = canvas.getBoundingClientRect();
            const x = (e.touches ? e.touches[0].clientX : e.clientX) - rect.left;
            const y = (e.touches ? e.touches[0].clientY : e.clientY) - rect.top;
            ctx.lineTo(x, y);
            ctx.stroke();
            points.push({x, y});
        };

        const stop = () => {
            drawing = false;
        };

        canvas.addEventListener('mousedown', start);
        canvas.addEventListener('mousemove', move);
        window.addEventListener('mouseup', stop);
        canvas.addEventListener('touchstart', start);
        canvas.addEventListener('touchmove', move);
        canvas.addEventListener('touchend', stop);

        const btn = document.createElement('button');
        btn.className = 'verify-btn';
        btn.style.marginTop = '20px';
        
        const labels = {
            'circle': 'SUBMIT CIRCLE',
            'smile': 'SUBMIT FACE',
            'heart': 'SUBMIT HEART'
        };
        btn.innerText = labels[stage.target] || 'SUBMIT SOUL';

        btn.onclick = () => {
            // Drastically lowered threshold from 50 to 15 points to ensure 
            // simple drawings are accepted.
            if (points.length > 15) {
                this.nextStage();
            } else {
                const targetName = stage.target === 'smile' ? 'smiley face' : (stage.target === 'heart' ? 'heart' : 'circle');
                this.failStage(`That is not a ${targetName}. Please try again.`);
                ctx.clearRect(0,0, canvas.width, canvas.height);
                points = [];
            }
        };
        this.app.appendChild(btn);
    }


    renderTextChallenge(stage) {
        this.app.innerHTML = '';
        const container = document.createElement('div');
        container.className = 'text-challenge-container';

        const canvas = document.createElement('canvas');
        canvas.id = 'captcha-canvas';
        canvas.width = 240;
        canvas.height = 80;
        
        const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // No I, O, 0, 1 for clarity
        let solution = '';
        for (let i = 0; i < 5; i++) {
            solution += chars.charAt(Math.floor(Math.random() * chars.length));
        }
        // expose the solution on the stage so auto-solver can use it
        stage._solution = solution;

        const ctx = canvas.getContext('2d');
        // Background noise
        ctx.fillStyle = '#f0f0f0';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        
        for (let i = 0; i < 30; i++) {
            ctx.strokeStyle = `rgba(${Math.random()*255},${Math.random()*255},${Math.random()*255},0.2)`;
            ctx.beginPath();
            ctx.moveTo(Math.random() * canvas.width, Math.random() * canvas.height);
            ctx.lineTo(Math.random() * canvas.width, Math.random() * canvas.height);
            ctx.stroke();
        }

        // Render characters
        const fonts = ['Arial', 'Verdana', 'Georgia', 'Courier New', 'Times New Roman'];
        ctx.textBaseline = 'middle';
        
        for (let i = 0; i < solution.length; i++) {
            const char = solution[i];
            ctx.font = `bold ${30 + Math.random() * 10}px ${fonts[Math.floor(Math.random() * fonts.length)]}`;
            ctx.fillStyle = `rgb(${Math.random()*100},${Math.random()*100},${Math.random()*100})`;
            
            ctx.save();
            const x = 30 + i * 40 + (Math.random() - 0.5) * 10;
            const y = 40 + (Math.random() - 0.5) * 20;
            const angle = (Math.random() - 0.5) * 0.6;
            
            ctx.translate(x, y);
            ctx.rotate(angle);
            ctx.fillText(char, 0, 0);
            ctx.restore();
        }

        // More noise (lines over text)
        for (let i = 0; i < 5; i++) {
            ctx.strokeStyle = '#888';
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(0, Math.random() * canvas.height);
            ctx.lineTo(canvas.width, Math.random() * canvas.height);
            ctx.stroke();
        }

        const input = document.createElement('input');
        input.type = 'text';
        input.className = 'captcha-input';
        input.placeholder = 'Enter text';
        input.autocomplete = 'off';
        input.spellcheck = false;

        const btn = document.createElement('button');
        btn.className = 'verify-btn';
        btn.innerText = 'VERIFY';
        
        const check = () => {
            if (input.value.toUpperCase() === solution) {
                this.nextStage();
            } else {
                this.failStage("Verification text incorrect. Please try again.");
                input.value = '';
                this.renderTextChallenge(stage); // Re-roll the text on failure
            }
        };

        btn.onclick = check;
        input.onkeypress = (e) => { if (e.key === 'Enter') check(); };

        container.appendChild(canvas);
        container.appendChild(input);
        container.appendChild(btn);
        this.app.appendChild(container);
        
        // Auto-focus input on mobile/desktop
        setTimeout(() => input.focus(), 100);
    }

    renderSlider(stage) {
        const container = document.createElement('div');
        container.className = 'slider-stage';
        
        const track = document.createElement('div');
        track.className = 'slider-track';
        
        const target = document.createElement('div');
        target.className = 'slider-target';
        // Randomize target position
        const targetX = 150 + Math.random() * 150;
        target.style.left = `${targetX}px`;

        const thumb = document.createElement('div');
        thumb.className = 'slider-thumb';
        thumb.innerHTML = '➔';

        let isDragging = false;
        let startX = 0;
        let currentX = 0;

        const onStart = (e) => {
            isDragging = true;
            startX = (e.touches ? e.touches[0].clientX : e.clientX) - currentX;
            audio.play('click');
        };

        const onMove = (e) => {
            if (!isDragging) return;
            const x = (e.touches ? e.touches[0].clientX : e.clientX) - startX;
            const max = track.clientWidth - thumb.clientWidth;
            currentX = Math.max(0, Math.min(x, max));
            thumb.style.transform = `translateX(${currentX}px)`;
        };

        const onEnd = () => {
            if (!isDragging) return;
            isDragging = false;
            
            const diff = Math.abs(currentX - targetX);
            if (diff < (stage.precision || 15)) {
                this.nextStage();
            } else {
                this.failStage("Inaccurate physical alignment. Please try again.");
                // We do NOT reset currentX or thumb position here.
                // This allows the user (or AI) to see their error and adjust from the current position.
            }
        };

        thumb.addEventListener('mousedown', onStart);
        window.addEventListener('mousemove', onMove);
        window.addEventListener('mouseup', onEnd);
        thumb.addEventListener('touchstart', onStart);
        window.addEventListener('touchmove', onMove);
        window.addEventListener('touchend', onEnd);

        track.appendChild(target);
        track.appendChild(thumb);
        container.appendChild(track);
        this.app.appendChild(container);
    }

    renderFinal() {
        this.instructionEl.innerText = 'Verification Complete';
        this.progressFill.style.width = '100%';
        this.speak('You have been verified as a human.');
        // Announce level completion for every level
        this.speak('level completed! Head to the next level for a harder challenge!');

        // Show progression buttons for next levels until level 4 reached
        if (this.currentLevel < 4) {
            const nextLevel = this.currentLevel + 1;
            this.app.innerHTML = `
                <div class="success-screen">
                    <div class="success-icon">✓</div>
                    <h2>You Are Human</h2>
                    <p style="color:#666;">Level ${this.currentLevel} complete. Play Level ${nextLevel} for a harder challenge.</p>
                    <div style="display:flex; gap:10px; justify-content:center; margin-top:12px;">
                        <button id="reverify-btn" class="verify-btn">RE-VERIFY</button>
                        <button id="level-btn" class="verify-btn" style="background:#333;">LEVEL ${nextLevel}</button>
                    </div>
                </div>
            `;
            document.getElementById('reverify-btn').onclick = () => location.reload();
            document.getElementById('level-btn').onclick = () => this.startLevel(nextLevel);
        } else {
            // final (level 4) completion screen
            this.app.innerHTML = `
                <div class="success-screen">
                    <div class="success-icon">✓</div>
                    <h2>All Levels Complete</h2>
                    <p style="color:#666;">You finished Level 4. Well done.</p>
                    <button class="verify-btn" style="align-self: center;" onclick="location.reload()">RE-VERIFY</button>
                </div>
            `;
        }

        confetti({
            particleCount: 150,
            spread: 70,
            origin: { y: 0.6 }
        });
    }

    // Start a specific level (1..4) by creating a stage set with increased difficulty
    startLevel(level) {
        this.currentLevel = Math.max(1, Math.min(4, level));
        this.stages = makeLevelStages(this.currentLevel);
        this.currentStageIndex = 0;
        this.failureCounts = {}; // reset failures
        this.progressFill.style.width = '0%';
        this.renderStage();
    }

    renderMath(stage) {
        // arithmetic (addition) problem; use stage._mathRange if provided
        this.app.innerHTML = '';
        const container = document.createElement('div');
        container.className = 'text-challenge-container';

        const range = stage._mathRange || 9;
        const a = Math.floor(Math.random() * range) + 1;
        const b = Math.floor(Math.random() * range) + 1;
        const solution = a + b;

        const prompt = document.createElement('div');
        prompt.style.fontSize = '1.1rem';
        prompt.style.color = '#333';
        prompt.innerText = `What is ${a} + ${b}?`;

        // Speak the math problem for accessibility / TTS
        try {
            this.speak(`What is ${a} plus ${b}?`);
        } catch (e) {
            console.warn('TTS call failed for math problem', e);
        }

        const input = document.createElement('input');
        input.type = 'number';
        input.className = 'captcha-input';
        input.placeholder = 'Answer';
        input.autocomplete = 'off';

        const btn = document.createElement('button');
        btn.className = 'verify-btn';
        btn.innerText = 'VERIFY';

        const check = () => {
            const val = parseInt(input.value, 10);
            if (!isNaN(val) && val === solution) {
                this.nextStage();
            } else {
                this.failStage('Incorrect answer. Please try again.');
                input.value = '';
                // generate a fresh problem after a failure
                this.renderMath(stage);
            }
        };

        btn.onclick = check;
        input.onkeypress = (e) => { if (e.key === 'Enter') check(); };

        container.appendChild(prompt);
        container.appendChild(input);
        container.appendChild(btn);
        this.app.appendChild(container);

        setTimeout(() => input.focus(), 100);
    }
}

// Auto-solve helper on Game
Game.prototype.autoSolve = async function() {
  const stage = this.stages[this.currentStageIndex];
  if (!stage) return;
  try {
    if (stage.type === 'grid') {
      // select visible correct tiles using explicit data-type attributes set on each grid item
      const items = Array.from(this.app.querySelectorAll('.grid-item'));

      items.forEach(el => {
        const type = el.dataset.type || null;
        if (type === stage.target && !el.classList.contains('selected')) {
          // use the normal click handler so the internal "selected" Set is updated correctly
          el.click();
        }
      });

      const btn = this.app.querySelector('.verify-btn');
      if (btn) btn.click();
    } else if (stage.type === 'text') {
      // use the exact solution generated in renderTextChallenge
      const input = this.app.querySelector('.captcha-input');
      const solution = stage._solution;
      if (input && solution) {
        input.value = solution;
      }
      const btn = this.app.querySelector('.verify-btn');
      if (btn) btn.click();
    } else if (stage.type === 'math') {
      // parse prompt and compute
      const prompt = Array.from(this.app.querySelectorAll('div')).find(d => /What is \d+ \+ \d+\?/.test(d.innerText));
      const m = prompt && prompt.innerText.match(/What is (\d+) \+ (\d+)\?/);
      if (m) {
        const a = parseInt(m[1],10), b = parseInt(m[2],10);
        const input = this.app.querySelector('.captcha-input');
        if (input) input.value = (a + b).toString();
        const btn = this.app.querySelector('.verify-btn');
        if (btn) btn.click();
      }
    } else if (stage.type === 'slider') {
      // move thumb visually to the target and directly advance since programmatic mouse events
      // won't set the original handler's internal dragging state reliably.
      const thumb = this.app.querySelector('.slider-thumb');
      const target = this.app.querySelector('.slider-target');
      const track = this.app.querySelector('.slider-track');
      if (thumb && target && track) {
        const targetLeft = parseFloat(target.style.left || '0');
        const max = Math.max(0, track.clientWidth - thumb.clientWidth);
        const x = Math.min(max, targetLeft);
        thumb.style.transform = `translateX(${x}px)`;
        // Give UI a moment to update then advance stage directly to simulate success
        await new Promise(r => setTimeout(r, 120));
        if (typeof this.nextStage === 'function') this.nextStage();
      }
    } else if (stage.type === 'drawing') {
      // simulate a successful drawing by directly advancing
      if (typeof this.nextStage === 'function') {
        this.nextStage();
      }
    }
  } catch (e) {
    console.warn('AutoSolve failed', e);
  }
};

/*
  Auto-solve the entire current level: repeatedly autoSolve for the active
  stage with a small delay until all stages for the current level are passed.
*/
Game.prototype.autoSolveLevel = async function() {
    if (this._autoSolving) return;
    this._autoSolving = true;
    const btn = this.autoBtn;
    if (btn) {
        btn.disabled = true;
        btn.style.opacity = '0.6';
    }

    try {
        // attempt to progress through stages but bail if no progress to avoid infinite loops
        let lastIndex = this.currentStageIndex;
        let stagnationCount = 0;

        while (this.currentStageIndex < this.stages.length) {
            lastIndex = this.currentStageIndex;
            await this.autoSolve();
            // small delay to let UI update and transitions occur
            await new Promise(r => setTimeout(r, 500));

            // if we advanced, reset stagnation counter
            if (this.currentStageIndex > lastIndex) {
                stagnationCount = 0;
            } else {
                stagnationCount++;
            }

            // if repeated attempts didn't advance the stage, stop to avoid lockup
            if (stagnationCount >= 3) break;

            // if robot screen shown (failure exceeded) it will replace UI; stop
            if (!this.stages || this.currentStageIndex >= this.stages.length) break;
        }
    } catch (e) {
        console.warn('autoSolveLevel error', e);
    } finally {
        if (btn) {
            btn.disabled = false;
            btn.style.opacity = '';
        }
        this._autoSolving = false;
    }
};

const game = new Game();
window.autoSolve = () => game.autoSolve && game.autoSolve();