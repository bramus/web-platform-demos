import { highlightAll } from 'microlighter';

const PRESETS = Object.freeze({
	default: { mass: 1, stiffness: 100, damping: 10, velocity: 0 },
	bouncy: { mass: 1, stiffness: 180, damping: 8, velocity: 0 },
	snappy: { mass: 1, stiffness: 300, damping: 22, velocity: 0 },
	gentle: { mass: 1, stiffness: 120, damping: 14, velocity: 0 },
	wobbly: { mass: 1, stiffness: 180, damping: 6, velocity: 0 },
	critical: { mass: 1, stiffness: 100, damping: 20, velocity: 0 },
	velocity: { mass: 1, stiffness: 100, damping: 10, velocity: 15 },
});

const LIMITS = Object.freeze({
	mass: { min: 0.5, max: 5 },
	stiffness: { min: 20, max: 500 },
	damping: { min: 4, max: 50 },
	velocity: { min: -20, max: 20 },
});

const playground = document.getElementById('playground');
const springPuck = document.getElementById('spring-puck');
const springTile = document.getElementById('spring-tile');
const playgroundTrack = document.getElementById('playground-track');
const playgroundTileStage = document.getElementById('playground-tile-stage');
const triggerPlaygroundBtn = document.getElementById('trigger-playground');
const loopPlaygroundInput = document.getElementById('loop-playground');

const compareTracks = document.getElementById('compare-tracks');
const compareMixinPuck = document.getElementById('compare-puck-mixin');
const compareMixinDurBadge = document.getElementById('compare-mixin-dur');
const triggerCompareBtn = document.getElementById('trigger-compare');
const loopCompareInput = document.getElementById('loop-compare');

const exampleSwitchThumb = document.getElementById('example-switch-thumb');
const exampleTransitionDur = document.getElementById('example-transition-dur');
const exampleToast = document.getElementById('example-toast');
const exampleAnimationDur = document.getElementById('example-animation-dur');
const replayExampleAnimBtn = document.getElementById('replay-example-anim');
const loopExampleAnimInput = document.getElementById('loop-example-anim');

const statDuration = document.getElementById('stat-duration');
const statRegime = document.getElementById('stat-regime');
const statPeak = document.getElementById('stat-peak');
const statPrivate = document.getElementById('stat-private');
const curvePath = document.getElementById('curve-path');
const curveArea = document.getElementById('curve-area');
const curveAxisZero = document.getElementById('curve-axis-zero');
const curveAxisOne = document.getElementById('curve-axis-one');
const curveLabelZero = document.getElementById('curve-label-zero');
const curveLabelOne = document.getElementById('curve-label-one');
const curveMeta = document.getElementById('curve-meta');
const liveCssOutput = document.getElementById('live-css-output');

const presetButtons = Array.from(document.querySelectorAll('.preset-btn'));
const inputs = {
	mass: document.getElementById('input-mass'),
	stiffness: document.getElementById('input-stiffness'),
	damping: document.getElementById('input-damping'),
	velocity: document.getElementById('input-velocity'),
};
const outputs = {
	mass: document.getElementById('output-mass'),
	stiffness: document.getElementById('output-stiffness'),
	damping: document.getElementById('output-damping'),
	velocity: document.getElementById('output-velocity'),
};

function clampNumber(value, { min, max }) {
	const num = Number(value);
	if (!Number.isFinite(num)) return min;
	return Math.min(max, Math.max(min, num));
}

/**
 * Parse a computed CSS linear(...) timing function into [{ x: 0..1, y: number }]
 * without running any spring math in JS — all stops come straight from the CSS engine.
 */
function parseComputedLinear(easingValue) {
	const match = easingValue.match(/^linear\(([\s\S]+)\)$/);
	if (!match) return [];

	const rawStops = match[1]
		.split(',')
		.map((part) => part.trim())
		.filter(Boolean);

	const total = rawStops.length;
	if (total < 2) return [];

	return rawStops
		.map((stop, index) => {
			const tokens = stop.split(/\s+/);
			const y = Number.parseFloat(tokens[0]);
			let x = index / (total - 1);
			if (tokens[1] && tokens[1].endsWith('%')) {
				const parsedX = Number.parseFloat(tokens[1]) / 100;
				if (Number.isFinite(parsedX)) x = parsedX;
			}
			return Number.isFinite(y) ? { x, y } : null;
		})
		.filter(Boolean);
}

