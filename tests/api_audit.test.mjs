import { test } from 'uvu';
import * as assert from 'uvu/assert';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  DBMS_TYPE,
  Query,
  Filters,
  Where,
  NestedWhere,
  Having,
  JoinRole,
  QueryState,
  VariantKind,
  Count,
  Primary_Key,
  Unique_Keys,
  Primary,
  Joins,
  DbVariant,
  DbList,
  WhereFilter,
  WhereFilterPostgre,
  HavingFilter,
  FilteringLazy,
  MariadbFilteringLazy,
  PostgreFilteringLazy,
  SqliteFilteringLazy,
  AbstractLazy,
  LazyOrm,
  MariadbLazy,
  PostgreLazy,
  SqliteLazy,
  Joined,
  JoinAbstract,
  JoinMariadb,
  LazyTransaction,
  TransactionMariadb,
  TransactionPostgre,
  TransactionSqlite,
  Result,
  ResultRow,
} from '../index.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const cppRef = JSON.parse(
  fs.readFileSync(path.join(__dirname, 'cpp_ref_expected.json'), 'utf8')
).phase2_audit;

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
  return pq.params.map((v) => {
    try {
      return serializeVariant(v);
    } finally {
      v.destroy();
    }
  });
}

function normalizeExpectedVariant(p) {
  if (p.kind === 'int' || p.kind === 'uint') {
    const bi = BigInt(p.value);
    const value = bi >= MIN_SAFE_BIGINT && bi <= MAX_SAFE_BIGINT ? Number(bi) : bi;
    return { kind: p.kind, value };
  }
  return p;
}

function normalizeExpectedParams(params) {
  return params.map(normalizeExpectedVariant);
}

test('Enums, tag constants, and AbstractLazy.version match C++ public symbols', () => {
  assert.is(AbstractLazy.version, cppRef.version);
  assert.is(NestedWhere, Where);
  assert.is(NestedWhere.NNone, -10);
  assert.is(Having.NNone, -10);
  assert.is(JoinRole.LeftJoin, 0);
  assert.is(JoinRole.RightJoin, 1);
  assert.is(JoinRole.InnerJoin, 2);
  assert.is(JoinRole.FullJoin, 3);
  assert.is(JoinRole.CrossJoin, 4);
  assert.is(QueryState.UndefinedQuery, 0);
  assert.is(QueryState.QuerySuccess, 1);
  assert.is(QueryState.QueryFailed, 2);
  assert.is(QueryState.QueryExecuting, 3);
  assert.is(QueryState.NoResultQuery, 4);
  assert.is(Count.COUNT_PROPS, 0);
  assert.is(Primary_Key.PrimaryKey, 0);
  assert.is(Unique_Keys.UniqueKeys, 0);
  assert.is(Primary.Primary, 0);
  assert.is(Joins.Joins, 0);
  assert.is(LazyTransaction.DBMS_TYPE, DBMS_TYPE);
});

test('DbVariant & DbList: embedded NUL strings, C++ method names, numeric factories, alterations', () => {
  const nulStr = new DbVariant('ab\u0000cd');
  assert.is(nulStr.length(), cppRef.nul_str.len);
  assert.is(nulStr.toString(), cppRef.nul_str.str);
  assert.is(nulStr.isMonostate(), false);
  assert.is(nulStr.empty(), false);
  nulStr.destroy();

  const mono = new DbVariant();
  assert.is(mono.isMonostate(), true);
  assert.is(mono.empty(), true);
  mono.destroy();

  const col = new DbVariant('col_name');
  assert.is(col.setBackTick(), cppRef.backtick);
  assert.is(col.setDoubleQuote(), cppRef.double_quote);
  assert.is(col.setQuote(), cppRef.quote);
  col.destroy();

  const cleanFn = new DbVariant('[func]COUNT(*)');
  assert.is(cleanFn.toCleanString(), cppRef.clean_fn);
  cleanFn.destroy();

  const bestMatch = new DbVariant('12345');
  bestMatch.alterStringToBestMatchType();
  assert.equal(serializeVariant(bestMatch), normalizeExpectedVariant(cppRef.best_match));
  bestMatch.destroy();

  const strNum = new DbVariant('3.5');
  strNum.alterStringToNumber();
  assert.equal(serializeVariant(strNum), normalizeExpectedVariant(cppRef.str_to_num));
  assert.is(strNum.toLongDouble(), 3.5);
  strNum.destroy();

  const u64Small = DbVariant.fromUInt64(42n);
  assert.is(u64Small.typeName(), cppRef.u64_small.typeName);
  assert.is(u64Small.toULongLong(), 42n);
  assert.equal(serializeVariant(u64Small), normalizeExpectedVariant(cppRef.u64_small.val));
  u64Small.destroy();

  const i64Val = DbVariant.fromInt64(-99n);
  assert.is(i64Val.toLongLong(), -99n);
  i64Val.destroy();

  const list = new DbList();
  assert.is(list.empty(), true);
  list.setList([1, 2, 3]);
  assert.is(list.empty(), false);
  const clonedList = list.clone();
  list.append(4);
  assert.equal(clonedList.toArray(), [1, 2, 3]);
  assert.equal(list.toArray(), [1, 2, 3, 4]);
  clonedList.destroy();
  list.destroy();
});

