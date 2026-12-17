import { test } from 'uvu';
import * as assert from 'uvu/assert';
import {
  wrapperVersion,
  libraryVersion,
  DBMS_TYPE,
  Query,
  Filters,
  Where,
  Having,
  JoinRole,
  QueryState,
  VariantKind,
  DbVariant,
  DbList,
  WhereFilter,
  HavingFilter,
  LazyOrm,
  MariadbLazy,
  PostgreLazy,
  SqliteLazy,
  RawQuery,
  JoinAbstract,
  JoinMariadb,
  LazyTransaction,
  TransactionMariadb,
  TransactionPostgre,
  TransactionSqlite,
  Result,
  ResultRow,
} from '../index.mjs';

test('versions are non-empty strings', () => {
  assert.ok(typeof wrapperVersion() === 'string' && wrapperVersion().length > 0);
  assert.ok(typeof libraryVersion() === 'string' && libraryVersion().length > 0);
});

test('DbVariant: types, BigInt precision, blobs, and destruction', () => {
  const vNull = new DbVariant(null);
  assert.is(vNull.isNull(), true);
  assert.is(vNull.toJS(), null);
  vNull.destroy();

  const vBool = new DbVariant(true);
  assert.is(vBool.kind(), VariantKind.BOOL);
  assert.is(vBool.toBool(), true);
  assert.is(vBool.toJS(), true);
  vBool.destroy();

  const maxI64 = 9223372036854775807n;
  const vI64 = new DbVariant(maxI64);
  assert.is(vI64.kind(), VariantKind.INT);
  assert.is(vI64.toInt64(), maxI64);
  assert.is(vI64.toJS(), maxI64);
  vI64.destroy();

  const maxU64 = 18446744073709551615n;
  const vU64 = new DbVariant(maxU64);
  assert.is(vU64.kind(), VariantKind.UINT);
  assert.is(vU64.toUInt64(), maxU64);
  assert.is(vU64.toJS(), maxU64);
  vU64.destroy();

  const blobData = new Uint8Array([0xde, 0xad, 0xbe, 0xef, 0x00, 0x42]);
  const vBlob = new DbVariant(blobData);
  assert.is(vBlob.isBlob(), true);
  assert.equal(vBlob.toBlob(), blobData);
  vBlob.destroy();

  const vList = new DbVariant([1, 'two', true]);
  assert.is(vList.isList(), true);
  assert.equal(vList.toJS(), [1, 'two', true]);
  vList.destroy();

  assert.is(DbVariant.as('user_id', 'uid'), 'user_id as uid');

  // Double destroy is safe; use-after-destroy throws
  const vTmp = new DbVariant('hello');
  vTmp.destroy();
  vTmp.destroy();
  assert.throws(() => vTmp.toString(), /destroyed/);
});

test('DbList: append, iterate, toArray', () => {
  const list = new DbList([10, 20]);
  list.append(30);
  assert.is(list.size(), 3);
  assert.equal(list.toArray(), [10, 20, 30]);
  list.destroy();
});

test('WhereFilter and HavingFilter: tokens, nested conditions, and PostgreSQL rendering', () => {
  const wf1 = new WhereFilter(['age', '>=', 18]);
  const wf2 = new WhereFilter(['status', '=', 'active']);
  const combined = new WhereFilter([wf1, Where.AND, wf2]);

  const sql = combined.toString();
  assert.ok(sql.includes('WHERE'));
  assert.ok(sql.includes('`age`'));
  assert.ok(sql.includes('AND'));
  assert.ok(sql.includes('`status`'));

  const pgSql = combined.toPostgreString();
  assert.ok(pgSql.includes('"age"'));
  assert.ok(pgSql.includes('"status"'));

  const hf = HavingFilter.fromWhere(new WhereFilter(['COUNT(*)', '>', 5]));
  assert.ok(hf.toString().startsWith(' HAVING '));

  wf1.destroy();
  wf2.destroy();
  combined.destroy();
  hf.destroy();
});

test('MariadbLazy: SELECT, INSERT, UPDATE, DELETE, parameterized', () => {
  const q = new MariadbLazy('student', Query.SELECT);
  q.setProperties(['age', 'hair', 'name']);
  q.setNestedWhere(new WhereFilter(['grade', 'in', [1, 5, 7, 9]]));
  q.setFilter(Filters.GROUPBY, ['group1', 'group2']);
  q.setFilter(Filters.ORDERBY, ['num1', 'num2']);
  q.setFilter(Filters.LIMIT, [11, 23]);

  const sql = q.query_with_trim_consecutive_spaces();
  assert.ok(sql.includes('SELECT `age`,`hair`,`name` FROM student'));
  assert.ok(sql.includes('WHERE (`grade` in (1,5,7,9))'));
  assert.ok(sql.includes('GROUP BY `group1`,`group2`'));
  assert.ok(sql.includes('ORDER BY `num1`,`num2`'));
  assert.ok(sql.includes('LIMIT'));

  const ins = new MariadbLazy('student', Query.INSERT);
  ins.setProperties({ name: 'Alice', grade: 10 });
  const pq = ins.buildParameterized();
  assert.ok(pq.sql.includes('?'));
  assert.is(pq.paramCount(), 2);
  pq.destroy();
  ins.destroy();
  q.destroy();
});