function renderCurveFromCss(points) {
	const xMin = 12;
	const xMax = 428;
	const topPad = 14;
	const bottomPad = 18;
	const svgHeight = 160;

	if (points.length < 2) {
		curvePath.setAttribute('d', '');
		curveArea.setAttribute('d', '');
		curveMeta.textContent = 'Unavailable without @mixin';
		return null;
	}

	let minVal = 0;
	let maxVal = 1;
	let peakVal = -Infinity;
	for (const { y } of points) {
		if (y > peakVal) peakVal = y;
		if (y > maxVal) maxVal = y;
		if (y < minVal) minVal = y;
	}

	const domainMin = Math.min(-0.08, minVal - 0.06);
	const domainMax = Math.max(1.28, maxVal + 0.08);
	const domainSpan = domainMax - domainMin;
	const plotHeight = svgHeight - topPad - bottomPad;
	const toY = (val) => topPad + ((domainMax - val) / domainSpan) * plotHeight;

	const yZero = toY(0);
	const yOne = toY(1);
	curveAxisZero.setAttribute('y1', yZero.toFixed(1));
	curveAxisZero.setAttribute('y2', yZero.toFixed(1));
	curveLabelZero.setAttribute('y', (yZero + 12).toFixed(1));
	curveAxisOne.setAttribute('y1', yOne.toFixed(1));
	curveAxisOne.setAttribute('y2', yOne.toFixed(1));
	curveLabelOne.setAttribute('y', (yOne - 5).toFixed(1));

	const coords = points.map(({ x, y }) => {
		const svgX = xMin + x * (xMax - xMin);
		const svgY = toY(y);
		return `${svgX.toFixed(1)} ${svgY.toFixed(1)}`;
	});

	const lineD = `M ${coords[0]} L ${coords.slice(1).join(' L ')}`;
	const areaD = `${lineD} L ${xMax} ${yZero.toFixed(1)} L ${xMin} ${yZero.toFixed(1)} Z`;
	curvePath.setAttribute('d', lineD);
	curveArea.setAttribute('d', areaD);
	curveMeta.textContent = `${points.length} CSS stops`;

	return peakVal;
}

function formatSeconds(rawDuration) {
	const num = Number.parseFloat(rawDuration);
	if (!Number.isFinite(num)) return rawDuration || '—';
	return `${num.toFixed(3)}s`;
}

let highlightQueued = false;

function scheduleHighlight() {
	if (highlightQueued) return;
	highlightQueued = true;
	queueMicrotask(async () => {
		highlightQueued = false;
		try {
			await highlightAll();
		} catch {
			// Ignore highlight errors if CSS Custom Highlight API is unavailable
		}
	});
}

