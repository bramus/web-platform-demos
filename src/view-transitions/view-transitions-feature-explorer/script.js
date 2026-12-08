const main = document.querySelector('main');
const browsersList = document.querySelector('.browsers');
const listView = document.querySelector('.list-view');
const tableView = document.querySelector('.table-view');
const toggleButtons = document.querySelectorAll('.view-toggle button[data-view]');

const WEBSTATUS_API = 'https://api.webstatus.dev/v1/features/';
const SVG_NS = 'http://www.w3.org/2000/svg';
const VALID_BASELINE_STATUSES = new Set(['widely', 'newly', 'limited']);
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

// Official Baseline icon paths from https://github.com/web-platform-dx/baseline-status/blob/main/baseline-icon.js
const BASELINE_ICON_PATHS = {
	limited: [
		{ fill: 'var(--baseline-icon-limited-front)', d: 'M10 0L16 6L14 8L8 2L10 0Z' },
		{ fill: 'var(--baseline-icon-limited-front)', d: 'M22 12L20 14L26 20L28 18L22 12Z' },
		{ fill: 'var(--baseline-icon-limited-front)', d: 'M26 0L28 2L10 20L8 18L26 0Z' },
		{ fill: 'var(--baseline-icon-limited-back)', d: 'M8 2L10 4L4 10L10 16L8 18L0 10L8 2Z' },
		{ fill: 'var(--baseline-icon-limited-back)', d: 'M28 2L36 10L28 18L26 16L32 10L26 4L28 2Z' },
	],
	widely: [
		{ fill: 'var(--baseline-icon-widely-front)', d: 'M18 8L20 10L18 12L16 10L18 8Z' },
		{ fill: 'var(--baseline-icon-widely-front)', d: 'M26 0L28 2L10 20L0 10L2 8L10 16L26 0Z' },
		{ fill: 'var(--baseline-icon-widely-back)', d: 'M28 2L26 4L32 10L26 16L22 12L20 14L26 20L36 10L28 2Z' },
		{ fill: 'var(--baseline-icon-widely-back)', d: 'M10 0L2 8L4 10L10 4L14 8L16 6L10 0Z' },
	],
	newly: [
		{
			fill: 'var(--baseline-icon-newly-back)',
			d: 'm10 0 2 2-2 2-2-2 2-2Zm4 4 2 2-2 2-2-2 2-2Zm16 0 2 2-2 2-2-2 2-2Zm4 4 2 2-2 2-2-2 2-2Zm-4 4 2 2-2 2-2-2 2-2Zm-4 4 2 2-2 2-2-2 2-2Zm-4-4 2 2-2 2-2-2 2-2ZM6 4l2 2-2 2-2-2 2-2Z',
		},
		{ fill: 'var(--baseline-icon-newly-front)', d: 'm26 0 2 2-18 18L0 10l2-2 8 8L26 0Z' },
	],
	no_data: [
		{ fill: 'var(--baseline-icon-no_data)', d: 'M18 8L20 10L18 12L16 10L18 8Z' },
		{ fill: 'var(--baseline-icon-no_data)', d: 'M28 2L26 4L32 10L26 16L22 12L20 14L26 20L36 10L28 2Z' },
		{ fill: 'var(--baseline-icon-no_data)', d: 'M10 0L2 8L4 10L10 4L14 8L16 6L10 0Z' },
		{ fill: 'var(--baseline-icon-no_data)', d: 'M26 0L28 2L10 20L0 10L2 8L10 16L26 0Z' },
	],
};

const monthYearFormatter = new Intl.DateTimeFormat('en-US', {
	year: 'numeric',
	month: 'long',
	timeZone: 'UTC',
});

// Track rendered Baseline badge instances per feature value (List + Table)
const baselineInstances = new Map();
const ownedTriggers = new Set();

function toDatasetKey(kebab) {
	return kebab.replace(/-([a-z])/g, (_, ch) => ch.toUpperCase());
}

function formatBaselineDate(isoDate) {
	if (typeof isoDate !== 'string' || !ISO_DATE_RE.test(isoDate)) return '';
	const date = new Date(`${isoDate}T00:00:00Z`);
	if (Number.isNaN(date.getTime())) return '';
	return monthYearFormatter.format(date);
}

