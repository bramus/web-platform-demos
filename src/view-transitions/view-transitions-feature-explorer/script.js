const main = document.querySelector('main');
const browsersList = document.querySelector('.browsers');
const listView = document.querySelector('.list-view');
const tableView = document.querySelector('.table-view');
const toggleButtons = document.querySelectorAll('.view-toggle button[data-view]');

function toDatasetKey(kebab) {
	return kebab.replace(/-([a-z])/g, (_, ch) => ch.toUpperCase());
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

// Disambiguate MDN/DCC pill accessible names per feature
function enhanceLinkLabels(container, featureText) {
	container.querySelectorAll('a.pill').forEach((link) => {
		const label = link.textContent.trim();
		link.setAttribute('aria-label', `${label} — ${featureText}`);
	});
}

// Build the compatibility matrix table from the list/browser DOM (single source of truth)
function buildTable() {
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

	// Table body rows: one row per listed feature
	const rows = [];
	document.querySelectorAll('.controls > li').forEach((item) => {
		const radio = item.querySelector('input[type="radio"]');
		const featureNameEl = item.querySelector('.feature-name');
		const docLinksEl = item.querySelector('.doc-links');
		const featureKey = toDatasetKey(radio.value);
		const featureText = featureNameEl.textContent.trim();

		enhanceLinkLabels(docLinksEl, featureText);

		const tr = document.createElement('tr');
		const rowTh = document.createElement('th');
		rowTh.scope = 'row';

		const cell = document.createElement('div');
		cell.className = 'feature-cell';
		cell.appendChild(featureNameEl.cloneNode(true));
		cell.appendChild(docLinksEl.cloneNode(true));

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
	});
	tbody.replaceChildren(...rows);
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

buildTable();
applyView(readSavedView());
