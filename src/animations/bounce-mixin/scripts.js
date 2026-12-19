import { highlightAll } from 'microlighter';

const PX_PER_CM = 96 / 2.54; // CSS physical unit ratio: 1cm = 37.795275px

const PRESETS = Object.freeze({
	penner: { distance: 240, gravity: 9.81, bounciness: 0.5 },
	rubber: { distance: 240, gravity: 9.81, bounciness: 0.78 },
	bowling: { distance: 240, gravity: 9.81, bounciness: 0.25 },
	clay: { distance: 240, gravity: 9.81, bounciness: 0 },
	moon: { distance: 240, gravity: 1.62, bounciness: 0.65 },
	jupiter: { distance: 240, gravity: 24.79, bounciness: 0.6 },
});

const LIMITS = Object.freeze({
	distance: { min: 40, max: 240 },
	gravity: { min: 1, max: 28 },
	bounciness: { min: 0, max: 0.88 },
});

const playground = document.getElementById('playground');
const bounceBall = document.getElementById('bounce-ball');
const bounceBlock = document.getElementById('bounce-block');
const playgroundDropWell = document.getElementById('playground-drop-well');
const playgroundAnimWell = document.getElementById('playground-anim-well');
const dropStartLabels = Array.from(document.querySelectorAll('.js-drop-start-label'));
const triggerPlaygroundBtn = document.getElementById('trigger-playground');
const loopPlaygroundInput = document.getElementById('loop-playground');

const compareTracks = document.getElementById('compare-tracks');
const compareTravelLabel = document.getElementById('compare-travel-label');
const compareMixinPuck = document.getElementById('compare-puck-mixin');
const compareMixinDurBadge = document.getElementById('compare-mixin-dur');
const compareRefPuck = document.getElementById('compare-puck-ref');
const compareRefDurBadge = document.getElementById('compare-ref-dur');
const triggerCompareBtn = document.getElementById('trigger-compare');
const loopCompareInput = document.getElementById('loop-compare');

const exampleSwitchThumb = document.getElementById('example-switch-thumb');
const exampleTransitionDur = document.getElementById('example-transition-dur');
const exampleToast = document.getElementById('example-toast');
const exampleAnimationDur = document.getElementById('example-animation-dur');
const replayExampleAnimBtn = document.getElementById('replay-example-anim');
const loopExampleAnimInput = document.getElementById('loop-example-anim');

const statDuration = document.getElementById('stat-duration');
const statBounces = document.getElementById('stat-bounces');
const statRebound = document.getElementById('stat-rebound');
const statPrivate = document.getElementById('stat-private');
const curvePath = document.getElementById('curve-path');
const curveArea = document.getElementById('curve-area');
const curveMeta = document.getElementById('curve-meta');
const liveCssOutput = document.getElementById('live-css-output');

const presetButtons = Array.from(document.querySelectorAll('.preset-btn'));
const inputs = {
	distance: document.getElementById('input-distance'),
	gravity: document.getElementById('input-gravity'),
	bounciness: document.getElementById('input-bounciness'),
};
const outputs = {
	distance: document.getElementById('output-distance'),
	gravity: document.getElementById('output-gravity'),
	bounciness: document.getElementById('output-bounciness'),
};

function clampNumber(value, { min, max }) {
	const num = Number(value);
	if (!Number.isFinite(num)) return min;
	return Math.min(max, Math.max(min, num));
}

