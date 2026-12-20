/************************************************
 * RETARGETABLE VIEW TRANSITIONS CORE (ACCUMULATE)
 *
 * Self-contained module supporting accumulating
 * retargetable View Transitions with two upfront paths:
 *   1. `startWithPseudoElement` — uses CSSPseudoElement.getBoxQuads()
 *   2. `startWithFakeElements`  — fallback using injected mirror elements
 ************************************************/

// Tracked element state across retargeted transition chains
const trackedElements = new WeakMap();
const trackedElementSet = new Set();

// Elements currently mid-exit from a skipped transition so they finish exiting smoothly
const activeExitingElements = new Set();

// Manually tracked active View Transition & monotonic token to distinguish retarget skips from external skips
let activeViewTransition = null;
let activeTransitionToken = 0;

// Geometric properties driven on ::view-transition-group() via additive/multiplicative stacking
const geometricProps = ['scale', 'translate', 'rotate', 'transform'];

/************************************************
 * PUBLIC API & UPFRONT DISPATCH
 ************************************************/

/**
 * Feature-detects Element.prototype.pseudo + CSSPseudoElement.prototype.getBoxQuads.
 */
export const supportsPseudoBoxQuads = () =>
	typeof Element !== 'undefined' &&
	typeof Element.prototype.pseudo === 'function' &&
	typeof CSSPseudoElement === 'function' &&
	'getBoxQuads' in CSSPseudoElement.prototype;

/**
 * Returns the active retargeting strategy name.
 */
export const getRetargetableVTMode = () =>
	supportsPseudoBoxQuads() ? 'pseudo-element' : 'fake-element';

/**
 * Starts a retargetable View Transition using accumulating animations.
 * Dispatches upfront to the CSSPseudoElement.getBoxQuads() implementation
 * when supported, or to the injected fake-element fallback otherwise.
 */
export const startRetargetableViewTransition = (options) => {
	if (supportsPseudoBoxQuads()) {
		return startWithPseudoElement(options);
	}
	return startWithFakeElements(options);
};

/************************************************
 * STRATEGY 1: CSSPseudoElement.getBoxQuads()
 ************************************************/

