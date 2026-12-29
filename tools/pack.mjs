import { readFileSync,writeFileSync } from 'node:fs'
import { gzipSync } from 'node:zlib'
// GitHub Pages has no custom encoding headers. Inflate in the isolated SQL loader.
writeFileSync('public/sql-engine.bin',gzipSync(readFileSync('node_modules/@duckdb/duckdb-wasm/dist/duckdb-eh.wasm'),{level:6}))
