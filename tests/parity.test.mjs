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
import { c, checkStatus } from '../lib/native.mjs';
import { createNativeRow, readNativeRow } from '../lib/DbVariant.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const cppRef = JSON.parse(fs.readFileSync(path.join(__dirname, 'cpp_ref_expected.json'), 'utf8'));

const MIN_SAFE_BIGINT = BigInt(Number.MIN_SAFE_INTEGER);
const MAX_SAFE_BIGINT = BigInt(Number.MAX_SAFE_INTEGER);

function serializeVariant(v) {
  switch (v.kind()) {
    case VariantKind.NULL:
      return { kind: 'null', value: null };
    case VariantKind.BOOL:
      return { kind: 'bool', value: v.toBool() };
    case VariantKind.INT: {
      const bi = v.toInt64();
      const value = bi >= MIN_SAFE_BIGINT && bi <= MAX_SAFE_BIGINT ? Number(bi) : bi;
      return { kind: 'int', value };
    }
    case VariantKind.UINT: {
      const bi = v.toUInt64();
      const value = bi <= MAX_SAFE_BIGINT ? Number(bi) : bi;
      return { kind: 'uint', value };
    }
    case VariantKind.DOUBLE:
      return { kind: 'double', value: v.toDouble() };
    case VariantKind.BLOB:
      return { kind: 'blob', value: Array.from(v.toBlob()) };
    default:
      return { kind: 'string', value: v.toString() };
  }
}

function serializeParams(pq) {
  const params = pq.params;
  return params.map((v) => {
    try {
      return serializeVariant(v);
    } finally {
      v.destroy();
    }
  });
}

function normalizeExpectedVariant(p) {
  if (p.kind === 'int' || p.kind === 'uint') {
    if (typeof p.value !== 'string') {
      throw new TypeError(`Expected decimal string for ${p.kind} in C++ reference JSON`);
    }
    const bi = BigInt(p.value);
    const value = bi >= MIN_SAFE_BIGINT && bi <= MAX_SAFE_BIGINT ? Number(bi) : bi;
    return { kind: p.kind, value };
  }
  return p;
}

function normalizeExpectedParams(expectedParams) {
  return expectedParams.map(normalizeExpectedVariant);
}

function expectedVariantToJS(normalized) {
  if (normalized.kind === 'blob') {
    return new Uint8Array(normalized.value);
  }
  return normalized.value;
}

function buildDeepHavingFilterJS() {
  const c1 = new HavingFilter(['[func]COUNT(*)', '>', 2]);
  const c2 = new HavingFilter(['[func]SUM(score)', '>=', 9007199254740993n]);
  const c3 = new HavingFilter(['[func]AVG(score)', '<', 5]);
  const innerRight1 = new HavingFilter([c2, new HavingFilter('OR'), c3]);
  const leftBranch = new HavingFilter([c1, new HavingFilter('AND'), innerRight1]);

  const c4 = new HavingFilter(['[func]MIN(age)', '<', 18]);
  const c5 = new HavingFilter(['[func]MAX(age)', '>', 65]);
  const c6 = new HavingFilter(['status', '=', 'vip']);
  const innerRight2 = new HavingFilter([c5, new HavingFilter('OR'), c6]);
  const rightBranch = new HavingFilter([c4, new HavingFilter('AND'), innerRight2]);

  const root = new HavingFilter([leftBranch, new HavingFilter('OR NOT'), rightBranch]);
  rightBranch.destroy();
  innerRight2.destroy();
  c6.destroy();
  c5.destroy();
  c4.destroy();
  leftBranch.destroy();
  innerRight1.destroy();
  c3.destroy();
  c2.destroy();
  c1.destroy();
  return root;
}