function createBaselineSvg(status) {
	const key = BASELINE_ICON_PATHS[status] ? status : 'no_data';
	const svg = document.createElementNS(SVG_NS, 'svg');
	svg.setAttribute('viewBox', '0 0 36 20');
	svg.setAttribute('width', '26');
	svg.setAttribute('height', '15');
	svg.setAttribute('aria-hidden', 'true');

	for (const spec of BASELINE_ICON_PATHS[key]) {
		const path = document.createElementNS(SVG_NS, 'path');
		path.setAttribute('fill', spec.fill);
		path.setAttribute('d', spec.d);
		svg.appendChild(path);
	}

	return svg;
}

function setTooltipContent(tooltip, primary, secondary = '') {
	const primaryEl = document.createElement('span');
	primaryEl.className = 'tooltip-primary';
	primaryEl.textContent = primary;

	if (secondary) {
		const secondaryEl = document.createElement('span');
		secondaryEl.className = 'tooltip-secondary';
		secondaryEl.textContent = secondary;
		tooltip.replaceChildren(primaryEl, secondaryEl);
	} else {
		tooltip.replaceChildren(primaryEl);
	}
}

function createBaselineWidget(featureKey, scope, featureText) {
	const tooltipId = `baseline-tip-${scope}-${featureKey}`;

	const trigger = document.createElement('button');
	trigger.type = 'button';
	trigger.className = 'baseline-trigger';
	trigger.dataset.status = 'loading';
	trigger.setAttribute('interestfor', tooltipId);
	trigger.setAttribute('popovertarget', tooltipId);
	trigger.setAttribute('popovertargetaction', 'show');
	trigger.setAttribute('aria-expanded', 'false');
	trigger.setAttribute('aria-label', `Baseline status for ${featureText}: loading`);
	trigger.appendChild(createBaselineSvg('no_data'));

	const tooltip = document.createElement('div');
	tooltip.id = tooltipId;
	tooltip.className = 'baseline-tooltip';
	tooltip.setAttribute('popover', 'hint');
	tooltip.setAttribute('role', 'tooltip');
	setTooltipContent(tooltip, 'Loading Baseline status…');

	ownedTriggers.add(trigger);

	if (!baselineInstances.has(featureKey)) {
		baselineInstances.set(featureKey, []);
	}
	baselineInstances.get(featureKey).push({ trigger, tooltip, featureText });

	const frag = document.createDocumentFragment();
	frag.append(trigger, tooltip);
	return frag;
}

function updateBaselineWidget(featureKey, status, lowDate) {
	const entries = baselineInstances.get(featureKey);
	if (!entries) return;

	const normalizedStatus = VALID_BASELINE_STATUSES.has(status) ? status : 'no_data';
	const formattedDate = formatBaselineDate(lowDate);

	let primary = 'Baseline status unavailable';
	let secondary = '';
	let summaryLabel = 'status unavailable';

	if (normalizedStatus === 'widely') {
		primary = formattedDate ? `Baseline since ${formattedDate}` : 'Baseline Widely available';
		secondary = 'Widely available';
		summaryLabel = formattedDate ? `Widely available, Baseline since ${formattedDate}` : 'Widely available';
	} else if (normalizedStatus === 'newly') {
		primary = formattedDate ? `Baseline since ${formattedDate}` : 'Baseline Newly available';
		secondary = 'Newly available';
		summaryLabel = formattedDate ? `Newly available, Baseline since ${formattedDate}` : 'Newly available';
	} else if (normalizedStatus === 'limited') {
		primary = 'Limited availability';
		secondary = 'Not yet Baseline';
		summaryLabel = 'Limited availability, not yet Baseline';
	}

	for (const { trigger, tooltip, featureText } of entries) {
		trigger.dataset.status = normalizedStatus;
		trigger.setAttribute('aria-label', `Baseline status for ${featureText}: ${summaryLabel}`);
		trigger.replaceChildren(createBaselineSvg(normalizedStatus));
		setTooltipContent(tooltip, primary, secondary);
	}
}