const startWithPseudoElement = async (options) => {
	const { easing } = options.animation;
	const transitionToken = ++activeTransitionToken;
	const wasActive = Boolean(activeViewTransition);

	// Starting a fresh chain: guarantee no leftover tracked state or WAAPI animations remain
	if (!wasActive) {
		cleanupAllTracked();
	}

	// 1. Initialize or reset tracked element records (no $fakeVTGroup needed!)
	for (const { element, propsToMonitor, entryExitAnimations } of options.elements) {
		if (!trackedElements.has(element)) {
			const $fakeVTContents = createHiddenDiv();
			document.body.appendChild($fakeVTContents);

			trackedElements.set(element, createTrackedRecord({
				propsToMonitor,
				entryExitAnimations,
				$fakeVTGroup: null,
				$fakeVTImagePair: null,
				$fakeVTContents,
			}));
			trackedElementSet.add(element);
		} else {
			resetTrackedRecord(trackedElements.get(element), element, entryExitAnimations);
		}
	}

	// 2. Capture before-state (discrete rects for relative deltas, live pseudo bounds via getBoxQuads(), non-geometric props via $fakeVTContents)
	for (const { element } of options.elements) {
		const tracked = trackedElements.get(element);

		if (!element.isConnected) {
			tracked.isEntryAnimation = true;
			continue;
		}

		// Save view-transition-name while element is connected (getComputedStyle becomes empty once detached on exit)
		const currentVtName = getComputedStyle(element).viewTransitionName;
		if (currentVtName && currentVtName !== 'none') {
			tracked.lastKnownViewTransitionName = currentVtName;
		}

		if (wasActive && tracked.hasAnimated) {
			// Relative accumulating deltas are computed from the last animated discrete rect
			tracked.boxRect.before = tracked.lastAnimatedRect ?? element.getBoundingClientRect();
			const vtName = tracked.lastKnownViewTransitionName;
			tracked.visualBoxRect.before = getPseudoBounds(vtName) ?? tracked.boxRect.before;
			commitAndCopyNonGeometricProps(element, tracked);
		} else if (wasActive && tracked.pendingBeforeRect) {
			// Previous transition was interrupted before t.ready: preserve the last visually painted state
			tracked.boxRect.before = tracked.pendingBeforeRect;
			tracked.visualBoxRect.before = tracked.pendingBeforeRect;
			restorePendingBeforeProps(element, tracked);
		} else {
			tracked.boxRect.before = element.getBoundingClientRect();
			tracked.visualBoxRect.before = tracked.boxRect.before;
			tracked.pendingBeforeRect = tracked.boxRect.before;
			readNonGeometricPropsFromElement(element, tracked, 'before');
			tracked.pendingBeforeProps = { ...tracked.propValues.before };
		}

		tracked.isEntryAnimation = false;
	}

	// 3. Re-attach any still-exiting elements as temporary ghosts so the next old snapshot captures them
	const continuingExits = wasActive
		? prepareExitingGhosts(options.elements, 'pseudo')
		: [];

	// 4. Skip any active View Transition and start the new one
	if (activeViewTransition) {
		activeViewTransition.skipTransition();
	}

	const t = document.startViewTransition({
		update: async () => {
			await options.update();
			removeExitingGhosts(continuingExits);
		},
		types: options.types,
	});

	t.ready.catch(() => {});
	activeViewTransition = t;
	attachFinishedCleanup(t, transitionToken);

	try {
		await t.updateCallbackDone;
	} catch {
		return t;
	}

	// If another retargetable transition already superseded this one, bail out cleanly
	if (activeTransitionToken !== transitionToken) {
		return t;
	}

	const $injectedCss = getInjectedCssElement();
	$injectedCss.textContent = '';

	// 5. Capture after-state
	captureAfterState(options.elements, options.animation);

	// 6. Wait for snapshots
	try {
		await t.ready;
	} catch {
		return t;
	}

	if (activeTransitionToken !== transitionToken) {
		return t;
	}

	const debugEntries = [];

	// 7. Re-apply CSS for any continuing exits (their WAAPI animations remain alive on ::view-transition-group)
	for (const exitEntry of continuingExits) {
		const { tracked, remaining } = exitEntry;
		const exitEasing = tracked.exitEasing || easing;
		$injectedCss.textContent += buildContinuingExitCss(tracked, remaining, exitEasing);
		animateContinuingExitContents(tracked, remaining, exitEasing);
	}

	// 8. Layer new relative animations: translate on ::view-transition-group(), scale on ::view-transition-image-pair()
	for (const { element } of options.elements) {
		const tracked = trackedElements.get(element);
		syncEntryExitRects(tracked);

		const vtName = resolveVtName(tracked);
		const groupSelector = `::view-transition-group(${vtName})`;
		const pairSelector = `::view-transition-image-pair(${vtName})`;
		const { groupKeyframes, pairKeyframes } = buildRelativeKeyframes(tracked);
		const { duration: elemDuration, easing: elemEasing } = resolveElementTiming(tracked, options.animation);
		const groupFill = tracked.isExitAnimation ? 'both' : 'backwards';

		$injectedCss.textContent += buildGroupInjectedCss(tracked, vtName, elemDuration, elemEasing);

		if (groupKeyframes) {
			document.documentElement.animate(groupKeyframes, {
				duration: elemDuration,
				easing: elemEasing,
				fill: groupFill,
				composite: 'add',
				pseudoElement: groupSelector,
			});
		}

		if (pairKeyframes) {
			document.documentElement.animate(pairKeyframes, {
				duration: elemDuration,
				easing: elemEasing,
				fill: groupFill,
				composite: 'add',
				pseudoElement: pairSelector,
			});
		}

		animateFakeContents(tracked, elemDuration, elemEasing);
		tracked.hasAnimated = true;
		tracked.lastAnimatedRect = tracked.boxRect.after;
		tracked.pendingBeforeRect = null;
		tracked.pendingBeforeProps = null;

		debugEntries.push({
			mode: 'pseudo-element',
			element,
			vtName,
			activeGroupAnimations: countPseudoWaapiAnimations(groupSelector),
			visualBoxRect: tracked.visualBoxRect,
			boxRect: tracked.boxRect,
			propValues: tracked.propValues,
		});
	}

	options.onDebug?.(debugEntries);

	return t;
};

/************************************************
 * STRATEGY 2: FAKE-ELEMENT FALLBACK
 ************************************************/

