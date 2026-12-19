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
| `int64_t` / `uint64_t` | `BigInt` (for 64-bit precision) or `Number` (safe integers); explicit `DbVariant.fromUInt64()` / `fromInt64()` / `fromUInt32()` / `fromInt32()` |
| `long double` | IEEE-754 `Number` (`double`) |
| `std::vector<std::byte>` (BLOB) | `Uint8Array` / `Buffer` |
| `std::vector<T>` / `std::initializer_list<T>` | `Array` (`[...]`), including nested filter array literals |
| `std::map<DbVariant, DbVariant>` | Plain object (`{ key: value }`) or `Map` (preserving non-string `DbVariant` keys) |
| `q << "col"` / `q << {k, v}` | `q.addPropertyKey("col")` / `q.setProperty(k, v)` |
| `q["col"] = v` / `q["col"]` | `q.putPropertyDirect("col", v)` / `q.getProperty("col")` |
| `q[WHERE] = wf` / `q[HAVING] = hf` | `q.appendWhere(wf)` / `q.appendHaving(hf)` (plus `replaceWhere()`, `clearWhere()`, `replaceHaving()`, `clearHaving()`) |
| `q[Filters.ORDERBY]` / `filter[clause] = v` | `filter.reserveFilter(clause)` + `filter.setFilterForReserved(v)`, or `q.setFilter(clause, v)` |
| `join[Primary] = q` / `join[Joins] = {...}` | `join.setPrimary(q)` / `join.setJoins([new Joined(...)])` |
| `a = b` (`operator=`) | `a.assign(b)` (copy-assigns builders/results/joins; append-assigns `WhereFilter`/`HavingFilter` matching C++) |
| Empty SQL `""` failure sentinel | Thrown `Error` with `lazyorm_last_error()` message |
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

Currently, a prebuilt native binary is bundled only for `linux-x64` (requiring at least `GLIBC_2.32`, `GLIBCXX_3.4.32`, and `CXXABI_1.3.9`). Other platforms and architectures must build `lazy-orm-wrapper` from source and set `LAZY_ORM_LIBRARY_PATH`.

## Running Tests

```bash
npm test
```
