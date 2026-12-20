/************************************************
 * RETARGETABLE VIEW TRANSITIONS DEMO
 ************************************************/

// The props monitor
const propsToMonitor = ['background-color', 'scale', 'opacity', 'translate'];

// Values to use as overrides for the entry/exit animations
const entryExitAnimations = {
	// @TODO: This can most likely be extracted automatically from
	// either the CSS, or the keyframes on those pseudos
	entry: {
		from: {
			opacity: 0,
			scale: '0 1',
			translate: '0% 50%',
		},
		to: {
			opacity: 1,
			scale: '1 1',
			translate: '0% 0%',
		},
		styles: {
			transformOrigin: '100% 0%',
		},
	},
	exit: {
		from: {
			opacity: 1,
			scale: '1 1',
			translate: '0% 0%',
		},
		to: {
			opacity: 0,
			scale: '0 1',
			translate: '0% 50%',
		},
		styles: {
			transformOrigin: '0% 0%',
		}
	},
	// @TODO: The following can be built from the entry/exit keyframes
	normal: {
		opacity: 1,
		scale: '1 1',
		translate: '0% 0%',
	},
};

document.querySelector('button#add').addEventListener('click', (e) => {
	
	// Create new element to insert
	const $newBox = document.createElement('div');
	$newBox.classList.add('box');
	$newBox.style.viewTransitionName = `box-${window.crypto.randomUUID()}`;
	$newBox.style.order = document.querySelectorAll('.wrapper > .box').length; // Make sure it’s last
	$newBox.style.backgroundColor = randomColor();
	
	const mutateTheDOM = () => {
		document.querySelector('.wrapper').appendChild($newBox);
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
	const $boxes = document.querySelectorAll('.wrapper > .box');

	startRetargetableViewTransition({
		elements: [
			{
				element: $newBox,
				propsToMonitor,
				entryExitAnimations,
			},
			...[...$boxes].map($box => ({
				element: $box,
				propsToMonitor,
				entryExitAnimations,
			}))
		],
		animation: {
			duration: 2500, // @TODO: Get this from CSS
			easing: "ease",
		},
		update: mutateTheDOM,
	});
});


document.querySelector('button#shuffle').addEventListener('click', (e) => {
	
	const mutateTheDOM = () => {
		const $boxes = document.querySelectorAll('.box');
		const numBoxes = $boxes.length;
		const newOrderValues = shuffleArray(
			Array.from(Array(numBoxes).keys())
		);

		$boxes.forEach(($box, index) => {
			$box.style.backgroundColor = randomColor();
			$box.style.order = newOrderValues[index];
		});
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
	const $boxes = document.querySelectorAll('.wrapper > .box');
	
	startRetargetableViewTransition({
		elements: [...$boxes].map($box => ({
			element: $box,
			propsToMonitor,
			entryExitAnimations,
		})),
		animation: {
			duration: 2500, // @TODO: Get this from CSS
			easing: "ease",
		},
		update: mutateTheDOM,
	})
});


document.querySelector('button#reset').addEventListener('click', (e) => {
	document.querySelectorAll('.wrapper .box:not(.box:first-child)').forEach($box => {
		$box.remove();
	});
});

/************************************************
 * DEMO UTILITY FUNCTIONS
 ************************************************/

// Get a random number between a given min and max
const randomNumber = (min, max) => {
  return Math.floor(Math.random() * (max - min + 1) + min);
}

// Get a random hex color
const randomColor = () => {
	return `#${randomNumber(0, 16777215).toString(16).padStart(6, '0')}`;
}

// Shuffles an array
const shuffleArray = (array) => {
  const mutatedArray = [...array];

  for (let i = mutatedArray.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [mutatedArray[i], mutatedArray[j]] = [mutatedArray[j], mutatedArray[i]];
  }

  return mutatedArray;
};

/************************************************
 * RETARGETABLE VIEW TRANSITIONS CORE LOGIC
 ************************************************/

/************************************************
 * RETARGETABLE VIEW TRANSITIONS CORE LOGIC: VARS
 ************************************************/

// List of tracked elements
const trackedElements = new WeakMap();

// The Active View Transition
// @NOTE: We manually track the active View Transitions instead of relying on `document.activeViewTransition` (which is not supported by all browsers).
let activeViewTransition = null;

// Is this a Chromium browser?
// @NOTE: We need this to work around https://crbug.com/480074843
const isChromium = window.navigator.userAgentData?.brands?.find(b => b.brand === 'Chromium');

// Geometric properties that animate on ::view-transition-group (and $fakeVTGroup) via accumulate
const geometricProps = ['scale', 'translate', 'rotate', 'transform'];

/************************************************
 * RETARGETABLE VIEW TRANSITIONS CORE LOGIC: FNS
 ************************************************/

const startRetargetableViewTransition = async (options) => {
	
	// Store all trackedElements and initialize their properties
	for (const { element, propsToMonitor, entryExitAnimations } of options.elements) {
				
		// Not inited yet
		// ~> Set the trackedElements data
		if (!trackedElements.has(element)) {
			// Create fake group and fake contents elements
			const $fakeVTGroup = document.createElement('div');
			$fakeVTGroup.style.position = 'fixed';
			$fakeVTGroup.style.visibility = 'hidden';
			$fakeVTGroup.style.outline = '1px solid hotpink';
			$fakeVTGroup.classList.add('fake-vt-group');
			$fakeVTGroup.setAttribute('inert', 'inert');
			document.body.appendChild($fakeVTGroup);
			
			const $fakeVTContents = document.createElement('div');
			$fakeVTContents.style.height = '100%';
			$fakeVTContents.style.width = '100%';
			$fakeVTContents.style.outline = '1px solid lime';
			$fakeVTContents.style.outlineOffset = '-1px';
			$fakeVTContents.setAttribute('inert', 'inert');
			$fakeVTGroup.appendChild($fakeVTContents);

			// Store it all for future reference
			trackedElements.set(element, {
				// The Style Properties to monitor
				// We convert them from kebab-case to camelCase because that’s what JS needs
				propsToMonitor: (propsToMonitor ?? []).map((p) => {
					if ((p).includes('-')) {
						return kebabToCamel(p);
					}
					return p;
				}),

				// The before and after boundingbox of the element
				// This is sourced from the real element, or from the mid-flight faked group
				boxRect: {
					before: null,
					after: null,
				},

				// The before and after styles of the element
				// This is sourced from the real element, or from the mid-flight faked group
				styles: {
					before: null,
					after: null, // @NOTE: Storing this can be done, but it’s not used throughout the code
				},
				
				// The last known View Transition Name, needed for use with exit animations
				lastKnownViewTransitionName: null,

				// The before and after values of the styles applied to the element
				// This is sourced from the real element, or from the mid-flight faked group
				propValues: {
					before: {},
					after: {},
				},
				
				// The keyframes to use for the various animations
				entryExitAnimations,
				
				// Flags to indicates if it was an entry or exit animation
				isEntryAnimation: false,
				isExitAnimation: false,

				// Persistent styles to keep on ::view-transition-group (e.g. transformOrigin for an in-flight entry animation)
				groupStyles: {},

				// The fake pseudos
				$fakeVTGroup,
				$fakeVTContents,
			});
		}
		
		// Already inited
		// ~> Reset some of the data
		else {
			const trackedElement = trackedElements.get(element);
			
			// @TODO: Verify that the propsToMonitor have not changed (?)
			
			// Store last known VT-name
			trackedElement.lastKnownViewTransitionName =
				trackedElement.styles.after?.viewTransitionName ??
				trackedElement.lastKnownViewTransitionName ??
				element.style.viewTransitionName;
			
			// Reset the recorded boxRect, styles, and propValues
			trackedElement.boxRect = {
				before: null,
				after: null,
			};
			trackedElement.styles = {
				before: null,
				after: null,
			};
			trackedElement.propValues = {
				before: {},
				after: {},
			};
		}

	};
	
	// Get the before state of each element
	for (const { element } of options.elements) {
		// Get the trackedElement info
		const trackedElement = trackedElements.get(element);
		
		// If the element is not connected, then it’s an entry animation
		// ~> Store that info, but don’t record any before-data because we can’t
		if (!element.isConnected) {
			trackedElement.isEntryAnimation = true;
			continue;
		}
	
		// There is an activeViewTransition, get the boxRect and styles from the fakebox that is getting animated
		if (activeViewTransition) {
			
			// Make sure the mid-flight animations values are committed before reading the styles
			const contentsAnimations = trackedElement.$fakeVTContents.getAnimations();
			contentsAnimations.forEach(animation => {
				animation.pause();
				animation.commitStyles();
			});
			
			// Store the before box and styles
			trackedElement.boxRect.before = element.getBoundingClientRect(); // Because of ACCUMULATE, we need the REAL element’s position
			trackedElement.styles.before = getComputedStyle(trackedElement.$fakeVTContents);

			// Store old values for non-geometric props BEFORE cancelling old animations
			for (const prop of trackedElement.propsToMonitor) {
				if (!geometricProps.includes(prop)) {
					trackedElement.propValues.before[prop] = trackedElement.styles.before[prop];
				}
			}

			// Cancel old animations on $fakeVTContents so they don’t keep overriding inline styles
			contentsAnimations.forEach(animation => animation.cancel());
			
			// Copy non-geometric styles (e.g. opacity, backgroundColor) onto the real element,
			// so that the next old snapshot reflects the mid-flight appearance
			for (const prop of trackedElement.propsToMonitor) {
				if (!geometricProps.includes(prop)) {
					element.style[prop] = trackedElement.propValues.before[prop];
				}
			}
		}

		// There is no activeViewTransition, get the boxrect and styles from the real element
		else {
			trackedElement.boxRect.before = element.getBoundingClientRect();
			trackedElement.styles.before = getComputedStyle(element);

			// Store old values for non-geometric props
			for (const prop of trackedElement.propsToMonitor) {
				if (!geometricProps.includes(prop)) {
					trackedElement.propValues.before[prop] = trackedElement.styles.before[prop];
				}
			}
		}
		
		// Make sure isEntryAnimation is up-to-date
		trackedElement.isEntryAnimation = false;
	}
	
	// Skip the activeViewTransition if there was one
	if (activeViewTransition) {
		activeViewTransition.skipTransition();
	}
	
	// Start the View Transition
	const t = document.startViewTransition({
		update: options.update,
		types: options.types, // @TODO: Inject the 'regargeted` type here, and then scope the styles to it
	});
	
	// Wait for the updateCallback to be done
	await t.updateCallbackDone;
	
	// Reset the injected CSS
	// @NOTE: We need this to apply CSS onto the pseudos, because we can’t set CSS directly onto a pseudo from within JavaScript
	const $injectedCss = getInjectedCssElement();
	$injectedCss.textContent = '';

	// Store t as the activeViewTransition
	// @NOTE: We do this _after_ `updateCallbackDone` because if we did it before that promise resolved,
	// the `finished` promise callback of the previous activeViewTransition would clear it.
	activeViewTransition = t;
	
	// Get the after state of each element
	for (const { element } of options.elements) {
		// Get the trackedElement info
		const trackedElement = trackedElements.get(element);
		
		// If the element is not connected, then it’s an exit animation
		// ~> Store that info but don’t record after-data because we can’t
		if (!element.isConnected) {
			trackedElement.isExitAnimation = true;
			continue;
		}
		
		// Make sure the “normal” non-geometric values (e.g. opacity: 1) are set on element
		// so that the new snapshot and read values further down are correct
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
		
		// Store new values for non-geometric props
		for (const prop of trackedElement.propsToMonitor) {
			if (!geometricProps.includes(prop)) {
				trackedElement.propValues.after[prop] = trackedElement.styles.after[prop];
			}
		}
		
		// Make sure isExitAnimation is up-to-date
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
	
	// Set up the animations on the faked elements
	// and copy ’m over to the VT pseudos
	for (const { element } of options.elements) {
		
		// Get the trackedElement info
		const trackedElement = trackedElements.get(element);
		
		// Extract animation props
		const { easing, duration } = options.animation;
		
		// When it was an entry or exit animation, one of the before/after data is empty
		// So we need to copy it over from one place to another
		if (trackedElement.isEntryAnimation) {
			trackedElement.boxRect.before = trackedElement.boxRect.after;
			trackedElement.styles.before = trackedElement.styles.after;
			trackedElement.propValues.before = trackedElement.propValues.after;
		}
		if (trackedElement.isExitAnimation) {
			trackedElement.boxRect.after = trackedElement.boxRect.before;
			trackedElement.styles.after = trackedElement.styles.before;
			trackedElement.propValues.after = trackedElement.propValues.before;
		}
		
		// Store the vtName in a local var
		// We fall back to the after styles name here because the lastKnownOne is not set when the first VT runs
		const vtName = trackedElement.lastKnownViewTransitionName ?? trackedElement.styles.after.viewTransitionName;
		const escapedVtName = CSS.escape(vtName);
		
		// Animate the fakeVTGroup
		// @NOTE: We rely on the boxRects for layout deltas, and on entry/exit geometric keyframes for entering/exiting elements
		const oldX = trackedElement.boxRect.before.left;
		const oldY = trackedElement.boxRect.before.top;
		const newX = trackedElement.boxRect.after.left;
		const newY = trackedElement.boxRect.after.top;
		
		const oldWidth = trackedElement.boxRect.before.width;
		const newWidth = trackedElement.boxRect.after.width;
		const oldHeight = trackedElement.boxRect.before.height;
		const newHeight = trackedElement.boxRect.after.height;

		// Build accumulating keyframes for ::view-transition-group (and $fakeVTGroup)
		// @NOTE: Do not put `easing` on the keyframes as well as the timing options, or it will double-ease!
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
			// @NOTE: It is safe to use px value in the translate, because we got the values through getBoundingClientRect
			relativeGroupKeyframes = [
				{
					translate: `${oldX - newX}px ${oldY - newY}px`,
					width: `${oldWidth - newWidth}px`,
					height: `${oldHeight - newHeight}px`,
				},
				{
					translate: '0px 0px',
					width: '0px',
					height: '0px',
				},
			];
		}

		// Serialize persistent group styles (e.g. transform-origin for an in-flight entry animation)
		const groupStylesCss = Object.entries(trackedElement.groupStyles)
			.map(([prop, val]) => `${camelToKebab(prop)}: ${val};`)
			.join('\n\t\t\t\t');

		// Position the group pseudo at its final box and disable the UA group animation so our accumulating animations own it
		$injectedCss.textContent += `
			::view-transition-group(${escapedVtName}) {
				animation-name: none;
				animation-duration: ${duration}ms;
				transform: none;
				left: ${newX}px;
				top: ${newY}px;
				width: ${newWidth}px;
				height: ${newHeight}px;
				${groupStylesCss}
			}
		`;

		// For entering/exiting elements, geometric transforms now run on ::view-transition-group via accumulate,
		// so let ::view-transition-new/old(:only-child) handle only the opacity fade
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
		
		// Start the animation on the fake VT Group when debug is enabled
		// @NOTE: We also need this for Chromium, as there we have to copy the animations from
		// this element to the real pseudos
		if (document.querySelector('#show-debug')?.checked || isChromium) {
			trackedElement.$fakeVTGroup.style.left = `${newX}px`;
			trackedElement.$fakeVTGroup.style.top = `${newY}px`;
			trackedElement.$fakeVTGroup.style.width = `${newWidth}px`;
			trackedElement.$fakeVTGroup.style.height = `${newHeight}px`;
			for (const [prop, val] of Object.entries(trackedElement.groupStyles)) {
				trackedElement.$fakeVTGroup.style[prop] = val;
			}
			
			trackedElement.$fakeVTGroup.animate(relativeGroupKeyframes, {
				duration,
				easing,
				fill: 'backwards',
				composite: 'accumulate',
			});
		}
		
		// Not Chromium? Just layer a new animation onto the ::view-transition-group(box)
		// Because the previous animations stick around, accumulating animations works :)
		if (!isChromium) {
			document.documentElement.animate(
				relativeGroupKeyframes,
				{
					duration,
					easing,
					fill: 'backwards',
					composite: 'accumulate',
					pseudoElement: `::view-transition-group(${vtName})`,
				}
			);
		}
		
		// Is Chromium? Put the animation on the faked element and copy it over to the ::view-transition-group(box)
		// This because Chrome has a bug in which old animations dont apply on the ::view-transition-group(box)
		else {
			
			// Cancel all previous accumulated animations on the pseudo
			document.getAnimations().filter(a => {
				return a.effect?.target === document.documentElement &&
					a.effect?.pseudoElement === `::view-transition-group(${vtName})` &&
					a.effect?.composite === 'accumulate';
			}).forEach(a => {
				a.cancel();
			});
			
			// Copy ALL $fakeVTGroup’s animations to the `::view-transition-group(element)` pseudo
			const animations = trackedElement.$fakeVTGroup.getAnimations();
			applyAnimations(animations, document.documentElement, `::view-transition-group(${vtName})`);
		}

		// Animate the fakeVTContents based on non-geometric propsToMonitor (e.g. opacity, backgroundColor)
		const fakeVTContentsKeyframes = [
			{ },
			{ }
		];
		for (const prop of trackedElement.propsToMonitor) {
			if (!geometricProps.includes(prop)) {
				fakeVTContentsKeyframes[0][prop] = trackedElement.propValues.before[prop];
				fakeVTContentsKeyframes[1][prop] = trackedElement.propValues.after[prop];
			}
		}
		
		// Also animate non-geometric entry/exit props (e.g. opacity) on $fakeVTContents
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
		
		// console.log({
		// 	isEntryAnimation: trackedElement.propValues,
		// 	isExitAnimation: trackedElement.propValues
		// });
		// console.log(trackedElement.propValues);
		// console.log(fakeVTGroupKeyframes);
		// console.log(fakeVTContentsKeyframes);
	}
	
	// Cleanup
	t.finished
		.then(() => {
		  // Detect if this transition was skipped or not.
		  // @NOTE: We can’t rely on document.activeViewTransition here, but need a hack
			// @REF: https://github.com/w3c/csswg-drafts/issues/13379
			const wasSkipped = document.querySelector(':active-view-transition') != null;
		
			// The VT finished naturally
			// ~> Clean up all trackedElements
			if (!wasSkipped) {
				for (const { element } of options.elements) {
					const trackedElement = trackedElements.get(element);
					if (!trackedElement) continue;
					
					// Clear the generated fake-vt-* elements
					trackedElement.$fakeVTGroup.remove();
					trackedElement.$fakeVTContents.remove();
					
					// Clear the entry from the WeakMap
					trackedElements.delete(element);
				}

				// Clear the custom CSS
				getInjectedCssElement().textContent = '';
			}
		
			// The VT was skipped
			// ~> Clean up the trackedElements that are present in this VT but not in the new VT
			else {
				// @TODO: Implement this (this will require keepin track of more things)
			}
		
			// Clear the activeViewTransition only if it is still this transition
			if (activeViewTransition === t) {
				activeViewTransition = null;
			}

		})
	;
	
	return t;
}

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

// Applies a set of animations to a specified target
const applyAnimations = (animations, target, pseudoElement = null) => {
	animations.forEach((anim) => {
		if (anim.effect && anim.effect.getKeyframes) {
			const keyframes = anim.effect.getKeyframes();
			const timing = anim.effect.getComputedTiming();

			// Apply the same animation to the target
			const newAnim = target.animate(keyframes, {
				duration: timing.duration,
				iterations: timing.iterations,
				easing: timing.easing,
				delay: timing.delay,
				direction: timing.direction,
				fill: timing.fill,
				composite: anim.effect.composite,
				pseudoElement,
			});

			if (anim.currentTime !== null) {
				newAnim.currentTime = anim.currentTime;
			}
			newAnim.playbackRate = anim.playbackRate;

			newAnim.ready.then(() => {
				if (anim.currentTime !== null) {
					newAnim.currentTime = anim.currentTime;
				}
				newAnim.playbackRate = anim.playbackRate;

				if (anim.playState === "paused") {
					newAnim.pause();
				} else if (anim.playState === "finished") {
					newAnim.finish();
				} else {
					newAnim.play();
				}
			});
		}
	});
};