function runViewTransition(update, onFinish) {
	if (!document.startViewTransition) {
		update();
		onFinish?.();
		return;
	}

	const transition = document.startViewTransition(update);
	transition.ready.catch(() => {});
	if (onFinish) {
		transition.finished.finally(onFinish);
	}
}

function closeOpenTooltips() {
	document.querySelectorAll('.baseline-tooltip:popover-open').forEach((tip) => {
		try {
			tip.hidePopover();
		} catch {
			// Ignore if popover API is unavailable or already hidden
		}
	});
}

// Disambiguate MDN/DCC pill accessible names per feature
function enhanceLinkLabels(container, featureText) {
	container.querySelectorAll('a.pill').forEach((link) => {
		const label = link.textContent.trim();
		link.setAttribute('aria-label', `${label} — ${featureText}`);
	});
}

// Build the compatibility matrix table & Baseline widgets from the list/browser DOM (single source of truth)
function buildViews() {
	const table = document.querySelector('.compat-table');
	const thead = table.querySelector('thead');
	const tbody = table.querySelector('tbody');

	const browsers = Array.from(browsersList.children).map((li) => {
		const img = li.querySelector('img');
		return {
			id: li.id,
			label: li.dataset.label || img.alt,
			imgSrc: img.getAttribute('src'),
			dataset: li.dataset,
		};
	});

	// Table header row: Feature + browser icon columns
	const headRow = document.createElement('tr');
	const featureTh = document.createElement('th');
	featureTh.scope = 'col';
	featureTh.className = 'feature-col';
	featureTh.textContent = 'Feature';
	headRow.appendChild(featureTh);

	for (const browser of browsers) {
		const th = document.createElement('th');
		th.scope = 'col';
		th.className = 'browser-col';
		th.dataset.browser = browser.id;

		const wrapper = document.createElement('div');
		wrapper.className = 'browser-header';

		const img = document.createElement('img');
		img.src = browser.imgSrc;
		img.width = 256;
		img.height = 256;
		img.alt = '';

		const name = document.createElement('span');
		name.textContent = browser.label;

		wrapper.append(img, name);
		th.appendChild(wrapper);
		headRow.appendChild(th);
	}
	thead.replaceChildren(headRow);

	// Table body rows + List view Baseline badges
	const rows = [];
	const featuresMeta = [];

	document.querySelectorAll('.controls > li').forEach((item) => {
		const radio = item.querySelector('input[type="radio"]');
		const featureNameEl = item.querySelector('.feature-name');
		const metaEl = item.querySelector('.feature-meta');
		const docLinksEl = item.querySelector('.doc-links');
		const featureValue = radio.value;
		const featureKey = toDatasetKey(featureValue);
		const featureText = featureNameEl.textContent.trim();

		enhanceLinkLabels(docLinksEl, featureText);

		// Add Baseline logo + tooltip to List view row
		metaEl.appendChild(createBaselineWidget(featureValue, 'list', featureText));

		// Build corresponding Table view row
		const tr = document.createElement('tr');
		const rowTh = document.createElement('th');
		rowTh.scope = 'row';

		const cell = document.createElement('div');
		cell.className = 'feature-cell';
		cell.appendChild(featureNameEl.cloneNode(true));

		const tableMeta = document.createElement('span');
		tableMeta.className = 'feature-meta';
		tableMeta.appendChild(docLinksEl.cloneNode(true));
		tableMeta.appendChild(createBaselineWidget(featureValue, 'table', featureText));
		cell.appendChild(tableMeta);

		rowTh.appendChild(cell);
		tr.appendChild(rowTh);

		for (const browser of browsers) {
			const td = document.createElement('td');
			const version = browser.dataset[featureKey];

			if (version) {
				td.className = 'supported';
				td.textContent = version;
			} else {
				td.className = 'unsupported';
				td.textContent = 'N/A';
			}

			tr.appendChild(td);
		}

		rows.push(tr);
		featuresMeta.push({
			featureValue,
			webstatusId: item.dataset.webstatusId || '',
			fallbackStatus: item.dataset.baselineFallback || '',
			fallbackDate: item.dataset.baselineDate || '',
		});
	});
	tbody.replaceChildren(...rows);

	return featuresMeta;
}

