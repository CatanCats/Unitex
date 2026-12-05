// Beatbump's own inline script from its published index.html (extension pages can't run inline scripts).

			var parcelRequire;

			// if (!("appearance" in localStorage)) {
			// 	localStorage.theme = "Dark";
			// }
			const hasSettings = localStorage.settings;
			if (!hasSettings) document.documentElement.classList.add("Dark");
			else
				document.documentElement.classList.add(
					JSON.parse(hasSettings)?.appearance?.Theme ?? "Dark",
				);
		