// const debugLine = (rangePart, rangeValue, topOrBottom, offset, color) => {
// 	const $line = document.createElement('div');
// 	$line.classList.add('debug-line');
// 	$line.classList.add(rangePart);
	
// 	$line.dataset.label = `${rangePart}: ${rangeValue}`;
// 	$line.dataset.topOrBottom = topOrBottom;
// 	$line.dataset.offset = offset;
// 	$line.dataset.color = color;
	
// 	$line.style[topOrBottom] = offset;
	
// 	document.body.appendChild($line);
// }

// if (CSS.supports('timeline-trigger-name: --t')) {
// 	debugLine('trigger-activation-range-start', 'contain 25%', 'bottom', 'calc((100svh - 200px) * 0.25)', 'blue');
// 	debugLine('trigger-activation-range-end', 'contain 75%', 'top', 'calc((100svh - 200px) * 0.25)', 'blue');
// 	debugLine('trigger-active-range-start', 'entry 75%', 'bottom', 'calc(200px / 4 * 3)', 'green');
// 	debugLine('trigger-active-range-end', 'exit 25%', 'top', 'calc(200px / 4 * 3)', 'green');
// }

const debugLine = (rangePart, rangeValue, topOrBottom, offset, subjectSize, color) => {
	const $line = document.createElement('div');
	$line.classList.add('debug-line');
	$line.classList.add(rangePart);
	
	$line.dataset.label = `${rangePart}: ${rangeValue}`;
	$line.dataset.topOrBottom = topOrBottom;
	$line.dataset.offset = offset;
	$line.dataset.color = color;
	$line.dataset.width = subjectSize[0];
	$line.dataset.height = subjectSize[1];
	
	$line.style[topOrBottom] = offset;
	
	document.body.appendChild($line);
}

if (CSS.supports('timeline-trigger-name: --t')) {
	debugLine('trigger-activation-range-start', 'contain 25%', 'bottom', 'calc((100svh - 200px) * 0.25)', ['200px', '200px'], 'blue');
	debugLine('trigger-activation-range-end', 'contain 75%', 'top', 'calc((100svh - 200px) * 0.25)', ['200px', '200px'], 'blue');
	debugLine('trigger-active-range-start', 'entry 105%', 'bottom', 'calc((200px * 1.05) - 200px)', ['200px', '200px'], 'green');
	debugLine('trigger-active-range-end', 'exit -5%', 'top', 'calc((200px * 1.05) - 200px)', ['200px', '200px'], 'green');
}