test('Regression: 64-bit integer precision preserved as decimal strings in C++ reference JSON', () => {
  const rawParams = cppRef.postgres_insert.pq.params;
  const uintParam = rawParams.find((p) => p.kind === 'uint');
  const posInt64Param = rawParams.find((p) => p.kind === 'int' && p.value === '9007199254740993');
  const negInt64Param = rawParams.find((p) => p.kind === 'int' && p.value === '-9007199254740993');
  const safeIntParam = rawParams.find((p) => p.kind === 'int' && p.value === '42');

  assert.ok(uintParam);
  assert.is(typeof uintParam.value, 'string');
  assert.is(uintParam.value, '18446744073709551615');

  assert.ok(posInt64Param);
  assert.is(typeof posInt64Param.value, 'string');
  assert.ok(negInt64Param);
  assert.is(typeof negInt64Param.value, 'string');
  assert.ok(safeIntParam);
  assert.is(typeof safeIntParam.value, 'string');

  const normUint = normalizeExpectedVariant(uintParam);
  const normPos = normalizeExpectedVariant(posInt64Param);
  const normNeg = normalizeExpectedVariant(negInt64Param);
  const normSafe = normalizeExpectedVariant(safeIntParam);

  assert.equal(normUint, { kind: 'uint', value: 18446744073709551615n });
  assert.equal(normPos, { kind: 'int', value: 9007199254740993n });
  assert.is.not(normPos.value, 9007199254740992n);
  assert.equal(normNeg, { kind: 'int', value: -9007199254740993n });
  assert.is.not(normNeg.value, -9007199254740992n);
  assert.equal(normSafe, { kind: 'int', value: 42 });
  assert.is(typeof normSafe.value, 'number');
});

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

test('C++/JS parity: PostgreLazy INSERT compared directly against C++ reference', () => {
  const q = new PostgreLazy('users', Query.INSERT);
  q.setProperty('active', true);
  q.setProperty('bio', null);
  q.setProperty('flags', 18446744073709551615n);
  q.setProperty('id', 9007199254740993n);
  q.setProperty('name', 'Alice');
  q.setProperty('offset_val', -9007199254740993n);
  q.setProperty('payload', new Uint8Array([0xde, 0xad, 0xbe, 0xef]));
  q.setProperty('score', 42);

  assert.is(q.queryString(), cppRef.postgres_insert.sql);

  const pq = q.buildParameterized();
  assert.is(pq.sql, cppRef.postgres_insert.pq.sql);

  const actualParams = serializeParams(pq);
  const expectedParams = normalizeExpectedParams(cppRef.postgres_insert.pq.params);
  assert.equal(actualParams, expectedParams);

  // Verify parameter order sensitivity
  const swapped = expectedParams.slice();
  [swapped[0], swapped[1]] = [swapped[1], swapped[0]];
  assert.not.equal(actualParams, swapped);

  pq.destroy();
  q.destroy();
});

