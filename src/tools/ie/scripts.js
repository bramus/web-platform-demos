const START_PAGE_TOKEN = 'about:home';
const START_PAGE_SRC = './start.html';
const START_PAGE_RESOLVED_URL = new URL(START_PAGE_SRC, window.location.href).href;
const BLANK_PAGE_TOKEN = 'about:blank';
const VALID_VIEWPORTS = new Set(['800x600', '1024x768', 'fit']);
const MIN_WINDOW_WIDTH = 360;
const MIN_WINDOW_HEIGHT = 260;

const xpDesktop = document.getElementById('xp-desktop');
const desktopStage = document.getElementById('desktop-stage');
const ieWindow = document.getElementById('ie-window');
const ieTitlebar = document.getElementById('ie-titlebar');
const windowDragHandle = document.getElementById('window-drag-handle');
const windowResizeHandle = document.getElementById('window-resize-handle');
const windowTitleEl = document.getElementById('window-title');
const ieToolbar = document.getElementById('ie-toolbar');
const iframe = document.getElementById('ie-iframe');
const addressForm = document.getElementById('address-form');
const addressInput = document.getElementById('address-input');
const addressFieldWrap = document.getElementById('address-field-wrap');
const addressError = document.getElementById('address-error');
const statusText = document.getElementById('status-text');
const loadProgress = document.getElementById('load-progress');
const viewportReadout = document.getElementById('viewport-readout');
const traySize = document.getElementById('tray-size');
const statusZone = document.getElementById('status-zone');
const zoneText = document.getElementById('zone-text');
const liveStatus = document.getElementById('live-status');
const xpClock = document.getElementById('xp-clock');

const btnBack = document.getElementById('btn-back');
const btnForward = document.getElementById('btn-forward');
const btnStop = document.getElementById('btn-stop');
const btnRefresh = document.getElementById('btn-refresh');
const btnHome = document.getElementById('btn-home');
const btnFavorites = document.getElementById('btn-favorites');
const btnExternal = document.getElementById('btn-external');
const btnMinimize = document.getElementById('btn-minimize');
const btnMaximize = document.getElementById('btn-maximize');
const btnClose = document.getElementById('btn-close');
const desktopIeIcon = document.getElementById('desktop-ie-icon');
const taskbarIeBtn = document.getElementById('taskbar-ie-btn');
const taskbarIeLabel = document.getElementById('taskbar-ie-label');
const aboutDialog = document.getElementById('about-dialog');
const menubar = document.getElementById('ie-menubar');
const favoritesTrigger = document.getElementById('menu-favorites-trigger');
const favoritesMenu = document.getElementById('menu-favorites');
const bgTrigger = document.getElementById('bg-trigger');
const bgPopover = document.getElementById('bg-popover');
const bgColorInput = document.getElementById('bg-color-input');
const bgHexInput = document.getElementById('bg-hex-input');

function createStartPageEntry() {
	return {
		displayUrl: START_PAGE_TOKEN,
		title: 'MSN.com — Internet Explorer 6 Start Page',
		zone: 'local',
		secure: false,
	};
}

const state = {
	initialEntry: createStartPageEntry(),
	canGoBack: false,
	forwardDepth: 0,
	startPageVisits: 1,
	lastKnownHistoryLength: 0,
	initialLoadPending: false,
	pendingNav: null,
	pendingHistoryCount: 0,
	pendingHistoryDirection: null,
	historyLoadingFallbackTimer: null,
	bouncingFromFloor: false,
	viewport: '800x600',
	lastFixedViewport: '800x600',
	customWidth: null,
	customHeight: null,
	windowX: 0,
	windowY: 0,
	bgMode: 'bliss',
	bgColor: '#3a6ea5',
	closed: false,
	minimized: false,
	loadingTimer: null,
};

const supportsPopover = Object.hasOwn(HTMLElement.prototype, 'popover');
const supportsInvokerCommands = 'commandForElement' in HTMLButtonElement.prototype;
const supportsAnchorPositioning = CSS.supports('position-area', 'block-end');
const supportsToggleSource = 'ToggleEvent' in window && 'source' in ToggleEvent.prototype;

function announce(message) {
	liveStatus.textContent = '';
	requestAnimationFrame(() => {
		liveStatus.textContent = message;
	});
}

function showAddressError(message) {
	addressError.textContent = message;
	addressError.hidden = false;
	addressInput.setAttribute('aria-invalid', 'true');
	statusText.textContent = 'Invalid address';
}

function clearAddressError() {
	if (!addressError.hidden) {
		addressError.hidden = true;
		addressError.textContent = '';
	}
	addressInput.removeAttribute('aria-invalid');
}

/**
 * Validates and normalizes user-entered URLs.
 * Allows only built-in about:home / about:blank and explicit http: / https: URLs
 * to prevent javascript:, data:, vbscript:, or file: execution.
 */
function parseSafeAddress(rawInput) {
	const trimmed = String(rawInput ?? '').trim();

	if (!trimmed || trimmed.toLowerCase() === START_PAGE_TOKEN) {
		return {
			ok: true,
			displayUrl: START_PAGE_TOKEN,
			frameSrc: START_PAGE_SRC,
			title: 'MSN.com — Internet Explorer 6 Start Page',
			zone: 'local',
			secure: false,
		};
	}

	if (trimmed.toLowerCase() === BLANK_PAGE_TOKEN) {
		return {
			ok: true,
			displayUrl: BLANK_PAGE_TOKEN,
			frameSrc: BLANK_PAGE_TOKEN,
			title: 'about:blank',
			zone: 'local',
			secure: false,
		};
	}

	// Reject explicit non-HTTP(S) schemes before prepending https://
	const schemeMatch = trimmed.match(/^([a-zA-Z][a-zA-Z0-9+.-]*):/);
	const candidate = schemeMatch ? trimmed : `https://${trimmed}`;

	let parsed;
	try {
		parsed = new URL(candidate);
	} catch {
		return {
			ok: false,
			error: 'Please enter a valid web address (for example, example.com or https://info.cern.ch).',
		};
	}

	if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
		return {
			ok: false,
			error: `Blocked unsupported protocol "${parsed.protocol}". Only http://, https://, about:home, and about:blank are allowed.`,
		};
	}

	if (!parsed.hostname) {
		return {
			ok: false,
			error: 'Please enter a web address with a valid hostname.',
		};
	}

	return {
		ok: true,
		displayUrl: parsed.href,
		frameSrc: parsed.href,
		title: parsed.hostname,
		zone: 'internet',
		secure: parsed.protocol === 'https:',
	};
}

function setLoadingState(isLoading, message) {
	clearInterval(state.loadingTimer);
	state.loadingTimer = null;
	ieWindow.dataset.loading = isLoading ? 'true' : 'false';

	if (isLoading) {
		loadProgress.value = 18;
		statusText.textContent = message;
		state.loadingTimer = setInterval(() => {
			if (loadProgress.value < 88) {
				loadProgress.value = Math.min(88, loadProgress.value + 14);
			}
		}, 180);
	} else {
		loadProgress.value = 0;
		statusText.textContent = message;
	}
}

function updateWindowTitles(pageTitle) {
	const fullTitle = `${pageTitle} - Microsoft Internet Explorer`;
	windowTitleEl.textContent = fullTitle;
	taskbarIeLabel.textContent = fullTitle;
}

function initHistoryGuard() {
	if (window.history.state?.ieRole !== 'active') {
		window.history.replaceState({ ...window.history.state, ieRole: 'floor' }, '');
		window.history.pushState({ ieRole: 'active' }, '');
	}
	state.lastKnownHistoryLength = window.history.length;
}

function applyEntryToChrome(entry) {
	if (!entry) return;
	addressInput.value = entry.displayUrl;
	addressFieldWrap.dataset.secure = String(Boolean(entry.secure));
	statusZone.dataset.zone = entry.zone ?? 'internet';
	zoneText.textContent = entry.zone === 'internet' ? 'Internet' : 'My Computer';
	updateWindowTitles(entry.title ?? entry.displayUrl);
	iframe.title = `Internet Explorer 6 webpage viewport: ${entry.title ?? entry.displayUrl}`;
}

