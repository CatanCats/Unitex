//go:build !js

package api

import (
	"context"
	"net"
	"net/http"
)

// Unitex: moved here unchanged from api.go, so the WebAssembly build (http_client_js.go) can use the browser's fetch.
func getHttpClient() http.Client {

	myDialer := net.Dialer{}
	transport := http.DefaultTransport.(*http.Transport).Clone()
	transport.DialContext = func(ctx context.Context, network, addr string) (net.Conn, error) {
		return myDialer.DialContext(ctx, "tcp4", addr)
	}
	client := http.Client{
		Transport: transport,
	}

	return client
}