test('C++/JS parity: DbVariant.getFiltersToStringMap() matches std::map<std::string, Filters>', () => {
  // Verify Filters enum constants remain unchanged and frozen
  assert.is(Object.isFrozen(Filters), true);
  assert.equal(Object.entries(Filters), [
    ['None', -10],
    ['ORDERBY', 1],
    ['ORDERBY_DESC', 2],
    ['ORDERBY_ASC', 3],
    ['LIMIT', 4],
    ['GROUPBY', 5],
  ]);

  const v = new DbVariant();
  const filtersMap = v.getFiltersToStringMap();

  // Verify Map return type and size
  assert.ok(filtersMap instanceof Map);
  assert.is(filtersMap.size, cppRef.filters_to_string_map.length);

  // Compare every key, value, type, and iteration order against C++ std::map<std::string, Filters>
  const expectedEntries = cppRef.filters_to_string_map.map((e) => [e.key, e.value]);
  const actualEntries = Array.from(filtersMap.entries());
  assert.equal(actualEntries, expectedEntries);

  for (const [k, val] of filtersMap) {
    assert.is(typeof k, 'string');
    assert.is(typeof val, 'number');
    assert.is(filtersMap.get(k), Filters[k]);
    // Verify mapping is not reversed (enum integer or stringified integer is never a key)
    assert.is(filtersMap.has(val), false);
    assert.is(filtersMap.has(String(val)), false);
  }

  // Verify value semantics (fresh Map returned per call) and destroyed-handle protection
  filtersMap.set('EXTRA', 999);
  const secondMap = v.getFiltersToStringMap();
  assert.is(secondMap.has('EXTRA'), false);
  assert.is(secondMap.size, cppRef.filters_to_string_map.length);

  v.destroy();
  assert.throws(() => v.getFiltersToStringMap(), /destroyed/);
});

test('WhereFilter, WhereFilterPostgre, and HavingFilter: array-literal nesting, assign, inspection, null guard', () => {
  assert.throws(() => new WhereFilter(null), /Null condition text/);
  assert.throws(() => new HavingFilter(null), /Null condition text/);

  const braceWf = new WhereFilter([
    [['age', '>=', 18], ['OR'], ['role', '=', 'admin']],
    ['AND NOT'],
    ['deleted', '=', true],
  ]);
  const braceWfPg = new WhereFilterPostgre(braceWf);
  assert.is(braceWf.toString(), cppRef.brace_where_maria);
  assert.is(braceWfPg.toString(), cppRef.brace_where_pg);

  const assignedWf = new WhereFilter(['a', '=', 1]);
  assignedWf.assign(new WhereFilter(['b', '=', 2]));
  assert.is(assignedWf.toString(), cppRef.assigned_where);

  const nestedHf = new HavingFilter([[['COUNT(*)', '>', 1], ['OR'], ['SUM(x)', '>', 5]]]);
  const children = nestedHf.nestedHavingFilters();
  assert.is(children.length, 1);
  for (const ch of children) ch.destroy();

  nestedHf.destroy();
  assignedWf.destroy();
  braceWfPg.destroy();
  braceWf.destroy();
});

