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

## Translation Examples (C++ → JavaScript)

### 1. Database-Specific Builder & SELECT Query

```cpp
// C++
MariadbLazy q("users", Query::SELECT);
q << "id" << "name";
```

```js
// JavaScript
import { MariadbLazy, Query } from 'lazy-orm-js';

const q = new MariadbLazy('users', Query.SELECT);
q.addPropertyKey('id').addPropertyKey('name');
const sql = q.queryString(); // SELECT `id`, `name` FROM `users`
```

### 2. Assigning Properties (INSERT / UPDATE)

```js
import { PostgreLazy, Query } from 'lazy-orm-js';

const ins = new PostgreLazy('users', Query.INSERT);
ins.setProperty('name', 'Ada');
ins.putPropertyDirect('age', 36);
```

### 3. WHERE, HAVING & Nested Filter Expressions

```js
import { MariadbLazy, Query, Filters, WhereFilter, HavingFilter } from 'lazy-orm-js';

const q = new MariadbLazy('orders', Query.SELECT);
q.setProperties(['user_id', 'SUM(amount) AS total']);

// Nested WHERE: (status = 'paid' OR status = 'shipped') AND amount > 10
const wf = new WhereFilter([
  [['status', '=', 'paid'], 'OR', ['status', '=', 'shipped']],
  'AND',
  ['amount', '>', 10],
]);
q.appendWhere(wf);

// HAVING filter
q.setFilter(Filters.GROUPBY, 'user_id');
q.appendHaving(new HavingFilter(['SUM(amount)', '>', 100]));
```

### 4. Joins (MariaDB)

```js
import { JoinMariadb, Joined, JoinRole, MariadbLazy, Query } from 'lazy-orm-js';

const users = new MariadbLazy('users', Query.SELECT);
users.addPropertyKey('id').addPropertyKey('name');

const orders = new MariadbLazy('orders', Query.SELECT);
orders.addPropertyKey('total');

const join = new JoinMariadb();
join.setPrimary(users);
join.setJoins([new Joined(JoinRole.InnerJoin, orders, 'user_id', 'id')]);
const sql = join.queryString();
```

### 5. Parameterized Query Generation & DbVariant Typed Values

```js
import { PostgreLazy, Query, DbVariant } from 'lazy-orm-js';

const q = new PostgreLazy('logs', Query.INSERT);
q.setProperty('id', DbVariant.fromInt64(9007199254740993n));
q.setProperty('payload', new Uint8Array([0xde, 0xad, 0xbe, 0xef]));
q.setProperty('note', null);

const pq = q.buildParameterized();
// pq.sql -> INSERT INTO "logs" ("id", "payload", "note") VALUES ($1, $2, $3)
// pq.paramsAsJS() -> [9007199254740993n, Uint8Array(4), null]
```

### 6. Transactions

```js
import { TransactionMariadb, MariadbLazy, Query } from 'lazy-orm-js';

const q1 = new MariadbLazy('accounts', Query.UPDATE);
q1.setProperty('balance', 90).appendWhere(['id', '=', 1]);

const tx = new TransactionMariadb([q1]);
const sql = tx.queryString(); // START TRANSACTION; UPDATE ...; COMMIT;
```

### 7. Results and Rows

```js
import { Result, ResultRow } from 'lazy-orm-js';

const res = new Result();
res.setColumnNames(['id', 'name']);
const row = new ResultRow();
row.insert('id', 1);
row.insert('name', 'Ada');
res.pushRow(row);

for (const r of res) {
  console.log(r.value('id'), r.value('name'));
}
row.destroy();
res.destroy();
```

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