function readSameOriginFrameEntry() {
	try {
		const href = iframe.contentWindow?.location?.href;
		if (!href) return null;

		if (href === BLANK_PAGE_TOKEN) {
			return {
				displayUrl: BLANK_PAGE_TOKEN,
				title: 'about:blank',
				zone: 'local',
				secure: false,
			};
		}

		if (href === START_PAGE_RESOLVED_URL) {
			return createStartPageEntry();
		}

		const parsed = new URL(href);
		const docTitle = iframe.contentDocument?.title?.trim();
		return {
			displayUrl: parsed.href,
			title: docTitle || parsed.hostname || parsed.href,
			zone: parsed.protocol === 'http:' || parsed.protocol === 'https:' ? 'internet' : 'local',
			secure: parsed.protocol === 'https:',
		};
	} catch {
		// Cross-origin frame: browser intentionally blocks reading location/document
		return null;
	}
}

function updateHistoryControls() {
	btnBack.setAttribute('aria-disabled', String(!state.canGoBack));
	btnForward.setAttribute('aria-disabled', String(state.forwardDepth <= 0));
}

function syncExternalHistoryGrowth() {
	const currentLen = window.history.length;
	if (currentLen > state.lastKnownHistoryLength) {
		state.canGoBack = true;
		state.forwardDepth = 0;
		state.lastKnownHistoryLength = currentLen;
		updateHistoryControls();
	} else if (currentLen < state.lastKnownHistoryLength) {
		state.lastKnownHistoryLength = currentLen;
	}
}

function clearPendingHistoryState() {
	clearTimeout(state.historyLoadingFallbackTimer);
	state.historyLoadingFallbackTimer = null;
	state.pendingHistoryCount = 0;
	state.pendingHistoryDirection = null;
}

function navigate(rawInput, { pushHistory = true, replace = false } = {}) {
	clearAddressError();
	const result = parseSafeAddress(rawInput);

	if (!result.ok) {
		showAddressError(result.error);
		addressInput.focus();
		return false;
	}

	clearPendingHistoryState();
	state.initialLoadPending = false;

	const sameOriginCurrent = readSameOriginFrameEntry();
	const isSameOriginIdenticalUrl =
		sameOriginCurrent !== null && sameOriginCurrent.displayUrl === result.displayUrl;
	const effectiveReplace = replace || !pushHistory || isSameOriginIdenticalUrl;

	const entry = {
		displayUrl: result.displayUrl,
		title: result.title,
		zone: result.zone,
		secure: result.secure,
	};

	if (effectiveReplace) {
		if (!state.canGoBack) {
			state.initialEntry = entry;
		}
		state.pendingNav = 'replace';
	} else {
		state.canGoBack = true;
		state.forwardDepth = 0;
		if (result.displayUrl === START_PAGE_TOKEN) {
			state.startPageVisits += 1;
		}
		state.pendingNav = 'push';
	}

	applyEntryToChrome(entry);
	updateHistoryControls();
	setLoadingState(true, `Opening page ${result.displayUrl}…`);

	if (effectiveReplace) {
		try {
			iframe.contentWindow.location.replace(result.frameSrc);
		} catch {
			iframe.src = result.frameSrc;
		}
	} else {
		iframe.src = result.frameSrc;
	}

	announce(`Loading ${result.title}`);
	return true;
}

function stopLoading() {
	try {
		iframe.contentWindow?.stop();
	} catch {
		// Cross-origin frames may restrict direct stop()
	}
	setLoadingState(false, 'Stopped');
	announce('Page loading stopped');
}

function refreshPage() {
	clearPendingHistoryState();
	try {
		// Same-origin iframe: reload exact current document without pushing history
		const currentHref = iframe.contentWindow?.location?.href;
		if (currentHref) {
			state.pendingNav = 'replace';
			setLoadingState(true, `Refreshing ${addressInput.value.trim() || currentHref}…`);
			iframe.contentWindow.location.reload();
			announce('Refreshing page');
			return;
		}
	} catch {
		// Cross-origin iframe: fall through to non-history-polluting replace
	}

	const currentUrl = addressInput.value.trim() || START_PAGE_TOKEN;
	navigate(currentUrl, { pushHistory: false, replace: true });
}

function triggerIframeHistoryStep(direction) {
	try {
		if (direction === 'back') {
			iframe.contentWindow.history.back();
		} else {
			iframe.contentWindow.history.forward();
		}
	} catch {
		// Cross-origin iframe blocks .history access; traverse shared joint session history
		if (direction === 'back') {
			window.history.back();
		} else {
			window.history.forward();
		}
	}
}

function goBack() {
	syncExternalHistoryGrowth();
	if (!state.canGoBack) {
		updateHistoryControls();
		return;
	}

	state.pendingNav = null;
	state.pendingHistoryDirection = 'back';
	state.pendingHistoryCount += 1;
	state.forwardDepth += 1;
	updateHistoryControls();

	clearTimeout(state.historyLoadingFallbackTimer);
	setLoadingState(true, 'Going back…');
	state.historyLoadingFallbackTimer = setTimeout(() => {
		if (ieWindow.dataset.loading === 'true') {
			setLoadingState(false, 'Done');
		}
	}, 1200);

	triggerIframeHistoryStep('back');
	announce('Going back');
}

function goForward() {
	syncExternalHistoryGrowth();
	if (state.forwardDepth <= 0) {
		updateHistoryControls();
		return;
	}

	state.pendingNav = null;
	state.pendingHistoryDirection = 'forward';
	state.pendingHistoryCount += 1;
	state.canGoBack = true;
	state.forwardDepth = Math.max(0, state.forwardDepth - 1);
	updateHistoryControls();

	clearTimeout(state.historyLoadingFallbackTimer);
	setLoadingState(true, 'Going forward…');
	state.historyLoadingFallbackTimer = setTimeout(() => {
		if (ieWindow.dataset.loading === 'true') {
			setLoadingState(false, 'Done');
		}
	}, 1200);

	triggerIframeHistoryStep('forward');
	announce('Going forward');
}

function openExternal() {
	const currentUrl = addressInput.value.trim() || START_PAGE_TOKEN;
	const parsed = parseSafeAddress(currentUrl);
	if (!parsed.ok) return;

	if (parsed.zone === 'internet') {
		window.open(parsed.frameSrc, '_blank', 'noopener,noreferrer');
		announce(`Opened ${parsed.title} in a new tab`);
	} else {
		statusText.textContent = 'Start page is already open locally';
		announce('Start page is already open locally');
	}
}

async function copyCurrentUrl() {
	const text = addressInput.value.trim();
	try {
		await navigator.clipboard.writeText(text);
		statusText.textContent = 'Address copied to clipboard';
		announce('Address copied to clipboard');
	} catch {
		statusText.textContent = 'Clipboard copy unavailable';
		announce('Clipboard copy failed');
	}
}

/* Browser Window Size & Position Management */
function syncSizeControls(activeSize) {
	btnMaximize.setAttribute('aria-pressed', String(activeSize === 'fit'));

	document.querySelectorAll('.vp-btn[data-size-option]').forEach((btn) => {
		btn.setAttribute('aria-pressed', String(btn.dataset.sizeOption === activeSize));
	});

	document.querySelectorAll('[role="menuitemradio"][data-size-option]').forEach((item) => {
		item.setAttribute('aria-checked', String(item.dataset.sizeOption === activeSize));
	});
}