const startWithFakeElements = async (options) => {
	const { easing } = options.animation;
	const transitionToken = ++activeTransitionToken;
	const wasActive = Boolean(activeViewTransition);

	// Starting a fresh chain: guarantee no leftover $fakeVTGroup nodes or stale WAAPI animations remain
	if (!wasActive) {
		cleanupAllTracked();
	}

	// 1. Initialize or reset tracked element records (with $fakeVTGroup -> $fakeVTImagePair -> $fakeVTContents mirrors)
	for (const { element, propsToMonitor, entryExitAnimations } of options.elements) {
		if (!trackedElements.has(element)) {
			const $fakeVTGroup = createHiddenDiv();
			$fakeVTGroup.style.outline = '1px solid hotpink';
			$fakeVTGroup.classList.add('fake-vt-group');
			document.body.appendChild($fakeVTGroup);

			const $fakeVTImagePair = createHiddenDiv();
			$fakeVTImagePair.style.position = 'static';
			$fakeVTImagePair.style.visibility = 'inherit';
			$fakeVTImagePair.style.width = '100%';
			$fakeVTImagePair.style.height = '100%';
			$fakeVTImagePair.style.transformOrigin = 'center';
			$fakeVTGroup.appendChild($fakeVTImagePair);

			const $fakeVTContents = createHiddenDiv();
			$fakeVTContents.style.position = 'static';
			$fakeVTContents.style.visibility = 'inherit';
			$fakeVTContents.style.width = '100%';
			$fakeVTContents.style.height = '100%';
			$fakeVTContents.style.outline = '1px solid lime';
			$fakeVTContents.style.outlineOffset = '-1px';
			$fakeVTImagePair.appendChild($fakeVTContents);

			trackedElements.set(element, createTrackedRecord({
				propsToMonitor,
				entryExitAnimations,
				$fakeVTGroup,
				$fakeVTImagePair,
				$fakeVTContents,
			}));
			trackedElementSet.add(element);
		} else {
			resetTrackedRecord(trackedElements.get(element), element, entryExitAnimations);
		}
	}

	// 2. Capture before-state (discrete rects for relative deltas, live visual bounds from $fakeVTImagePair, non-geometric props from $fakeVTContents)
	for (const { element } of options.elements) {
		const tracked = trackedElements.get(element);

		if (!element.isConnected) {
			tracked.isEntryAnimation = true;
			continue;
		}

		// Save view-transition-name while element is connected (getComputedStyle becomes empty once detached on exit)
		const currentVtName = getComputedStyle(element).viewTransitionName;
		if (currentVtName && currentVtName !== 'none') {
			tracked.lastKnownViewTransitionName = currentVtName;
		}

		if (wasActive && tracked.hasAnimated) {
			// Relative accumulating deltas are computed from the last animated discrete rect
			tracked.boxRect.before = tracked.lastAnimatedRect ?? element.getBoundingClientRect();
			tracked.visualBoxRect.before = tracked.$fakeVTImagePair.getBoundingClientRect();
			commitAndCopyNonGeometricProps(element, tracked);
		} else if (wasActive && tracked.pendingBeforeRect) {
			// Previous transition was interrupted before t.ready: preserve the last visually painted state
			tracked.boxRect.before = tracked.pendingBeforeRect;
			tracked.visualBoxRect.before = tracked.pendingBeforeRect;
			restorePendingBeforeProps(element, tracked);
		} else {
			tracked.boxRect.before = element.getBoundingClientRect();
			tracked.visualBoxRect.before = tracked.boxRect.before;
			tracked.pendingBeforeRect = tracked.boxRect.before;
			readNonGeometricPropsFromElement(element, tracked, 'before');
			tracked.pendingBeforeProps = { ...tracked.propValues.before };
		}

		tracked.isEntryAnimation = false;
	}

	// 3. Re-attach any still-exiting elements as temporary ghosts so the next old snapshot captures them
	const continuingExits = wasActive
		? prepareExitingGhosts(options.elements, 'fake')
		: [];

	// 4. Skip any active View Transition and start the new one
	if (activeViewTransition) {
		activeViewTransition.skipTransition();
	}

	const t = document.startViewTransition({
		update: async () => {
			await options.update();
			removeExitingGhosts(continuingExits);
		},
		types: options.types,
	});

	t.ready.catch(() => {});
	activeViewTransition = t;
	attachFinishedCleanup(t, transitionToken);

	try {
		await t.updateCallbackDone;
	} catch {
		return t;
	}

	// If another retargetable transition already superseded this one, bail out cleanly
	if (activeTransitionToken !== transitionToken) {
		return t;
	}

	const $injectedCss = getInjectedCssElement();
	$injectedCss.textContent = '';

	// 5. Capture after-state
	captureAfterState(options.elements, options.animation);

	// 6. Wait for snapshots
	try {
		await t.ready;
	} catch {
		return t;
	}

	if (activeTransitionToken !== transitionToken) {
		return t;
	}

	const debugEntries = [];

	// 7. Re-apply CSS and clone active exit animations for continuing exits
	for (const exitEntry of continuingExits) {
		const { tracked, remaining } = exitEntry;
		const vtName = tracked.lastKnownViewTransitionName;
		const groupSelector = `::view-transition-group(${vtName})`;
		const pairSelector = `::view-transition-image-pair(${vtName})`;
		const exitEasing = tracked.exitEasing || easing;

		$injectedCss.textContent += buildContinuingExitCss(tracked, remaining, exitEasing);

		// Cancel stale pseudo animations and clone current animations from mirrors
		cancelPseudoWaapiAnimations(groupSelector);
		cancelPseudoWaapiAnimations(pairSelector);
		applyAnimations(tracked.$fakeVTGroup.getAnimations(), document.documentElement, groupSelector);
		applyAnimations(tracked.$fakeVTImagePair.getAnimations(), document.documentElement, pairSelector);

		animateContinuingExitContents(tracked, remaining, exitEasing);
	}

	// 8. Drive $fakeVTGroup (translate) + $fakeVTImagePair (scale) mirrors and clone onto pseudo-elements
	for (const { element } of options.elements) {
		const tracked = trackedElements.get(element);
		syncEntryExitRects(tracked);

		const vtName = resolveVtName(tracked);
		const groupSelector = `::view-transition-group(${vtName})`;
		const pairSelector = `::view-transition-image-pair(${vtName})`;
		const { groupKeyframes, pairKeyframes } = buildRelativeKeyframes(tracked);
		const { duration: elemDuration, easing: elemEasing } = resolveElementTiming(tracked, options.animation);
		const groupFill = tracked.isExitAnimation ? 'both' : 'backwards';

		$injectedCss.textContent += buildGroupInjectedCss(tracked, vtName, elemDuration, elemEasing);

		// Keep mirror elements in sync for live bounding-rect reads, Debug view, and cross-browser animation cloning
		positionFakeGroup(tracked);

		if (groupKeyframes) {
			tracked.$fakeVTGroup.animate(groupKeyframes, {
				duration: elemDuration,
				easing: elemEasing,
				fill: groupFill,
				composite: 'add',
			});
		}

		if (pairKeyframes) {
			tracked.$fakeVTImagePair.animate(pairKeyframes, {
				duration: elemDuration,
				easing: elemEasing,
				fill: groupFill,
				composite: 'add',
			});
		}

		// Cancel stale pseudo animations and clone from mirrors with negative delay offsets so compositor
		// timelines stay in sync across skipped transitions in Chromium (crbug.com/480074843) and Safari
		cancelPseudoWaapiAnimations(groupSelector);
		cancelPseudoWaapiAnimations(pairSelector);
		applyAnimations(tracked.$fakeVTGroup.getAnimations(), document.documentElement, groupSelector);
		applyAnimations(tracked.$fakeVTImagePair.getAnimations(), document.documentElement, pairSelector);

		animateFakeContents(tracked, elemDuration, elemEasing);
		tracked.hasAnimated = true;
		tracked.lastAnimatedRect = tracked.boxRect.after;
		tracked.pendingBeforeRect = null;
		tracked.pendingBeforeProps = null;

		debugEntries.push({
			mode: 'fake-element',
			element,
			vtName,
			activeGroupAnimations: countPseudoWaapiAnimations(groupSelector),
			visualBoxRect: tracked.visualBoxRect,
			boxRect: tracked.boxRect,
			propValues: tracked.propValues,
		});
	}

	options.onDebug?.(debugEntries);

	return t;
};