function syncFromCssEngine() {
	const mass = clampNumber(inputs.mass.value, LIMITS.mass);
	const stiffness = clampNumber(inputs.stiffness.value, LIMITS.stiffness);
	const damping = clampNumber(inputs.damping.value, LIMITS.damping);
	const velocity = clampNumber(inputs.velocity.value, LIMITS.velocity);

	// Pass raw inputs to CSS custom properties — @mixin --spring() does all calculations
	playground.style.setProperty('--mass', String(mass));
	playground.style.setProperty('--stiffness', String(stiffness));
	playground.style.setProperty('--damping', String(damping));
	playground.style.setProperty('--velocity', String(velocity));

	outputs.mass.textContent = String(mass);
	outputs.stiffness.textContent = String(stiffness);
	outputs.damping.textContent = String(damping);
	outputs.velocity.textContent = String(velocity);

	const computed = getComputedStyle(springPuck);
	const computedTile = getComputedStyle(springTile);
	const computedDuration = computed.getPropertyValue('--spring-duration').trim();
	const computedEasingProp = computed.getPropertyValue('--spring-easing').trim();
	const computedTransitionDur = computed.transitionDuration.trim();
	const computedTransitionTiming = computed.transitionTimingFunction.trim();
	const computedAnimationDur = computedTile.animationDuration.trim();
	const computedAnimationTiming = computedTile.animationTimingFunction.trim();
	const leakedW0 = computed.getPropertyValue('--w0').trim();
	const leakedZeta = computed.getPropertyValue('--zeta').trim();

	const hasMixinSupport = CSS.supports('at-rule(@mixin)') && Boolean(computedDuration);

	if (!hasMixinSupport) {
		statDuration.textContent = 'n/a';
		statRegime.textContent = 'Requires @mixin';
		statPeak.textContent = 'n/a';
		statPrivate.textContent = 'n/a';
		renderCurveFromCss([]);
		liveCssOutput.textContent =
			'/* Your browser does not support @mixin yet.\n   Open in Chrome Canary with Experimental Web Platform Features enabled. */';
		compareMixinDurBadge.textContent = 'requires @mixin';
		exampleTransitionDur.textContent = 'requires @mixin';
		exampleAnimationDur.textContent = 'requires @mixin';
		scheduleHighlight();
		return;
	}

	const points = parseComputedLinear(computedEasingProp || computedTransitionTiming);
	const transitionPoints = parseComputedLinear(computedTransitionTiming);
	const animationPoints = parseComputedLinear(computedAnimationTiming);
	const peak = renderCurveFromCss(points);

	const zeta = damping / (2 * Math.sqrt(stiffness * mass));
	statDuration.textContent = formatSeconds(computedDuration);
	statRegime.textContent = zeta < 1 ? `ζ=${zeta.toFixed(2)} (under)` : `ζ=${zeta.toFixed(2)} (critical)`;
	statPeak.textContent = peak !== null ? `${peak.toFixed(3)}` : '—';
	statPrivate.textContent =
		leakedW0 === '' && leakedZeta === '' ? '0 leaks' : 'Leaked';

	const formatLinear = (pts, fallback) =>
		pts.length >= 2
			? `linear(${pts.map(({ y }) => Number(y.toFixed(3))).join(', ')})`
			: fallback;

	liveCssOutput.textContent = [
		`/* 1. Core @apply --spring(${mass}, ${stiffness}, ${damping}, ${velocity}) */`,
		`--spring-duration: ${formatSeconds(computedDuration)};`,
		`--spring-easing: ${formatLinear(points, computedEasingProp)};`,
		``,
		`/* 2. @apply --spring-transition(${mass}, ${stiffness}, ${damping}, ${velocity}) */`,
		`transition-duration: ${formatSeconds(computedTransitionDur)};`,
		`transition-timing-function: ${formatLinear(transitionPoints, computedTransitionTiming)};`,
		``,
		`/* 3. @apply --spring-animation(${mass}, ${stiffness}, ${damping}, ${velocity}) */`,
		`animation-duration: ${formatSeconds(computedAnimationDur)};`,
		`animation-timing-function: ${formatLinear(animationPoints, computedAnimationTiming)};`,
		``,
		`/* @private encapsulation check via getComputedStyle() */`,
		`--w0: ${JSON.stringify(leakedW0)};`,
		`--zeta: ${JSON.stringify(leakedZeta)};`,
	].join('\n');

	const compareDur = getComputedStyle(compareMixinPuck)
		.getPropertyValue('--spring-duration')
		.trim();
	if (compareDur) {
		compareMixinDurBadge.textContent = `${formatSeconds(compareDur)} · 51 stops`;
	}

	const exTransDur = getComputedStyle(exampleSwitchThumb)
		.getPropertyValue('--spring-duration')
		.trim();
	if (exTransDur) {
		exampleTransitionDur.textContent = `${formatSeconds(exTransDur)}`;
	}

	const exAnimDur = getComputedStyle(exampleToast)
		.getPropertyValue('--spring-duration')
		.trim();
	if (exAnimDur) {
		exampleAnimationDur.textContent = `${formatSeconds(exAnimDur)}`;
	}

	scheduleHighlight();
}

function updateActivePreset(activeKey) {
	for (const btn of presetButtons) {
		btn.setAttribute('aria-pressed', String(btn.dataset.preset === activeKey));
	}
}

function triggerPlayground() {
	if (loopPlaygroundInput.checked) {
		loopPlaygroundInput.checked = false;
	}
	playground.classList.add('has-triggered');
	playground.classList.toggle('is-active');
}

function triggerCompare() {
	if (loopCompareInput.checked) {
		loopCompareInput.checked = false;
	}
	compareTracks.classList.toggle('is-active');
}

function replayExampleAnimation() {
	if (loopExampleAnimInput.checked) {
		loopExampleAnimInput.checked = false;
	}
	exampleToast.classList.remove('is-playing');
	// Force style flush so the @keyframes animation restarts from 0%
	void exampleToast.offsetWidth;
	exampleToast.classList.add('is-playing');
}

for (const key of Object.keys(inputs)) {
	inputs[key].addEventListener('input', () => {
		updateActivePreset(null);
		syncFromCssEngine();
	});
}