function setBrowserSize(size, { announceChange = true } = {}) {
	if (!VALID_VIEWPORTS.has(size)) return;

	state.viewport = size;
	if (size !== 'fit') {
		state.lastFixedViewport = size;
		state.customWidth = null;
		state.customHeight = null;
	}

	if (!state.closed && state.minimized) {
		setMinimized(false);
	}

	ieWindow.style.removeProperty('--browser-inline');
	ieWindow.style.removeProperty('--browser-block');
	ieWindow.dataset.size = size;
	syncSizeControls(size);

	if (!state.closed && size !== 'fit' && ieWindow.dataset.positioned === 'true') {
		requestAnimationFrame(() => clampWindowPosition());
	}

	const label = size === 'fit' ? 'Fit Screen' : size.replace('x', ' × ');
	statusText.textContent = `Browser resized to ${label}`;
	if (announceChange) {
		announce(state.closed ? `Next window size set to ${label}` : `Browser resized to ${label}`);
	}
}

function applyCustomWindowSize(width, height, { announceChange = false } = {}) {
	const clampedW = Math.max(MIN_WINDOW_WIDTH, Math.round(width));
	const clampedH = Math.max(MIN_WINDOW_HEIGHT, Math.round(height));

	let matchedPreset = 'custom';
	if (clampedW === 800 && clampedH === 600) {
		matchedPreset = '800x600';
	} else if (clampedW === 1024 && clampedH === 768) {
		matchedPreset = '1024x768';
	}

	state.viewport = matchedPreset;
	state.lastFixedViewport = matchedPreset;
	state.customWidth = clampedW;
	state.customHeight = clampedH;

	ieWindow.dataset.size = matchedPreset;
	ieWindow.style.setProperty('--browser-inline', `${clampedW}px`);
	ieWindow.style.setProperty('--browser-block', `${clampedH}px`);
	syncSizeControls(matchedPreset);

	if (announceChange) {
		statusText.textContent = `Browser resized to ${clampedW} × ${clampedH}`;
		announce(`Browser resized to ${clampedW} by ${clampedH}`);
	}
}

function restoreFromFit() {
	if (state.customWidth && state.customHeight && state.lastFixedViewport === 'custom') {
		applyCustomWindowSize(state.customWidth, state.customHeight, { announceChange: false });
	} else {
		setBrowserSize(state.lastFixedViewport === 'fit' ? '800x600' : state.lastFixedViewport, {
			announceChange: false,
		});
	}
}

function moveWindowTo(x, y) {
	const maxX = Math.max(0, desktopStage.clientWidth - ieWindow.offsetWidth);
	const maxY = Math.max(0, desktopStage.clientHeight - ieWindow.offsetHeight);
	const clampedX = Math.round(Math.max(0, Math.min(x, maxX)));
	const clampedY = Math.round(Math.max(0, Math.min(y, maxY)));

	state.windowX = clampedX;
	state.windowY = clampedY;
	ieWindow.dataset.positioned = 'true';
	ieWindow.style.setProperty('--window-x', `${clampedX}px`);
	ieWindow.style.setProperty('--window-y', `${clampedY}px`);
}

function lockWindowPosition() {
	if (ieWindow.dataset.size === 'fit' || ieWindow.dataset.positioned === 'true') return;
	const winRect = ieWindow.getBoundingClientRect();
	const stageRect = desktopStage.getBoundingClientRect();
	const x = winRect.left - stageRect.left + desktopStage.scrollLeft;
	const y = winRect.top - stageRect.top + desktopStage.scrollTop;
	moveWindowTo(x, y);
}

function clampWindowPosition() {
	if (state.closed || ieWindow.dataset.size === 'fit' || ieWindow.dataset.positioned !== 'true') return;
	moveWindowTo(state.windowX, state.windowY);
}

function centerWindow({ announceChange = true } = {}) {
	if (state.closed) return;
	if (state.minimized) setMinimized(false);
	if (state.viewport === 'fit') {
		restoreFromFit();
	}
	delete ieWindow.dataset.positioned;
	ieWindow.style.removeProperty('--window-x');
	ieWindow.style.removeProperty('--window-y');
	state.windowX = 0;
	state.windowY = 0;
	if (announceChange) {
		statusText.textContent = 'Window centered';
		announce('Internet Explorer window centered');
	}
}

function setMinimized(minimized) {
	if (state.closed) return;
	state.minimized = minimized;
	ieWindow.hidden = minimized;
	taskbarIeBtn.setAttribute('aria-pressed', String(!minimized));
	announce(minimized ? 'Internet Explorer minimized' : 'Internet Explorer restored');
}

function closeIeWindow() {
	if (state.closed) return;

	closeAllMenus();
	clearPendingHistoryState();
	setLoadingState(false, 'Done');

	state.closed = true;
	state.minimized = false;
	ieWindow.hidden = true;
	ieWindow.dataset.closed = 'true';
	taskbarIeBtn.hidden = true;
	taskbarIeBtn.setAttribute('aria-pressed', 'false');
	traySize.textContent = '—';

	// Unload any active page cleanly without pushing a history entry
	try {
		iframe.contentWindow?.location?.replace(BLANK_PAGE_TOKEN);
	} catch {
		iframe.src = BLANK_PAGE_TOKEN;
	}

	if (desktopIeIcon) {
		desktopIeIcon.focus({ preventScroll: true });
	}
	announce('Internet Explorer closed. Double-click the Internet Explorer desktop icon to open a new window.');
}

function openNewIeWindow() {
	if (desktopIeIcon) {
		delete desktopIeIcon.dataset.selected;
	}

	if (!state.closed) {
		if (state.minimized) {
			setMinimized(false);
		}
		addressInput.focus();
		return;
	}

	state.closed = false;
	state.minimized = false;

	// Start the new window centered at the active preset (or 800x600 if previously custom)
	delete ieWindow.dataset.positioned;
	ieWindow.style.removeProperty('--window-x');
	ieWindow.style.removeProperty('--window-y');
	state.windowX = 0;
	state.windowY = 0;

	if (!VALID_VIEWPORTS.has(state.viewport)) {
		setBrowserSize('800x600', { announceChange: false });
	} else {
		ieWindow.style.removeProperty('--browser-inline');
		ieWindow.style.removeProperty('--browser-block');
		ieWindow.dataset.size = state.viewport;
		syncSizeControls(state.viewport);
	}

	// Reset session history for the fresh browser window
	clearPendingHistoryState();
	window.history.replaceState({ ieRole: 'floor' }, '');
	window.history.pushState({ ieRole: 'active' }, '');
	state.lastKnownHistoryLength = window.history.length;
	state.initialEntry = createStartPageEntry();
	state.canGoBack = false;
	state.forwardDepth = 0;
	state.startPageVisits = 1;
	updateHistoryControls();

	ieWindow.hidden = false;
	delete ieWindow.dataset.closed;
	taskbarIeBtn.hidden = false;
	taskbarIeBtn.setAttribute('aria-pressed', 'true');

	navigate(START_PAGE_TOKEN, { pushHistory: false, replace: true });
	requestAnimationFrame(syncWindowSizeReadout);
	addressInput.focus();
	announce('Opened a new Internet Explorer window');
}

/* Live Browser Window Dimensions Readout */
function syncWindowSizeReadout() {
	if (state.closed) {
		traySize.textContent = '—';
		return;
	}
	const rect = ieWindow.getBoundingClientRect();
	const w = Math.round(rect.width);
	const h = Math.round(rect.height);
	if (w > 0 && h > 0) {
		viewportReadout.textContent = `${w} × ${h}`;
		traySize.textContent = `${w}×${h}`;
	}
}

if ('ResizeObserver' in window) {
	const resizeObserver = new ResizeObserver(syncWindowSizeReadout);
	resizeObserver.observe(ieWindow);
} else {
	window.addEventListener('resize', syncWindowSizeReadout, { passive: true });
}

window.addEventListener('resize', clampWindowPosition, { passive: true });

const boundFrameWindows = new WeakSet();

