document.querySelectorAll('input[type=radio]').forEach($radio => {
	$radio.addEventListener('click', (e) => {
		if (!document.startViewTransition) return;

		e.preventDefault();

		document.startViewTransition(()=> {
			document.querySelector('.browsers').dataset.filter = e.target.value;
			e.target.checked = true;
		});
	});
})