test('Filtering classes: tagged setFilter, reserved filter workflow, and dialect copy constructors', () => {
  const mfTagged = new MariadbFilteringLazy();
  mfTagged.setFilter(['orderby_desc', 'num1', 'num2']);
  mfTagged.setFilter(['groupby', 'g1', 'g2']);
  mfTagged.setFilter(['limit', 5, 10]);
  assert.is(
    mfTagged.filter_conditions_with_trim_consecutive_spaces(),
    cppRef.filter_tagged_maria
  );

  const pfConverted = new PostgreFilteringLazy(mfTagged);
  const sfConverted = new SqliteFilteringLazy(pfConverted);
  const genConverted = new FilteringLazy(sfConverted);
  assert.is(
    pfConverted.filter_conditions_with_trim_consecutive_spaces(),
    cppRef.filter_converted_pg
  );
  assert.is(
    sfConverted.filter_conditions_with_trim_consecutive_spaces(),
    cppRef.filter_converted_sqlite
  );
  assert.equal(genConverted.orderConditions(), ['num1', 'num2']);

  const mfReserved = new MariadbFilteringLazy();
  mfReserved.reserveFilter(Filters.ORDERBY_ASC);
  assert.is(mfReserved.reservedFilter(), Filters.ORDERBY_ASC);
  mfReserved.setFilterForReserved(['c1', 'c2']);
  assert.is(mfReserved.reservedFilter(), Filters.None);
  mfReserved.setFilterForReserved([
    [Filters.GROUPBY, 'g_res'],
    [Filters.LIMIT, [20, 40]],
  ]);
  assert.is(
    mfReserved.filter_conditions_with_trim_consecutive_spaces(),
    cppRef.filter_reserved_maria
  );

  mfReserved.destroy();
  genConverted.destroy();
  sfConverted.destroy();
  pfConverted.destroy();
  mfTagged.destroy();
});