function bindStartPageLinks() {
	// Wire bookmarks inside our same-origin start.html so clicks keep the address bar synced
	try {
		const win = iframe.contentWindow;
		const doc = iframe.contentDocument;
		if (!doc) return;

		if (win && !boundFrameWindows.has(win)) {
			boundFrameWindows.add(win);
			win.addEventListener('pageshow', (event) => {
				if (event.persisted) {
					handleIframeLoad();
				}
			});
		}

		if (doc.title) {
			updateWindowTitles(doc.title);
		}
		doc.querySelectorAll('a[data-ie-link]').forEach((link) => {
			if (link.dataset.ieBound === 'true') return;
			link.dataset.ieBound = 'true';
			link.addEventListener('click', (event) => {
				event.preventDefault();
				navigate(link.href);
			});
		});
	} catch {
		// Expected for cross-origin pages
	}
}

function handleIframeLoad() {
	if (state.closed) return;

	clearTimeout(state.historyLoadingFallbackTimer);
	state.historyLoadingFallbackTimer = null;

	const sameOriginEntry = readSameOriginFrameEntry();

	if (state.initialLoadPending && !state.pendingNav && state.pendingHistoryCount === 0) {
		state.initialLoadPending = false;
		if (sameOriginEntry) {
			state.initialEntry = sameOriginEntry;
			applyEntryToChrome(sameOriginEntry);
		}
		state.lastKnownHistoryLength = window.history.length;
		setLoadingState(false, 'Done');
		syncWindowSizeReadout();
		bindStartPageLinks();
		updateHistoryControls();
		return;
	}

	if (state.pendingNav) {
		// Load triggered by address bar / bookmark navigate() or refreshPage()
		state.pendingNav = null;
		state.initialLoadPending = false;
		if (sameOriginEntry) {
			if (!state.canGoBack) {
				state.initialEntry = sameOriginEntry;
			}
			applyEntryToChrome(sameOriginEntry);
		}
		state.lastKnownHistoryLength = window.history.length;
	} else if (state.pendingHistoryCount > 0) {
		// Load triggered by Back or Forward traversing the iframe's real session history
		const direction = state.pendingHistoryDirection;
		state.pendingHistoryCount = Math.max(0, state.pendingHistoryCount - 1);
		if (state.pendingHistoryCount === 0) {
			state.pendingHistoryDirection = null;
		}

		if (sameOriginEntry) {
			applyEntryToChrome(sameOriginEntry);
			if (
				direction === 'back' &&
				sameOriginEntry.displayUrl === START_PAGE_TOKEN &&
				state.initialEntry.displayUrl === START_PAGE_TOKEN &&
				state.startPageVisits === 1
			) {
				state.canGoBack = false;
			}
		}
		state.lastKnownHistoryLength = window.history.length;
	} else {
		// Load triggered by clicking a link or submitting a form inside the iframe
		state.canGoBack = true;
		state.forwardDepth = 0;
		if (sameOriginEntry) {
			if (sameOriginEntry.displayUrl === START_PAGE_TOKEN) {
				state.startPageVisits += 1;
			}
			applyEntryToChrome(sameOriginEntry);
		}
		state.lastKnownHistoryLength = window.history.length;
	}

	setLoadingState(false, 'Done');
	syncWindowSizeReadout();
	bindStartPageLinks();
	updateHistoryControls();
}

/* Iframe Load & History Floor Guard */
iframe.addEventListener('load', handleIframeLoad);

window.addEventListener('popstate', (event) => {
	if (state.bouncingFromFloor) {
		state.bouncingFromFloor = false;
		return;
	}

	if (event.state?.ieRole === 'floor') {
		if (state.pendingHistoryDirection === 'back' || state.pendingHistoryCount > 0) {
			// Reached the start of this demo's iframe history via IE6's Back button:
			// bounce silently back onto our active sentinel so the host page never leaves.
			clearPendingHistoryState();
			state.bouncingFromFloor = true;
			state.canGoBack = false;
			state.forwardDepth = Math.max(0, state.forwardDepth - 1);

			const current = readSameOriginFrameEntry() ?? state.initialEntry;
			applyEntryToChrome(current);
			setLoadingState(false, 'At start of browser history');
			updateHistoryControls();
			announce('At start of browser history');

			window.history.forward();
			return;
		}

		// User pressed the browser's own Back button to leave the demo: step through cleanly.
		window.history.back();
	}
});

/* Address Form Submission */
addressForm.addEventListener('submit', (event) => {
	event.preventDefault();
	navigate(addressInput.value);
});

addressInput.addEventListener('input', () => {
	clearAddressError();
});

addressInput.addEventListener('focus', () => {
	addressInput.select();
});

/* Toolbar & Window Button Listeners */
if (ieToolbar) {
	ieToolbar.addEventListener('pointerenter', syncExternalHistoryGrowth);
}

btnBack.addEventListener('click', () => {
	syncExternalHistoryGrowth();
	if (btnBack.getAttribute('aria-disabled') === 'true') return;
	goBack();
});

btnForward.addEventListener('click', () => {
	syncExternalHistoryGrowth();
	if (btnForward.getAttribute('aria-disabled') === 'true') return;
	goForward();
});

btnStop.addEventListener('click', stopLoading);
btnRefresh.addEventListener('click', refreshPage);
btnHome.addEventListener('click', () => navigate(START_PAGE_TOKEN));
btnExternal.addEventListener('click', openExternal);

btnFavorites.addEventListener('click', () => {
	if (isPopoverOpen(favoritesMenu)) {
		hidePopoverSafe(favoritesMenu);
	} else {
		showPopoverSafe(favoritesMenu, favoritesTrigger);
	}
});

btnMinimize.addEventListener('click', () => setMinimized(true));

btnMaximize.addEventListener('click', () => {
	if (state.viewport === 'fit') {
		restoreFromFit();
		announce('Browser window restored');
	} else {
		setBrowserSize('fit');
	}
});

btnClose.addEventListener('click', closeIeWindow);

if (desktopIeIcon) {
	desktopIeIcon.addEventListener('click', (event) => {
		// Keyboard activation (Enter / Space) or AT click has event.detail === 0
		if (event.detail === 0) {
			openNewIeWindow();
			return;
		}
		desktopIeIcon.dataset.selected = 'true';
	});

	desktopIeIcon.addEventListener('dblclick', () => {
		openNewIeWindow();
	});

	document.addEventListener('pointerdown', (event) => {
		if (!desktopIeIcon.contains(event.target)) {
			delete desktopIeIcon.dataset.selected;
		}
	});
}

taskbarIeBtn.addEventListener('click', () => {
	setMinimized(!state.minimized);
});

/* Browser Window Size Preset Buttons (Taskbar) */
document.querySelectorAll('.vp-btn[data-size-option]').forEach((btn) => {
	btn.addEventListener('click', () => {
		setBrowserSize(btn.dataset.sizeOption);
	});
});

/* Global Keyboard Shortcuts */
document.addEventListener('keydown', (event) => {
	if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'l') {
		if (state.closed) return;
		event.preventDefault();
		if (state.minimized) setMinimized(false);
		addressInput.focus();
		addressInput.select();
	} else if (event.altKey && event.key === 'Home') {
		if (state.closed) return;
		event.preventDefault();
		navigate(START_PAGE_TOKEN);
	} else if (event.key === 'Escape' && !state.closed && ieWindow.dataset.loading === 'true') {
		stopLoading();
	}
});

/* ============================================================================
 * Popover & Menu Helpers (supports native Popover + Invoker Commands + Anchor
 * Positioning, with vanilla fallbacks for older browsers)
 * ========================================================================== */
const menuTriggers = [...document.querySelectorAll('[commandfor][aria-haspopup="menu"]')];
const rootTriggers = [...menubar.querySelectorAll(':scope > [commandfor]')];
const enterOnOpen = new WeakSet();
let pointerTrigger = null;
let windowWasBlurred = false;

window.addEventListener('blur', () => {
	windowWasBlurred = true;
	// If focus moved into the iframe, any prior Back/Forward is done; upcoming loads are user clicks
	if (document.activeElement === iframe) {
		clearPendingHistoryState();
	}
});

