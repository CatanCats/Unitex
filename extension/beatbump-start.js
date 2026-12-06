// Beatbump's own inline script from its published index.html (extension pages can't run inline scripts).

				{
					__sveltekit_vdd2e1 = {
						base: "",
						env: {"PUBLIC_ALLOW_THUMBNAIL_PROXY":""}
					};

					const element = document.currentScript.parentElement;

					Promise.all([
						import("/bb_app/immutable/entry/start.7496d183.js"),
						import("/bb_app/immutable/entry/app.a3d782a4.js")
					]).then(([kit, app]) => {
						kit.start(app, element);
					});
				}
			