const $box = document.querySelector('#box');
const $debugBoxBefore = document.querySelector('.box--debug#before');
const $debugBoxAfter = document.querySelector('.box--debug#after');
const $dump = document.querySelector('#dump');

const timeout = (ms) => {
  return new Promise(resolve => setTimeout(resolve, ms));
}

const debugBox = ($elem, boxValues) => {
  $elem.style.left = boxValues.left;
  $elem.style.top = boxValues.top;
  $elem.style.width = boxValues.width;
  $elem.style.height = boxValues.height;
}

const randomInt = (max) => {
  return Math.floor(Math.random() * max)
}

document.addEventListener('click', async (e) => {

	const hasActiveViewTransition = !!document.activeViewTransition;

	const propsToMonitor = ['top', 'left', 'width', 'height'];
	
	const propValues = {
		before: {},
		after: {},
	};

	if (hasActiveViewTransition) {
		// Get the group pseudo
		const groupPseudo = document.documentElement.pseudo('::view-transition-group(box)');

		// Unfortunately this does not work:
		//   const beforeStyles = window.getComputedStyle(groupPseudo);
		// Nor this:
		//   const boundingRect = groupPseudo.getBoundingClientRect();
		// So we need a different way to extract the group’s position and size,
		// namely GeometryUtils.
		const groupPseudoBounds = groupPseudo.getBoxQuads()[0].getBounds();
		for (const prop of propsToMonitor) {
			propValues.before[prop] = `${groupPseudoBounds[prop]}px`;
		}

		// Skip the activeViewTransition
		document.activeViewTransition.skipTransition();

		// Commit the values to the actual element so that it ends up
		// being positioned at the location where the group pseudo was
		// at the time of interruption
		for (const prop of propsToMonitor) {
			$box.style[prop] = propValues.before[prop];
		}
		
	} else {
		const beforeStyles = window.getComputedStyle($box);
		for (const prop of propsToMonitor) {
			propValues.before[prop] = beforeStyles.getPropertyValue(prop);
		}
	}

	const newSize = randomInt(64);
	propValues.after.left = `${e.clientX}px`;
	propValues.after.top = `${e.clientY}px`;
	propValues.after.width = `${newSize}px`;
	propValues.after.height = `${newSize}px`;

	const update = () => {
		for (const prop of propsToMonitor) {
			$box.style[prop] = propValues.after[prop];
		}
	};
	const t = document.startViewTransition(update);
	
	// Debug
	$dump.innerText = JSON.stringify({
		propValues,
	}, null, 4);
	debugBox($debugBoxBefore, propValues.before);
	debugBox($debugBoxAfter, propValues.after);
});