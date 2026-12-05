module unitex-beatbump-helper

go 1.25.0

require (
	beatbump-server v0.0.0
	github.com/labstack/echo/v4 v4.11.4
)

require (
	github.com/glebarez/sqlite v1.11.0 // indirect
	github.com/jinzhu/inflection v1.0.0 // indirect
	github.com/jinzhu/now v1.1.5 // indirect
	github.com/labstack/gommon v0.4.2 // indirect
	github.com/mattn/go-colorable v0.1.13 // indirect
	github.com/mattn/go-isatty v0.0.20 // indirect
	github.com/ncruces/go-sqlite3 v0.34.0 // indirect
	github.com/ncruces/go-sqlite3-wasm/v2 v2.1.35300 // indirect
	github.com/ncruces/go-sqlite3/gormlite v0.34.0 // indirect
	github.com/ncruces/julianday v1.0.0 // indirect
	github.com/valyala/bytebufferpool v1.0.0 // indirect
	github.com/valyala/fasttemplate v1.2.2 // indirect
	golang.org/x/crypto v0.50.0 // indirect
	golang.org/x/net v0.52.0 // indirect
	golang.org/x/sys v0.43.0 // indirect
	golang.org/x/text v0.36.0 // indirect
	golang.org/x/time v0.5.0 // indirect
	gorm.io/gorm v1.31.2 // indirect
)

replace beatbump-server => ../beatbump

// Beatbump's SQLite driver doesn't build for WebAssembly; this one keeps the same Open(dsn) and uses
// ncruces's SQLite (pure Go) in memory.
replace github.com/glebarez/sqlite => ./sqlite
