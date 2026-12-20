/************************************************
 * RETARGETABLE VIEW TRANSITIONS DEMO (CSSPseudoElement, ACCUMULATE)
 ************************************************/

const $box = document.querySelector('#box');
const $debugBoxBefore = document.querySelector('.box--debug#before');
const $debugBoxAfter = document.querySelector('.box--debug#after');
const $dump = document.querySelector('#dump');
const $notice = document.querySelector('#notice');

const debugBox = ($elem, rect) => {
	if (!rect) return;
	$elem.style.left = `${rect.left}px`;
	$elem.style.top = `${rect.top}px`;
	$elem.style.width = `${rect.width}px`;
	$elem.style.height = `${rect.height}px`;
};

const showUnsupportedNotice = () => {
	if ($notice) {
		$notice.hidden = false;
	}
};

// Feature-detect CSSPseudoElement.prototype.getBoxQuads upfront
const supportsPseudoBoxQuads =
	typeof Element.prototype.pseudo === 'function' &&
	typeof CSSPseudoElement === 'function' &&
	'getBoxQuads' in CSSPseudoElement.prototype;

if (!supportsPseudoBoxQuads) {
	showUnsupportedNotice();
}

// Position debug markers on the initial box
const initialRect = $box.getBoundingClientRect();
debugBox($debugBoxBefore, initialRect);
debugBox($debugBoxAfter, initialRect);

document.addEventListener('click', (e) => {
	// Ignore clicks on controls UI
	if (e.target instanceof Element && e.target.closest('#controls')) return;

	const newSize = randomNumber(32, 100);
	const newColor = randomColor();

	const mutateTheDOM = () => {
		$box.style.left = `${e.clientX}px`;
		$box.style.top = `${e.clientY}px`;
		$box.style.width = `${newSize}px`;
		$box.style.height = `${newSize}px`;
		$box.style.backgroundColor = newColor;
	};

	// No VT support
	// ~> Just mutate the DOM
	if (!document.startViewTransition) {
		mutateTheDOM();
		return;
	}

	// No retargetable needed
	// ~> Perform a “classic” View Transition
	if (!document.querySelector('#use-retargetable').checked) {
		document.startViewTransition(mutateTheDOM);
		return;
	}

	// Oh, we’re still here?
	// ~> Perform a Retargetable View Transition
	const propsToMonitor = ['background-color'];

	startRetargetableViewTransition({
		elements: [
			{
				element: $box,
				propsToMonitor,
			},
		],
		animation: {
			duration: 2000,
			easing: 'ease',
		},
		update: mutateTheDOM,
		onDebug: (entries) => {
			const first = entries[0];
			if (!first) return;
			debugBox($debugBoxBefore, first.visualBoxRect.before ?? first.boxRect.before);
			debugBox($debugBoxAfter, first.boxRect.after);
			$dump.textContent = JSON.stringify({
				usedGetBoxQuads: first.usedGetBoxQuads,
				activeGroupAnimations: first.activeGroupAnimations,
				visualBefore: formatRect(first.visualBoxRect.before),
				discreteRect: {
					before: formatRect(first.boxRect.before),
					after: formatRect(first.boxRect.after),
				},
				propValues: first.propValues,
			}, null, 2);
		},
	});
});

/************************************************
 * DEMO UTILITY FUNCTIONS
 ************************************************/

// Get a random number between a given min and max
const randomNumber = (min, max) => {
	return Math.floor(Math.random() * (max - min + 1) + min);
};

// Get a random hex color
const randomColor = () => {
	return `#${randomNumber(0, 16777215).toString(16).padStart(6, '0')}`;
};

// Format a DOMRect for debug output
const formatRect = (rect) => {
	if (!rect) return null;
	return {
		left: Math.round(rect.left * 100) / 100,
		top: Math.round(rect.top * 100) / 100,
		width: Math.round(rect.width * 100) / 100,
		height: Math.round(rect.height * 100) / 100,
	};
};

/************************************************
 * RETARGETABLE VIEW TRANSITIONS CORE LOGIC (CSSPseudoElement, ACCUMULATE)
 ************************************************/

/************************************************
 * RETARGETABLE VIEW TRANSITIONS CORE LOGIC: VARS
 ************************************************/

// List of tracked elements
const trackedElements = new WeakMap();

// The Active View Transition
// @NOTE: We manually track the active View Transitions instead of relying on `document.activeViewTransition` (which is not supported by all browsers).
let activeViewTransition = null;