/************************************************
 * SHARED INTERNAL HELPERS
 ************************************************/

const createHiddenDiv = () => {
	const $el = document.createElement('div');
	$el.style.position = 'fixed';
	$el.style.visibility = 'hidden';
	$el.setAttribute('inert', 'inert');
	return $el;
};

const createTrackedRecord = ({ propsToMonitor, entryExitAnimations, $fakeVTGroup, $fakeVTImagePair, $fakeVTContents }) => ({
	propsToMonitor: (propsToMonitor ?? []).map((p) => (p.includes('-') ? kebabToCamel(p) : p)),
	boxRect: { before: null, after: null },
	visualBoxRect: { before: null },
	styles: { before: null, after: null },
	lastKnownViewTransitionName: null,
	propValues: { before: {}, after: {} },
	entryExitAnimations,
	isEntryAnimation: false,
	isExitAnimation: false,
	exitRect: null,
	exitStartTime: 0,
	exitDuration: 0,
	exitEasing: null,
	groupStyles: {},
	hasAnimated: false,
	lastAnimatedRect: null,
	pendingBeforeRect: null,
	pendingBeforeProps: null,
	$fakeVTGroup,
	$fakeVTImagePair,
	$fakeVTContents,
});

const resetTrackedRecord = (tracked, element, entryExitAnimations) => {
	tracked.lastKnownViewTransitionName =
		tracked.styles.after?.viewTransitionName ??
		tracked.lastKnownViewTransitionName ??
		getComputedStyle(element).viewTransitionName;
	if (entryExitAnimations !== undefined) {
		tracked.entryExitAnimations = entryExitAnimations;
	}
	tracked.boxRect = { before: null, after: null };
	tracked.visualBoxRect = { before: null };
	tracked.styles = { before: null, after: null };
	tracked.propValues = { before: {}, after: {} };
};

const getPseudoBounds = (vtName) => {
	const pairPseudo = document.documentElement.pseudo(`::view-transition-image-pair(${vtName})`);
	if (pairPseudo) {
		const quads = pairPseudo.getBoxQuads();
		if (quads.length > 0) return quads[0].getBounds();
	}
	const groupPseudo = document.documentElement.pseudo(`::view-transition-group(${vtName})`);
	if (!groupPseudo) return null;
	const quads = groupPseudo.getBoxQuads();
	return quads.length > 0 ? quads[0].getBounds() : null;
};