test('C++/JS parity: Nested HAVING composition and grouping across MariaDB and PostgreSQL', () => {
  const deepHf = buildDeepHavingFilterJS();
  assert.is(deepHf.toString(), cppRef.nested_having.having_str);

  const ma = new MariadbLazy('student', Query.SELECT);
  ma.setProperties(['name', 'status']);
  ma.setFilter(Filters.GROUPBY, ['name', 'status']);
  ma.setNestedHaving(deepHf);

  assert.is(ma.queryString(), cppRef.nested_having.mariadb_sql);
  assert.is(ma.query_with_trim_consecutive_spaces(), cppRef.nested_having.mariadb_trimmed);
  const maPq = ma.buildParameterized();
  assert.is(maPq.sql, cppRef.nested_having.mariadb_pq.sql);
  assert.equal(serializeParams(maPq), normalizeExpectedParams(cppRef.nested_having.mariadb_pq.params));

  const pg = new PostgreLazy('student', Query.SELECT);
  pg.setProperties(['name', 'status']);
  pg.setFilter(Filters.GROUPBY, ['name', 'status']);
  pg.setNestedHaving(deepHf);

  assert.is(pg.queryString(), cppRef.nested_having.postgres_sql);
  assert.is(pg.query_with_trim_consecutive_spaces(), cppRef.nested_having.postgres_trimmed);
  const pgPq = pg.buildParameterized();
  assert.is(pgPq.sql, cppRef.nested_having.postgres_pq.sql);
  assert.equal(serializeParams(pgPq), normalizeExpectedParams(cppRef.nested_having.postgres_pq.params));

  // Verify nested grouping distinction: ((A AND B) OR C) vs (A AND (B OR C))
  const a = new HavingFilter(['[func]COUNT(*)', '>', 1]);
  const b = new HavingFilter(['status', '=', 'active']);
  const condC = new HavingFilter(['role', '=', 'admin']);

  const ab = new HavingFilter([a, new HavingFilter('AND'), b]);
  const leftGrouped = new HavingFilter([ab, new HavingFilter('OR'), condC]);

  const bc = new HavingFilter([b, new HavingFilter('OR'), condC]);
  const rightGrouped = new HavingFilter([a, new HavingFilter('AND'), bc]);

  const qLeft = new MariadbLazy('users', Query.SELECT);
  qLeft.setProperties(['status', 'role']);
  qLeft.setFilter(Filters.GROUPBY, ['status', 'role']);
  qLeft.setNestedHaving(leftGrouped);

  const qRight = new MariadbLazy('users', Query.SELECT);
  qRight.setProperties(['status', 'role']);
  qRight.setFilter(Filters.GROUPBY, ['status', 'role']);
  qRight.setNestedHaving(rightGrouped);

  const leftSql = qLeft.query_with_trim_consecutive_spaces();
  const rightSql = qRight.query_with_trim_consecutive_spaces();
  assert.is(leftSql, cppRef.nested_having.left_grouped_sql);
  assert.is(rightSql, cppRef.nested_having.right_grouped_sql);
  assert.is.not(leftSql, rightSql);

  const leftPq = qLeft.buildParameterized();
  const rightPq = qRight.buildParameterized();
  assert.is(leftPq.sql, cppRef.nested_having.left_grouped_pq.sql);
  assert.is(rightPq.sql, cppRef.nested_having.right_grouped_pq.sql);
  assert.is.not(leftPq.sql, rightPq.sql);
  assert.equal(serializeParams(leftPq), normalizeExpectedParams(cppRef.nested_having.left_grouped_pq.params));
  assert.equal(serializeParams(rightPq), normalizeExpectedParams(cppRef.nested_having.right_grouped_pq.params));

  rightPq.destroy();
  leftPq.destroy();
  qRight.destroy();
  qLeft.destroy();
  rightGrouped.destroy();
  bc.destroy();
  leftGrouped.destroy();
  ab.destroy();
  condC.destroy();
  b.destroy();
  a.destroy();
  pgPq.destroy();
  pg.destroy();
  maPq.destroy();
  ma.destroy();
  deepHf.destroy();
});