window.addEventListener('focus', () => {
	syncExternalHistoryGrowth();
	setTimeout(() => {
		windowWasBlurred = false;
	}, 0);
});

function menuFor(trigger) {
	return document.getElementById(trigger.getAttribute('commandfor'));
}

function triggerFor(menu) {
	return menuTriggers.find((t) => t.getAttribute('commandfor') === menu.id) ?? null;
}

function isPopoverOpen(menu) {
	if (!menu) return false;
	return supportsPopover ? menu.matches(':popover-open') : menu.classList.contains(':popover-open');
}

function positionPopoverFallback(menu, trigger) {
	if (supportsAnchorPositioning || !trigger) return;
	const t = trigger.getBoundingClientRect();
	const m = menu.getBoundingClientRect();
	const opensUpward = menu.id === 'start-menu' || menu.id === 'bg-popover';

	let top;
	if (opensUpward) {
		top = t.top - m.height - 4 >= 0 ? t.top - m.height - 4 : t.bottom;
	} else {
		top = t.bottom + m.height <= window.innerHeight ? t.bottom : Math.max(0, t.top - m.height);
	}
	const rawLeft = menu.id === 'bg-popover' ? t.right - m.width : t.left;
	const left = Math.max(0, Math.min(rawLeft, window.innerWidth - m.width));
	menu.style.top = `${top}px`;
	menu.style.left = `${left}px`;
}

function showPopoverSafe(menu, source) {
	if (!menu || isPopoverOpen(menu)) return;

	if (supportsPopover) {
		try {
			menu.showPopover(source ? { source } : undefined);
		} catch {
			menu.showPopover();
		}
	} else {
		// Close other open popovers in fallback mode
		menuTriggers.map(menuFor).forEach((other) => {
			if (other && other !== menu) hidePopoverSafe(other);
		});
		menu.classList.add(':popover-open');
		handlePopoverToggle(menu, 'open', source);
	}
}

function hidePopoverSafe(menu) {
	if (!menu || !isPopoverOpen(menu)) return;
	if (supportsPopover) {
		menu.hidePopover();
	} else {
		menu.classList.remove(':popover-open');
		handlePopoverToggle(menu, 'closed', null);
	}
}

function getEnabledMenuItems(menu) {
	const group = menu.querySelector('[focusgroup~="menu"]');
	if (!group) return [];
	return [...group.querySelectorAll('button')]
		.filter((item) => item.closest('[focusgroup]') === group)
		.filter((item) => !item.disabled && item.getAttribute('aria-disabled') !== 'true');
}

function closeAllMenus() {
	menuTriggers.map(menuFor).filter(isPopoverOpen).forEach(hidePopoverSafe);
}

function handlePopoverToggle(menu, newState, explicitSource) {
	const trigger = explicitSource ?? triggerFor(menu);
	if (trigger) {
		trigger.setAttribute('aria-expanded', String(newState === 'open'));
	}

	if (newState === 'open') {
		positionPopoverFallback(menu, trigger);
		if (enterOnOpen.has(menu)) {
			enterOnOpen.delete(menu);
			const items = getEnabledMenuItems(menu);
			items[0]?.focus({ preventScroll: true });
		} else if (trigger && document.activeElement !== trigger && !menu.contains(document.activeElement)) {
			// Pointer open prevented focus on pointerdown; restore focus without a ring so arrow keys work
			trigger.focus({ preventScroll: true, focusVisible: false });
		}
	}
}

// Explicit anchor names when ToggleEvent.source / implicit anchors aren't supported
if (supportsAnchorPositioning && !supportsToggleSource) {
	menuTriggers.forEach((trigger, index) => {
		const anchorId = `--ie-anchor-${index}`;
		const menu = menuFor(trigger);
		trigger.style.anchorName = anchorId;
		if (menu) menu.style.positionAnchor = anchorId;
	});
}

// Wire native toggle events + invoker command fallback
menuTriggers.forEach((trigger) => {
	const menu = menuFor(trigger);
	if (!menu) return;

	trigger.addEventListener('pointerdown', (event) => {
		// Prevent focus from firing preview-on-focus before click toggles the popover
		event.preventDefault();
		pointerTrigger = trigger;
	});

	if (supportsPopover) {
		menu.addEventListener('toggle', (event) => {
			handlePopoverToggle(menu, event.newState, trigger);
		});
	}

	if (!supportsInvokerCommands) {
		trigger.addEventListener('click', () => {
			const openedByPointer = pointerTrigger === trigger;
			pointerTrigger = null;

			if (isPopoverOpen(menu)) {
				hidePopoverSafe(menu);
			} else {
				if (!openedByPointer && !rootTriggers.includes(trigger)) {
					enterOnOpen.add(menu);
				}
				showPopoverSafe(menu, trigger);
			}
		});
	} else {
		trigger.addEventListener('click', () => {
			const openedByPointer = pointerTrigger === trigger;
			pointerTrigger = null;
			if (!openedByPointer && !rootTriggers.includes(trigger) && !isPopoverOpen(menu)) {
				enterOnOpen.add(menu);
			}
		});
	}

	if (!rootTriggers.includes(trigger)) {
		trigger.addEventListener('keydown', (event) => {
			if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
				event.preventDefault();
				if (isPopoverOpen(menu)) {
					const items = getEnabledMenuItems(menu);
					const target = event.key === 'ArrowUp' ? items.at(-1) : items[0];
					target?.focus({ preventScroll: true });
				} else {
					enterOnOpen.add(menu);
					trigger.click();
				}
			}
		});
	}
});

// Close fallback popovers on outside click when native Popover API is missing
if (!supportsPopover) {
	document.addEventListener('pointerdown', (event) => {
		const insideTrigger = menuTriggers.some((t) => t.contains(event.target));
		const insideMenu = menuTriggers.map(menuFor).some((m) => m?.contains(event.target));
		if (!insideTrigger && !insideMenu) {
			closeAllMenus();
		}
	});
}

/* ============================================================================
 * Application Menu Bar Behavior (per app-menus & menu guides)
 * ========================================================================== */
function moveToRootTrigger(from, direction) {
	const nextIndex = (rootTriggers.indexOf(from) + direction + rootTriggers.length) % rootTriggers.length;
	const next = rootTriggers[nextIndex];
	rootTriggers.forEach((trigger) => {
		trigger.tabIndex = trigger === next ? 0 : -1;
	});
	rootTriggers.map(menuFor).filter(isPopoverOpen).forEach(hidePopoverSafe);
	next.focus({ preventScroll: true });
}

rootTriggers.forEach((trigger) => {
	const menu = menuFor(trigger);
	if (!menu) return;

	// Preview on focus (ignoring returns from own menu or app-switching)
	trigger.addEventListener('focus', (event) => {
		if (windowWasBlurred) return;
		if (event.relatedTarget && menu.contains(event.relatedTarget)) return;
		if (isPopoverOpen(menu)) return;
		rootTriggers.forEach((other) => {
			if (other !== trigger) hidePopoverSafe(menuFor(other));
		});
		showPopoverSafe(menu, trigger);
	});

	// Hide previewed menu on blur unless focus moved into it or pointer is clicking inside it
	trigger.addEventListener('blur', (event) => {
		if (event.relatedTarget && menu.contains(event.relatedTarget)) return;
		if (menu.matches(':hover')) return;
		if (isPopoverOpen(menu)) {
			hidePopoverSafe(menu);
		}
	});

	// Hover switches open menus instantly; does nothing when nothing is open
	trigger.addEventListener('pointerenter', () => {
		const openRoot = rootTriggers.find((t) => isPopoverOpen(menuFor(t)));
		if (!openRoot || openRoot === trigger) return;
		hidePopoverSafe(menuFor(openRoot));
		trigger.focus({ preventScroll: true, focusVisible: false });
		showPopoverSafe(menu, trigger);
	});

	// Keyboard on top-level triggers
	trigger.addEventListener('keydown', (event) => {
		if (event.key === 'ArrowRight') {
			event.preventDefault();
			moveToRootTrigger(trigger, 1);
		} else if (event.key === 'ArrowLeft') {
			event.preventDefault();
			moveToRootTrigger(trigger, -1);
		} else if (event.key === 'ArrowDown') {
			event.preventDefault();
			if (isPopoverOpen(menu)) {
				getEnabledMenuItems(menu)[0]?.focus({ preventScroll: true });
			} else {
				enterOnOpen.add(menu);
				trigger.click();
			}
		} else if (event.key === 'Home' || event.key === 'End') {
			event.preventDefault();
			if (!isPopoverOpen(menu)) {
				showPopoverSafe(menu, trigger);
			}
			const items = getEnabledMenuItems(menu);
			const target = event.key === 'Home' ? items[0] : items.at(-1);
			target?.focus({ preventScroll: true });
		}
	});
});