const commitAndCopyNonGeometricProps = (element, tracked) => {
	const contentsAnimations = tracked.$fakeVTContents.getAnimations();
	contentsAnimations.forEach((animation) => {
		animation.pause();
		animation.commitStyles();
	});

	tracked.styles.before = getComputedStyle(tracked.$fakeVTContents);
	for (const prop of tracked.propsToMonitor) {
		if (!geometricProps.includes(prop)) {
			tracked.propValues.before[prop] = tracked.styles.before[prop];
		}
	}

	contentsAnimations.forEach((animation) => animation.cancel());

	for (const prop of tracked.propsToMonitor) {
		if (!geometricProps.includes(prop)) {
			element.style[prop] = tracked.propValues.before[prop];
		}
	}
};

const restorePendingBeforeProps = (element, tracked) => {
	tracked.propValues.before = { ...tracked.pendingBeforeProps };
	for (const [prop, val] of Object.entries(tracked.propValues.before)) {
		if (!geometricProps.includes(prop)) {
			element.style[prop] = val;
		}
	}
};

const readNonGeometricPropsFromElement = (element, tracked, phase) => {
	const computed = getComputedStyle(element);
	tracked.styles[phase] = computed;
	for (const prop of tracked.propsToMonitor) {
		if (!geometricProps.includes(prop)) {
			tracked.propValues[phase][prop] = computed[prop];
		}
	}
};

const prepareExitingGhosts = (currentElements, mode) => {
	if (activeExitingElements.size === 0) return [];

	const currentSet = new Set(currentElements.map((e) => e.element));
	const continuingExits = [];
	const now = performance.now();

	for (const element of [...activeExitingElements]) {
		// If the caller is explicitly transitioning this element again, stop treating it as a background exit
		if (currentSet.has(element)) {
			activeExitingElements.delete(element);
			continue;
		}

		const tracked = trackedElements.get(element);
		if (!tracked || !tracked.exitRect) {
			activeExitingElements.delete(element);
			continue;
		}

		const remaining = tracked.exitDuration - (now - tracked.exitStartTime);
		if (remaining <= 16) {
			cleanupSingleTracked(element);
			activeExitingElements.delete(element);
			continue;
		}

		// Commit mid-flight opacity / non-geometric styles from $fakeVTContents
		const contentsAnimations = tracked.$fakeVTContents.getAnimations();
		contentsAnimations.forEach((animation) => {
			animation.pause();
			animation.commitStyles();
		});
		const computedContents = getComputedStyle(tracked.$fakeVTContents);
		const midOpacity = computedContents.opacity;
		contentsAnimations.forEach((animation) => animation.cancel());

		// Also keep live bounds up to date if needed
		if (mode === 'pseudo') {
			tracked.visualBoxRect.before = getPseudoBounds(tracked.lastKnownViewTransitionName) ?? tracked.exitRect;
		} else if (tracked.$fakeVTImagePair) {
			tracked.visualBoxRect.before = tracked.$fakeVTImagePair.getBoundingClientRect();
		}

		// Temporarily re-attach element at its exitRect so the browser captures it in the new transition’s old snapshot
		const savedCssText = element.style.cssText;
		element.style.position = 'fixed';
		element.style.left = `${tracked.exitRect.left}px`;
		element.style.top = `${tracked.exitRect.top}px`;
		element.style.width = `${tracked.exitRect.width}px`;
		element.style.height = `${tracked.exitRect.height}px`;
		element.style.margin = '0';
		element.style.boxSizing = 'border-box';
		element.style.pointerEvents = 'none';
		element.style.opacity = midOpacity;
		element.style.viewTransitionName = tracked.lastKnownViewTransitionName;
		document.body.appendChild(element);

		tracked.propValues.before.opacity = midOpacity;
		continuingExits.push({ element, tracked, remaining, savedCssText });
	}

	return continuingExits;
};

const removeExitingGhosts = (continuingExits) => {
	for (const { element, savedCssText } of continuingExits) {
		element.remove();
		element.style.cssText = savedCssText;
	}
};

const resolveElementTiming = (tracked, baseAnimation) => {
	const timeScale = baseAnimation.timeScale ?? 1;
	const special = tracked.isEntryAnimation
		? tracked.entryExitAnimations?.entry
		: tracked.isExitAnimation
			? tracked.entryExitAnimations?.exit
			: null;

	return {
		duration: (special?.duration ?? baseAnimation.duration) * timeScale,
		easing: special?.easing ?? baseAnimation.easing,
	};
};

const captureAfterState = (elements, baseAnimation) => {
	const now = performance.now();
	const timeScale = baseAnimation.timeScale ?? 1;

	for (const { element } of elements) {
		const tracked = trackedElements.get(element);

		if (!element.isConnected) {
			tracked.isExitAnimation = true;
			tracked.exitRect = tracked.boxRect.before;
			tracked.exitStartTime = now;
			tracked.exitDuration = (tracked.entryExitAnimations?.exit?.duration ?? baseAnimation.duration) * timeScale;
			tracked.exitEasing = tracked.entryExitAnimations?.exit?.easing ?? baseAnimation.easing;
			activeExitingElements.add(element);
			continue;
		}

		if (tracked.entryExitAnimations?.normal) {
			for (const [prop, val] of Object.entries(tracked.entryExitAnimations.normal)) {
				if (!geometricProps.includes(prop)) {
					element.style[prop] = val;
				}
			}
		}

		tracked.boxRect.after = element.getBoundingClientRect();
		readNonGeometricPropsFromElement(element, tracked, 'after');
		tracked.isExitAnimation = false;
		activeExitingElements.delete(element);
	}
};

