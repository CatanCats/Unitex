//go:build js

package utils

import "errors"

// Unitex: inside Unitex Helper (WebAssembly) there is no disk to measure.
func GetFreeDiskSpace(path string) (uint64, error) {
	return 0, errors.New("no disk in the browser")
}
