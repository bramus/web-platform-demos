// Stuff we’ll need
const $box = document.querySelector('.box');
const $clickedbox = document.querySelector('.clickedbox');
const useViewTransition = true;
const isChromium = window.navigator.userAgentData?.brands?.find(b => b.brand === 'Chromium');

// Make sure vt-group is visible
if (useViewTransition === false) {
	document.querySelector('.fake-vt-group').style.visibility = 'visible';
}

// @TODO: CHECK IF THIS PLAYS NICE WITH THE SCB

// We fake the VT group and the VT contents because when a VT gets interrupted,
// we need access to the intermediate values at the time of the interruption.
// Because we cannot do things like a getBoundingClientRect on a pseudo-element,
// we duplicate:
//
// - The Group’s animation on a faked VT Group
// - The Conntent’s animation (such as a background-color fading) on a faked VT contents.
//
// The reason we split this up over two elements, is because we need to copy
// only the position-related animation onto the ::v-t-g() pseudo.
const $fakeVTGroup = document.querySelector('.fake-vt-group');
const $fakeVTContents = document.querySelector('.fake-vt-contents');

const duration = parseInt(getComputedStyle(document.documentElement).getPropertyValue('--duration-in-ms')); // @TODO: Read this from the CSS targeting the ::group
const easing = "ease"; // @TODO: Read this from the CSS targeting the ::group

const propsToMonitor = [
	'top',
	'left',
	'width',
	'background-color',
];

// Converts kebab-case to camelCase
const kebabToCamel = (str) => {
  return str.replace(/-([a-z])/g, (match, letter) => letter.toUpperCase());
};

// Converts camelCase to kebab-case
const camelToKebab = (str) => {
  return str.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`);
};

// Applies animations to a specified target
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

// Get a random number between a given min and max
const randomNumber = (min, max) => {
  return Math.floor(Math.random() * (max - min + 1) + min);
}

// Get a random hex color
const randomColor = () => {
	return `#${randomNumber(0, 16777215).toString(16)}`;
}

