/************************************************
 * RETARGETABLE VIEW TRANSITIONS DEMO
 ************************************************/

document.querySelector('button#add').addEventListener('click', (e) => {
	
	// Create new element to insert
	const $newBox = document.createElement('div');
	$newBox.classList.add('box');
	$newBox.style.viewTransitionName = `box-${window.crypto.randomUUID()}`;
	$newBox.style.order = document.querySelectorAll('.wrapper > .box').length; // Make sure it’s last
	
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
	const propsToMonitor = ['scale', 'opacity', 'translate'];
	const $boxes = document.querySelectorAll('.wrapper > .box');
	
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
			duration: 2500,
			easing: "ease",
		},
		update: mutateTheDOM,
	});
});

document.querySelector('button#reset').addEventListener('click', (e) => {
	document.querySelectorAll('.wrapper .box:not(.box:first-child)').forEach($box => {
		$box.remove();
	});
});

/************************************************
 * DEMO UTILITY FUNCTIONS
 ************************************************/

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

// Geometric properties whose mid-flight effect is absorbed into $fakeVTGroup's bounding box on retargeting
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
				
				// The last known View Transition Name, needed to sniff out entry animations and to use for exit animations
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

				// The fake pseudos
				$fakeVTGroup,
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
			
			// Store the before box and styles (while animations are still paused so rect & computed styles reflect mid-flight state)
			trackedElement.boxRect.before = trackedElement.$fakeVTContents.getBoundingClientRect();
			trackedElement.styles.before = getComputedStyle(trackedElement.$fakeVTContents);

			// Store old values for all props BEFORE cancelling/resetting $fakeVTContents
			for (const prop of trackedElement.propsToMonitor) {
				trackedElement.propValues.before[prop] = trackedElement.styles.before[prop];
			}

			// Cancel old animations on $fakeVTContents so they don’t keep overriding inline styles
			contentsAnimations.forEach(animation => animation.cancel());

			// Clear geometric styles on $fakeVTContents since they are now baked into boxRect.before (animated on $fakeVTGroup)
			for (const prop of geometricProps) {
				trackedElement.$fakeVTContents.style[prop] = '';
			}
			trackedElement.$fakeVTContents.style.transformOrigin = '';
			
			// Now copy non-geometric styles (e.g. opacity, backgroundColor) onto the real element,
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

			// Store old values for all props
			for (const prop of trackedElement.propsToMonitor) {
				trackedElement.propValues.before[prop] = trackedElement.styles.before[prop];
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
		types: options.types,
	});
	
	// Wait for the updateCallback to be done
	await t.updateCallbackDone;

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
		
		// Make sure the “normal” non-geometric values are set on element so that the committed values
		// from the animations don’t override what is expected.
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
		
		// Store new values for all props
		// @TODO: Do we need to get some from the boxRect?
		for (const prop of trackedElement.propsToMonitor) {
			trackedElement.propValues.after[prop] = trackedElement.styles.after[prop];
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
		
		// Animate the fakeVTGroup
		// @NOTE: We rely only the boxRects for this
		const oldX = trackedElement.boxRect.before.left;
		const oldY = trackedElement.boxRect.before.top;
		const newX = trackedElement.boxRect.after.left;
		const newY = trackedElement.boxRect.after.top;
		
		const oldWidth = trackedElement.boxRect.before.width;
		const newWidth = trackedElement.boxRect.after.width;
		const oldHeight = trackedElement.boxRect.before.height;
		const newHeight = trackedElement.boxRect.after.height;

		// Cancel previous replace animations on $fakeVTGroup so they don’t pile up
		trackedElement.$fakeVTGroup.getAnimations().forEach(a => a.cancel());

		// @NOTE: It is safe to use px value in the translate, because we got the values through getBoundingClientRect
		const fakeVTGroupKeyframes = [
			{ width: `${oldWidth}px`, height: `${oldHeight}px`, transform: 'none', left: `${newX}px`, top: `${newY}px`, translate: `${oldX - newX}px ${oldY - newY}px` },
			{ width: `${newWidth}px`, height: `${newHeight}px`, transform: 'none', left: `${newX}px`, top: `${newY}px`, translate: `0px 0px` },
		];
		trackedElement.$fakeVTGroup.animate(fakeVTGroupKeyframes, {
			duration,
			easing,
			fill: 'forwards',
			composite: 'replace',
		});

		// Copy ALL $fakeVTGroup’s animations to the `::view-transition-group(element)` pseudo
		trackedElement.lastKnownViewTransitionName = trackedElement.styles.after.viewTransitionName; // @NOTE: Always get it from the after, because we don’t always read before stuff from the OG element
		const pseudoSelector = `::view-transition-group(${trackedElement.lastKnownViewTransitionName})`;

		// Cancel any previous WAAPI animations on the pseudo so they don’t pile up
		document.getAnimations().filter(a => {
			return a.effect?.target === document.documentElement &&
				a.effect?.pseudoElement === pseudoSelector &&
				!a.animationName;
		}).forEach(a => a.cancel());

		const animations = trackedElement.$fakeVTGroup.getAnimations();
		applyAnimations(
			animations,
			document.documentElement,
			pseudoSelector
		);

		// Animate the fakeVTContents based on non-geometric propsToMonitor
		// (geometric props like scale/translate from a prior entry animation are already baked into $fakeVTGroup’s rect)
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
		
		// Also animate the props that are getting animated on the old/new pseudos
		if (trackedElement.isEntryAnimation && trackedElement.entryExitAnimations?.entry) {
			if (trackedElement.entryExitAnimations.entry.from) {
				for (const [prop, val] of Object.entries(trackedElement.entryExitAnimations.entry.from)) {
					fakeVTContentsKeyframes[0][prop] = val;
				}
			}
			if (trackedElement.entryExitAnimations.entry.to) {
				for (const [prop, val] of Object.entries(trackedElement.entryExitAnimations.entry.to)) {
					fakeVTContentsKeyframes[1][prop] = val;
				}
			}
			if (trackedElement.entryExitAnimations.entry.styles) {
				for (const [prop, val] of Object.entries(trackedElement.entryExitAnimations.entry.styles)) {
					trackedElement.$fakeVTContents.style[prop] = val;
				}
			}
		}
		if (trackedElement.isExitAnimation && trackedElement.entryExitAnimations?.exit) {
			if (trackedElement.entryExitAnimations.exit.from) {
				for (const [prop, val] of Object.entries(trackedElement.entryExitAnimations.exit.from)) {
					fakeVTContentsKeyframes[0][prop] = val;
				}
			}
			if (trackedElement.entryExitAnimations.exit.to) {
				for (const [prop, val] of Object.entries(trackedElement.entryExitAnimations.exit.to)) {
					fakeVTContentsKeyframes[1][prop] = val;
				}
			}
			if (trackedElement.entryExitAnimations.exit.styles) {
				for (const [prop, val] of Object.entries(trackedElement.entryExitAnimations.exit.styles)) {
					trackedElement.$fakeVTContents.style[prop] = val;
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

// Converts kebab-case to camelCase
const kebabToCamel = (str) => {
  return str.replace(/-([a-z])/g, (match, letter) => letter.toUpperCase());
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