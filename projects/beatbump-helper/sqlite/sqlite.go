// Package sqlite stands in for github.com/glebarez/sqlite inside Unitex Helper: same Open(dsn), but
// SQLite from github.com/ncruces/go-sqlite3, which builds for WebAssembly. The database is kept in memory
// (a browser extension has no files), so Beatbump's settings and download list last until the helper restarts.
package sqlite

import (
	"github.com/ncruces/go-sqlite3/gormlite"
	"gorm.io/gorm"
)

func Open(dsn string) gorm.Dialector {
	return gormlite.Open("file:beatbump.db?mode=memory&cache=shared")
}