const syncEntryExitRects = (tracked) => {
	if (tracked.isEntryAnimation) {
		tracked.boxRect.before = tracked.boxRect.after;
		tracked.visualBoxRect.before = tracked.boxRect.after;
		tracked.styles.before = tracked.styles.after;
		tracked.propValues.before = { ...tracked.propValues.after };
	}
	if (tracked.isExitAnimation) {
		tracked.boxRect.after = tracked.boxRect.before;
		tracked.styles.after = tracked.styles.before;
		tracked.propValues.after = { ...tracked.propValues.before };
	}
};

const resolveVtName = (tracked) => {
	const vtName = tracked.lastKnownViewTransitionName ?? tracked.styles.after.viewTransitionName;
	tracked.lastKnownViewTransitionName = vtName;
	return vtName;
};

const parseOriginToken = (token, axis) => {
	if (!token) return 0.5;
	const lower = token.toLowerCase();
	if (axis === 'x') {
		if (lower === 'left') return 0;
		if (lower === 'right') return 1;
	} else {
		if (lower === 'top') return 0;
		if (lower === 'bottom') return 1;
	}
	if (lower === 'center') return 0.5;
	if (lower.endsWith('%')) {
		const pct = parseFloat(lower);
		return Number.isFinite(pct) ? pct / 100 : 0.5;
	}
	return 0.5;
};

const parseTransformOriginRatio = (originStr) => {
	if (!originStr) return [0.5, 0.5];
	const parts = originStr.trim().split(/\s+/);
	return [
		parseOriginToken(parts[0], 'x'),
		parseOriginToken(parts[1] ?? parts[0], 'y'),
	];
};

const toTranslateFunction = (val) => {
	const parts = String(val).trim().split(/\s+/);
	return `translate(${parts[0] ?? '0px'}, ${parts[1] ?? '0px'})`;
};

const toScaleFunction = (val) => {
	const parts = String(val).trim().split(/\s+/);
	return `scale(${parts[0] ?? '1'}, ${parts[1] ?? parts[0] ?? '1'})`;
};

/**
 * Splits geometric deltas into pure `transform: translate(...)` keyframes for
 * ::view-transition-group() and pure `transform: scale(...)` keyframes for
 * ::view-transition-image-pair(). Pure translations commute additively and pure
 * scales commute multiplicatively under `composite: 'add'`, while avoiding
 * WebKit compositor bugs on individual `translate` additive animations.
 */
const buildRelativeKeyframes = (tracked) => {
	if (tracked.isEntryAnimation && tracked.entryExitAnimations?.entry) {
		return extractGeometricKeyframes(tracked.entryExitAnimations.entry, tracked.groupStyles);
	}

	if (tracked.isExitAnimation && tracked.entryExitAnimations?.exit) {
		return extractGeometricKeyframes(tracked.entryExitAnimations.exit, tracked.groupStyles);
	}

	const oldX = tracked.boxRect.before.left;
	const oldY = tracked.boxRect.before.top;
	const newX = tracked.boxRect.after.left;
	const newY = tracked.boxRect.after.top;

	const oldWidth = tracked.boxRect.before.width;
	const newWidth = tracked.boxRect.after.width;
	const oldHeight = tracked.boxRect.before.height;
	const newHeight = tracked.boxRect.after.height;

	// Align translation delta to the element’s persistent transform-origin pivot
	// so stacked multiplicative `scale` on image-pair + additive `translate` on group stay 100% continuous
	const [ox, oy] = parseTransformOriginRatio(tracked.groupStyles.transformOrigin);
	const oldPivotX = oldX + oldWidth * ox;
	const oldPivotY = oldY + oldHeight * oy;
	const newPivotX = newX + newWidth * ox;
	const newPivotY = newY + newHeight * oy;

	const scaleX = newWidth > 0 ? oldWidth / newWidth : 1;
	const scaleY = newHeight > 0 ? oldHeight / newHeight : 1;

	return {
		groupKeyframes: [
			{ transform: `translate(${oldPivotX - newPivotX}px, ${oldPivotY - newPivotY}px)` },
			{ transform: 'translate(0px, 0px)' },
		],
		pairKeyframes: [
			{ transform: `scale(${scaleX}, ${scaleY})` },
			{ transform: 'scale(1, 1)' },
		],
	};
};

