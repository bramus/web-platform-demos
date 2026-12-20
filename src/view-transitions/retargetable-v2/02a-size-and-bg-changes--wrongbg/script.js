// Stuff we’ll need
const $box = document.querySelector('.box');
const $fakebox = document.querySelector('.fakebox');
const $clickedbox = document.querySelector('.clickedbox');
const duration = 2000; // @TODO: Get this from the CSS
const easing = "ease"; // @TODO: Get this from the CSS

// @TODO: Check out how well this technique plays nice with transform and translate being animated
const propsToMonitor = [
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
	
	// Always track left and top
	if (!propsToMonitor.includes('left')) {
		propsToMonitor.push('left');
	}
	if (!propsToMonitor.includes('top')) {
		propsToMonitor.push('top');
	}
	
	// Convert all props to camelCase
	for (const i in propsToMonitor) {
		let prop = propsToMonitor[i];
		if ((prop).includes('-')) {
			propsToMonitor[i] = kebabToCamel(prop);
		}
	}
	
	// There is an activeViewTransition, get the boxRect and styles from the fakebox that is getting animated
	if (document.activeViewTransition) {
		
		// Make sure the mid-flight animations values are committed before reading the styles
		$fakebox.getAnimations().forEach(animation => {
			animation.pause();
			animation.commitStyles();
		});
		
		// Store the before box and styles
		boxRect.before = $fakebox.getBoundingClientRect();
		styles.before = getComputedStyle($fakebox);
		
		// Now copy those styles onto the real element, so that the next snapshot can be correct
		// @TODO: Loop over propsToMonitor here … but that would require splitting the propsToMonitor into two parts: one for the position (including left and right) and one set with actual propsToMonitor
		$box.style.width = styles.before.width;
		$box.style.backgroundColor = styles.before.backgroundColor;
	}
	// There is no activeViewTransition, get the boxrect info off of the box
	else {
		boxRect.before = $box.getBoundingClientRect();
		styles.before = getComputedStyle($box);
	}
	console.log(styles.before.backgroundColor);
	
	// Store old values
	for (const prop of propsToMonitor) {
		// Values related to the bounding rect get read from the boxRect
		if (['width', 'height', 'top', 'left', 'bottom', 'right'].includes(prop)) {
			propValues.before[prop] = `${boxRect.before[prop]}px`;
		}
		// Other values get read from the style
		else {
			propValues.before[prop] = styles.before[prop];
		}
	}
	
	// Generate new values
	propValues.after.left = `${e.clientX - boxRect.before.width / 2}px`;
	propValues.after.top = `${e.clientY - boxRect.before.height / 2}px`;
	propValues.after.width = `${randomNumber(32, 100)}px`;
	propValues.after.backgroundColor = randomColor();
	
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
		
		// Record the after position and styles
		// @NOTE: The styles are not really needed …
		boxRect.after = $box.getBoundingClientRect();
		styles.after = getComputedStyle($box);
	});
	
	await t.ready;
	
	console.log(styles.after.backgroundColor);
	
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
		fill: 'forwards',
		composite: 'replace',
	});
	
	// Copy the fake box’s animations to the `::view-transition-group(box)` pseudo
	// @NOTE: The `::view-transition-group(box)` pseudo should only get dimensional-related info
	// so we filter out all other properties first when copying the animations to it.
	const animations = $fakebox.getAnimations();
	
	// console.log($fakebox.getAnimations()[animations.length - 1].effect.getKeyframes()[0].backgroundColor);
	
	// Filter out non-boundingbox-related props first
	// @FIXME: This also affects the animation the $fakebox
	// Since we cannot clone the effect, this would require using two fake boxes:
	// - One that animates the dimensions
	// - One with the propsToMonitor animations
	// TIP: If you comment out this block, you seen that the background-color is correct
	animations.forEach(anim => {
		const keyframes = anim.effect.getKeyframes();
		for (const keyframe of keyframes) {
			for (const prop in keyframe) {
				if (!['transform', 'translate', 'width', 'height', 'top', 'left', 'bottom', 'right'].includes(prop)) {
					delete keyframe[prop];
				}
			}
		}
		anim.effect.setKeyframes(keyframes);
	});
	
	// console.log($fakebox.getAnimations()[animations.length - 1].effect.getKeyframes()[0].backgroundColor);
	
	applyAnimations(animations, document.documentElement, '::view-transition-group(box)');
});