// Fetch live Baseline data from api.webstatus.dev (deduplicated by feature_id)
async function loadBaselineData(featuresMeta) {
	// Populate any draft features not yet exposed on webstatus.dev immediately
	for (const meta of featuresMeta) {
		if (!meta.webstatusId && meta.fallbackStatus) {
			updateBaselineWidget(meta.featureValue, meta.fallbackStatus, meta.fallbackDate);
		}
	}

	const byWebstatusId = new Map();
	for (const meta of featuresMeta) {
		if (!meta.webstatusId) continue;
		if (!byWebstatusId.has(meta.webstatusId)) {
			byWebstatusId.set(meta.webstatusId, []);
		}
		byWebstatusId.get(meta.webstatusId).push(meta);
	}

	await Promise.allSettled(
		Array.from(byWebstatusId.entries()).map(async ([webstatusId, entries]) => {
			try {
				const res = await fetch(`${WEBSTATUS_API}${encodeURIComponent(webstatusId)}`);
				if (!res.ok) throw new Error(`HTTP ${res.status}`);
				const data = await res.json();
				const status = data?.baseline?.status;
				const lowDate = data?.baseline?.low_date || '';

				for (const entry of entries) {
					updateBaselineWidget(entry.featureValue, status, lowDate);
				}
			} catch {
				for (const entry of entries) {
					updateBaselineWidget(entry.featureValue, entry.fallbackStatus || 'no_data', entry.fallbackDate);
				}
			}
		})
	);
}

// Keep aria-expanded synced on toggle (capture phase because toggle doesn't bubble)
document.addEventListener(
	'toggle',
	(e) => {
		const popover = e.target;
		if (!(popover instanceof HTMLElement) || !popover.id) return;
		const isOpen = e.newState === 'open';
		const triggers = document.querySelectorAll(`[interestfor="${CSS.escape(popover.id)}"]`);
		triggers.forEach((trigger) => {
			if (ownedTriggers.has(trigger)) {
				trigger.setAttribute('aria-expanded', String(isOpen));
			}
		});
	},
	true
);

// Fallback when popover="hint" is not natively supported (e.g. Safari): switch to "auto" on beforetoggle
function initHintPopoverFallback() {
	const probe = document.createElement('div');
	if (!('popover' in probe)) return;
	probe.popover = 'hint';
	if (probe.popover === 'hint') return;

	document.addEventListener(
		'beforetoggle',
		({ target, newState }) => {
			if (
				newState === 'open' &&
				target instanceof HTMLElement &&
				target.getAttribute('popover') === 'hint' &&
				target.id &&
				document.querySelector(`[popovertarget="${CSS.escape(target.id)}"]`)
			) {
				target.popover = 'auto';
			}
		},
		true
	);
}

// Fallback hover/focus + manual positioning for browsers without native interestfor or anchor positioning
function positionTooltipManually(trigger, tooltip) {
	if (CSS.supports('position-area: block-start')) return;

	const triggerRect = trigger.getBoundingClientRect();
	const tipRect = tooltip.getBoundingClientRect();
	const gap = 6;

	let top = triggerRect.top - tipRect.height - gap;
	if (top < 8) {
		top = triggerRect.bottom + gap;
	}

	let left = triggerRect.left + triggerRect.width / 2 - tipRect.width / 2;
	left = Math.max(8, Math.min(left, window.innerWidth - tipRect.width - 8));

	tooltip.style.top = `${Math.round(top)}px`;
	tooltip.style.left = `${Math.round(left)}px`;
}

