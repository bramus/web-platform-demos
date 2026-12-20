// Stuff we’ll need
const $box = document.querySelector('.box');
const $fakebox = document.querySelector('.fakebox');
const $clickedbox = document.querySelector('.clickedbox');
const duration = 2000; // @TODO: Get this from the CSS
const easing = "ease"; // @TODO: Get this from the CSS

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

document.addEventListener('click', async (e) => {
	const boxRect = {
		before: null,
		after: null,
	};
	
	// There is an activeViewTransition, get the boxRect from the fakebox that is getting animated
	if (document.activeViewTransition) {
		boxRect.before = $fakebox.getBoundingClientRect();
	}
	// There is no activeViewTransition, get the boxrect info off of the box
	else {
		boxRect.before = $box.getBoundingClientRect();
	}
	
	const oldX = boxRect.before.left;
	const oldY = boxRect.before.top;
	const newX = e.clientX - boxRect.before.width / 2;
	const newY = e.clientY - boxRect.before.height / 2;
	
	$clickedbox.style.left = `${newX}px`;
	$clickedbox.style.top = `${newY}px`;
	
	const t = document.startViewTransition(() => {
		$box.style.left = `${newX}px`;
		$box.style.top = `${newY}px`;
		
		boxRect.after = $box.getBoundingClientRect();
	});
	
	await t.ready;
	
	// $fakebox.animate([
	// 	{ top: `${oldY}px`, left: `${oldX}px` },
	// 	{ top: `${newY}px`, left: `${newX}px` },
	// ], {
	// 	duration,
	// 	easing,
	// 	fill: 'forwards',
	// });
	
	// Animate the fake box
	// Technique by https://codepen.io/kvndy/pen/OJKxYvM
	// Note we animate transform + left + top as well to force it on the VT pseudos
	$fakebox.animate([
		{ transform: 'none', left: `${newX}px`, top: `${newY}px`, translate: `${oldX - newX}px ${oldY - newY}px` },
		{ transform: 'none', left: `${newX}px`, top: `${newY}px`, translate: `0px 0px` },
	], {
		duration,
		easing,
		fill: 'none',
		composite: 'replace',
	});
	
	// Copy the fake box’s animations to the `::view-transition-group(box)` pseudo
	const animations = $fakebox.getAnimations();
	applyAnimations(animations, document.documentElement, '::view-transition-group(box)');
});