test('Query builders: DISTINCT, INSERT_UPDATE, INSERT_IGNORE, CONTAINS, COUNT, RAW_QUERY, conversions, where mutation', () => {
  // SELECT_DISTINCT toggle
  const qDist = new MariadbLazy('users', Query.SELECT);
  qDist.setProperties(['name', 'role']);
  qDist.enableDistinctSelect(true);
  assert.is(qDist.queryType(), Query.SELECT_DISTINCT);
  assert.is(qDist.queryString(), cppRef.select_distinct);
  qDist.enableDistinctSelect(false);
  assert.is(qDist.queryType(), Query.SELECT);
  qDist.destroy();

  // PostgreSQL INSERT_UPDATE (with uniqueKeys)
  const qUpsert = new PostgreLazy('users', Query.INSERT_UPDATE);
  qUpsert.setUniqueKeys(['email']);
  assert.equal(qUpsert.uniqueKeys(), ['email']);
  qUpsert.setProperty('email', 'a@b.com');
  qUpsert.setProperty('name', 'Ada');
  const pqUpsert = qUpsert.buildParameterized();
  assert.is(pqUpsert.sql, cppRef.pg_upsert.sql);
  assert.equal(serializeParams(pqUpsert), normalizeExpectedParams(cppRef.pg_upsert.params));
  pqUpsert.destroy();
  qUpsert.destroy();

  // SQLite INSERT_IGNORE
  const qIgnore = new SqliteLazy('users', Query.INSERT_IGNORE);
  qIgnore.setProperty('id', 1);
  qIgnore.setProperty('name', 'Ada');
  const pqIgnore = qIgnore.buildParameterized();
  assert.is(pqIgnore.sql, cppRef.sqlite_insert_ignore.sql);
  assert.equal(
    serializeParams(pqIgnore),
    normalizeExpectedParams(cppRef.sqlite_insert_ignore.params)
  );
  pqIgnore.destroy();
  qIgnore.destroy();

  // PostgreSQL CONTAINS
  const qContains = new PostgreLazy('users', Query.CONTAINS);
  qContains.setNestedWhere(new WhereFilter(['id', '=', 9]));
  const pqContains = qContains.buildParameterized();
  assert.is(pqContains.sql, cppRef.pg_contains.sql);
  assert.equal(serializeParams(pqContains), normalizeExpectedParams(cppRef.pg_contains.params));
  pqContains.destroy();
  qContains.destroy();

  // COUNT props + COUNT(...) shorthand vs putPropertyDirect (q["COUNT(...)"])
  const qCount = new MariadbLazy('users', Query.SELECT);
  qCount.setCountType(['id', '[DISTINCT]role']);
  qCount.setProperty('COUNT(score)', '');
  qCount.putPropertyDirect('COUNT(literal_col)', 'kept');
  assert.equal(qCount.countProps(), ['id', '[DISTINCT]role', 'score']);
  const directProp = qCount.getProperty('COUNT(literal_col)');
  assert.is(directProp.toJS(), 'kept');
  directProp.destroy();
  assert.is(qCount.queryString(), cppRef.count_select_sql);
  qCount.destroy();

  // RAW_QUERY (PostgreSQL numbered & MariaDB positional with shorthand *)
  const qRawPg = new PostgreLazy('SELECT $2 AS second_val, $1 AS first_val', Query.RAW_QUERY);
  qRawPg.setProperty('p1', 100);
  qRawPg.setProperty('p2', 'hello');
  assert.is(qRawPg.queryString(), cppRef.raw_pg.sql);
  const pqRawPg = qRawPg.buildParameterized();
  assert.is(pqRawPg.sql, cppRef.raw_pg.pq.sql);
  assert.equal(serializeParams(pqRawPg), normalizeExpectedParams(cppRef.raw_pg.pq.params));
  pqRawPg.destroy();
  qRawPg.destroy();

  const qRawMa = new MariadbLazy('SELECT ? FROM users WHERE id = ?', Query.RAW_QUERY);
  qRawMa.addPropertyKey('*');
  qRawMa.setProperty('z_id', 77);
  assert.is(qRawMa.queryString(), cppRef.raw_ma.sql);
  const pqRawMa = qRawMa.buildParameterized();
  assert.is(pqRawMa.sql, cppRef.raw_ma.pq.sql);
  assert.equal(serializeParams(pqRawMa), normalizeExpectedParams(cppRef.raw_ma.pq.params));
  pqRawMa.destroy();
  qRawMa.destroy();

  // Cross-DBMS conversion constructors (MariaDB -> PostgreSQL -> Sqlite3 -> LazyOrm)
  const srcConv = new MariadbLazy('orders', Query.SELECT);
  srcConv.setProperties(['id', 'total']);
  srcConv.setNestedWhere(new WhereFilter(['total', '>', 50]));
  srcConv.setFilter(Filters.ORDERBY_DESC, ['id']);
  srcConv.setFilter(Filters.LIMIT, [5]);

  const pgFromMa = new PostgreLazy(srcConv);
  const sqFromPg = new SqliteLazy(pgFromMa);
  const genFromSq = new LazyOrm(sqFromPg);
  const clonedMa = srcConv.clone();
  assert.ok(clonedMa instanceof MariadbLazy);
  assert.ok(srcConv.getFilter() instanceof MariadbFilteringLazy);

  const pqPgConv = pgFromMa.buildParameterized();
  assert.is(pqPgConv.sql, cppRef.conv_pg_pq.sql);
  assert.equal(serializeParams(pqPgConv), normalizeExpectedParams(cppRef.conv_pg_pq.params));

  const pqSqConv = sqFromPg.buildParameterized();
  assert.is(pqSqConv.sql, cppRef.conv_sq_pq.sql);
  assert.equal(serializeParams(pqSqConv), normalizeExpectedParams(cppRef.conv_sq_pq.params));

  assert.is(genFromSq.queryString(DBMS_TYPE.MariaDB), cppRef.conv_gen_ma_sql);

  pqSqConv.destroy();
  pqPgConv.destroy();
  clonedMa.destroy();
  genFromSq.destroy();
  sqFromPg.destroy();
  pgFromMa.destroy();
  srcConv.destroy();

  // setNestedWhere vs appendWhere (q[WHERE] = ...) vs clearWhere
  const qWhereMut = new MariadbLazy('items', Query.SELECT);
  qWhereMut.addPropertyKey('id');
  const sameCond = new WhereFilter(['id', '>', 1]);
  qWhereMut.setNestedWhere(sameCond);
  qWhereMut.setNestedWhere(sameCond);
  assert.is(qWhereMut.queryString(), cppRef.where_set_twice);
  qWhereMut.appendWhere(sameCond);
  assert.is(qWhereMut.queryString(), cppRef.where_subscript_append);
  qWhereMut.clearWhere();
  assert.is(qWhereMut.queryString(), cppRef.where_cleared);
  sameCond.destroy();
  qWhereMut.destroy();
});

