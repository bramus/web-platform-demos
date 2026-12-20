/************************************************
 * RETARGETABLE VIEW TRANSITIONS DEMO
 ************************************************/

document.querySelector('button').addEventListener('click', (e) => {
	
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
	startRetargetableViewTransition({
		elements: [
			{
				element: document.querySelector('#box_a'),
				propsToMonitor: ['background-color', 'order'],
			}, {
				element: document.querySelector('#box_b'),
				propsToMonitor: ['background-color', 'order'],
			}, {
				element: document.querySelector('#box_c'),
				propsToMonitor: ['background-color', 'order'],
			}, {
				element: document.querySelector('#box_d'),
				propsToMonitor: ['background-color', 'order'],
			}, {
				element: document.querySelector('#box_e'),
				propsToMonitor: ['background-color', 'order'],
			}, {
				element: document.querySelector('#box_f'),
				propsToMonitor: ['background-color', 'order'],
			}
		],
		animation: {
			duration: 1000,
			easing: "ease",
		},
		update: mutateTheDOM,
	})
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
	return `#${randomNumber(0, 16777215).toString(16)}`;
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
 * RETARGETABLE VIEW TRANSISIONS CORE LOGIC
 ************************************************/

// Global props for retargetable View Transitions
const trackedElements = new WeakMap();
let activeViewTransition = null; // @NOTE: We manually track the active View Transitions instead of relying on `document.activeViewTransition` (which is not supported by all browsers).

const startRetargetableViewTransition = async (options) => {
	
	// Store all trackedElements and initialize their properties
	for (const { element, propsToMonitor } of options.elements) {
		
		// Not inited yet
		// ~> Set the trackedElements data
		if (!trackedElements.has(element)) {
			// Create fake group and fake contents elements
			const $fakeVTGroup = document.createElement('div');
			$fakeVTGroup.style.position = 'fixed';
			$fakeVTGroup.style.visibility = 'hidden';
			$fakeVTGroup.classList.add('fake-vt-group');
			$fakeVTGroup.setAttribute('inert', 'inert');
			document.body.appendChild($fakeVTGroup);
			
			const $fakeVTContents = document.createElement('div');
			$fakeVTContents.style.height = 'stretch';
			$fakeVTContents.style.width = 'stretch';
			$fakeVTContents.setAttribute('inert', 'inert');
			$fakeVTGroup.appendChild($fakeVTContents);

			// Store it all for future reference
			trackedElements.set(element, {
				// The Style Properties to monitor
				// We convert them from kebab-case to camelCase because that’s what JS needs
				propsToMonitor: propsToMonitor.map((p) => {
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

				// The before and after values of the styles applied to the element
				// This is sourced from the real element, or from the mid-flight faked group
				propValues: {
					before: {},
					after: {},
				},

				// The fake pseudos
				$fakeVTGroup,
				$fakeVTContents,
			});
		}
		
		// Already inited
		// ~> Reset some of the data
		else {
			const trackedElement = trackedElements.get(element);
			
			// @TODO: Verify that the propsToMonitor have not changed
			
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
	
	// For each element
	for (const { element } of options.elements) {
		const trackedElement = trackedElements.get(element);
	
		// There is an activeViewTransition, get the boxRect and styles from the fakebox that is getting animated
		if (activeViewTransition) {
			// Make sure the mid-flight animations values are committed before reading the styles
			trackedElement.$fakeVTContents.getAnimations().forEach(animation => {
				animation.pause();
				animation.commitStyles();
			});

			// Store the before box and styles
			trackedElement.boxRect.before = trackedElement.$fakeVTGroup.getBoundingClientRect();
			trackedElement.styles.before = getComputedStyle(trackedElement.$fakeVTContents);

			// Now copy those styles onto the real element, so that the next snapshot can be correct
			for (const prop of trackedElement.propsToMonitor) {
				element.style[prop] = trackedElement.styles.before[prop];
			}
		}

		// There is no activeViewTransition, get the boxrect and styles from the real element
		else {
			trackedElement.boxRect.before = element.getBoundingClientRect();
			trackedElement.styles.before = getComputedStyle(element);
		}
		
		// Store old values for all props
		// @TODO: Do we need to get some from the boxRect?
		for (const prop of trackedElement.propsToMonitor) {
			trackedElement.propValues.before[prop] = trackedElement.styles.before[prop];
		}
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
	
	// For each element
	for (const { element } of options.elements) {
		const trackedElement = trackedElements.get(element);
		
		// Record the after position and styles
		trackedElement.boxRect.after = element.getBoundingClientRect();
		trackedElement.styles.after = getComputedStyle(element);
		
		// Store new values for all props
		// @TODO: Do we need to get some from the boxRect?
		for (const prop of trackedElement.propsToMonitor) {
			trackedElement.propValues.after[prop] = trackedElement.styles.after[prop];
		}
	}
	
	// Wait for the snapshots to have been taken
	await t.ready;
	
	// For each element
	for (const { element } of options.elements) {
		const trackedElement = trackedElements.get(element);
		
		// Extract animation props
		const { easing, duration } = options.animation;
		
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
		const animations = trackedElement.$fakeVTGroup.getAnimations();
		const vtName = trackedElement.styles.after.viewTransitionName; // @NOTE: Always get it from the after, because we don’t always read before stuff from the OG element
		applyAnimations(animations, document.documentElement, `::view-transition-group(${vtName})`);

		// Animate the fakeVTContents based on propsToMonitor
		const fakeVTContentsKeyframes = [
			{ },
			{ }
		];
		for (const prop of trackedElement.propsToMonitor) {
			fakeVTContentsKeyframes[0][prop] = trackedElement.propValues.before[prop];
			fakeVTContentsKeyframes[1][prop] = trackedElement.propValues.after[prop];
		}
		trackedElement.$fakeVTContents.animate(fakeVTContentsKeyframes, {
			duration,
			easing,
			fill: 'forwards',
			composite: 'replace',
		});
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
					
					// Clear the generated fake-vt-* elements
					trackedElement.$fakeVTGroup.remove();
					trackedElement.$fakeVTContents.remove()
					
					// Clear the entry from the WeakMap
					trackedElements.delete(element);
				}				
			}
		
			// The VT was skipped
			// ~> Clean up the trackedElements that are present in this VT but not in the new VT
			else {
				// @TODO: Implement this (this will require keepin track of more things)
			}
		
			// Clear the activeViewTransition
			activeViewTransition = null;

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

			newAnim.ready.then(() => {
				newAnim.currentTime = anim.currentTime;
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