const extractGeometricKeyframes = (config, groupStyles) => {
	if (config.styles) {
		// Preserve an existing transform-origin (e.g. an entering item interrupted into an exit)
		for (const [prop, val] of Object.entries(config.styles)) {
			if (!(prop in groupStyles)) {
				groupStyles[prop] = val;
			}
		}
	}

	const hasTranslate = config.from?.translate !== undefined || config.to?.translate !== undefined;
	const hasScale = config.from?.scale !== undefined || config.to?.scale !== undefined;

	const groupKeyframes = hasTranslate
		? [
			{ transform: toTranslateFunction(config.from?.translate ?? '0px 0px') },
			{ transform: toTranslateFunction(config.to?.translate ?? '0px 0px') },
		]
		: null;

	const pairKeyframes = hasScale
		? [
			{ transform: toScaleFunction(config.from?.scale ?? '1 1') },
			{ transform: toScaleFunction(config.to?.scale ?? '1 1') },
		]
		: null;

	return { groupKeyframes, pairKeyframes };
};

const serializeGroupStyles = (groupStyles) =>
	Object.entries(groupStyles)
		.map(([prop, val]) => `${camelToKebab(prop)}: ${val};`)
		.join('\n\t\t\t');

const buildGroupInjectedCss = (tracked, vtName, duration, easing) => {
	const escapedVtName = CSS.escape(vtName);
	const rect = tracked.boxRect.after;
	const groupStylesCss = serializeGroupStyles(tracked.groupStyles);

	let css = `
		::view-transition-group(${escapedVtName}) {
			animation-name: none;
			animation-duration: ${duration}ms;
			transform: none;
			transform-origin: center;
			left: ${rect.left}px;
			top: ${rect.top}px;
			width: ${rect.width}px;
			height: ${rect.height}px;
		}
		::view-transition-image-pair(${escapedVtName}) {
			width: 100%;
			height: 100%;
			transform-origin: center;
			${groupStylesCss}
		}
	`;

	if (tracked.isEntryAnimation) {
		css += `
			html:root::view-transition-new(${escapedVtName}):only-child {
				animation-name: -ua-view-transition-fade-in;
				animation-duration: ${duration}ms;
				animation-timing-function: ${easing};
				transform-origin: initial;
			}
		`;
	}

	if (tracked.isExitAnimation) {
		css += `
			html:root::view-transition-old(${escapedVtName}):only-child {
				animation-name: -ua-view-transition-fade-out;
				animation-duration: ${duration}ms;
				animation-timing-function: ${easing};
				animation-fill-mode: forwards;
				transform-origin: initial;
			}
		`;
	}

	return css;
};

const buildContinuingExitCss = (tracked, remaining, easing) => {
	const escapedVtName = CSS.escape(tracked.lastKnownViewTransitionName);
	const rect = tracked.exitRect;
	const groupStylesCss = serializeGroupStyles(tracked.groupStyles);

	return `
		::view-transition-group(${escapedVtName}) {
			animation-name: none;
			animation-duration: ${remaining}ms;
			transform: none;
			transform-origin: center;
			left: ${rect.left}px;
			top: ${rect.top}px;
			width: ${rect.width}px;
			height: ${rect.height}px;
		}
		::view-transition-image-pair(${escapedVtName}) {
			width: 100%;
			height: 100%;
			transform-origin: center;
			${groupStylesCss}
		}
		html:root::view-transition-old(${escapedVtName}):only-child {
			animation-name: -ua-view-transition-fade-out;
			animation-duration: ${remaining}ms;
			animation-timing-function: ${easing};
			animation-fill-mode: forwards;
			transform-origin: initial;
		}
	`;
};

const positionFakeGroup = (tracked) => {
	const rect = tracked.boxRect.after;
	tracked.$fakeVTGroup.style.left = `${rect.left}px`;
	tracked.$fakeVTGroup.style.top = `${rect.top}px`;
	tracked.$fakeVTGroup.style.width = `${rect.width}px`;
	tracked.$fakeVTGroup.style.height = `${rect.height}px`;
	tracked.$fakeVTGroup.style.transformOrigin = 'center';
	tracked.$fakeVTImagePair.style.transformOrigin = 'center';
	for (const [prop, val] of Object.entries(tracked.groupStyles)) {
		tracked.$fakeVTImagePair.style[prop] = val;
	}
};

const animateFakeContents = (tracked, duration, easing) => {
	const keyframes = [{}, {}];
	for (const prop of tracked.propsToMonitor) {
		if (!geometricProps.includes(prop)) {
			keyframes[0][prop] = tracked.propValues.before[prop];
			keyframes[1][prop] = tracked.propValues.after[prop];
		}
	}

	const specialConfig = tracked.isEntryAnimation
		? tracked.entryExitAnimations?.entry
		: tracked.isExitAnimation
			? tracked.entryExitAnimations?.exit
			: null;

	if (specialConfig?.from) {
		for (const [prop, val] of Object.entries(specialConfig.from)) {
			if (!geometricProps.includes(prop)) {
				// For an exit that interrupted an in-flight entry, keep the committed mid-flight opacity instead of jumping back to 1
				if (tracked.isExitAnimation && tracked.propValues.before[prop] !== undefined) {
					keyframes[0][prop] = tracked.propValues.before[prop];
				} else {
					keyframes[0][prop] = val;
				}
			}
		}
	}
	if (specialConfig?.to) {
		for (const [prop, val] of Object.entries(specialConfig.to)) {
			if (!geometricProps.includes(prop)) {
				keyframes[1][prop] = val;
			}
		}
	}

	tracked.$fakeVTContents.getAnimations().forEach((a) => a.cancel());
	tracked.$fakeVTContents.animate(keyframes, {
		duration,
		easing,
		fill: 'forwards',
		composite: 'replace',
	});
};