test('JoinMariadb & Joined: struct construction, setJoins, joinedToString(Joined), assign, C++ method names', () => {
  const jUsers = new MariadbLazy('users', Query.SELECT);
  jUsers.setProperties(['id', 'name']);
  const jOrders = new MariadbLazy('orders', Query.SELECT);
  jOrders.setProperties(['total']);
  const jFlags = new MariadbLazy('flags', Query.SELECT);
  jFlags.setProperties(['flag']);

  const j1 = new Joined(JoinRole.InnerJoin, jOrders, 'user_id', 'id');
  const j2 = new Joined(JoinRole.CrossJoin, jFlags, '', '');

  const jm = JoinAbstract.createForDbms(DBMS_TYPE.MariaDB);
  assert.ok(jm instanceof JoinMariadb);
  jm.setPrimary(jUsers);
  jm.setJoins([j1, j2]);

  const pOne = jm.primaryOne();
  assert.ok(pOne instanceof LazyOrm);
  assert.is(pOne.tableName(), 'users');
  pOne.destroy();

  assert.is(jm.propertiesToJoinedString(jUsers), cppRef.join_props_str);
  assert.is(jm.joinedToString(j1), cppRef.join_j1_str);
  assert.is(jm.joinedToString(j2), cppRef.join_j2_str);

  const jmCopy = new JoinMariadb();
  jmCopy.assign(jm);
  assert.is(jmCopy.queryString(), cppRef.join_assigned_sql);
  assert.is(jmCopy.query_with_trim_consecutive_spaces(), cppRef.join_assigned_sql);

  jmCopy.destroy();
  jm.destroy();
  j2.destroy();
  j1.destroy();
  jFlags.destroy();
  jOrders.destroy();
  jUsers.destroy();
});

test('Transactions: array constructors, cross-DBMS conversion constructors, queries(), queryStringWithoutBegining()', () => {
  const tq1 = new LazyOrm();
  tq1.setTableName('audit');
  tq1.setQueryType(Query.INSERT);
  tq1.setProperty('step', 1);

  const tq2 = new LazyOrm();
  tq2.setTableName('audit');
  tq2.setQueryType(Query.INSERT);
  tq2.setProperty('step', 2);

  const txInit = new TransactionMariadb([tq1, tq2]);
  const txFromMa = new TransactionPostgre(txInit);
  const txGen = new LazyTransaction([tq1, tq2]);

  const qs = txInit.queries();
  assert.is(qs.length, 2);
  assert.ok(qs[0] instanceof LazyOrm);
  for (const q of qs) q.destroy();

  assert.is(txInit.queryStringWithoutBegining(), cppRef.tx_init_ma_no_begin);
  assert.is(txFromMa.queryString(), cppRef.tx_conv_pg_sql);
  assert.is(
    txGen.queryStringWithoutBegining(LazyTransaction.DBMS_TYPE.Sqlite3),
    cppRef.tx_gen_sq_no_begin
  );

  txGen.destroy();
  txFromMa.destroy();
  txInit.destroy();
  tq2.destroy();
  tq1.destroy();
});

test('Result & ResultRow: schema attachment on value(outOfBounds), columnName(outOfBounds), resize(count, row), iteration', () => {
  const res = new Result();
  res.setQueryState(QueryState.QuerySuccess);
  res.setColumnNames(['id', 'name']);
  assert.is(res.columnName(99), cppRef.res_col_oob);

  const r0 = new ResultRow();
  r0.insert('id', 10);
  r0.insert('name', 'Alice');
  res.push_back(r0);

  const fetched0 = res.at(0);
  const byIdx = fetched0.value(1);
  const fbVal = fetched0.value('missing', 'fb');
  assert.equal(serializeVariant(byIdx), cppRef.res_r0_by_idx);
  assert.equal(serializeVariant(fbVal), cppRef.res_r0_fallback);
  fbVal.destroy();
  byIdx.destroy();
  fetched0.destroy();

  // Result.value(outOfBounds) returns empty ResultRow with Result's column schema attached
  const oob = res.value(99);
  assert.is(oob.empty(), true);
  oob.insert('name', 'SchemaAttached');
  const attachedAt1 = oob.at(1);
  assert.equal(serializeVariant(attachedAt1), cppRef.res_oob_attached_idx1);
  attachedAt1.destroy();
  oob.destroy();

  const fillRow = new ResultRow();
  fillRow.insert('id', 20);
  fillRow.insert('name', 'Filled');
  res.resize(3, fillRow);
  assert.is(res.size(), 3);
  assert.is(res.toString(), cppRef.res_resized_str);

  let iterCount = 0;
  for (const row of res) {
    iterCount++;
    row.destroy();
  }
  assert.is(iterCount, 3);

  fillRow.destroy();
  r0.destroy();
  res.destroy();
});

test.run();
