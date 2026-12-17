import { test } from 'uvu';
import * as assert from 'uvu/assert';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  DBMS_TYPE,
  Query,
  Filters,
  JoinRole,
  VariantKind,
  DbVariant,
  WhereFilter,
  HavingFilter,
  LazyOrm,
  MariadbLazy,
  PostgreLazy,
  SqliteLazy,
  RawQuery,
  JoinAbstract,
  JoinMariadb,
  TransactionMariadb,
  TransactionPostgre,
  TransactionSqlite,
} from '../index.mjs';
import { c } from '../lib/native.mjs';
import { createNativeRow, readNativeRow } from '../lib/DbVariant.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const cppRef = JSON.parse(fs.readFileSync(path.join(__dirname, 'cpp_ref_expected.json'), 'utf8'));

function serializeParams(pq) {
  const params = pq.params;
  return params.map((v) => {
    try {
      switch (v.kind()) {
        case VariantKind.NULL:
          return { kind: 'null', value: null };
        case VariantKind.BOOL:
          return { kind: 'bool', value: v.toBool() };
        case VariantKind.INT:
          return { kind: 'int', value: Number(v.toInt64()) === v.toJS() ? v.toJS() : v.toInt64() };
        case VariantKind.UINT:
          return { kind: 'uint', value: Number(v.toUInt64()) === v.toJS() ? v.toJS() : v.toUInt64() };
        case VariantKind.DOUBLE:
          return { kind: 'double', value: v.toDouble() };
        case VariantKind.BLOB:
          return { kind: 'blob', value: Array.from(v.toBlob()) };
        default:
          return { kind: 'string', value: v.toString() };
      }
    } finally {
      v.destroy();
    }
  });
}

function normalizeExpectedParams(expectedParams) {
  return expectedParams.map((p) => {
    if ((p.kind === 'int' || p.kind === 'uint') && !Number.isSafeInteger(p.value)) {
      return { kind: p.kind, value: BigInt(p.value) };
    }
    return p;
  });
}

test('C++/JS parity: MariadbLazy SELECT with nested WHERE, HAVING, GROUP BY, ORDER BY, LIMIT', () => {
  const q = new MariadbLazy('student', Query.SELECT);
  q.setProperties(['age', 'hair', 'name']);
  const wf1 = new WhereFilter(['grade', 'in', [1, 5, 7, 9]]);
  const wf2 = new WhereFilter(['active', '=', true]);
  const combined = new WhereFilter([wf1, new WhereFilter('AND'), wf2]);
  q.setNestedWhere(combined);

  const hf = new HavingFilter(['COUNT(*)', '>', 2]);
  q.setNestedHaving(hf);

  q.setFilter(Filters.GROUPBY, ['group1', 'group2']);
  q.setFilter(Filters.ORDERBY, ['num1', 'num2']);
  q.setDESC(true);
  q.setFilter(Filters.LIMIT, [11, 23]);

  assert.is(q.queryString(), cppRef.mariadb_select.sql);
  assert.is(q.query_with_trim_consecutive_spaces(), cppRef.mariadb_select.trimmed);

  const pq = q.buildParameterized();
  assert.is(pq.sql, cppRef.mariadb_select.pq.sql);
  assert.equal(serializeParams(pq), normalizeExpectedParams(cppRef.mariadb_select.pq.params));

  pq.destroy();
  hf.destroy();
  combined.destroy();
  wf2.destroy();
  wf1.destroy();
  q.destroy();
});

test('C++/JS parity: PostgreLazy INSERT with 64-bit int, blob, null, string', () => {
  const q = new PostgreLazy('users', Query.INSERT);
  q.setProperty('id', 9007199254740993n);
  q.setProperty('name', 'Alice');
  q.setProperty('bio', null);
  q.setProperty('payload', new Uint8Array([0xde, 0xad, 0xbe, 0xef]));

  const pq = q.buildParameterized();
  assert.is(pq.sql, cppRef.postgres_insert.pq.sql);
  assert.equal(serializeParams(pq), [
    { kind: 'null', value: null },
    { kind: 'int', value: 9007199254740993n },
    { kind: 'string', value: 'Alice' },
    { kind: 'blob', value: [0xde, 0xad, 0xbe, 0xef] },
  ]);

  pq.destroy();
  q.destroy();
});

test('C++/JS parity: SqliteLazy UPDATE with WHERE', () => {
  const q = new SqliteLazy('items', Query.UPDATE);
  q.setProperty('title', 'Updated');
  q.setProperty('count', 42);
  q.setNestedWhere(new WhereFilter(['id', '=', 7]));

  assert.is(q.queryString(), cppRef.sqlite_update.sql);
  const pq = q.buildParameterized();
  assert.is(pq.sql, cppRef.sqlite_update.pq.sql);
  assert.equal(serializeParams(pq), normalizeExpectedParams(cppRef.sqlite_update.pq.params));

  pq.destroy();
  q.destroy();
});

test('C++/JS parity: MariadbLazy BULK_INSERT and BULK_UPDATE', () => {
  const bulkIns = new MariadbLazy('users', Query.BULK_INSERT);
  bulkIns.setProperties([
    { id: 1, name: 'A' },
    { id: 2, name: 'B' },
  ]);
  const pq = bulkIns.buildParameterized();
  assert.is(pq.sql, cppRef.mariadb_bulk_insert.sql);
  assert.equal(serializeParams(pq), normalizeExpectedParams(cppRef.mariadb_bulk_insert.params));
  pq.destroy();
  bulkIns.destroy();

  const bulkUpd = new MariadbLazy('users', Query.BULK_UPDATE);
  bulkUpd.setPrimaryKey('id');
  bulkUpd.setProperties([
    { id: 1, name: 'A2' },
    { id: 2, name: 'B2' },
  ]);
  assert.is(bulkUpd.queryString(), cppRef.mariadb_bulk_update_sql);
  bulkUpd.destroy();
});