const animateContinuingExitContents = (tracked, remaining, easing) => {
	const startOpacity = tracked.propValues.before.opacity ?? '1';
	tracked.$fakeVTContents.getAnimations().forEach((a) => a.cancel());
	tracked.$fakeVTContents.animate(
		[{ opacity: startOpacity }, { opacity: '0' }],
		{
			duration: remaining,
			easing,
			fill: 'forwards',
			composite: 'replace',
		}
	);
};

const cancelPseudoWaapiAnimations = (pseudoSelector) => {
	document.getAnimations().filter((a) => {
		return a.effect?.target === document.documentElement &&
			a.effect?.pseudoElement === pseudoSelector &&
			!a.animationName;
	}).forEach((a) => a.cancel());
};

const countPseudoWaapiAnimations = (pseudoSelector) =>
	document.getAnimations().filter((a) => {
		return a.effect?.target === document.documentElement &&
			a.effect?.pseudoElement === pseudoSelector &&
			!a.animationName;
	}).length;

const cancelAllRetargetPseudoWaapiAnimations = () => {
	document.getAnimations().filter((a) => {
		const pseudo = a.effect?.pseudoElement;
		return a.effect?.target === document.documentElement &&
			(pseudo?.startsWith('::view-transition-group(') || pseudo?.startsWith('::view-transition-image-pair(')) &&
			!a.animationName;
	}).forEach((a) => a.cancel());
};

const cleanupSingleTracked = (element) => {
	const tracked = trackedElements.get(element);
	if (!tracked) return;
	tracked.$fakeVTGroup?.getAnimations().forEach((a) => a.cancel());
	tracked.$fakeVTImagePair?.getAnimations().forEach((a) => a.cancel());
	tracked.$fakeVTContents?.getAnimations().forEach((a) => a.cancel());
	tracked.$fakeVTGroup?.remove();
	tracked.$fakeVTContents?.remove();
	trackedElements.delete(element);
	trackedElementSet.delete(element);
};

const cleanupAllTracked = () => {
	cancelAllRetargetPseudoWaapiAnimations();
	for (const element of [...trackedElementSet]) {
		cleanupSingleTracked(element);
	}
	for (const exitingEl of [...activeExitingElements]) {
		cleanupSingleTracked(exitingEl);
	}
	activeExitingElements.clear();
	getInjectedCssElement().textContent = '';
};

const attachFinishedCleanup = (t, transitionToken) => {
	const onDone = () => {
		const wasReplacedByRetarget = activeTransitionToken !== transitionToken;

		if (!wasReplacedByRetarget) {
			cleanupAllTracked();
			if (activeViewTransition === t) {
				activeViewTransition = null;
			}
		}
	};

	t.finished.then(onDone, onDone);
};

const getInjectedCssElement = () => {
	let $style = document.querySelector('#injectedcss');
	if (!$style) {
		$style = document.createElement('style');
		$style.id = 'injectedcss';
		document.head.appendChild($style);
	}
	return $style;
};

const kebabToCamel = (str) =>
	str.replace(/-([a-z])/g, (_, letter) => letter.toUpperCase());

const camelToKebab = (str) =>
	str.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`);

const applyAnimations = (animations, target, pseudoElement = null) => {
	animations.forEach((anim) => {
		if (anim.playState === 'idle') return;
		if (anim.effect && anim.effect.getKeyframes) {
			const timing = anim.effect.getComputedTiming();
			if (anim.playState === 'finished' && timing.fill !== 'forwards' && timing.fill !== 'both') {
				return;
			}
			const keyframes = anim.effect.getKeyframes();
			const elapsed = typeof anim.currentTime === 'number' ? anim.currentTime : 0;
			const rate = anim.playbackRate || 1;

			// Encode elapsed progress as a negative delay so Safari Core Animation and Chromium
			// compositors both commit at the exact mid-flight offset from frame 0
			const newAnim = target.animate(keyframes, {
				duration: timing.duration,
				iterations: timing.iterations,
				easing: timing.easing,
				delay: timing.delay - elapsed / rate,
				direction: timing.direction,
				fill: timing.fill,
				composite: anim.effect.composite,
				pseudoElement,
			});

			newAnim.playbackRate = anim.playbackRate;

			if (anim.playState === 'paused') {
				newAnim.pause();
			} else if (anim.playState === 'finished') {
				newAnim.finish();
			}
		}
	});
};