function initTooltipFallbacks() {
	initHintPopoverFallback();

	const supportsInterestFor = 'interestForElement' in HTMLButtonElement.prototype;
	const supportsAnchor = CSS.supports('position-area: block-start');

	if (!supportsAnchor) {
		document.addEventListener(
			'toggle',
			(e) => {
				if (e.newState !== 'open') return;
				const tooltip = e.target;
				if (!(tooltip instanceof HTMLElement) || !tooltip.classList.contains('baseline-tooltip')) return;
				const trigger = document.querySelector(`[interestfor="${CSS.escape(tooltip.id)}"]`);
				if (trigger) positionTooltipManually(trigger, tooltip);
			},
			true
		);
	}

	if (supportsInterestFor) return;

	let activeTip = null;
	let hideTimer = null;

	const cancelHide = () => {
		if (hideTimer) {
			clearTimeout(hideTimer);
			hideTimer = null;
		}
	};

	const scheduleHide = (tooltip) => {
		cancelHide();
		hideTimer = setTimeout(() => {
			try {
				tooltip.hidePopover();
			} catch {
				// Ignore
			}
			if (activeTip === tooltip) activeTip = null;
		}, 120);
	};

	const showTip = (trigger, tooltip) => {
		cancelHide();
		if (activeTip && activeTip !== tooltip) {
			try {
				activeTip.hidePopover();
			} catch {
				// Ignore
			}
		}
		try {
			tooltip.showPopover();
			positionTooltipManually(trigger, tooltip);
			activeTip = tooltip;
		} catch {
			// Ignore if Popover API unsupported
		}
	};

	ownedTriggers.forEach((trigger) => {
		const id = trigger.getAttribute('interestfor');
		const tooltip = id ? document.getElementById(id) : null;
		if (!tooltip) return;

		trigger.addEventListener('pointerenter', () => showTip(trigger, tooltip));
		trigger.addEventListener('pointerleave', () => scheduleHide(tooltip));
		trigger.addEventListener('focus', () => showTip(trigger, tooltip));
		trigger.addEventListener('blur', () => scheduleHide(tooltip));
		tooltip.addEventListener('pointerenter', cancelHide);
		tooltip.addEventListener('pointerleave', () => scheduleHide(tooltip));
	});
}

// Radio filter selection (List view)
document.querySelectorAll('input[name="feature"]').forEach((radio) => {
	radio.addEventListener('click', (e) => {
		if (browsersList.dataset.filter === e.target.value) return;

		const update = () => {
			browsersList.dataset.filter = e.target.value;
			e.target.checked = true;
		};

		if (!document.startViewTransition) {
			update();
			return;
		}

		e.preventDefault();
		runViewTransition(update);
	});

	radio.addEventListener('change', (e) => {
		if (browsersList.dataset.filter === e.target.value) return;
		runViewTransition(() => {
			browsersList.dataset.filter = e.target.value;
		});
	});
});

// Toggle between Table and List views (persisted in localStorage)
const VIEW_STORAGE_KEY = 'vt-feature-explorer-view';
const VALID_VIEWS = new Set(['table', 'list']);

function readSavedView() {
	try {
		const saved = localStorage.getItem(VIEW_STORAGE_KEY);
		return VALID_VIEWS.has(saved) ? saved : 'table';
	} catch {
		return 'table';
	}
}

function saveView(view) {
	try {
		localStorage.setItem(VIEW_STORAGE_KEY, view);
	} catch {
		// Ignore storage errors (e.g. sandboxed iframes or restricted storage)
	}
}

function applyView(nextView) {
	closeOpenTooltips();
	main.dataset.view = nextView;
	listView.hidden = nextView !== 'list';
	tableView.hidden = nextView !== 'table';

	toggleButtons.forEach((btn) => {
		btn.setAttribute('aria-pressed', String(btn.dataset.view === nextView));
	});
}

function setView(nextView) {
	if (!VALID_VIEWS.has(nextView) || main.dataset.view === nextView) return;

	saveView(nextView);
	main.setAttribute('data-switching-view', '');
	runViewTransition(
		() => applyView(nextView),
		() => {
			main.removeAttribute('data-switching-view');
		}
	);
}

toggleButtons.forEach((btn) => {
	btn.addEventListener('click', () => {
		setView(btn.dataset.view);
	});
});

const featuresMeta = buildViews();
initTooltipFallbacks();
applyView(readSavedView());
loadBaselineData(featuresMeta);
