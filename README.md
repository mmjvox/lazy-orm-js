# lazy-orm-js

`lazy-orm-js` is a SQL query builder and ORM data-modeling library for Node.js. It provides dialect-aware query builders, nested `WHERE` and `HAVING` filters, parameterized queries, transactions, joins, and typed result sets for **PostgreSQL**, **MariaDB**, and **SQLite3**.

> **Note:** `lazy-orm-js` generates SQL strings and parameterized query objects; it does not manage database connections or execute queries directly against a database server.

## Installation & Requirements

```bash
npm install lazy-orm-js
```

- **Node.js**: `>= 20.18.0` (ES Modules)
- **Supported platforms**: Prebuilt native binary is currently bundled for `linux-x64` (requiring at least `GLIBC_2.32`, `GLIBCXX_3.4.32`, and `CXXABI_1.3.9`). See [Native Library Requirements](#native-library-requirements) for other platforms.

## Supported Backends & Query Types

### Database Backends

- **Query Builders**: `LazyOrm` (generic), `MariadbLazy`, `PostgreLazy`, `SqliteLazy`
- **Transactions**: `LazyTransaction`, `TransactionMariadb`, `TransactionPostgre`, `TransactionSqlite`
- **Joins**: `JoinMariadb` (or `JoinAbstract.createForDbms(DBMS_TYPE.MariaDB)`). PostgreSQL and SQLite3 joins are not supported and throw an error.

### Query Types (`Query`)

`Query.SELECT`, `Query.SELECT_DISTINCT`, `Query.INSERT`, `Query.INSERT_UPDATE`, `Query.INSERT_IGNORE`, `Query.BULK_INSERT`, `Query.UPDATE`, `Query.BULK_UPDATE`, `Query.DELETE`, `Query.COUNT`, `Query.CONTAINS`, `Query.RAW_QUERY`.

## Query Builder Usage

`lazy-orm-js` supports the original JSON-like, subscript-based LazyOrm API using `LazyOp` alongside the method-based API.

### JSON-like / Subscript API (Primary)

#### SELECT

```js
import { LazyOp, MariadbLazy } from 'lazy-orm-js';

const q = new MariadbLazy();
q[LazyOp.SELECT] = 'admins';
q[LazyOp.PROPERTIES] = ['id', 'username', 'roles', 'disabled', 'tries'];
q[LazyOp.WHERE] = [['id', '=', 10]];

const sql = q.queryString();
```

#### INSERT

```js
import { LazyOp, MariadbLazy } from 'lazy-orm-js';

const q = new MariadbLazy();
q[LazyOp.INSERT] = 'admins';
q['username'] = 'admin';
q['password'] = 'secret';
q['disabled'] = false;
q['tries'] = 0;

const sql = q.queryString();
```

#### UPDATE

```js
import { LazyOp, MariadbLazy } from 'lazy-orm-js';

const q = new MariadbLazy();
q[LazyOp.UPDATE] = 'admins';
q['disabled'] = true;
q['tries'] = 3;
q[LazyOp.WHERE] = [['id', '=', 10]];

const sql = q.queryString();
```

#### DELETE

```js
import { LazyOp, MariadbLazy } from 'lazy-orm-js';

const q = new MariadbLazy();
q[LazyOp.DELETE] = 'admins';
q[LazyOp.WHERE] = [['id', '=', 10]];

const sql = q.queryString();
```

#### Nested WHERE & Parameterized Queries

```js
import { LazyOp, PostgreLazy, Where } from 'lazy-orm-js';

const q = new PostgreLazy();
q[LazyOp.SELECT] = 'users';
q[LazyOp.PROPERTIES] = ['id', 'username'];
q[LazyOp.WHERE] = [
  [['age', '>=', 18], Where.AND, ['active', '=', true]],
  Where.OR,
  ['role', '=', 'admin'],
];

const pq = q.buildParameterized();
console.log(pq.sql, pq.paramsAsJS());
pq.destroy();
```

### Method-based API (Alternative)

Import the dialect-specific builder (or generic `LazyOrm`) and `Query` enum, configure columns/properties, and call `queryString()` to generate SQL:

```js
import { MariadbLazy, Query } from 'lazy-orm-js';

const q = new MariadbLazy('users', Query.SELECT);
q.addPropertyKey('id').addPropertyKey('name');

const sql = q.queryString();
// SELECT `id`, `name` FROM `users`
```

## Property Assignment & Retrieval

Use `setProperty(key, value)` or `putPropertyDirect(key, value)` to assign column values for `INSERT` and `UPDATE` queries, and `getProperty(key)` to retrieve them:

```js
import { PostgreLazy, Query } from 'lazy-orm-js';

const ins = new PostgreLazy('users', Query.INSERT);
ins.setProperty('name', 'Ada');
ins.putPropertyDirect('age', 36);

console.log(ins.getProperty('name')); // 'Ada'
console.log(ins.queryString());
// INSERT INTO "users" ("name", "age") VALUES ('Ada', 36)
```

For selecting multiple columns at once, use `setProperties(['col1', 'col2'])`.

## WHERE, HAVING & Nested Filter Expressions

Filters can be built using `WhereFilter` (or `WhereFilterPostgre` for PostgreSQL) and `HavingFilter`, supporting arbitrarily nested boolean expressions (`AND`, `OR`, `NOT`) via array literals:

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

// GROUP BY and HAVING filter
q.setFilter(Filters.GROUPBY, 'user_id');
q.appendHaving(new HavingFilter(['SUM(amount)', '>', 100]));
```

Additional filter management methods on builders include `replaceWhere()`, `clearWhere()`, `replaceHaving()`, `clearHaving()`, and `setFilter(clause, value)` for `Filters.ORDERBY`, `Filters.ORDERBY_ASC`, `Filters.ORDERBY_DESC`, `Filters.LIMIT`, and `Filters.GROUPBY`.

On `WhereFilter` / `HavingFilter` instances, you can also use `reserveFilter(clause)` followed by `setFilterForReserved(value)`, or `assign(otherFilter)` to append-assign.

## Joins

`JoinMariadb` (and `JoinAbstract.createForDbms(DBMS_TYPE.MariaDB)`) supports building multi-table `JOIN` queries using `Joined` descriptors and `JoinRole` (`LeftJoin`, `RightJoin`, `InnerJoin`, `FullJoin`, `CrossJoin`):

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

> **Limitation:** Joins are only supported for MariaDB. Attempting to create or use joins for PostgreSQL or SQLite3 throws an unsupported error.

## Parameterized Queries & Parameter Types

Call `buildParameterized()` on a query builder to generate a `ParameterizedQuery` containing a placeholder-based `sql` string and typed parameters (`paramsAsJS()`):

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

### Supported Value Types & `DbVariant`

- `null` — SQL `NULL`
- `Boolean` — boolean values
- `Number` — IEEE-754 doubles or safe integers
- `BigInt` — 64-bit integers; use `DbVariant.fromInt64()`, `DbVariant.fromUInt64()`, `DbVariant.fromInt32()`, or `DbVariant.fromUInt32()` for explicit integer width control
- `String` — text values
- `Uint8Array` / `Buffer` — binary (`BLOB`) data
- `Array` / `DbList` — lists of values
- Plain objects (`{ key: value }`) or `Map` — key-value maps (use `Map` or `TypedRowKey` to preserve non-string keys)

## Transactions

Wrap multiple query builders into a dialect-specific transaction (`TransactionMariadb`, `TransactionPostgre`, `TransactionSqlite`, or `LazyTransaction`):

```js
import { TransactionMariadb, MariadbLazy, Query } from 'lazy-orm-js';

const q1 = new MariadbLazy('accounts', Query.UPDATE);
q1.setProperty('balance', 90).appendWhere(['id', '=', 1]);

const tx = new TransactionMariadb([q1]);
const sql = tx.queryString();
// START TRANSACTION; UPDATE ...; COMMIT;
```

## Results and Result Rows

Use `Result` and `ResultRow` to represent and iterate over tabular query results:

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

## Error Handling

Invalid arguments, type mismatches, unsupported operations (such as PostgreSQL/SQLite3 joins), or query-building failures throw a standard JavaScript `Error` with a descriptive message.

## Object Ownership & Explicit Resource Cleanup

`lazy-orm-js` objects automatically release their underlying resources via `FinalizationRegistry` when garbage-collected. However, for deterministic cleanup in long-running processes or tight loops, every wrapper class provides an idempotent `.destroy()` method:

```js
q.destroy();
```

Use `.assign(other)` to copy-assign builders, results, or joins (and append-assign `WhereFilter` / `HavingFilter` instances).

## Native Library Requirements

By default, `lazy-orm-js` loads the native library from:

```text
lib/native/<platform>-<arch>/liblazy-orm-wrapper.{so,dylib,dll}
```

You can override this path using the `LAZY_ORM_LIBRARY_PATH` environment variable.

Currently, a prebuilt native binary is bundled only for `linux-x64` (requiring at least `GLIBC_2.32`, `GLIBCXX_3.4.32`, and `CXXABI_1.3.9`). Other platforms and architectures must provide a compatible native binary and set `LAZY_ORM_LIBRARY_PATH`.

## Running Tests

```bash
npm test
```