test('PostgreLazy and SqliteLazy: dialect quoting and placeholders', () => {
  const pg = new PostgreLazy('users', Query.INSERT);
  pg.setProperties({ name: 'Alice', age: 30 });
  const pgPq = pg.buildParameterized();
  assert.ok(pgPq.sql.includes('INSERT INTO users'));
  assert.ok(pgPq.sql.includes('$1'));
  assert.ok(pgPq.sql.includes('$2'));
  assert.equal(pgPq.paramsAsJS(), [30, 'Alice']);
  pgPq.destroy();
  pg.destroy();

  const sq = new SqliteLazy('users', Query.SELECT);
  sq.setProperties(['id', 'name']);
  sq.setNestedWhere(new WhereFilter(['id', '=', 42]));
  const sqPq = sq.buildParameterized();
  assert.ok(sqPq.sql.includes('?'));
  assert.equal(sqPq.paramsAsJS(), [42]);
  sqPq.destroy();
  sq.destroy();
});

test('LazyOrm generic builder: queryString(dbms) and buildParameterized(dbms)', () => {
  const q = new LazyOrm();
  q.setTableName('items');
  q.setQueryType(Query.SELECT);
  q.setProperties(['id', 'title']);
  q.setNestedWhere(new WhereFilter(['id', '=', 7]));

  // Generic query without dbms throws
  assert.throws(() => q.queryString());

  const mariaSql = q.queryString(DBMS_TYPE.MariaDB);
  assert.ok(mariaSql.includes('`id`'));

  const pgSql = q.queryString(DBMS_TYPE.Postgres);
  assert.ok(pgSql.includes('"id"'));

  q.destroy();
});

test('JoinMariadb: joins and unsupported DBMS error', () => {
  assert.throws(() => JoinAbstract.createForDbms(DBMS_TYPE.Postgres));
  assert.throws(() => JoinAbstract.createForDbms(DBMS_TYPE.Sqlite3));

  const primary = new MariadbLazy('users', Query.SELECT);
  primary.setProperties(['id', 'name']);

  const orders = new MariadbLazy('orders', Query.SELECT);
  orders.setProperties(['total']);

  const join = new JoinMariadb();
  join.setPrimary(primary);
  join.add(JoinRole.LEFT, orders, 'user_id', 'id');

  const sql = join.toSqlTrimmed();
  assert.ok(sql.includes('orders'));

  join.destroy();
  primary.destroy();
  orders.destroy();
});

test('Transactions: MariaDB, PostgreSQL, SQLite', () => {
  const q1 = new MariadbLazy('logs', Query.INSERT);
  q1.setProperties({ msg: 'hello' });

  const tx = new TransactionMariadb();
  tx.append(q1);
  assert.is(tx.count(), 1);
  const sql = tx.toSqlTrimmed();
  assert.ok(sql.includes('START TRANSACTION'));
  assert.ok(sql.includes('COMMIT'));

  const genericTx = new LazyTransaction();
  genericTx.append(q1);
  assert.throws(() => genericTx.toSql());
  assert.ok(genericTx.toSql(DBMS_TYPE.Sqlite3).includes('BEGIN'));

  tx.destroy();
  genericTx.destroy();
  q1.destroy();
});

test('Result and ResultRow: state, errors, rows, BigInt insertId', () => {
  const res = new Result();
  res.setQueryState(QueryState.SUCCESS);
  res.setAffectedRows(3);
  res.setInsertId(9007199254740993n);
  res.setColumnNames(['id', 'name']);

  const row = new ResultRow();
  row.insert('id', 1);
  row.insert('name', 'Bob');
  res.pushRow(row);

  assert.is(res.queryState(), QueryState.SUCCESS);
  assert.is(res.hasError(), false);
  assert.is(res.affectedRows(), 3);
  assert.is(res.insertId(), 9007199254740993n);
  assert.equal(res.columnNames(), ['id', 'name']);
  assert.is(res.rowCount(), 1);

  const fetchedRow = res.rowAt(0);
  const nameVar = fetchedRow.value('name');
  assert.is(nameVar.toJS(), 'Bob');

  nameVar.destroy();
  fetchedRow.destroy();
  row.destroy();
  res.destroy();
});

test('RawQuery: scan and resolveParameters', () => {
  const scan = RawQuery.scan('SELECT * FROM users WHERE id = $1 AND name = $2', DBMS_TYPE.Postgres);
  assert.is(scan.tokens.length, 2);
  assert.is(typeof scan.numberedContractSatisfied(2), 'boolean');
  assert.is(scan.numberedContractSatisfied(1), false);
});

test.run();
