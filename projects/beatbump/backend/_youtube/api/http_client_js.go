//go:build js

package api

import "net/http"

// Unitex: in WebAssembly (inside Unitex Helper) Go's http.Transport uses the browser's fetch,
// which it only does when no custom dialer is set.
func getHttpClient() http.Client {
	return http.Client{}
}
