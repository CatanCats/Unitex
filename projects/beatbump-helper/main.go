//go:build js && wasm

// Beatbump's server (projects/beatbump, its Go backend) inside Unitex Helper.
// The routes are Beatbump's own main.go, unchanged; instead of listening on :8080, the helper hands each
// request from the Beatbump page (music/) to beatbumpServe, and Go's http client reaches YouTube Music
// through the browser's fetch with the helper's own access to music.youtube.com.
package main

import (
	"bytes"
	"encoding/base64"
	"net/http"
	"net/http/httptest"
	"syscall/js"

	"beatbump-server/backend/api"
	"beatbump-server/backend/db"

	"github.com/labstack/echo/v4"
)

func routes() *echo.Echo {
	e := echo.New()

	// From Beatbump's main.go.
	e.GET("/api/v1/search.json", api.SearchEndpointHandler)
	e.GET("/api/v1/player.json", api.PlayerEndpointHandler)
	e.GET("/api/v1/playlist.json", api.PlaylistEndpointHandler)
	e.GET("/api/v1/next.json", api.NextEndpointHandler)
	e.GET("/api/v1/related.json", api.RelatedEndpointHandler)
	e.GET("/api/v1/main.json", api.AlbumEndpointHandler)
	e.GET("/api/v1/get_queue.json", api.GetQueueHandler)
	e.GET("/api/v1/get_search_suggestions.json", api.GetSearchSuggstionsHandler)

	e.GET("/api/v1/home.json", api.HomeEndpointHandler)
	e.GET("/api/v1/explore/:category", api.ExploreEndpointHandler)
	e.GET("/api/v1/explore", api.ExploreEndpointHandler)
	e.GET("/api/v1/trending", api.TrendingEndpointHandler)
	e.GET("/api/v1/trending/:browseId", api.TrendingEndpointHandler)

	e.GET("/api/v1/artist/:artistId", api.ArtistEndpointHandler)

	// Download & Settings
	e.GET("/api/v1/download/playlist", api.DownloadPlaylistHandler)
	e.GET("/api/v1/download/song", api.DownloadSongMixHandler)
	e.GET("/api/v1/downloads", api.GetDownloadsHandler)
	e.GET("/api/v1/downloads/:taskId/tracks", api.GetTaskTracksHandler)
	e.POST("/api/v1/downloads/:taskId/pause", api.PauseTaskHandler)
	e.POST("/api/v1/downloads/:taskId/resume", api.ResumeTaskHandler)
	e.POST("/api/v1/downloads/:taskId/retry", api.RetryTaskHandler)
	e.DELETE("/api/v1/downloads/:taskId", api.DeleteTaskHandler)
	e.DELETE("/api/v1/downloads/:taskId/tracks/:videoId", api.DeleteTrackHandler)
	e.GET("/api/v1/stream/:taskId/:videoId", api.StreamTrackHandler)
	e.GET("/api/v1/settings", api.GetSettingsHandler)
	e.POST("/api/v1/settings", api.UpdateSettingsHandler)
	return e
}

func main() {
	db.InitDB()
	// Beatbump's download worker writes files to disk, which a browser extension can't: not started.
	e := routes()

	// beatbumpServe(method, pathAndQuery, [[name, value]...], bodyBase64) -> Promise<{status, headers, body}>
	js.Global().Set("beatbumpServe", js.FuncOf(func(this js.Value, args []js.Value) any {
		method, target := args[0].String(), args[1].String()
		var body []byte
		if len(args) > 3 && args[3].Type() == js.TypeString {
			body, _ = base64.StdEncoding.DecodeString(args[3].String())
		}
		hdrs := args[2]
		return js.Global().Get("Promise").New(js.FuncOf(func(_ js.Value, p []js.Value) any {
			resolve := p[0]
			go func() {
				req := httptest.NewRequest(method, target, bytes.NewReader(body))
				if hdrs.Type() == js.TypeObject {
					for i := 0; i < hdrs.Length(); i++ {
						req.Header.Add(hdrs.Index(i).Index(0).String(), hdrs.Index(i).Index(1).String())
					}
				}
				rec := httptest.NewRecorder()
				e.ServeHTTP(rec, req)
				out := js.Global().Get("Object").New()
				out.Set("status", rec.Code)
				h := js.Global().Get("Array").New()
				for k, vs := range rec.Header() {
					for _, v := range vs {
						h.Call("push", js.ValueOf([]any{k, v}))
					}
				}
				out.Set("headers", h)
				out.Set("body", base64.StdEncoding.EncodeToString(rec.Body.Bytes()))
				resolve.Invoke(out)
			}()
			return nil
		}))
	}))
	_ = http.StatusOK
	select {}
}
