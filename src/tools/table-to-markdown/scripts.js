const inputArea = document.getElementById('input');
const outputArea = document.getElementById('output');
const padCheckbox = document.getElementById('pad-checkbox');

function parseTSV(tsv) {
	if (!tsv) return [];
	const rows = [];
	let currentRow = [];
	let currentCell = '';
	let inQuotes = false;

	for (let i = 0; i < tsv.length; i++) {
		const char = tsv[i];
		const nextChar = tsv[i + 1];

		if (inQuotes) {
			// Handle escaped quotes inside quoted strings
			if (char === '"' && nextChar === '"') {
				currentCell += '"';
				i++; // skip the next quote
			} else if (char === '"') {
				inQuotes = false;
			} else {
				currentCell += char;
			}
		} else {
			if (char === '"' && currentCell === '') {
				inQuotes = true;
			} else if (char === '\t') {
				currentRow.push(currentCell);
				currentCell = '';
			} else if (char === '\n' || char === '\r') {
				if (char === '\r' && nextChar === '\n') {
					i++; // Skip the \n of a \r\n pair
				}
				currentRow.push(currentCell);
				rows.push(currentRow);
				currentRow = [];
				currentCell = '';
			} else {
				currentCell += char;
			}
		}
	}

	currentRow.push(currentCell);
	rows.push(currentRow);

	// Remove trailing empty row caused by final newline when copying from spreadsheet
	if (rows.length > 0 && rows[rows.length - 1].length === 1 && rows[rows.length - 1][0] === '') {
		rows.pop();
	}

	return rows;
}

function generateMarkdown(rows, pad) {
	if (!rows || rows.length === 0) return '';

	// Clean cells: replace newlines with <br> and escape pipes
	const cleanedRows = rows.map((row) =>
		row.map((cell) => cell.replace(/\r?\n/g, '<br>').replace(/\|/g, '\\|'))
	);

	// Ensure all rows have the same number of columns based on the widest row
	const maxCols = Math.max(...cleanedRows.map((r) => r.length));
	cleanedRows.forEach((row) => {
		while (row.length < maxCols) row.push('');
	});

	const colWidths = Array(maxCols).fill(3); // minimum 3 dashes for markdown

	if (pad) {
		cleanedRows.forEach((row) => {
			row.forEach((cell, i) => {
				colWidths[i] = Math.max(colWidths[i], cell.length);
			});
		});
	}

	// Insert the header separator under the first row
	const separator = colWidths.map((w) => '-'.repeat(pad ? w : 3));
	cleanedRows.splice(1, 0, separator);

	const mdRows = cleanedRows.map((row, rowIndex) => {
		return '| ' + row.map((cell, i) => {
			return pad && rowIndex !== 1 ? cell.padEnd(colWidths[i], ' ') : cell;
		}).join(' | ') + ' |';
	});

	return mdRows.join('\n');
}

const convert = () => {
	const parsed = parseTSV(inputArea.value);
	outputArea.value = generateMarkdown(parsed, padCheckbox.checked);
};

inputArea.addEventListener('input', convert);
padCheckbox.addEventListener('change', convert);