test('C++/JS parity: JoinMariadb exact SQL', () => {
  const primary = new MariadbLazy('users', Query.SELECT);
  primary.setProperties(['id', 'name']);
  const orders = new MariadbLazy('orders', Query.SELECT);
  orders.setProperties(['total']);

  const join = new JoinMariadb();
  join.setPrimary(primary);
  join.add(JoinRole.LEFT, orders, 'user_id', 'id');

  assert.is(join.toSql(), cppRef.mariadb_join.sql);
  assert.is(join.toSqlTrimmed(), cppRef.mariadb_join.trimmed);

  join.destroy();
  orders.destroy();
  primary.destroy();
});

test('C++/JS parity: Transactions exact SQL', () => {
  const q1 = new MariadbLazy('logs', Query.INSERT);
  q1.setProperty('msg', 'hello');
  const txM = new TransactionMariadb();
  txM.append(q1);
  assert.is(txM.toSqlTrimmed(), cppRef.tx_mariadb);

  const q2 = new PostgreLazy('logs', Query.INSERT);
  q2.setProperty('msg', 'hello');
  const txP = new TransactionPostgre();
  txP.append(q2);
  assert.is(txP.toSqlTrimmed(), cppRef.tx_postgres);

  const q3 = new SqliteLazy('logs', Query.INSERT);
  q3.setProperty('msg', 'hello');
  const txS = new TransactionSqlite();
  txS.append(q3);
  assert.is(txS.toSqlTrimmed(), cppRef.tx_sqlite);

  txM.destroy();
  txP.destroy();
  txS.destroy();
  q1.destroy();
  q2.destroy();
  q3.destroy();
});

test('Regression: RawQuery.scan() handle lifetime & post-scan contract checks', () => {
  const scan = RawQuery.scan(
    'SELECT * FROM users WHERE id = $1 AND name = $2',
    DBMS_TYPE.Postgres
  );
  assert.is(scan.valid, cppRef.raw_scan.valid);
  assert.is(scan.tokens.length, cppRef.raw_scan.token_count);

  // Invoking contract methods AFTER scan() returned must work without UAF
  assert.is(scan.numberedContractSatisfied(2), cppRef.raw_scan.numbered_2);
  assert.is(scan.numberedContractSatisfied(1), cppRef.raw_scan.numbered_1);
  assert.is(scan.positionalContractSatisfied(2), cppRef.raw_scan.positional_2);

  // Explicit destroy is idempotent and prevents use-after-destroy
  scan.destroy();
  scan.destroy();
  assert.throws(() => scan.numberedContractSatisfied(2), /destroyed/);
  assert.throws(() => scan.positionalContractSatisfied(2), /destroyed/);
});

test('Regression: DbVariant Row round-trip preserves non-string Map keys without collisions', () => {
  const inputMap = new Map([
    [1, 'int-one'],
    ['1', 'str-one'],
    [true, 'bool-true'],
    ['true', 'str-true'],
    [9007199254740993n, 'big-int'],
  ]);

  const rowHandle = createNativeRow(inputMap);
  try {
    assert.is(Number(c.row_size(rowHandle)), 5);

    const kInt = new DbVariant(1);
    const kStr = new DbVariant('1');
    assert.is(c.row_contains_variant_key(rowHandle, kInt.handle), true);
    assert.is(c.row_contains_variant_key(rowHandle, kStr.handle), true);
    kInt.destroy();
    kStr.destroy();

    const roundTrip = readNativeRow(rowHandle);
    assert.ok(roundTrip instanceof Map);
    assert.is(roundTrip.size, 5);
    assert.is(roundTrip.get(1), 'int-one');
    assert.is(roundTrip.get('1'), 'str-one');
    assert.is(roundTrip.get(true), 'bool-true');
    assert.is(roundTrip.get('true'), 'str-true');
    assert.is(roundTrip.get(9007199254740993n), 'big-int');
  } finally {
    c.row_destroy(rowHandle);
  }

  // Plain object / string-only row still returns plain object by default, or Map with { asMap: true }
  const q = new MariadbLazy('t', Query.INSERT);
  q.setProperty('a', 1);
  q.setProperty('b', 'two');
  assert.equal(q.properties(), { a: 1, b: 'two' });
  const asMap = q.properties({ asMap: true });
  assert.ok(asMap instanceof Map);
  assert.is(asMap.get('a'), 1);
  assert.is(asMap.get('b'), 'two');
  q.destroy();
});

test('Error handling: invalid inputs and unsupported DBMS operations', () => {
  assert.throws(() => JoinAbstract.createForDbms(DBMS_TYPE.Postgres));
  assert.throws(() => JoinAbstract.createForDbms(DBMS_TYPE.Sqlite3));

  const generic = new LazyOrm();
  generic.setTableName('t');
  generic.setQueryType(Query.SELECT);
  assert.throws(() => generic.queryString());
  assert.throws(() => generic.buildParameterized());
  generic.destroy();

  assert.throws(() => new DbVariant({ unsupported: 'object' }), TypeError);
});

test.run();