function parseComputedLinear(easingValue) {
	const cleaned = easingValue.replace(/\/\*[\s\S]*?\*\//g, '').trim();
	const match = cleaned.match(/^linear\(([\s\S]+)\)$/);
	if (!match) return [];

	const rawStops = match[1]
		.split(',')
		.map((part) => part.trim())
		.filter(Boolean);

	const total = rawStops.length;
	if (total < 2) return [];

	const parsed = rawStops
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

	const deduped = [];
	for (const pt of parsed) {
		const prev = deduped.at(-1);
		if (prev && Math.abs(prev.x - pt.x) < 1e-5 && Math.abs(prev.y - pt.y) < 1e-5) {
			continue;
		}
		deduped.push(pt);
	}
	return deduped;
}

function countBounces(points) {
	let impacts = 0;
	for (let i = 1; i < points.length; i++) {
		if (points[i].y >= 0.9999 && points[i - 1].y < 0.9999) {
			impacts++;
		}
	}
	return Math.max(0, impacts - 1);
}

function formatBounceCount(n) {
	return `${n} ${n === 1 ? 'bounce' : 'bounces'}`;
}

function renderCurveFromCss(points) {
	const xMin = 14;
	const xMax = 546;
	const yTop = 22;
	const yFloor = 132;
	const ySpan = yFloor - yTop;

	if (points.length < 2) {
		curvePath.setAttribute('d', '');
		curveArea.setAttribute('d', '');
		curveMeta.textContent = 'Unavailable without @mixin';
		return null;
	}

	const coords = points.map(({ x, y }) => {
		const svgX = xMin + x * (xMax - xMin);
		const svgY = yTop + y * ySpan;
		return `${svgX.toFixed(1)} ${svgY.toFixed(1)}`;
	});

	const lineD = `M ${coords[0]} L ${coords.slice(1).join(' L ')}`;
	const areaD = `${lineD} L ${xMax} ${yFloor} L ${xMin} ${yFloor} Z`;
	curvePath.setAttribute('d', lineD);
	curveArea.setAttribute('d', areaD);
	curveMeta.textContent = `${points.length} active CSS stops`;

	const firstImpactIdx = points.findIndex((p, i) => i > 0 && p.y >= 0.9999);
	if (firstImpactIdx === -1 || firstImpactIdx >= points.length - 1) return 0;
	let minYAfterImpact = 1;
	for (let i = firstImpactIdx + 1; i < points.length; i++) {
		if (points[i].y < minYAfterImpact) minYAfterImpact = points[i].y;
		if (points[i].y >= 0.9999 && minYAfterImpact < 1) break;
	}
	return Math.max(0, (1 - minYAfterImpact) * 100);
}

function formatSeconds(rawDuration) {
	const num = Number.parseFloat(rawDuration);
	if (!Number.isFinite(num)) return rawDuration || '—';
	return `${num.toFixed(3)}s`;
}

function formatLinear(points, fallback) {
	if (points.length < 2) return fallback;
	const stops = points.map(({ x, y }, index) => {
		const val = Number(y.toFixed(4));
		if (index === 0) return `${val} 0%`;
		if (index === points.length - 1) return `${val} 100%`;
		return `${val} ${Number((x * 100).toFixed(1))}%`;
	});
	return `linear(${stops.join(', ')})`;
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

function updateCompareBadge(el, badgeEl) {
	const cs = getComputedStyle(el);
	const candidates = [
		cs.getPropertyValue('--bounce-duration').trim(),
		cs.transitionDuration.trim(),
	];
	const dur = candidates.find((raw) => {
		const num = Number.parseFloat(raw);
		return Number.isFinite(num) && num > 0;
	});
	const stops = parseComputedLinear(
		cs.getPropertyValue('--bounce-easing').trim() || cs.transitionTimingFunction.trim()
	);
	if (dur) {
		const totalSec = Number.parseFloat(dur);
		const bounces = countBounces(stops);
		const firstHit = stops.find((p, i) => i > 0 && p.y >= 0.9999);
		const hitText = firstHit ? `1st hit ${(firstHit.x * totalSec).toFixed(2)}s` : '';
		const parts = [formatSeconds(dur), formatBounceCount(bounces), hitText].filter(Boolean);
		badgeEl.textContent = parts.join(' · ');
	}
}

function syncCompareSection() {
	const firstTrack = compareTracks.querySelector('.bounce-track');
	if (firstTrack) {
		const trackCs = getComputedStyle(firstTrack);
		const pad = Number.parseFloat(trackCs.paddingLeft) + Number.parseFloat(trackCs.paddingRight);
		const travelPx = Math.max(0, firstTrack.clientWidth - pad - compareMixinPuck.offsetWidth);
		const travelCm = travelPx / PX_PER_CM;
		compareTravelLabel.textContent = `${Math.round(travelPx)}px (${travelCm.toFixed(1)}cm)`;
	}

	if (!CSS.supports('at-rule(@mixin)')) {
		compareMixinDurBadge.textContent = 'requires @mixin';
	} else {
		updateCompareBadge(compareMixinPuck, compareMixinDurBadge);
	}
	updateCompareBadge(compareRefPuck, compareRefDurBadge);
}

function syncFromCssEngine() {
	const distance = Math.round(clampNumber(inputs.distance.value, LIMITS.distance));
	const gravity = clampNumber(inputs.gravity.value, LIMITS.gravity);
	const bounciness = clampNumber(inputs.bounciness.value, LIMITS.bounciness);

	// Pass raw inputs to CSS custom properties — @mixin --bounce() computes everything
	playground.style.setProperty('--distance', `${distance}px`);
	playground.style.setProperty('--gravity', String(gravity));
	playground.style.setProperty('--bounciness', String(bounciness));

	const distanceCm = (distance / PX_PER_CM).toFixed(1);
	outputs.distance.textContent = `${distance}px (${distanceCm}cm)`;
	outputs.gravity.textContent = `${gravity.toFixed(2)} m/s²`;
	outputs.bounciness.textContent = bounciness.toFixed(2);

	for (const label of dropStartLabels) {
		label.textContent = `${distance}px`;
	}

	const computed = getComputedStyle(bounceBall);
	const computedBlock = getComputedStyle(bounceBlock);
	const computedDuration = computed.getPropertyValue('--bounce-duration').trim();
	const computedEasingProp = computed.getPropertyValue('--bounce-easing').trim();
	const computedTransitionDur = computed.transitionDuration.trim();
	const computedTransitionTiming = computed.transitionTimingFunction.trim();
	const computedAnimationDur = computedBlock.animationDuration.trim();
	const computedAnimationTiming = computedBlock.animationTimingFunction.trim();
	const leakedT0 = computed.getPropertyValue('--t0').trim();
	const leakedN = computed.getPropertyValue('--n').trim();

	const hasMixinSupport = CSS.supports('at-rule(@mixin)') && Boolean(computedDuration);

	if (!hasMixinSupport) {
		statDuration.textContent = 'n/a';
		statBounces.textContent = 'Requires @mixin';
		statRebound.textContent = 'n/a';
		statPrivate.textContent = 'n/a';
		renderCurveFromCss([]);
		liveCssOutput.textContent =
			'/* Your browser does not support @mixin yet.\n   Open in Chrome Canary with Experimental Web Platform Features enabled. */';
		exampleTransitionDur.textContent = 'requires @mixin';
		exampleAnimationDur.textContent = 'requires @mixin';
		syncCompareSection();
		scheduleHighlight();
		return;
	}

	const points = parseComputedLinear(computedEasingProp || computedTransitionTiming);
	const transitionPoints = parseComputedLinear(computedTransitionTiming);
	const animationPoints = parseComputedLinear(computedAnimationTiming);
	const firstReboundPct = renderCurveFromCss(points);
	const derivedBounces = countBounces(points);

	statDuration.textContent = formatSeconds(computedDuration);
	statBounces.textContent = formatBounceCount(derivedBounces);
	statRebound.textContent = firstReboundPct !== null ? `${firstReboundPct.toFixed(1)}%` : '—';
	statPrivate.textContent = leakedT0 === '' && leakedN === '' ? '0 leaks' : 'Leaked';

	const argList = `${distance}px, ${gravity}, ${bounciness}`;

	liveCssOutput.textContent = [
		`/* 1. Core @apply --bounce(${argList}) */`,
		`--bounce-duration: ${formatSeconds(computedDuration)};`,
		`--bounce-easing: ${formatLinear(points, computedEasingProp)};`,
		``,
		`/* 2. @apply --bounce-transition(${argList}) */`,
		`transition-duration: ${formatSeconds(computedTransitionDur)};`,
		`transition-timing-function: ${formatLinear(transitionPoints, computedTransitionTiming)};`,
		``,
		`/* 3. @apply --bounce-animation(${argList}) */`,
		`animation-duration: ${formatSeconds(computedAnimationDur)};`,
		`animation-timing-function: ${formatLinear(animationPoints, computedAnimationTiming)};`,
		``,
		`/* @private encapsulation check via getComputedStyle() */`,
		`--t0: ${JSON.stringify(leakedT0)};`,
		`--n: ${JSON.stringify(leakedN)};`,
	].join('\n');

	syncCompareSection();

	const exTransCs = getComputedStyle(exampleSwitchThumb);
	const exTransDur = exTransCs.getPropertyValue('--bounce-duration').trim();
	if (exTransDur) {
		const exTransBounces = countBounces(parseComputedLinear(exTransCs.getPropertyValue('--bounce-easing').trim()));
		exampleTransitionDur.textContent = `${formatSeconds(exTransDur)} · ${formatBounceCount(exTransBounces)}`;
	}

	const exAnimCs = getComputedStyle(exampleToast);
	const exAnimDur = exAnimCs.getPropertyValue('--bounce-duration').trim();
	if (exAnimDur) {
		const exAnimBounces = countBounces(parseComputedLinear(exAnimCs.getPropertyValue('--bounce-easing').trim()));
		exampleAnimationDur.textContent = `${formatSeconds(exAnimDur)} · ${formatBounceCount(exAnimBounces)}`;
	}

	scheduleHighlight();
}

function updateActivePreset(activeKey) {
	for (const btn of presetButtons) {
		btn.setAttribute('aria-pressed', String(btn.dataset.preset === activeKey));
	}
}

function resetToStart(el) {
	el.classList.add('is-resetting');
	el.classList.remove('is-dropped');
	void el.offsetWidth;
	el.classList.remove('is-resetting');
}

function dropContainer(el, loopCheckbox) {
	if (loopCheckbox.checked) {
		loopCheckbox.checked = false;
	}
	el.classList.add('is-resetting');
	el.classList.remove('is-dropped');
	void el.offsetWidth;
	el.classList.remove('is-resetting');
	void el.offsetWidth;
	el.classList.add('is-dropped');
}

function triggerPlayground() {
	dropContainer(playground, loopPlaygroundInput);
}

function triggerCompare() {
	dropContainer(compareTracks, loopCompareInput);
}

function replayExampleAnimation() {
	if (loopExampleAnimInput.checked) {
		loopExampleAnimInput.checked = false;
	}
	exampleToast.classList.remove('is-playing');
	void exampleToast.offsetWidth;
	exampleToast.classList.add('is-playing');
}

for (const key of Object.keys(inputs)) {
	inputs[key].addEventListener('input', () => {
		updateActivePreset(null);
		if (key === 'distance' && !loopPlaygroundInput.checked) {
			resetToStart(playground);
		}
		syncFromCssEngine();
	});
}

inputs.distance.addEventListener('change', () => {
	if (!loopPlaygroundInput.checked) {
		triggerPlayground();
	}
});

for (const btn of presetButtons) {
	btn.addEventListener('click', () => {
		const presetKey = btn.dataset.preset;
		const preset = PRESETS[presetKey];
		if (!preset) return;

		inputs.distance.value = String(preset.distance);
		inputs.gravity.value = String(preset.gravity);
		inputs.bounciness.value = String(preset.bounciness);

		updateActivePreset(presetKey);
		syncFromCssEngine();

		if (!loopPlaygroundInput.checked) {
			triggerPlayground();
		}
	});
}

triggerPlaygroundBtn.addEventListener('click', triggerPlayground);
playgroundDropWell.addEventListener('click', triggerPlayground);
playgroundAnimWell.addEventListener('click', triggerPlayground);
triggerCompareBtn.addEventListener('click', triggerCompare);
compareTracks.addEventListener('click', triggerCompare);
replayExampleAnimBtn.addEventListener('click', replayExampleAnimation);

if (typeof ResizeObserver !== 'undefined') {
	const ro = new ResizeObserver(() => {
		syncCompareSection();
	});
	ro.observe(compareTracks);
}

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