// Keyboard & pointer behavior inside popup menus (menubar + Start menu)
menuTriggers.forEach((trigger) => {
	const menu = menuFor(trigger);
	if (!menu) return;
	const isRootMenu = rootTriggers.includes(trigger);

	menu.addEventListener('keydown', (event) => {
		if (event.key === 'Escape') {
			event.preventDefault();
			event.stopPropagation();
			hidePopoverSafe(menu);
			trigger.focus({ preventScroll: true });
		} else if (isRootMenu && (event.key === 'ArrowRight' || event.key === 'ArrowLeft')) {
			event.preventDefault();
			moveToRootTrigger(trigger, event.key === 'ArrowRight' ? 1 : -1);
		} else if (event.key === 'Tab') {
			closeAllMenus();
		}
	});

	// Hover follows focus inside menus
	menu.addEventListener('pointermove', (event) => {
		const item = event.target.closest('button');
		if (!item || !menu.contains(item)) return;
		if (document.activeElement !== item) {
			item.focus({ preventScroll: true });
		}
	});

	// Menu item activation
	menu.addEventListener('click', (event) => {
		const item = event.target.closest('button');
		if (!item || !menu.contains(item)) return;

		const isRadio = item.getAttribute('role') === 'menuitemradio';
		const action = item.dataset.action;
		const url = item.dataset.url;
		const sizeOption = item.dataset.sizeOption;

		if (sizeOption) {
			setBrowserSize(sizeOption);
		} else if (url) {
			navigate(url);
		} else if (action) {
			runMenuAction(action);
		}

		const closeNow = () => {
			hidePopoverSafe(menu);
			if (
				action !== 'focus-address' &&
				action !== 'about' &&
				action !== 'close-window' &&
				action !== 'restore-window'
			) {
				trigger.focus({ preventScroll: true, focusVisible: false });
			}
		};

		if (isRadio) {
			setTimeout(closeNow, 220);
		} else {
			closeNow();
		}
	});
});

// Close open menus when focus leaves the menu system (treating menubar & start button as inside)
document.addEventListener('focusin', (event) => {
	const target = event.target;
	const inMenubar = menubar.contains(target);
	const inMenus = menuTriggers.some((t) => t === target || menuFor(t)?.contains(target));
	if (!inMenubar && !inMenus) {
		closeAllMenus();
	}
});

function runMenuAction(action) {
	switch (action) {
		case 'focus-address':
			if (state.closed) break;
			if (state.minimized) setMinimized(false);
			addressInput.focus();
			addressInput.select();
			break;
		case 'go-home':
			if (state.closed) {
				openNewIeWindow();
			} else {
				navigate(START_PAGE_TOKEN);
			}
			break;
		case 'go-blank':
			if (!state.closed) {
				navigate(BLANK_PAGE_TOKEN);
			}
			break;
		case 'open-external':
			if (!state.closed) {
				openExternal();
			}
			break;
		case 'close-window':
			closeIeWindow();
			break;
		case 'copy-url':
			copyCurrentUrl();
			break;
		case 'refresh':
			if (!state.closed) {
				refreshPage();
			}
			break;
		case 'stop':
			if (!state.closed) {
				stopLoading();
			}
			break;
		case 'clear-history': {
			clearPendingHistoryState();
			const sameOriginCurrent = readSameOriginFrameEntry();
			const parsedCurrent = parseSafeAddress(addressInput.value.trim() || START_PAGE_TOKEN);
			state.initialEntry =
				sameOriginCurrent ??
				(parsedCurrent.ok
					? {
							displayUrl: parsedCurrent.displayUrl,
							title: parsedCurrent.title,
							zone: parsedCurrent.zone,
							secure: parsedCurrent.secure,
						}
					: createStartPageEntry());
			window.history.replaceState({ ieRole: 'floor' }, '');
			window.history.pushState({ ieRole: 'active' }, '');
			state.lastKnownHistoryLength = window.history.length;
			state.canGoBack = false;
			state.forwardDepth = 0;
			state.startPageVisits = state.initialEntry.displayUrl === START_PAGE_TOKEN ? 1 : 0;
			updateHistoryControls();
			statusText.textContent = 'Session history cleared';
			announce('Session history cleared');
			break;
		}
		case 'restore-window':
			if (state.closed) {
				openNewIeWindow();
			} else {
				setMinimized(false);
			}
			break;
		case 'center-window':
			centerWindow();
			break;
		case 'about':
			if (aboutDialog && typeof aboutDialog.showModal === 'function') {
				aboutDialog.showModal();
			}
			break;
		default:
			break;
	}
}

/* ============================================================================
 * Window Dragging (pointer capture on title bar + keyboard handle)
 * ========================================================================== */
function initWindowDragging() {
	if (!ieTitlebar || !windowDragHandle) return;

	// Progressively reveal keyboard handle & drag affordance once JS initializes
	windowDragHandle.hidden = false;
	ieTitlebar.dataset.draggable = 'true';

	let dragState = null;

	ieTitlebar.addEventListener('pointerdown', (event) => {
		const control = event.target.closest('button, input, select, textarea, a');
		if (event.button !== 0 || (control && control !== windowDragHandle)) return;

		const stageRect = desktopStage.getBoundingClientRect();
		const winRect = ieWindow.getBoundingClientRect();

		dragState = {
			pointerId: event.pointerId,
			startClientX: event.clientX,
			startClientY: event.clientY,
			offsetX: event.clientX - winRect.left,
			offsetY: event.clientY - winRect.top,
			ratioX: winRect.width > 0 ? (event.clientX - winRect.left) / winRect.width : 0.5,
			stageLeft: stageRect.left,
			stageTop: stageRect.top,
			dragging: false,
		};

		ieTitlebar.setPointerCapture(event.pointerId);
	});

	ieTitlebar.addEventListener('pointermove', (event) => {
		if (!dragState || !ieTitlebar.hasPointerCapture(event.pointerId)) return;

		const dx = event.clientX - dragState.startClientX;
		const dy = event.clientY - dragState.startClientY;

		if (!dragState.dragging) {
			if (Math.hypot(dx, dy) < 4) return;
			dragState.dragging = true;
			ieTitlebar.dataset.dragging = 'true';
			ieWindow.dataset.interacting = 'true';

			// Un-maximize smoothly when dragging from Fit mode
			if (state.viewport === 'fit') {
				restoreFromFit();
				const restoredWidth = ieWindow.offsetWidth;
				dragState.offsetX = Math.round(restoredWidth * dragState.ratioX);
				dragState.offsetY = Math.min(16, ieTitlebar.offsetHeight / 2);
			} else {
				lockWindowPosition();
			}
		}

		const nextX = event.clientX - dragState.stageLeft + desktopStage.scrollLeft - dragState.offsetX;
		const nextY = event.clientY - dragState.stageTop + desktopStage.scrollTop - dragState.offsetY;
		moveWindowTo(nextX, nextY);
	});

	const endDrag = () => {
		if (!dragState) return;
		const didDrag = dragState.dragging;
		dragState = null;
		delete ieTitlebar.dataset.dragging;
		delete ieWindow.dataset.interacting;
		if (didDrag) {
			announce('Internet Explorer window moved');
		}
	};

	ieTitlebar.addEventListener('lostpointercapture', endDrag);
	ieTitlebar.addEventListener('pointercancel', endDrag);

	// Classic Windows XP behavior: double-clicking the title bar toggles Fit / Restore
	ieTitlebar.addEventListener('dblclick', (event) => {
		if (event.target.closest('.caption-btn')) return;
		if (state.viewport === 'fit') {
			restoreFromFit();
			announce('Browser window restored');
		} else {
			setBrowserSize('fit');
		}
	});

	// Keyboard movement on dedicated drag handle button
	windowDragHandle.addEventListener('keydown', (event) => {
		const step = event.shiftKey ? 50 : 20;
		const directions = {
			ArrowLeft: [-step, 0, 'left'],
			ArrowRight: [step, 0, 'right'],
			ArrowUp: [0, -step, 'up'],
			ArrowDown: [0, step, 'down'],
		};

		if (event.key === 'Home' || event.key === 'Enter') {
			event.preventDefault();
			centerWindow();
			return;
		}

		if (!(event.key in directions)) return;
		event.preventDefault();

		if (state.viewport === 'fit') {
			restoreFromFit();
		}
		lockWindowPosition();

		const [dx, dy, label] = directions[event.key];
		moveWindowTo(state.windowX + dx, state.windowY + dy);
		announce(`Internet Explorer moved ${label}`);
	});
}