test('C++/JS parity: Canonical C++ Row Variant-key ordering, types, and values', () => {
  const inputMap = new Map([
    [1, 'int-one'],
    ['1', 'str-one'],
    [true, 'bool-true'],
    ['true', 'str-true'],
    [false, false],
    ['false', null],
    [9007199254740993n, 9223372036854775807n],
    [18446744073709551615n, new Uint8Array([0xca, 0xfe])],
  ]);

  const expectedEntries = cppRef.variant_row.entries.map((entry) => ({
    key: normalizeExpectedVariant(entry.key),
    value: normalizeExpectedVariant(entry.value),
  }));

  const rowHandle = createNativeRow(inputMap);
  try {
    const nativeSize = Number(c.row_size(rowHandle));
    assert.is(nativeSize, cppRef.variant_row.size);

    // Inspect native entries directly in canonical std::map<DbVariant, DbVariant> order
    const actualNativeEntries = [];
    for (let i = 0; i < nativeSize; i++) {
      const outKey = [null];
      const outVal = [null];
      checkStatus(c.row_entry_at(rowHandle, i, outKey, outVal));
      const kVar = DbVariant.fromHandle(outKey[0]);
      const vVar = DbVariant.fromHandle(outVal[0]);
      try {
        actualNativeEntries.push({
          key: serializeVariant(kVar),
          value: serializeVariant(vVar),
        });
      } finally {
        kVar.destroy();
        vVar.destroy();
      }
    }
    assert.equal(actualNativeEntries, expectedEntries);

    // Verify variant-key lookup for every entry in the C++ reference without collisions
    for (const expected of expectedEntries) {
      const jsKey = expectedVariantToJS(expected.key);
      const kVar = new DbVariant(jsKey);
      const vPtr = c.row_get_variant_key(rowHandle, kVar.handle);
      assert.ok(vPtr);
      const vVar = DbVariant.fromHandle(vPtr);
      try {
        assert.equal(serializeVariant(vVar), expected.value);
      } finally {
        vVar.destroy();
        kVar.destroy();
      }
    }

    // Verify readNativeRow round-trip Map matches C++ reference entries and order
    const roundTrip = readNativeRow(rowHandle);
    assert.ok(roundTrip instanceof Map);
    assert.is(roundTrip.size, cppRef.variant_row.size);

    const roundTripPairs = Array.from(roundTrip.entries());
    const expectedPairs = expectedEntries.map((e) => [
      expectedVariantToJS(e.key),
      expectedVariantToJS(e.value),
    ]);
    assert.equal(roundTripPairs, expectedPairs);
  } finally {
    c.row_destroy(rowHandle);
  }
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

test('Query types parity: DELETE, INSERT_UPDATE, INSERT_IGNORE, SELECT_DISTINCT, COUNT, CONTAINS, RAW_QUERY', () => {
  const q6 = cppRef.phase6_query_types;
  const p2 = cppRef.phase2_audit;

  // DELETE (MariadbLazy) against C++ reference
  const del = new MariadbLazy('users', Query.DELETE);
  del.appendWhere(['id', '=', 42n]);
  const delPq = del.buildParameterized();
  try {
    assert.is(delPq.sql, q6.mariadb_delete.sql);
    assert.equal(serializeParams(delPq), normalizeExpectedParams(q6.mariadb_delete.params));
  } finally {
    delPq.destroy();
    del.destroy();
  }

  // INSERT_IGNORE (PostgreLazy) against C++ reference
  const insIgn = new PostgreLazy('users', Query.INSERT_IGNORE);
  insIgn.setProperty('id', 1);
  insIgn.setProperty('name', 'Ada');
  const insIgnPq = insIgn.buildParameterized();
  try {
    assert.is(insIgnPq.sql, q6.pg_insert_ignore.sql);
    assert.equal(serializeParams(insIgnPq), normalizeExpectedParams(q6.pg_insert_ignore.params));
  } finally {
    insIgnPq.destroy();
    insIgn.destroy();
  }

  // INSERT_UPDATE (SqliteLazy) against C++ reference
  const insUpd = new SqliteLazy('users', Query.INSERT_UPDATE);
  insUpd.setPrimaryKey('id');
  insUpd.setProperty('id', 1);
  insUpd.setProperty('name', 'Ada');
  const insUpdPq = insUpd.buildParameterized();
  try {
    assert.is(insUpdPq.sql, q6.sqlite_insert_update.sql);
    assert.equal(serializeParams(insUpdPq), normalizeExpectedParams(q6.sqlite_insert_update.params));
  } finally {
    insUpdPq.destroy();
    insUpd.destroy();
  }

  // SELECT_DISTINCT (MariadbLazy) against phase2_audit C++ reference
  const dist = new MariadbLazy('users', Query.SELECT_DISTINCT);
  dist.setProperties(['name', 'role']);
  assert.is(dist.queryString(), p2.select_distinct);
  dist.destroy();

  // COUNT (SqliteLazy) against C++ reference
  const cnt = new SqliteLazy('users', Query.COUNT);
  cnt.setCountType(['*']);
  assert.is(cnt.queryString(), q6.sqlite_count);
  cnt.destroy();

  // CONTAINS (MariadbLazy) against C++ reference
  const cont = new MariadbLazy('users', Query.CONTAINS);
  cont.appendWhere(['email', '=', 'ada@example.com']);
  const contPq = cont.buildParameterized();
  try {
    assert.is(contPq.sql, q6.mariadb_contains.sql);
    assert.equal(serializeParams(contPq), normalizeExpectedParams(q6.mariadb_contains.params));
  } finally {
    contPq.destroy();
    cont.destroy();
  }

  // RAW_QUERY (PostgreLazy) against C++ reference
  const raw = new PostgreLazy();
  raw.setQueryType(Query.RAW_QUERY);
  raw.setTableName('SELECT * FROM logs WHERE id = 1;');
  assert.is(raw.queryString(), q6.pg_raw_query);
  raw.destroy();
});

test.run();
