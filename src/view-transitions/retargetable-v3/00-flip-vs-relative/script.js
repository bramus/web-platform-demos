// CompositeOperation `blend` requires manually applying to Firefox Nightly changes marked with comments "kvndy composite" from https://gitlab.com/kevindoughty/mozilla-unified

const duration = 2.5;
const radius = 25;

function spring(progress) {
	const omega = 15;
	const zeta = 0.5;
	const beta = Math.sqrt(1.0 - zeta * zeta);
	progress = 1 - Math.cos( progress * Math.PI / 2 );
	const value = 1.0 / beta * Math.exp(-zeta * omega * progress) * Math.sin(beta * omega * progress + Math.atan(beta / zeta));
	return 1-value;
};
let easing = "linear(";
const length = 100;
for (let i=0; i<length; i++) {
	if (i) easing += ", ";
	easing += spring(i/length).toFixed(4);
}
easing += ")";

easing = "ease"

let supported = true;
try {
	const test = new KeyframeEffect(null, [], { composite:"blend" });
	if (test.composite !== "blend") supported = false;
} catch(e) {
	supported = false;
}
if (supported) {
	console.log("CompositeOperation blend is supported");
} else {
	console.log("CompositeOperation blend is not supported");
}

const $none = document.getElementById("none");
const $flip = document.getElementById("flip");
const $relative = document.getElementById("relative");
const $blend = document.getElementById("blend");
const $text = document.getElementById("text");

function addDot(x, y, className) {
	const $dot = document.createElement('div');
	$dot.classList.add('dot');
	$dot.classList.add(className);
	$dot.style.left = `${x}px`;
	$dot.style.top = `${y}px`;
	document.documentElement.appendChild($dot);
}

function drag(event) {
	const animated_rect = flip.getBoundingClientRect();
	const old_discrete_x = relative.offsetLeft; // could also use cached values
	const old_discrete_y = relative.offsetTop; // could also use cached values
	const new_discrete_x = Math.floor(event.clientX - radius);
	const new_discrete_y = Math.floor(event.clientY - radius);

	addDot(old_discrete_x, old_discrete_y, 'discrete');
	
	console.log({
		old_discrete_x,
		old_discrete_y,
		new_discrete_x,
		new_discrete_y,
	});

	const zero = "translate3d(0px, 0px, 0px)";
	const flipped = "translate3d("+(animated_rect.x - new_discrete_x)+"px, "+(animated_rect.y - new_discrete_y)+"px, 0px)";
	const delta = "translate3d("+(old_discrete_x - new_discrete_x)+"px, "+(old_discrete_y - new_discrete_y)+"px, 0px)";
	const from = "translate3d("+old_discrete_x+"px, "+old_discrete_y+"px, 0px)";
	const to = "translate3d("+new_discrete_x+"px, "+new_discrete_y+"px, 0px)";
	
	console.log({
		zero,
		flipped,
		delta,
		// from,
		// to,
	})

	if ($none) {
		$none.style.left = new_discrete_x + "px";
		$none.style.top = new_discrete_y + "px";
	}

	if ($flip) {
		$flip.style.left = new_discrete_x + "px";
		$flip.style.top = new_discrete_y + "px";
		const description = [
			{ transform: flipped },
			{ transform: zero }
		];
		const timing = {
			duration: duration * 1000,
			easing: easing,
			fill: "none",
			composite: "replace"
		};
		const effect = new KeyframeEffect($flip, description, timing);
		const animation = new Animation(effect, document.timeline);
		animation.play();
	}

	if ($relative) {
		$relative.style.left = new_discrete_x + "px";
		$relative.style.top = new_discrete_y + "px";
		const description = [
			{ transform: delta },
			{ transform: zero }
		];
		const timing = {
			duration: duration * 1000,
			easing: easing,
			fill: "backwards",
			composite: "accumulate"
		};
		const effect = new KeyframeEffect($relative, description, timing);
		const animation = new Animation(effect, document.timeline);
		animation.play();
		
		console.log($relative.getAnimations().map(a => {
			return {
				timing: a.effect.getComputedTiming(),
				keyframes: a.effect.getKeyframes(),
				composite: a.effect.composite,
				currentTime: a.currentTime,
			}
		}));
	}

	if ($blend && supported) {
		$blend.style.left = new_discrete_x + "px";
		$blend.style.top = new_discrete_y + "px";
		const description = [
			{ transform: from },
			{ transform: to }
		];
		const timing = {
			duration: duration * 1000,
			easing: easing,
			fill: "backwards",
			composite: "blend"
		};
		const effect = new KeyframeEffect($blend, description, timing);
		const animation = new Animation(effect, document.timeline);
		animation.play();
	}

	if ($text.parentNode) {
		$text.parentNode.removeChild($text);
	}
	if (!supported && $blend.parentNode) {
		$blend.parentNode.removeChild($blend);
	}
	document.addEventListener("pointermove", drag);
	document.addEventListener("pointerup", release);
}

function release(e) {
	document.removeEventListener("pointermove", drag);
	document.removeEventListener("pointerup", release);	
}

document.addEventListener("pointerdown", drag);