for (const btn of presetButtons) {
	btn.addEventListener('click', () => {
		const presetKey = btn.dataset.preset;
		const preset = PRESETS[presetKey];
		if (!preset) return;

		inputs.mass.value = String(preset.mass);
		inputs.stiffness.value = String(preset.stiffness);
		inputs.damping.value = String(preset.damping);
		inputs.velocity.value = String(preset.velocity);

		updateActivePreset(presetKey);
		syncFromCssEngine();

		// Trigger immediately so the user feels the selected preset right away
		if (!loopPlaygroundInput.checked) {
			playground.classList.add('has-triggered');
			playground.classList.toggle('is-active');
		}
	});
}

triggerPlaygroundBtn.addEventListener('click', triggerPlayground);
playgroundTrack.addEventListener('click', triggerPlayground);
playgroundTileStage.addEventListener('click', triggerPlayground);
triggerCompareBtn.addEventListener('click', triggerCompare);
compareTracks.addEventListener('click', triggerCompare);
replayExampleAnimBtn.addEventListener('click', replayExampleAnimation);

/* ==========================================================================
   RECORDING MODAL DIALOG (Invoker Commands + light-dismiss + exit fallbacks)
   ========================================================================== */

if (!('commandForElement' in HTMLButtonElement.prototype)) {
	import('https://esm.run/invokers-polyfill');
}

const recordingDialog = document.getElementById('recording-dialog');
const recordingVideo = document.getElementById('recording-video');

if (recordingDialog && recordingVideo) {
	let supportsDisplayTransition;

	function canTransitionDisplay() {
		if (supportsDisplayTransition !== undefined) return supportsDisplayTransition;
		if (!window.CSS?.supports?.('transition-behavior', 'allow-discrete') || !document.body) {
			return false;
		}
		const probe = document.createElement('div');
		probe.style.cssText = 'transition: display 1s allow-discrete !important; display: block;';
		document.body.appendChild(probe);
		getComputedStyle(probe).display;
		probe.style.display = 'none';
		supportsDisplayTransition = getComputedStyle(probe).display === 'block';
		probe.remove();
		return supportsDisplayTransition;
	}

	function supportsTopLayerExit() {
		return window.CSS?.supports?.('overlay', 'auto') && canTransitionDisplay();
	}

	async function closeRecordingDialog() {
		if (!recordingDialog.open) return;
		if (!supportsTopLayerExit()) {
			recordingDialog.setAttribute('data-closing', '');
			const animations = recordingDialog.getAnimations({ subtree: true });
			if (animations.length > 0) {
				await Promise.race([
					Promise.allSettled(animations.map((a) => a.finished)),
					new Promise((resolve) => setTimeout(resolve, 600)),
				]);
			}
			if (!recordingDialog.hasAttribute('data-closing')) return;
			recordingDialog.removeAttribute('data-closing');
		}
		recordingDialog.close();
	}

	recordingDialog.addEventListener('command', (event) => {
		if (event.command === 'show-modal') {
			queueMicrotask(() => {
				if (recordingVideo.readyState > 0) {
					recordingVideo.currentTime = 0;
				}
				recordingVideo.play().catch(() => {});
			});
		} else if (event.command === 'close' && !supportsTopLayerExit()) {
			event.preventDefault();
			closeRecordingDialog();
		}
	});

	recordingDialog.addEventListener('cancel', (event) => {
		if (!supportsTopLayerExit()) {
			event.preventDefault();
			closeRecordingDialog();
		}
	});

	recordingDialog.addEventListener('close', () => {
		recordingDialog.returnValue = '';
		recordingVideo.pause();
		if (recordingVideo.readyState > 0) {
			recordingVideo.currentTime = 0;
		}
	});

	if (!('closedBy' in HTMLDialogElement.prototype)) {
		const isOutside = (event) => {
			const rect = recordingDialog.getBoundingClientRect();
			return (
				event.clientX < rect.left ||
				event.clientX > rect.right ||
				event.clientY < rect.top ||
				event.clientY > rect.bottom
			);
		};
		let pressedOutside = false;
		recordingDialog.addEventListener('pointerdown', (event) => {
			pressedOutside = isOutside(event);
		});
		recordingDialog.addEventListener('pointerup', (event) => {
			if (pressedOutside && isOutside(event)) {
				closeRecordingDialog();
			}
		});
	}
}

syncFromCssEngine();
