const dimensionsEl = document.getElementById('live-dimensions');
const stickerMainEl = document.querySelector('#best-viewed-sticker .sticker-main');

function updateDimensions() {
	const width = Math.round(window.innerWidth);
	const height = Math.round(window.innerHeight);
	const formatted = `${width} × ${height}`;

	if (dimensionsEl) {
		dimensionsEl.textContent = formatted;
	}

	if (stickerMainEl) {
		let modeLabel = `${formatted} · IE 6.0`;
		try {
			const parentSize = window.parent?.document?.getElementById('ie-window')?.dataset?.size;
			if (parentSize === '800x600') {
				modeLabel = '800 × 600 · IE 6.0';
			} else if (parentSize === '1024x768') {
				modeLabel = '1024 × 768 · IE 6.0';
			} else if (parentSize === 'fit') {
				modeLabel = 'FIT SCREEN · IE 6.0';
			}
		} catch {
			// Standalone open fallback
		}
		stickerMainEl.textContent = modeLabel;
	}
}

updateDimensions();
window.addEventListener('resize', updateDimensions, { passive: true });
