# lazy-orm-js

JavaScript/Node.js bindings for [`lazy-orm-cpp`](https://github.com/mmjvox/lazy-orm-cpp) via the [`lazy-orm-wrapper`](https://github.com/mmjvox/lazy-orm-wrapper) C ABI (`lazyorm_*`).

`lazy-orm-js` is designed for **API and behavioral compatibility** with `lazy-orm-cpp`. Developers familiar with `lazy-orm-cpp` can reuse their query-building code in JavaScript with only minimal syntax adaptations for C++ vs. JavaScript language differences.

## Architecture

- **`lazy-orm-cpp`**: Canonical C++ ORM implementation (SQL generation, parameterized queries, filters, joins, transactions, variants, results).
- **`lazy-orm-wrapper`**: Native C ABI (`lazyorm_*`) exposing `lazy-orm-cpp` to FFI consumers.
- **`lazy-orm-js`**: Thin JavaScript FFI layer (`koffi`) + idiomatic JS wrapper classes mirroring `lazy-orm-cpp` classes, enums, and semantics.

## C++ to JavaScript Translation Rules

| C++ (`lazy-orm-cpp`) | JavaScript (`lazy-orm-js`) |
| --- | --- |
| `nullptr` / `std::monostate` | `null` |
| `int64_t` / `uint64_t` | `BigInt` (for 64-bit precision) or `Number` (safe integers) |
| `std::vector<uint8_t>` (BLOB) | `Uint8Array` / `Buffer` |
| `std::vector<T>` / `std::initializer_list<T>` | `Array` (`[...]`) |
| `std::map<DbVariant, DbVariant>` | Plain object (`{ key: value }`) or `Map` |
| `operator[]` / `operator<<` | `setProperty()`, `setProperties()`, `setFilter()`, `setNestedWhere()`, `setNestedHaving()` |
| RAII destructors | `FinalizationRegistry` + explicit `.destroy()` (idempotent) |

## Supported Backends & Inherited Limitations

- **Query Builders**: `LazyOrm` (generic), `MariadbLazy`, `PostgreLazy`, `SqliteLazy`.
- **Transactions**: `LazyTransaction`, `TransactionMariadb`, `TransactionPostgre`, `TransactionSqlite`.
- **Joins**: `JoinMariadb` (and `JoinAbstract.createForDbms(DBMS_TYPE.MariaDB)`). PostgreSQL and SQLite3 joins are not implemented in `lazy-orm-cpp` and throw an unsupported error.

## Native Library Requirements

By default, `lazy-orm-js` loads:
```
lib/native/<platform>-<arch>/liblazy-orm-wrapper.{so,dylib,dll}
```
You can override this path using the `LAZY_ORM_LIBRARY_PATH` environment variable.

## Running Tests

```bash
npm test
```
