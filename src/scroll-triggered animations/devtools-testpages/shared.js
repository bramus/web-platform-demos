const createDebugLine = ({
	trigger,
	labelPrefix = "",
	rangePart,
	rangeValue,
	topOrBottom,
	offset,
	subjectSize,
	color,
}) => {
	const $line = document.createElement("div");
	$line.classList.add("debug-line", rangePart);

	if (trigger) {
		$line.dataset.trigger = trigger;
	}

	$line.dataset.label = labelPrefix
		? `${labelPrefix} ${rangePart}: ${rangeValue}`
		: `${rangePart}: ${rangeValue}`;
	$line.dataset.topOrBottom = topOrBottom;
	$line.dataset.offset = offset;
	$line.dataset.color = color;
	$line.dataset.width = subjectSize[0];
	$line.dataset.height = subjectSize[1];

	$line.style[topOrBottom] = offset;

	document.body.appendChild($line);
};

const STANDARD_SINGLE_TRIGGER_LINES = (subjectSize = ["200px", "200px"]) => [
	{
		trigger: "--t",
		rangePart: "trigger-activation-range-start",
		rangeValue: "contain 25%",
		topOrBottom: "bottom",
		offset: "calc((100svh - 200px) * 0.25)",
		subjectSize,
		color: "#1d4ed8",
	},
	{
		trigger: "--t",
		rangePart: "trigger-activation-range-end",
		rangeValue: "contain 75%",
		topOrBottom: "top",
		offset: "calc((100svh - 200px) * 0.25)",
		subjectSize,
		color: "#1d4ed8",
	},
	{
		trigger: "--t",
		rangePart: "trigger-active-range-start",
		rangeValue: "entry 105%",
		topOrBottom: "bottom",
		offset: "calc((200px * 1.05) - 200px)",
		subjectSize,
		color: "#15803d",
	},
	{
		trigger: "--t",
		rangePart: "trigger-active-range-end",
		rangeValue: "exit -5%",
		topOrBottom: "top",
		offset: "calc((200px * 1.05) - 200px)",
		subjectSize,
		color: "#15803d",
	},
];

const DEMO_DEBUG_LINES = {
	"single-trigger": STANDARD_SINGLE_TRIGGER_LINES(["200px", "200px"]),
	"two-triggers": [
		{
			trigger: "--t1",
			labelPrefix: "[--t1]",
			rangePart: "trigger-activation-range-start",
			rangeValue: "contain 20%",
			topOrBottom: "bottom",
			offset: "calc((100svh - 200px) * 0.20)",
			subjectSize: ["200px", "200px"],
			color: "#1d4ed8",
		},
		{
			trigger: "--t1",
			labelPrefix: "[--t1]",
			rangePart: "trigger-activation-range-end",
			rangeValue: "contain 80%",
			topOrBottom: "top",
			offset: "calc((100svh - 200px) * 0.20)",
			subjectSize: ["200px", "200px"],
			color: "#1d4ed8",
		},
		{
			trigger: "--t1",
			labelPrefix: "[--t1]",
			rangePart: "trigger-active-range-start",
			rangeValue: "entry 105%",
			topOrBottom: "bottom",
			offset: "calc((200px * 1.05) - 200px)",
			subjectSize: ["200px", "200px"],
			color: "#15803d",
		},
		{
			trigger: "--t1",
			labelPrefix: "[--t1]",
			rangePart: "trigger-active-range-end",
			rangeValue: "exit -5%",
			topOrBottom: "top",
			offset: "calc((200px * 1.05) - 200px)",
			subjectSize: ["200px", "200px"],
			color: "#15803d",
		},
		{
			trigger: "--t2",
			labelPrefix: "[--t2]",
			rangePart: "trigger-activation-range-start",
			rangeValue: "contain 40%",
			topOrBottom: "bottom",
			offset: "calc((100svh - 200px) * 0.40)",
			subjectSize: ["200px", "200px"],
			color: "#7e22ce",
		},
		{
			trigger: "--t2",
			labelPrefix: "[--t2]",
			rangePart: "trigger-activation-range-end",
			rangeValue: "contain 60%",
			topOrBottom: "top",
			offset: "calc((100svh - 200px) * 0.40)",
			subjectSize: ["200px", "200px"],
			color: "#7e22ce",
		},
		{
			trigger: "--t2",
			labelPrefix: "[--t2]",
			rangePart: "trigger-active-range-start",
			rangeValue: "contain 10%",
			topOrBottom: "bottom",
			offset: "calc((100svh - 200px) * 0.10)",
			subjectSize: ["200px", "200px"],
			color: "#c2410c",
		},
		{
			trigger: "--t2",
			labelPrefix: "[--t2]",
			rangePart: "trigger-active-range-end",
			rangeValue: "contain 90%",
			topOrBottom: "top",
			offset: "calc((100svh - 200px) * 0.10)",
			subjectSize: ["200px", "200px"],
			color: "#c2410c",
		},
	],
	"triggered-and-time-based": STANDARD_SINGLE_TRIGGER_LINES(["200px", "200px"]),
	"two-subjects-one-trigger": STANDARD_SINGLE_TRIGGER_LINES(["424px", "200px"]),
	"multiple-scoped-triggers": STANDARD_SINGLE_TRIGGER_LINES(["200px", "200px"]),
};

const demoId = document.body.dataset.demo;

if (demoId && CSS.supports("timeline-trigger-name: --t")) {
	const lines = DEMO_DEBUG_LINES[demoId] ?? [];
	for (const line of lines) {
		createDebugLine(line);
	}
}

const $pauseToggle = document.getElementById("toggle-regular-animation");
if ($pauseToggle) {
	$pauseToggle.addEventListener("click", () => {
		const isPaused = document.documentElement.dataset.regularPaused === "true";
		if (isPaused) {
			delete document.documentElement.dataset.regularPaused;
			$pauseToggle.textContent = "Pause infinite animation";
		} else {
			document.documentElement.dataset.regularPaused = "true";
			$pauseToggle.textContent = "Play infinite animation";
		}
	});
}