initWindowDragging();

/* ============================================================================
 * Window Resizing (8 edge/corner pointer handles + keyboard SE handle)
 * ========================================================================== */
function initWindowResizing() {
	const handles = [...ieWindow.querySelectorAll('.resize-handle[data-resize]')];
	if (handles.length === 0) return;

	if (windowResizeHandle) {
		windowResizeHandle.hidden = false;
	}

	handles.forEach((handle) => {
		const dir = handle.dataset.resize;
		let resizeState = null;

		handle.addEventListener('pointerdown', (event) => {
			if (event.button !== 0 || state.viewport === 'fit') return;
			event.preventDefault();

			lockWindowPosition();
			const rect = ieWindow.getBoundingClientRect();

			resizeState = {
				pointerId: event.pointerId,
				startX: event.clientX,
				startY: event.clientY,
				startLeft: state.windowX,
				startTop: state.windowY,
				startWidth: rect.width,
				startHeight: rect.height,
			};

			ieWindow.dataset.interacting = 'true';
			handle.setPointerCapture(event.pointerId);
		});

		handle.addEventListener('pointermove', (event) => {
			if (!resizeState || !handle.hasPointerCapture(event.pointerId)) return;

			const dx = event.clientX - resizeState.startX;
			const dy = event.clientY - resizeState.startY;

			let nextWidth = resizeState.startWidth;
			let nextHeight = resizeState.startHeight;
			let nextLeft = resizeState.startLeft;
			let nextTop = resizeState.startTop;

			if (dir.includes('e')) {
				nextWidth = Math.max(MIN_WINDOW_WIDTH, resizeState.startWidth + dx);
			}

			if (dir.includes('s')) {
				nextHeight = Math.max(MIN_WINDOW_HEIGHT, resizeState.startHeight + dy);
			}

			if (dir.includes('w')) {
				const maxLeftShift = resizeState.startWidth - MIN_WINDOW_WIDTH;
				const clampedDx = Math.max(-resizeState.startLeft, Math.min(dx, maxLeftShift));
				nextLeft = resizeState.startLeft + clampedDx;
				nextWidth = resizeState.startWidth - clampedDx;
			}

			if (dir.includes('n')) {
				const maxTopShift = resizeState.startHeight - MIN_WINDOW_HEIGHT;
				const clampedDy = Math.max(-resizeState.startTop, Math.min(dy, maxTopShift));
				nextTop = resizeState.startTop + clampedDy;
				nextHeight = resizeState.startHeight - clampedDy;
			}

			applyCustomWindowSize(nextWidth, nextHeight);
			if (dir.includes('w') || dir.includes('n')) {
				moveWindowTo(nextLeft, nextTop);
			}
		});

		const endResize = () => {
			if (!resizeState) return;
			resizeState = null;
			delete ieWindow.dataset.interacting;
			const rect = ieWindow.getBoundingClientRect();
			const w = Math.round(rect.width);
			const h = Math.round(rect.height);
			statusText.textContent = `Browser resized to ${w} × ${h}`;
			announce(`Browser resized to ${w} by ${h}`);
		};

		handle.addEventListener('lostpointercapture', endResize);
		handle.addEventListener('pointercancel', endResize);
	});

	if (windowResizeHandle) {
		windowResizeHandle.addEventListener('keydown', (event) => {
			if (state.viewport === 'fit') return;
			const step = event.shiftKey ? 50 : 20;
			const rect = ieWindow.getBoundingClientRect();

			if (event.key === 'ArrowRight') {
				event.preventDefault();
				applyCustomWindowSize(rect.width + step, rect.height, { announceChange: true });
			} else if (event.key === 'ArrowLeft') {
				event.preventDefault();
				applyCustomWindowSize(rect.width - step, rect.height, { announceChange: true });
			} else if (event.key === 'ArrowDown') {
				event.preventDefault();
				applyCustomWindowSize(rect.width, rect.height + step, { announceChange: true });
			} else if (event.key === 'ArrowUp') {
				event.preventDefault();
				applyCustomWindowSize(rect.width, rect.height - step, { announceChange: true });
			}
		});
	}
}

initWindowResizing();

/* ============================================================================
 * Desktop Background Color Picker (for clean screenshots)
 * ========================================================================== */
