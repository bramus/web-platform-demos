// Stuff we’ll need
const $box = document.querySelector('.box');
const $fakebox = document.querySelector('.fakebox');
const $clickedbox = document.querySelector('.clickedbox');
const duration = 2000; // @TODO: Get this from the CSS
const easing = "ease"; // @TODO: Get this from the CSS

// @TODO: Check out how well this technique plays nice with transform and translate being animated
// @NOTE: left and top are always monitored (and injected later on)
const propsToMonitor = [
	'width',
];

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

document.addEventListener('click', async (e) => {
	const boxRect = {
		before: null,
		after: null,
	};
	
	const propValues = {
		before: {},
		after: {},
	};
	
	// Always track left and top
	if (!propsToMonitor.includes('left')) {
		propsToMonitor.push('left');
	}
	if (!propsToMonitor.includes('top')) {
		propsToMonitor.push('top');
	}
	
	// There is an activeViewTransition, get the boxRect from the fakebox that is getting animated
	if (document.activeViewTransition) {
		boxRect.before = $fakebox.getBoundingClientRect();
	}
	// There is no activeViewTransition, get the boxrect info off of the box
	else {
		boxRect.before = $box.getBoundingClientRect();
	}
	
	// Store old values
	for (const prop of propsToMonitor) {
		// @TODO: Some values need to be gotten from the computedStyle
		// @TODO: Not all values are px
		propValues.before[prop] = `${boxRect.before[prop]}px`;
	}
	
	// Generate new values
	propValues.after.left = `${e.clientX - boxRect.before.width / 2}px`;
	propValues.after.top = `${e.clientY - boxRect.before.height / 2}px`;
	propValues.after.width = `${randomNumber(32, 100)}px`;
	
	// (debugging) Apply new values onto the clicked position dot
	for (const prop of propsToMonitor) {
		$clickedbox.style[prop] = propValues.after[prop];
	}
	
	// Start a VT and …
	const t = document.startViewTransition(() => {
		// Apply the new values onto the box
		for (const prop of propsToMonitor) {
			$box.style[prop] = propValues.after[prop];
		}
		
		// Record the after position
		boxRect.after = $box.getBoundingClientRect();
	});
	
	await t.ready;
	
	// Base keyframes
	// @NOTE: It is safe to use px value in the translate, because we got the values through getBoundingClientRect
	const keyframes = [
		{ transform: 'none', translate: `${parseFloat(propValues.before.left) - parseFloat(propValues.after.left)}px ${parseFloat(propValues.before.top) - parseFloat(propValues.after.top)}px` },
		{ transform: 'none', translate: `0px 0px` },
	];
	
	// Inject props onto keyframes
	for (const prop of propsToMonitor) {
		// For left and right we us the new values (because we FLIP)
		if (['left', 'top'].includes(prop)) {
			keyframes[0][prop] = propValues.after[prop];
		} else {
			keyframes[0][prop] = propValues.before[prop];
		}
		keyframes[1][prop] = propValues.after[prop];
	}
	
	$fakebox.animate(keyframes, {
		duration,
		easing,
		fill: 'none',
		composite: 'replace',
	});
	
	// Copy the fake box’s animations to the `::view-transition-group(box)` pseudo
	const animations = $fakebox.getAnimations();
	applyAnimations(animations, document.documentElement, '::view-transition-group(box)');
});