// Geometric properties that animate directly on ::view-transition-group()
const geometricProps = ['scale', 'translate', 'rotate', 'transform'];

/************************************************
 * RETARGETABLE VIEW TRANSITIONS CORE LOGIC: FNS
 ************************************************/

// Read the mid-flight bounding box directly from the ::view-transition-group() CSSPseudoElement via GeometryUtils
const getPseudoBounds = (vtName) => {
	const groupPseudo = document.documentElement.pseudo?.(`::view-transition-group(${vtName})`);

	if (typeof groupPseudo?.getBoxQuads === 'function') {
		const quads = groupPseudo.getBoxQuads();
		if (quads.length > 0) {
			return quads[0].getBounds();
		}
	}

	return null;
};

const startRetargetableViewTransition = async (options) => {

	// Store all trackedElements and initialize their properties
	for (const { element, propsToMonitor, entryExitAnimations } of options.elements) {

		// Not inited yet
		// ~> Set the trackedElements data
		if (!trackedElements.has(element)) {
			// We only need $fakeVTContents to track non-geometric snapshot properties (e.g. backgroundColor, opacity);
			// accumulating animations stack directly onto ::view-transition-group(), and mid-flight bounds come from CSSPseudoElement.getBoxQuads()!
			const $fakeVTContents = document.createElement('div');
			$fakeVTContents.style.position = 'fixed';
			$fakeVTContents.style.visibility = 'hidden';
			$fakeVTContents.setAttribute('inert', 'inert');
			document.body.appendChild($fakeVTContents);

			trackedElements.set(element, {
				// The Style Properties to monitor
				// We convert them from kebab-case to camelCase because that’s what JS needs
				propsToMonitor: (propsToMonitor ?? []).map((p) => {
					if (p.includes('-')) {
						return kebabToCamel(p);
					}
					return p;
				}),

				// The discrete before and after bounding boxes of the real element
				// Used to compute the relative delta for stacking animations
				boxRect: {
					before: null,
					after: null,
				},

				// The live mid-flight visual bounding box read via CSSPseudoElement.getBoxQuads()
				visualBoxRect: {
					before: null,
				},

				// Whether visualBoxRect.before came from CSSPseudoElement.getBoxQuads()
				usedGetBoxQuads: false,

				// The before and after styles of the element
				styles: {
					before: null,
					after: null,
				},

				// The last known View Transition Name
				lastKnownViewTransitionName: null,

				// The before and after values of the monitored non-geometric styles
				propValues: {
					before: {},
					after: {},
				},

				// The keyframes to use for entry/exit animations
				entryExitAnimations,

				// Flags to indicate if it was an entry or exit animation
				isEntryAnimation: false,
				isExitAnimation: false,

				// Persistent styles to keep on ::view-transition-group (e.g. transformOrigin for an in-flight entry animation)
				groupStyles: {},

				// The fake contents element (for non-geometric snapshot props like backgroundColor / opacity)
				$fakeVTContents,
			});
		}

		// Already inited
		// ~> Reset some of the data
		else {
			const trackedElement = trackedElements.get(element);

			// Store last known VT-name
			trackedElement.lastKnownViewTransitionName =
				trackedElement.styles.after?.viewTransitionName ??
				trackedElement.lastKnownViewTransitionName ??
				getComputedStyle(element).viewTransitionName;

			// Reset the recorded boxRect, styles, and propValues
			trackedElement.boxRect = {
				before: null,
				after: null,
			};
			trackedElement.visualBoxRect = {
				before: null,
			};
			trackedElement.usedGetBoxQuads = false;
			trackedElement.styles = {
				before: null,
				after: null,
			};
			trackedElement.propValues = {
				before: {},
				after: {},
			};
		}

	}

	// Get the before state of each element
	for (const { element } of options.elements) {
		const trackedElement = trackedElements.get(element);

		// If the element is not connected, then it’s an entry animation
		if (!element.isConnected) {
			trackedElement.isEntryAnimation = true;
			continue;
		}

		// For stacked/accumulated animations, the relative delta is always computed from the real element’s discrete before/after rects
		trackedElement.boxRect.before = element.getBoundingClientRect();

		// There is an activeViewTransition:
		// Capture the live mid-flight visual bounds via CSSPseudoElement.getBoxQuads(),
		// and read mid-flight non-geometric styles from $fakeVTContents
		if (activeViewTransition) {
			const vtName = trackedElement.lastKnownViewTransitionName ?? getComputedStyle(element).viewTransitionName;
			const pseudoBounds = getPseudoBounds(vtName);

			if (pseudoBounds) {
				trackedElement.visualBoxRect.before = pseudoBounds;
				trackedElement.usedGetBoxQuads = true;
			} else {
				showUnsupportedNotice();
				trackedElement.visualBoxRect.before = trackedElement.boxRect.before;
			}

			// Commit mid-flight non-geometric values (e.g. backgroundColor, opacity) before reading
			const contentsAnimations = trackedElement.$fakeVTContents.getAnimations();
			contentsAnimations.forEach(animation => {
				animation.pause();
				animation.commitStyles();
			});

			trackedElement.styles.before = getComputedStyle(trackedElement.$fakeVTContents);

			for (const prop of trackedElement.propsToMonitor) {
				if (!geometricProps.includes(prop)) {
					trackedElement.propValues.before[prop] = trackedElement.styles.before[prop];
				}
			}

			// Cancel old animations on $fakeVTContents so they don’t keep overriding inline styles
			contentsAnimations.forEach(animation => animation.cancel());

			// Copy non-geometric styles onto the real element so the browser’s old snapshot reflects mid-flight appearance
			for (const prop of trackedElement.propsToMonitor) {
				if (!geometricProps.includes(prop)) {
					element.style[prop] = trackedElement.propValues.before[prop];
				}
			}
		}

		// There is no activeViewTransition: read from the real element
		else {
			trackedElement.visualBoxRect.before = trackedElement.boxRect.before;
			trackedElement.styles.before = getComputedStyle(element);

			for (const prop of trackedElement.propsToMonitor) {
				if (!geometricProps.includes(prop)) {
					trackedElement.propValues.before[prop] = trackedElement.styles.before[prop];
				}
			}
		}

		trackedElement.isEntryAnimation = false;
	}

	// Skip the activeViewTransition if there was one
	if (activeViewTransition) {
		activeViewTransition.skipTransition();
	}

	// Start the View Transition
	const t = document.startViewTransition({
		update: options.update,
		types: options.types,
	});

	// Wait for the updateCallback to be done
	await t.updateCallbackDone;

	// Reset the injected CSS
	const $injectedCss = getInjectedCssElement();
	$injectedCss.textContent = '';

	// Store t as the activeViewTransition
	// @NOTE: We do this _after_ `updateCallbackDone` because if we did it before that promise resolved,
	// the `finished` promise callback of the previous activeViewTransition would clear it.
	activeViewTransition = t;

	// Get the after state of each element
	for (const { element } of options.elements) {
		const trackedElement = trackedElements.get(element);

		// If the element is not connected, then it’s an exit animation
		if (!element.isConnected) {
			trackedElement.isExitAnimation = true;
			continue;
		}

		// Make sure the “normal” non-geometric values are set on element
		if (trackedElement.entryExitAnimations?.normal) {
			for (const [prop, val] of Object.entries(trackedElement.entryExitAnimations.normal)) {
				if (!geometricProps.includes(prop)) {
					element.style[prop] = val;
				}
			}
		}

		// Record the after position and styles
		trackedElement.boxRect.after = element.getBoundingClientRect();
		trackedElement.styles.after = getComputedStyle(element);

		for (const prop of trackedElement.propsToMonitor) {
			if (!geometricProps.includes(prop)) {
				trackedElement.propValues.after[prop] = trackedElement.styles.after[prop];
			}
		}

		trackedElement.isExitAnimation = false;
	}

	// Wait for the snapshots to have been taken
	try {
		await t.ready;
	} catch {
		// Transition was skipped before becoming ready
		if (activeViewTransition === t) {
			activeViewTransition = null;
		}
		return t;
	}

	const debugEntries = [];

	// Layer relative animations directly onto ::view-transition-group()
	for (const { element } of options.elements) {
		const trackedElement = trackedElements.get(element);
		const { easing, duration } = options.animation;

		// When it was an entry or exit animation, copy the missing before/after side
		if (trackedElement.isEntryAnimation) {
			trackedElement.boxRect.before = trackedElement.boxRect.after;
			trackedElement.visualBoxRect.before = trackedElement.boxRect.after;
			trackedElement.styles.before = trackedElement.styles.after;
			trackedElement.propValues.before = trackedElement.propValues.after;
		}
		if (trackedElement.isExitAnimation) {
			trackedElement.boxRect.after = trackedElement.boxRect.before;
			trackedElement.styles.after = trackedElement.styles.before;
			trackedElement.propValues.after = trackedElement.propValues.before;
		}

		const vtName = trackedElement.lastKnownViewTransitionName ?? trackedElement.styles.after.viewTransitionName;
		trackedElement.lastKnownViewTransitionName = vtName;
		const escapedVtName = CSS.escape(vtName);
		const pseudoSelector = `::view-transition-group(${vtName})`;

		const oldX = trackedElement.boxRect.before.left;
		const oldY = trackedElement.boxRect.before.top;
		const newX = trackedElement.boxRect.after.left;
		const newY = trackedElement.boxRect.after.top;

		const oldWidth = trackedElement.boxRect.before.width;
		const newWidth = trackedElement.boxRect.after.width;
		const oldHeight = trackedElement.boxRect.before.height;
		const newHeight = trackedElement.boxRect.after.height;

		// Build relative keyframes for ::view-transition-group()
		// @NOTE: We use center-to-center `translate` + multiplicative `scale` with `composite: 'add'`
		// (additive for `translate`, multiplicative for `scale` across browsers) instead of `width`/`height`
		// so both growing and shrinking transitions work without invalid negative CSS widths/heights!
		let relativeGroupKeyframes;
		if (trackedElement.isEntryAnimation && trackedElement.entryExitAnimations?.entry) {
			const fromKf = {};
			const toKf = {};
			if (trackedElement.entryExitAnimations.entry.from) {
				for (const [prop, val] of Object.entries(trackedElement.entryExitAnimations.entry.from)) {
					if (geometricProps.includes(prop)) {
						fromKf[prop] = val;
					}
				}
			}
			if (trackedElement.entryExitAnimations.entry.to) {
				for (const [prop, val] of Object.entries(trackedElement.entryExitAnimations.entry.to)) {
					if (geometricProps.includes(prop)) {
						toKf[prop] = val;
					}
				}
			}
			if (trackedElement.entryExitAnimations.entry.styles) {
				Object.assign(trackedElement.groupStyles, trackedElement.entryExitAnimations.entry.styles);
			}
			relativeGroupKeyframes = [fromKf, toKf];
		} else if (trackedElement.isExitAnimation && trackedElement.entryExitAnimations?.exit) {
			const fromKf = {};
			const toKf = {};
			if (trackedElement.entryExitAnimations.exit.from) {
				for (const [prop, val] of Object.entries(trackedElement.entryExitAnimations.exit.from)) {
					if (geometricProps.includes(prop)) {
						fromKf[prop] = val;
					}
				}
			}
			if (trackedElement.entryExitAnimations.exit.to) {
				for (const [prop, val] of Object.entries(trackedElement.entryExitAnimations.exit.to)) {
					if (geometricProps.includes(prop)) {
						toKf[prop] = val;
					}
				}
			}
			if (trackedElement.entryExitAnimations.exit.styles) {
				Object.assign(trackedElement.groupStyles, trackedElement.entryExitAnimations.exit.styles);
			}
			relativeGroupKeyframes = [fromKf, toKf];
		} else {
			const oldCX = oldX + oldWidth / 2;
			const oldCY = oldY + oldHeight / 2;
			const newCX = newX + newWidth / 2;
			const newCY = newY + newHeight / 2;

			relativeGroupKeyframes = [
				{
					translate: `${oldCX - newCX}px ${oldCY - newCY}px`,
					scale: `${oldWidth / newWidth} ${oldHeight / newHeight}`,
				},
				{
					translate: '0px 0px',
					scale: '1 1',
				},
			];
		}

		// Serialize persistent group styles (e.g. transform-origin for an in-flight entry animation)
		const groupStylesCss = Object.entries(trackedElement.groupStyles)
			.map(([prop, val]) => `${camelToKebab(prop)}: ${val};`)
			.join('\n\t\t\t\t');

		// Position the group pseudo at its final box and disable the UA group animation so our stacked animations own it
		$injectedCss.textContent += `
			::view-transition-group(${escapedVtName}) {
				animation-name: none;
				animation-duration: ${duration}ms;
				transform: none;
				transform-origin: center;
				left: ${newX}px;
				top: ${newY}px;
				width: ${newWidth}px;
				height: ${newHeight}px;
				${groupStylesCss}
			}
		`;

		if (trackedElement.isEntryAnimation) {
			$injectedCss.textContent += `
				html:root::view-transition-new(${escapedVtName}):only-child {
					animation-name: -ua-view-transition-fade-in;
					animation-timing-function: ${easing};
					transform-origin: initial;
				}
			`;
		}
		if (trackedElement.isExitAnimation) {
			$injectedCss.textContent += `
				html:root::view-transition-old(${escapedVtName}):only-child {
					animation-name: -ua-view-transition-fade-out;
					animation-timing-function: ${easing};
					transform-origin: initial;
				}
			`;
		}

		// Layer the new relative animation directly onto ::view-transition-group()
		// Previous animations remain active and combine smoothly with this one — no $fakeVTGroup needed!
		document.documentElement.animate(relativeGroupKeyframes, {
			duration,
			easing,
			fill: 'backwards',
			composite: 'add',
			pseudoElement: pseudoSelector,
		});

		// Animate $fakeVTContents for non-geometric props (e.g. backgroundColor, opacity)
		const fakeVTContentsKeyframes = [{}, {}];
		for (const prop of trackedElement.propsToMonitor) {
			if (!geometricProps.includes(prop)) {
				fakeVTContentsKeyframes[0][prop] = trackedElement.propValues.before[prop];
				fakeVTContentsKeyframes[1][prop] = trackedElement.propValues.after[prop];
			}
		}

		if (trackedElement.isEntryAnimation && trackedElement.entryExitAnimations?.entry) {
			if (trackedElement.entryExitAnimations.entry.from) {
				for (const [prop, val] of Object.entries(trackedElement.entryExitAnimations.entry.from)) {
					if (!geometricProps.includes(prop)) {
						fakeVTContentsKeyframes[0][prop] = val;
					}
				}
			}
			if (trackedElement.entryExitAnimations.entry.to) {
				for (const [prop, val] of Object.entries(trackedElement.entryExitAnimations.entry.to)) {
					if (!geometricProps.includes(prop)) {
						fakeVTContentsKeyframes[1][prop] = val;
					}
				}
			}
		}
		if (trackedElement.isExitAnimation && trackedElement.entryExitAnimations?.exit) {
			if (trackedElement.entryExitAnimations.exit.from) {
				for (const [prop, val] of Object.entries(trackedElement.entryExitAnimations.exit.from)) {
					if (!geometricProps.includes(prop)) {
						fakeVTContentsKeyframes[0][prop] = val;
					}
				}
			}
			if (trackedElement.entryExitAnimations.exit.to) {
				for (const [prop, val] of Object.entries(trackedElement.entryExitAnimations.exit.to)) {
					if (!geometricProps.includes(prop)) {
						fakeVTContentsKeyframes[1][prop] = val;
					}
				}
			}
		}

		trackedElement.$fakeVTContents.getAnimations().forEach(a => a.cancel());
		trackedElement.$fakeVTContents.animate(fakeVTContentsKeyframes, {
			duration,
			easing,
			fill: 'forwards',
			composite: 'replace',
		});

		const activeGroupAnimations = document.getAnimations().filter(a => {
			return a.effect?.target === document.documentElement &&
				a.effect?.pseudoElement === pseudoSelector &&
				!a.animationName;
		}).length;

		debugEntries.push({
			element,
			usedGetBoxQuads: trackedElement.usedGetBoxQuads,
			activeGroupAnimations,
			visualBoxRect: trackedElement.visualBoxRect,
			boxRect: trackedElement.boxRect,
			propValues: trackedElement.propValues,
		});
	}

	options.onDebug?.(debugEntries);

	// Cleanup
	t.finished.then(() => {
		// Detect if this transition was skipped or not.
		// @REF: https://github.com/w3c/csswg-drafts/issues/13379
		const wasSkipped = document.querySelector(':active-view-transition') != null;

		// The VT finished naturally
		// ~> Clean up all trackedElements
		if (!wasSkipped) {
			for (const { element } of options.elements) {
				const trackedElement = trackedElements.get(element);
				if (!trackedElement) continue;

				trackedElement.$fakeVTContents.remove();
				trackedElements.delete(element);
			}

			// Clear the custom CSS
			getInjectedCssElement().textContent = '';
		}

		// Clear the activeViewTransition only if it is still this transition
		if (activeViewTransition === t) {
			activeViewTransition = null;
		}
	});

	return t;
};

// Gets (or creates) the <style id="injectedcss"> element used to style VT pseudos
const getInjectedCssElement = () => {
	let $style = document.querySelector('#injectedcss');
	if (!$style) {
		$style = document.createElement('style');
		$style.id = 'injectedcss';
		document.head.appendChild($style);
	}
	return $style;
};

// Converts kebab-case to camelCase
const kebabToCamel = (str) => {
	return str.replace(/-([a-z])/g, (match, letter) => letter.toUpperCase());
};

// Converts camelCase to kebab-case
const camelToKebab = (str) => {
	return str.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`);
};