document.addEventListener('click', async (e) => {
	// This will store the before and after boundingbox of the element
	// This is sourced from the real element, or from the mid-flight faked group
	const boxRect = {
		before: null,
		after: null,
	};
	
	// This will store the before and after styles of the element
	// This is sourced from the real element, or from the mid-flight faked group
	const styles = {
		before: null,
		after: null, // @NOTE: Storing this can be done, but it’s not used throughout the code
	}
	
	// This will store the before and after values of the styles applied to the element
	// This is sourced from the real element, or from the mid-flight faked group
	const propValues = {
		before: {},
		after: {},
	};
	
	// Convert all props to camelCase
	for (const i in propsToMonitor) {
		let prop = propsToMonitor[i];
		if ((prop).includes('-')) {
			propsToMonitor[i] = kebabToCamel(prop);
		}
	}
	
	// There is an activeViewTransition, get the boxRect and styles from the fakebox that is getting animated
	if (document.activeViewTransition || $fakeVTContents.getAnimations().length) {
		// Make sure the mid-flight animations values are committed before reading the styles
		$fakeVTContents.getAnimations().forEach(animation => {
			animation.pause();
			animation.commitStyles();
		});
		
		// Store the before box and styles
		boxRect.before = $box.getBoundingClientRect(); // Because of ACCUMULATE, we need the REAL element’s position
		styles.before = getComputedStyle($fakeVTContents);
		
		// Now copy those styles onto the real element, so that the next snapshot can be correct
		for (const prop of propsToMonitor) {
			$box.style[prop] = styles.before[prop];
		}
	}
	// There is no activeViewTransition, get the boxrect and styles from the real element
	else {
		boxRect.before = $box.getBoundingClientRect();
		styles.before = getComputedStyle($box);
	}
	
	// Store old values for all props
	// @TODO: Do we need to get some from the boxRect?
	for (const prop of propsToMonitor) {
		propValues.before[prop] = styles.before[prop];
	}
	
	// Generate new values
	propValues.after.left = `${e.clientX}px`;
	propValues.after.top = `${e.clientY}px`;
	propValues.after.width = `${randomNumber(32, 100)}px`;
	propValues.after.backgroundColor = randomColor();
	
	// (debugging) Apply new values onto the clicked position dot
	for (const prop of propsToMonitor) {
		if (['transform', 'translate', 'width', 'height', 'top', 'left', 'bottom', 'right'].includes(prop)) {
			$clickedbox.style[prop] = propValues.after[prop];
		}
	}
	
	// Start a VT and …
	const update = () => {
		// Apply the new values onto the box
		for (const prop of propsToMonitor) {
			$box.style[prop] = propValues.after[prop];
		}
		
		// Record the after position and styles
		// @NOTE: The styles are not really needed …
		boxRect.after = $box.getBoundingClientRect();
		styles.after = getComputedStyle($box);
	};
	
	let t;
	if (useViewTransition) {
		t = document.startViewTransition(update);
		await t.updateCallbackDone;
	} else {
		update();
	}
	
	// Animate the fakeVTGroup
	// @NOTE: We rely only the boxRects for this
	const oldX = boxRect.before.left;
	const oldY = boxRect.before.top;
	const newX = boxRect.after.left;
	const newY = boxRect.after.top;
	
	// @NOTE: It is safe to use px value in the translate, because we got the values through getBoundingClientRect
	// @TODO: Apparently I needed to add easing here? Is this needed?
	const relativeGroupKeyframes = [
		{ composite: "accumulate", easing: "ease", translate: `${oldX - newX}px ${oldY - newY}px` },
		{ composite: "accumulate", easing: "ease", translate: `0px 0px` },
	];
	
	// Start the animation on the fake VT Group
	if (!useViewTransition) {
			$fakeVTGroup.style.left = `${newX}px`;
			$fakeVTGroup.style.top = `${newY}px`;
			$fakeVTGroup.animate(relativeGroupKeyframes, {
				duration,
				easing,
				fill: 'backwards',
				composite: 'accumulate',
			});
	}
	
	// Start the animation using a View Transition
	if (useViewTransition) {
		// Make sure snapshots are ready
		await t.ready;
		
		// // Set left and right on the pseudo (using a custom prop)
		document.documentElement.style.setProperty('--left', `${newX}px`);
		document.documentElement.style.setProperty('--top', `${newY}px`);
// 		document.querySelector('#injectedcss').innerText = `
// ::view-transition-group(box) {
// 	left: ${newX}px;
// 	top: ${newY}px;
// }`;
		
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
					pseudoElement: '::view-transition-group(box)',
				}
			);
		}
		
		// Is Chromium? Put the animation on the faked element and copy it over to the ::view-transition-group(box)
		// This because Chrome has a bug in which old animations dont apply on the ::view-transition-group(box)
		else {
			
			// document.getAnimations().filter(a => {
			// 	return a.effect.target === document.documentElement &&
			// 		a.effect.pseudoElement === '::view-transition-group(box)' &&
			// 		a.effect.composite === 'accumulate'
			// }).forEach(a => {
			// 	a.cancel();
			// });
			
			// Start the animation on the fake VT Group
			$fakeVTGroup.style.left = `${newX}px`;
			$fakeVTGroup.style.top = `${newY}px`;
			$fakeVTGroup.animate(relativeGroupKeyframes, {
				duration,
				easing,
				fill: 'backwards',
				composite: 'accumulate',
			});
			
			// Copy ALL $fakeVTGroup’s animations to the `::view-transition-group(box)` pseudo
			const animations = $fakeVTGroup.getAnimations();
			applyAnimations(animations, document.documentElement, '::view-transition-group(box)');
		}
	}
	
	// logAnimations(document.getAnimations().filter(a => {
	// 	return a.effect.target === document.documentElement &&
	// 	a.effect.pseudoElement === '::view-transition-group(box)'
	// }));
	
	// Animate the fakeVTContents based on propsToMonitor
	const fakeVTContentsKeyframes = [
		{ },
		{ }
	];
	for (const prop of propsToMonitor) {
		fakeVTContentsKeyframes[0][prop] = propValues.before[prop];
		fakeVTContentsKeyframes[1][prop] = propValues.after[prop];
	}
	
	$fakeVTContents.animate(fakeVTContentsKeyframes, {
		duration,
		easing,
		fill: 'forwards',
		composite: 'replace',
	});
});

const logAnimations = (animations) => {
	console.log(animations.map(a => {
		return {
			timing: a.effect.getComputedTiming(),
			keyframes: a.effect.getKeyframes(),
			composite: a.effect.composite,
			currentTime: a.currentTime,
		}
	}));
}