function normalizeHexColor(raw) {
	const trimmed = String(raw ?? '').trim();
	const match = trimmed.match(/^#?([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/);
	if (!match) return null;
	let digits = match[1].toLowerCase();
	if (digits.length === 3) {
		digits = digits
			.split('')
			.map((ch) => ch + ch)
			.join('');
	}
	return `#${digits}`;
}

function isLightHexColor(hex) {
	const r = Number.parseInt(hex.slice(1, 3), 16) / 255;
	const g = Number.parseInt(hex.slice(3, 5), 16) / 255;
	const b = Number.parseInt(hex.slice(5, 7), 16) / 255;
	const toLinear = (c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
	const luminance = 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
	return luminance > 0.2;
}

function setDesktopBackground(value, { announceChange = true } = {}) {
	const raw = String(value ?? '').trim().toLowerCase();
	const presetButtons = [...document.querySelectorAll('.bg-preset-btn[data-bg-preset]')];

	if (raw === 'bliss') {
		state.bgMode = 'bliss';
		xpDesktop.dataset.bgMode = 'bliss';
		xpDesktop.dataset.desktopTone = 'dark';
		xpDesktop.style.removeProperty('--desktop-bg');
		presetButtons.forEach((btn) => {
			btn.setAttribute('aria-pressed', String(btn.dataset.bgPreset === 'bliss'));
		});
		if (announceChange) {
			statusText.textContent = 'Desktop background set to Windows XP Bliss';
			announce('Desktop background set to Windows XP Bliss');
		}
		return true;
	}

	const hex = normalizeHexColor(raw);
	if (!hex) return false;

	state.bgMode = 'solid';
	state.bgColor = hex;
	xpDesktop.dataset.bgMode = 'solid';
	xpDesktop.dataset.desktopTone = isLightHexColor(hex) ? 'light' : 'dark';
	xpDesktop.style.setProperty('--desktop-bg', hex);
	bgColorInput.value = hex;
	bgHexInput.value = hex;

	presetButtons.forEach((btn) => {
		btn.setAttribute('aria-pressed', String(btn.dataset.bgPreset.toLowerCase() === hex));
	});

	if (announceChange) {
		statusText.textContent = `Desktop background set to ${hex}`;
		announce(`Desktop background set to ${hex}`);
	}
	return true;
}

function initBackgroundPicker() {
	if (!bgTrigger || !bgPopover) return;

	if (supportsAnchorPositioning && !supportsToggleSource) {
		bgTrigger.style.anchorName = '--ie-anchor-bg';
		bgPopover.style.positionAnchor = '--ie-anchor-bg';
	}

	if (supportsPopover) {
		bgPopover.addEventListener('toggle', (event) => {
			bgTrigger.setAttribute('aria-expanded', String(event.newState === 'open'));
			if (event.newState === 'open') {
				positionPopoverFallback(bgPopover, bgTrigger);
			}
		});
	}

	if (!supportsInvokerCommands) {
		bgTrigger.addEventListener('click', () => {
			if (isPopoverOpen(bgPopover)) {
				hidePopoverSafe(bgPopover);
				bgTrigger.setAttribute('aria-expanded', 'false');
			} else {
				showPopoverSafe(bgPopover, bgTrigger);
				bgTrigger.setAttribute('aria-expanded', 'true');
			}
		});
	}

	if (!supportsPopover) {
		document.addEventListener('pointerdown', (event) => {
			if (!bgTrigger.contains(event.target) && !bgPopover.contains(event.target)) {
				if (isPopoverOpen(bgPopover)) {
					hidePopoverSafe(bgPopover);
					bgTrigger.setAttribute('aria-expanded', 'false');
				}
			}
		});
	}

	document.querySelectorAll('.bg-preset-btn[data-bg-preset]').forEach((btn) => {
		btn.addEventListener('click', () => {
			setDesktopBackground(btn.dataset.bgPreset);
		});
	});

	bgColorInput.addEventListener('input', () => {
		setDesktopBackground(bgColorInput.value, { announceChange: false });
	});

	bgColorInput.addEventListener('change', () => {
		setDesktopBackground(bgColorInput.value, { announceChange: true });
	});

	bgHexInput.addEventListener('input', () => {
		const normalized = normalizeHexColor(bgHexInput.value);
		if (normalized) {
			state.bgMode = 'solid';
			state.bgColor = normalized;
			xpDesktop.dataset.bgMode = 'solid';
			xpDesktop.dataset.desktopTone = isLightHexColor(normalized) ? 'light' : 'dark';
			xpDesktop.style.setProperty('--desktop-bg', normalized);
			bgColorInput.value = normalized;
			document.querySelectorAll('.bg-preset-btn[data-bg-preset]').forEach((btn) => {
				btn.setAttribute('aria-pressed', String(btn.dataset.bgPreset.toLowerCase() === normalized));
			});
		}
	});

	const commitHexInput = () => {
		if (!setDesktopBackground(bgHexInput.value, { announceChange: true })) {
			bgHexInput.value = state.bgColor;
		}
	};

	bgHexInput.addEventListener('blur', commitHexInput);
	bgHexInput.addEventListener('keydown', (event) => {
		if (event.key === 'Enter' && !event.isComposing) {
			event.preventDefault();
			commitHexInput();
		}
	});
}

initBackgroundPicker();

/* ============================================================================
 * Focusgroup Fallbacks (only installed when native focusgroup is unsupported)
 * ========================================================================== */
if (!('focusGroup' in HTMLElement.prototype)) {
	// Menu focusgroup fallback
	document.querySelectorAll('[focusgroup~="menu"]').forEach((group) => {
		group.setAttribute('role', 'menu');
		group.querySelectorAll('button:not([role])').forEach((item) => {
			item.setAttribute('role', 'menuitem');
		});

		group.addEventListener(
			'keydown',
			(event) => {
				if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
				const items = [...group.querySelectorAll('button')]
					.filter((item) => item.closest('[focusgroup]') === group)
					.filter((item) => !item.disabled && item.getAttribute('aria-disabled') !== 'true');
				const current = items.indexOf(document.activeElement);
				if (current < 0 || items.length === 0) return;

				const next =
					event.key === 'Home'
						? 0
						: event.key === 'End'
							? items.length - 1
							: (current + (event.key === 'ArrowUp' ? -1 : 1) + items.length) % items.length;
				event.preventDefault();
				event.stopImmediatePropagation();
				items[next].focus({ preventScroll: true });
			},
			true,
		);
	});

	// Toolbar focusgroup roving-tabindex fallback
	document.querySelectorAll('[role="toolbar"][focusgroup~="toolbar"]').forEach((bar) => {
		const items = [...bar.querySelectorAll('button')];
		if (items.length === 0) return;

		items.forEach((btn, i) => {
			btn.tabIndex = i === 0 ? 0 : -1;
		});

		bar.addEventListener('focusin', ({ target }) => {
			if (items.includes(target)) {
				items.forEach((btn) => {
					btn.tabIndex = btn === target ? 0 : -1;
				});
			}
		});

		bar.addEventListener('keydown', (event) => {
			const current = items.indexOf(document.activeElement);
			if (current < 0) return;

			const vertical = bar.getAttribute('aria-orientation') === 'vertical';
			const rtl = getComputedStyle(bar).direction === 'rtl';
			const steps = vertical
				? { ArrowDown: 1, ArrowUp: -1 }
				: { ArrowRight: rtl ? -1 : 1, ArrowLeft: rtl ? 1 : -1 };

			let nextIndex = -1;
			if (event.key === 'Home') {
				nextIndex = 0;
			} else if (event.key === 'End') {
				nextIndex = items.length - 1;
			} else if (event.key in steps) {
				nextIndex = (current + steps[event.key] + items.length) % items.length;
			}

			if (nextIndex >= 0) {
				event.preventDefault();
				items[nextIndex].focus({ preventScroll: true });
			}
		});
	});
}

/* ============================================================================
 * Progressive Interest Invoker Tooltips for Icon-Only Toolbar Buttons
 * ========================================================================== */
if ('interestForElement' in HTMLButtonElement.prototype && supportsAnchorPositioning) {
	document.querySelectorAll('#ie-toolbar button[title]').forEach((btn, index) => {
		const tip = document.createElement('div');
		tip.id = `ie-tb-tip-${index}`;
		tip.className = 'xp-tooltip';
		tip.textContent = btn.title;
		tip.setAttribute('popover', 'hint');
		btn.setAttribute('interestfor', tip.id);
		btn.removeAttribute('title');
		document.body.append(tip);
	});
}

/* ============================================================================
 * Live Taskbar Clock
 * ========================================================================== */
function updateClock() {
	const now = new Date();
	const formatted = now.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
	xpClock.textContent = formatted;
	xpClock.dateTime = now.toISOString();
}

updateClock();
setInterval(updateClock, 30_000);

/* ============================================================================
 * Initial State from Optional Query Parameters (?url=...&size=...&bg=...)
 * ========================================================================== */
initHistoryGuard();

const params = new URLSearchParams(window.location.search);
const initialSize = params.get('size');
if (initialSize && VALID_VIEWPORTS.has(initialSize)) {
	setBrowserSize(initialSize, { announceChange: false });
} else {
	setBrowserSize('800x600', { announceChange: false });
}

const initialBg = params.get('bg');
if (initialBg) {
	setDesktopBackground(initialBg, { announceChange: false });
}

const initialUrl = params.get('url');
if (initialUrl) {
	state.canGoBack = false;
	state.forwardDepth = 0;
	state.startPageVisits = 0;
	navigate(initialUrl, { pushHistory: false, replace: true });
} else {
	let alreadyLoadedStart = false;
	try {
		alreadyLoadedStart =
			iframe.contentDocument?.readyState === 'complete' &&
			iframe.contentWindow?.location?.href === START_PAGE_RESOLVED_URL;
	} catch {
		alreadyLoadedStart = false;
	}
	state.initialLoadPending = !alreadyLoadedStart;
	updateHistoryControls();
	syncWindowSizeReadout();
	bindStartPageLinks();
}
