import { test } from 'uvu';
import * as assert from 'uvu/assert';
import koffi from 'koffi';
import {
  DBMS_TYPE,
  Query,
  Filters,
  Where,
  JoinRole,
  QueryState,
  DbVariant,
  DbList,
  WhereFilter,
  WhereFilterPostgre,
  HavingFilter,
  FilteringAbstractLazy,
  FilteringLazy,
  MariadbFilteringLazy,
  PostgreFilteringLazy,
  SqliteFilteringLazy,
  AbstractLazy,
  LazyOrm,
  MariadbLazy,
  PostgreLazy,
  SqliteLazy,
  RawQuery,
  Joined,
  JoinAbstract,
  JoinMariadb,
  Transaction,
  LazyTransaction,
  TransactionMariadb,
  TransactionPostgre,
  TransactionSqlite,
  Result,
  ResultRow,
} from '../index.mjs';
import { c, NativeHandle } from '../lib/native.mjs';
import {
  withTempVariants,
  createNativeRow,
  readNativeRow,
  createNativeBatch,
  readNativeBatch,
} from '../lib/DbVariant.mjs';

const HANDLE_CREATORS = [
  ['variant', ['variant_create', 'variant_create_null', 'variant_create_bool', 'variant_create_i32', 'variant_create_u32', 'variant_create_i64', 'variant_create_u64', 'variant_create_float', 'variant_create_double', 'variant_create_string', 'variant_create_string_n', 'variant_create_blob', 'variant_create_list', 'variant_clone', 'variant_list_at', 'list_at', 'list_to_variant', 'row_get', 'row_get_variant_key', 'where_token_at', 'filter_limit_at', 'filter_order_at', 'filter_group_at', 'query_subscript_get_property', 'parameterized_query_param_at', 'raw_resolved_value_at', 'result_row_value_by_name', 'result_row_value_by_index']],
  ['list', ['list_create', 'list_create_from_array', 'query_count_props']],
  ['row', ['row_create', 'row_clone', 'batch_row_at', 'query_properties']],
  ['batch', ['batch_create', 'batch_clone', 'query_batch_properties']],
  ['where', ['where_create', 'where_create_raw', 'where_create_variant', 'where_create_tokens', 'where_create_nested', 'where_clone', 'where_nested_at', 'having_to_where', 'query_where']],
  ['having', ['having_create', 'having_create_raw', 'having_create_variant', 'having_create_tokens', 'having_create_nested', 'having_from_where', 'having_clone', 'query_having']],
  ['filter', ['filter_create', 'filter_create_for_dbms', 'filter_convert', 'filter_to_generic', 'filter_clone', 'query_get_filter']],
  ['query', ['query_create', 'query_create_for_dbms', 'query_create_with', 'query_clone', 'query_convert', 'query_to_generic', 'join_primary', 'transaction_query_at']],
  ['pq', ['query_build_parameterized', 'query_build_parameterized_for_dbms']],
  ['raw_scan', ['raw_scan']],
  ['raw_resolved', ['raw_resolve_parameters']],
  ['join', ['join_create_mariadb', 'join_create_for_dbms', 'join_clone']],
  ['transaction', ['transaction_create', 'transaction_create_for_dbms', 'transaction_clone', 'transaction_convert', 'transaction_to_generic']],
  ['result_row', ['result_row_create', 'result_row_clone', 'result_row_at', 'result_value_at']],
  ['result', ['result_create', 'result_clone']],
];

const HANDLE_DESTROYERS = [
  ['variant', 'variant_destroy'],
  ['list', 'list_destroy'],
  ['row', 'row_destroy'],
  ['batch', 'batch_destroy'],
  ['where', 'where_destroy'],
  ['having', 'having_destroy'],
  ['filter', 'filter_destroy'],
  ['query', 'query_destroy'],
  ['pq', 'parameterized_query_destroy'],
  ['raw_scan', 'raw_scan_result_destroy'],
  ['raw_resolved', 'raw_resolved_list_destroy'],
  ['join', 'join_destroy'],
  ['transaction', 'transaction_destroy'],
  ['result_row', 'result_row_destroy'],
  ['result', 'result_destroy'],
];

const STRING_CREATORS = [
  'variant_type_name',
  'variant_to_string',
  'variant_to_string_n',
  'variant_to_lower_string',
  'variant_to_lower_string_n',
  'variant_to_upper_string',
  'variant_to_upper_string_n',
  'variant_trim',
  'variant_trim_n',
  'variant_set_quote',
  'variant_set_quote_n',
  'variant_set_backtick',
  'variant_set_backtick_n',
  'variant_set_double_quote',
  'variant_set_double_quote_n',
  'variant_to_clean_string',
  'variant_to_clean_string_n',
  'variant_as',
  'where_to_string',
  'where_to_postgre_string',
  'having_to_string',
  'filter_orderby_string',
  'filter_limit_string',
  'filter_group_string',
  'filter_conditions_string',
  'query_table_name',
  'query_primary_key',
  'query_to_sql',
  'query_to_sql_for_dbms',
  'query_to_sql_trimmed',
  'query_to_sql_trimmed_for_dbms',
  'trim_consecutive_spaces',
  'raw_render_parameter',
  'join_to_sql',
  'join_to_sql_trimmed',
  'join_properties_to_joined_string',
  'join_joined_to_string',
  'join_format_joined',
  'transaction_to_sql',
  'transaction_to_sql_for_dbms',
  'transaction_to_sql_without_beginning',
  'transaction_to_sql_without_beginning_for_dbms',
  'transaction_to_sql_trimmed',
  'transaction_to_sql_trimmed_for_dbms',
  'result_row_to_string',
  'result_row_to_indented_string',
  'result_error_message',
  'result_column_name',
  'result_to_string',
  'result_to_indented_string',
];

const STRING_ARRAY_CREATORS = ['query_unique_keys', 'result_column_names'];

/**
 * Deterministic native allocation & destruction instrumentation over `c`.
 * Tracks live native addresses via koffi.address(ptr) without adding production API.
 */
function withNativeTracker(fn) {
  const originals = new Map();
  const liveHandles = new Map(); // addr (BigInt) -> kind
  const liveStrings = new Set();
  const liveBytes = new Set();
  const liveStringArrays = new Set();
  const errors = [];
  let createdCount = 0;
  let destroyedCount = 0;

  function patch(name, wrapper) {
    originals.set(name, c[name]);
    c[name] = wrapper(originals.get(name));
  }

  function recordHandle(ptr, kind) {
    if (ptr) {
      const addr = koffi.address(ptr);
      liveHandles.set(addr, kind);
      createdCount++;
    }
    return ptr;
  }

  for (const [kind, names] of HANDLE_CREATORS) {
    for (const name of names) {
      patch(name, (orig) => (...args) => recordHandle(orig(...args), kind));
    }
  }

  // Out-param handle creators: row_entry_at and join_entry_at
  patch('row_entry_at', (orig) => (row, index, outKey, outVal) => {
    const st = orig(row, index, outKey, outVal);
    if (st === 0) {
      if (outKey && outKey[0]) recordHandle(outKey[0], 'variant');
      if (outVal && outVal[0]) recordHandle(outVal[0], 'variant');
    }
    return st;
  });

  patch('join_entry_at', (orig) => (join, index, outRole, outQuery, outJC, outPC) => {
    const st = orig(join, index, outRole, outQuery, outJC, outPC);
    if (st === 0) {
      if (outQuery && outQuery[0]) recordHandle(outQuery[0], 'query');
      if (outJC && outJC[0]) liveStrings.add(koffi.address(outJC[0]));
      if (outPC && outPC[0]) liveStrings.add(koffi.address(outPC[0]));
    }
    return st;
  });

  for (const [kind, name] of HANDLE_DESTROYERS) {
    patch(name, (orig) => (ptr) => {
      if (!ptr) {
        orig(ptr);
        return;
      }
      const addr = koffi.address(ptr);
      const actualKind = liveHandles.get(addr);
      if (!actualKind) {
        errors.push(`Double or untracked destroy (${name}) for address 0x${addr.toString(16)}`);
        return;
      }
      if (actualKind !== kind) {
        errors.push(`Type-confused destroy: ${name} called on ${actualKind} handle`);
        return;
      }
      liveHandles.delete(addr);
      destroyedCount++;
      orig(ptr);
    });
  }

  for (const name of STRING_CREATORS) {
    patch(name, (orig) => (...args) => {
      const ptr = orig(...args);
      if (ptr) liveStrings.add(koffi.address(ptr));
      return ptr;
    });
  }

  patch('string_free', (orig) => (ptr) => {
    if (!ptr) {
      orig(ptr);
      return;
    }
    const addr = koffi.address(ptr);
    if (!liveStrings.delete(addr)) {
      errors.push(`Double or untracked string_free for 0x${addr.toString(16)}`);
      return;
    }
    orig(ptr);
  });

  patch('variant_to_blob', (orig) => (...args) => {
    const ptr = orig(...args);
    if (ptr) liveBytes.add(koffi.address(ptr));
    return ptr;
  });

  patch('bytes_free', (orig) => (ptr) => {
    if (!ptr) {
      orig(ptr);
      return;
    }
    const addr = koffi.address(ptr);
    if (!liveBytes.delete(addr)) {
      errors.push(`Double or untracked bytes_free for 0x${addr.toString(16)}`);
      return;
    }
    orig(ptr);
  });

  for (const name of STRING_ARRAY_CREATORS) {
    patch(name, (orig) => (...args) => {
      const ptr = orig(...args);
      if (ptr) liveStringArrays.add(koffi.address(ptr));
      return ptr;
    });
  }

  patch('string_array_free', (orig) => (ptr, count) => {
    if (!ptr) {
      orig(ptr, count);
      return;
    }
    const addr = koffi.address(ptr);
    if (!liveStringArrays.delete(addr)) {
      errors.push(`Double or untracked string_array_free for 0x${addr.toString(16)}`);
      return;
    }
    orig(ptr, count);
  });

  try {
    fn({
      get stats() {
        return {
          createdCount,
          destroyedCount,
          liveHandles: liveHandles.size,
          liveStrings: liveStrings.size,
          liveBytes: liveBytes.size,
          liveStringArrays: liveStringArrays.size,
        };
      },
    });
  } finally {
    for (const [name, orig] of originals.entries()) {
      c[name] = orig;
    }
  }

  assert.equal(errors, [], `Native destruction errors: ${errors.join('; ')}`);
  assert.is(
    liveHandles.size,
    0,
    `Leaked native handles: ${Array.from(liveHandles.values()).join(', ')}`
  );
  assert.is(liveStrings.size, 0, 'Leaked native C strings');
  assert.is(liveBytes.size, 0, 'Leaked native byte buffers');
  assert.is(liveStringArrays.size, 0, 'Leaked native string arrays');
}

test('Idempotent destroy() and close(), Proxy unregistration safety, and use-after-destroy across all handle classes', () => {
  withNativeTracker(({ stats }) => {
    const qBase = new MariadbLazy('users', Query.SELECT);
    qBase.addPropertyKey('id');

    const factories = [
      () => new DbVariant('hello'),
      () => new DbList([1, 2]),
      () => new WhereFilter(['id', '=', 1]),
      () => new WhereFilterPostgre(['id', '=', 1]),
      () => new HavingFilter(['COUNT(*)', '>', 1]),
      () => new FilteringLazy(),
      () => new MariadbFilteringLazy(),
      () => new PostgreFilteringLazy(),
      () => new SqliteFilteringLazy(),
      () => new LazyOrm(),
      () => new MariadbLazy('users', Query.SELECT),
      () => new PostgreLazy('users', Query.SELECT),
      () => new SqliteLazy('users', Query.SELECT),
      () => qBase.buildParameterized(),
      () => RawQuery.scan('SELECT * FROM users WHERE id = $1', DBMS_TYPE.Postgres),
      () => new Joined(JoinRole.LEFT, qBase, 'uid', 'id'),
      () => new JoinMariadb(),
      () => new LazyTransaction(),
      () => new TransactionMariadb(),
      () => new TransactionPostgre(),
      () => new TransactionSqlite(),
      () => new ResultRow(),
      () => new Result(),
    ];

    for (const make of factories) {
      const a = make();
      assert.is(a.isDestroyed, false);
      a.destroy();
      assert.is(a.isDestroyed, true);
      a.destroy();
      a.close();
      assert.is(a.isDestroyed, true);

      const b = make();
      b.close();
      assert.is(b.isDestroyed, true);
      b.close();
      b.destroy();

      // Regression: Proxy-wrapped destroy() must unregister finalizer and never double-free
      const proxied = new Proxy(make(), {});
      assert.is(proxied.isDestroyed, false);
      proxied.destroy();
      assert.is(proxied.isDestroyed, true);
      proxied.close();
    }

    // Early-return use-after-destroy edge cases
    const wf = new WhereFilter(['a', '=', 1]);
    wf.destroy();
    assert.throws(() => wf.append(), /destroyed/);
    assert.throws(() => wf.append([]), /destroyed/);
    assert.throws(() => wf.equals(null), /destroyed/);
    assert.throws(() => wf.equals('other'), /destroyed/);

    const hf = new HavingFilter(['COUNT(*)', '>', 1]);
    hf.destroy();
    assert.throws(() => hf.append(), /destroyed/);
    assert.throws(() => hf.append([]), /destroyed/);
    assert.throws(() => hf.equals(null), /destroyed/);
    assert.throws(() => hf.equals('other'), /destroyed/);

    const q = new MariadbLazy('users', Query.SELECT);
    q.destroy();
    assert.throws(() => q.setProperties([]), /destroyed/);
    assert.throws(() => q.queryString(), /destroyed/);
    assert.throws(() => q.assign(qBase), /destroyed/);

    const res = new Result();
    res.destroy();
    assert.throws(() => res.columnName(-1), /destroyed/);
    assert.throws(() => res.columnName(0), /destroyed/);
    assert.throws(() => res.insert(0, []), /destroyed/);
    assert.throws(() => res.assign([]), /destroyed/);

    const scan = RawQuery.scan('SELECT $1', DBMS_TYPE.Postgres);
    scan.destroy();
    assert.throws(() => scan.valid, /destroyed/);
    assert.throws(() => scan.tokens, /destroyed/);
    assert.throws(() => scan.numberedContractSatisfied(1), /destroyed/);
    assert.throws(() => scan.positionalContractSatisfied(1), /destroyed/);

    const joined = new Joined(JoinRole.INNER, qBase, 'a', 'b');
    joined.destroy();
    assert.throws(() => joined.role, /destroyed/);
    assert.throws(() => joined.joinedQuery, /destroyed/);

    const jm = new JoinMariadb();
    assert.throws(() => jm.add(joined), /destroyed/);
    assert.throws(() => jm.joinedToString(joined), /destroyed/);
    jm.destroy();
    assert.throws(() => jm.setJoins([]), /destroyed/);
    assert.throws(() => jm.joinedToString(0), /destroyed/);

    qBase.destroy();
    assert.is(stats.liveHandles, 0);
  });
});

test('Temporary native allocation cleanup on mid-operation and constructor exceptions', () => {
  withNativeTracker(({ stats }) => {
    const destroyedVar = new DbVariant(123);
    destroyedVar.destroy();

    const destroyedWf = new WhereFilter(['x', '=', 1]);
    destroyedWf.destroy();

    const destroyedHf = new HavingFilter(['COUNT(*)', '>', 1]);
    destroyedHf.destroy();

    const destroyedQ = new LazyOrm();
    destroyedQ.destroy();

    const destroyedRow = new ResultRow();
    destroyedRow.destroy();

    // 1. DbVariant list array failure after allocating earlier temporary elements
    assert.throws(() => new DbVariant([1, 'two', { invalid: true }]), TypeError);
    assert.throws(() => new DbVariant([1, [2, [3, Symbol('bad')]]]), TypeError);
    assert.throws(() => new DbVariant([1, destroyedVar]), /destroyed/);
    assert.is(stats.liveHandles, 0);

    // 2. DbList constructor & set() failure mid-array
    assert.throws(() => new DbList([10, 20, { bad: true }]), TypeError);
    assert.throws(() => new DbList([10, destroyedVar]), /destroyed/);
    assert.throws(() => new DbList('not-an-array'), TypeError);
    const liveList = new DbList([1, 2]);
    assert.throws(() => liveList.set([3, 4, { bad: true }]), TypeError);
    assert.equal(liveList.toArray(), [1, 2]);
    liveList.destroy();
    assert.is(stats.liveHandles, 0);

    // 3. withTempVariants failure mid-array
    assert.throws(() => withTempVariants([1, 'a', 1n << 100n], () => {}), RangeError);
    assert.throws(() => withTempVariants([1, destroyedVar], () => {}), /destroyed/);
    assert.is(stats.liveHandles, 0);

    // 4. createNativeRow (Map & Object) and createNativeBatch failure partway
    const badMap = new Map([
      [1, 'ok'],
      [2, { unsupported: true }],
    ]);
    assert.throws(() => createNativeRow(badMap), TypeError);
    assert.throws(() => createNativeRow({ a: 1, b: { unsupported: true } }), TypeError);
    assert.throws(() => createNativeBatch([{ a: 1 }, { a: { unsupported: true } }]), TypeError);
    assert.is(stats.liveHandles, 0);

    // 5. WhereFilter & HavingFilter nested array construction / append / setWhereFilterVector failures
    assert.throws(() => new WhereFilter([['a', '=', 1], null]), /Null condition text/);
    assert.throws(() => new WhereFilter([['a', '=', 1], destroyedWf]), /destroyed/);
    const wf = new WhereFilter(['a', '=', 1]);
    assert.throws(() => wf.append([['b', '=', 2], null]), /Null condition text/);
    assert.throws(() => wf.setWhereFilterVector([['b', '=', 2], destroyedWf]), /destroyed/);
    wf.destroy();

    assert.throws(() => new HavingFilter([['COUNT(*)', '>', 1], null]), /Null condition text/);
    assert.throws(() => new HavingFilter([['COUNT(*)', '>', 1], destroyedHf]), /destroyed/);
    const hf = new HavingFilter(['COUNT(*)', '>', 1]);
    assert.throws(() => hf.append([['SUM(x)', '>', 2], null]), /Null condition text/);
    assert.throws(() => hf.setWhereFilterVector([['SUM(x)', '>', 2], destroyedHf]), /destroyed/);
    hf.destroy();
    assert.is(stats.liveHandles, 0);

    // 6. Dialect query constructors failing in post-super setTableName / setQueryType
    assert.throws(() => new MariadbLazy(null));
    assert.throws(() => new PostgreLazy(null));
    assert.throws(() => new SqliteLazy(null));
    assert.throws(() => new MariadbLazy(undefined, 99999));
    assert.throws(() => new PostgreLazy(undefined, 99999));
    assert.throws(() => new SqliteLazy(undefined, 99999));
    assert.is(stats.liveHandles, 0);

    // 7. Joined constructor failure after cloning query
    const validQ = new MariadbLazy('orders', Query.SELECT);
    const throwingCol = {
      toString() {
        throw new Error('column conversion boom');
      },
    };
    assert.throws(() => new Joined(JoinRole.LEFT, validQ, throwingCol, 'id'), /column conversion boom/);

    // 8. Transaction array constructor failure partway
    assert.throws(() => new LazyTransaction([validQ, 'bad']), TypeError);
    assert.throws(() => new TransactionMariadb([validQ, destroyedQ]), /destroyed/);
    assert.throws(() => new TransactionPostgre([validQ, {}]), TypeError);
    assert.throws(() => new TransactionSqlite([validQ, null]), TypeError);
    validQ.destroy();
    assert.is(stats.liveHandles, 0);

    // 9. Result array & count constructors failure partway
    const validRow = new ResultRow();
    validRow.insert('id', 1);
    assert.throws(() => new Result([validRow, {}]), TypeError);
    assert.throws(() => new Result([validRow, destroyedRow]), /destroyed/);
    assert.throws(() => new Result(2, 'not-a-row'), TypeError);
    validRow.destroy();
    assert.is(stats.liveHandles, 0);
  });
});

test('Reject invalid non-pointer constructor arguments and cross-handle void* type confusion', () => {
  withNativeTracker(() => {
    assert.throws(() => new NativeHandle('not-a-ptr', () => {}), TypeError);
    assert.throws(() => new NativeHandle(null, 'not-a-fn'), TypeError);
    assert.throws(() => new LazyOrm('users'), TypeError);
    assert.throws(() => new LazyOrm({}), TypeError);
    assert.throws(() => new FilteringLazy('bad'), TypeError);
    assert.throws(() => new MariadbFilteringLazy({}), TypeError);
    assert.throws(() => new PostgreFilteringLazy(123), TypeError);
    assert.throws(() => new SqliteFilteringLazy(true), TypeError);
    assert.throws(() => new JoinMariadb('bad'), TypeError);
    assert.throws(() => new JoinMariadb({}), TypeError);
    assert.throws(() => new LazyTransaction('bad'), TypeError);
    assert.throws(() => new TransactionMariadb({}), TypeError);
    assert.throws(() => new TransactionPostgre(123), TypeError);
    assert.throws(() => new TransactionSqlite(true), TypeError);
    assert.throws(() => new ResultRow('bad'), TypeError);
    assert.throws(() => new ResultRow({}), TypeError);
    assert.throws(() => new Result('bad'), TypeError);
    assert.throws(() => new Result({}), TypeError);

    // Cross-handle void* type confusion checks (passing a valid DbVariant where another wrapper is expected)
    const wrongHandle = new DbVariant(42);
    const flt = new FilteringLazy();
    const q = new MariadbLazy('users', Query.SELECT);
    const jm = new JoinMariadb();
    const tx = new TransactionMariadb();
    const rr = new ResultRow();
    const res = new Result();

    assert.throws(() => flt.assign(wrongHandle), TypeError);
    assert.throws(() => HavingFilter.fromWhere(wrongHandle), TypeError);
    assert.throws(() => q.assign(wrongHandle), TypeError);
    assert.throws(() => jm.assign(wrongHandle), TypeError);
    assert.throws(() => jm.setPrimary(wrongHandle), TypeError);
    assert.throws(() => jm.add(JoinRole.LEFT, wrongHandle, 'a', 'b'), TypeError);
    assert.throws(() => jm.add({ role: JoinRole.LEFT, joinedOne: wrongHandle, joinedColumn: 'a', primaryColumn: 'b' }), TypeError);
    assert.throws(() => jm.propertiesToJoinedString(wrongHandle), TypeError);
    assert.throws(() => tx.assign(wrongHandle), TypeError);
    assert.throws(() => tx.append(wrongHandle), TypeError);
    assert.throws(() => rr.assign(wrongHandle), TypeError);
    assert.throws(() => rr.swap(wrongHandle), TypeError);
    assert.throws(() => res.swap(wrongHandle), TypeError);
    assert.throws(() => res.pushRow(wrongHandle), TypeError);
    assert.throws(() => res.setRowAt(0, wrongHandle), TypeError);
    assert.throws(() => res.insert(0, wrongHandle), TypeError);
    assert.throws(() => res.resize(2, wrongHandle), TypeError);
    assert.throws(() => res.assign([wrongHandle]), TypeError);

    res.destroy();
    rr.destroy();
    tx.destroy();
    jm.destroy();
    q.destroy();
    flt.destroy();
    wrongHandle.destroy();
  });
});

test('Simulated C ABI failure cleanup: null clone/conversion returns and mid-loop accessor failures', () => {
  withNativeTracker(() => {
    // 1. Null return from clone / conversion must throw, never silently fall back to empty objects
    const q = new LazyOrm();
    q.setTableName('items');
    const flt = new MariadbFilteringLazy();
    const jm = new JoinMariadb();
    const tx = new TransactionMariadb();

    const origQueryClone = c.query_clone;
    c.query_clone = () => null;
    try {
      assert.throws(() => q.clone());
    } finally {
      c.query_clone = origQueryClone;
    }

    const origFilterToGeneric = c.filter_to_generic;
    c.filter_to_generic = () => null;
    try {
      assert.throws(() => flt.toGeneric());
    } finally {
      c.filter_to_generic = origFilterToGeneric;
    }

    const origJoinClone = c.join_clone;
    c.join_clone = () => null;
    try {
      assert.throws(() => jm.clone());
    } finally {
      c.join_clone = origJoinClone;
    }

    const origTxClone = c.transaction_clone;
    c.transaction_clone = () => null;
    try {
      assert.throws(() => tx.clone());
    } finally {
      c.transaction_clone = origTxClone;
    }

    // 2. Base Transaction instance clone() must not leak or corrupt constructor arguments
    const baseTx = new Transaction(c.transaction_create_for_dbms(DBMS_TYPE.Postgres));
    const clonedBaseTx = baseTx.clone();
    assert.ok(clonedBaseTx instanceof TransactionPostgre);
    clonedBaseTx.destroy();
    baseTx.destroy();

    // 3. Mid-loop failure in ParameterizedQuery.params cleans up earlier DbVariant wrappers
    const pg = new PostgreLazy('users', Query.INSERT);
    pg.setProperty('a', 1);
    pg.setProperty('b', 2);
    const pq = pg.buildParameterized();
    const origParamAt = c.parameterized_query_param_at;
    let calls = 0;
    c.parameterized_query_param_at = (...args) => {
      calls++;
      if (calls === 2) return null;
      return origParamAt(...args);
    };
    try {
      assert.throws(() => pq.params);
    } finally {
      c.parameterized_query_param_at = origParamAt;
    }
    pq.destroy();
    pg.destroy();

    // 4. Mid-operation failure in RawQuery.resolveParameters cleans up val, resolvedList, and row
    const origRender = c.raw_render_parameter;
    c.raw_render_parameter = () => null;
    try {
      assert.throws(() => RawQuery.resolveParameters({ p1: 10, p2: 20 }));
    } finally {
      c.raw_render_parameter = origRender;
    }

    // 5. Partial failure in JoinAbstract.entryAt cleans up already-allocated native query & strings
    const p = new MariadbLazy('users', Query.SELECT);
    p.addPropertyKey('id');
    jm.setPrimary(p);
    jm.add(JoinRole.LEFT, p, 'uid', 'id');

    const origJoinEntryAt = c.join_entry_at;
    c.join_entry_at = (joinH, idx, outRole, outQ, outJC, outPC) => {
      const st = origJoinEntryAt(joinH, idx, outRole, outQ, outJC, outPC);
      if (st === 0 && outPC && outPC[0]) {
        c.string_free(outPC[0]);
        outPC[0] = null; // Simulate failure of 3rd allocation
      }
      return st;
    };
    try {
      assert.throws(() => jm.entryAt(0));
    } finally {
      c.join_entry_at = origJoinEntryAt;
    }

    p.destroy();
    tx.destroy();
    jm.destroy();
    flt.destroy();
    q.destroy();
  });
});

test('Independent clones and parent-destroyed-before-child lifetime safety', () => {
  withNativeTracker(() => {
    // 1. Result destroyed before child ResultRow and schema-attached OOB ResultRow
    const res = new Result();
    res.setColumnNames(['id', 'title']);
    const r0 = new ResultRow();
    r0.insert('id', 10);
    r0.insert('title', 'First');
    res.pushRow(r0);
    r0.destroy();

    const fetched = res.rowAt(0);
    const oobAttached = res.value(50);
    const clonedRes = res.clone();
    res.destroy(); // Destroy parent first!

    const titleVar = fetched.value('title');
    assert.is(titleVar.toString(), 'First');
    titleVar.destroy();
    assert.ok(fetched.toString().includes('First'));

    oobAttached.insert('title', 'AfterParentDestroyed');
    const oobAt1 = oobAttached.at(1);
    assert.is(oobAt1.toString(), 'AfterParentDestroyed');
    oobAt1.destroy();

    assert.is(clonedRes.rowCount(), 1);
    clonedRes.destroy();
    oobAttached.destroy();
    fetched.destroy();

    // 2. Query destroyed before child WhereFilter, HavingFilter, Filter, DbList, ParameterizedQuery
    const q = new PostgreLazy('orders', Query.SELECT);
    q.setProperties(['id', 'total']);
    q.setCountType(['id']);
    q.setNestedWhere(['total', '>', 99]);
    q.setNestedHaving(['COUNT(*)', '>', 1]);
    q.setFilter(Filters.LIMIT, [5]);

    const wfChild = q.whereFilter();
    const hfChild = q.havingFilter();
    const fltChild = q.getFilter();
    const cntChild = q.countPropsList();
    const pqChild = q.buildParameterized();
    const qClone = q.clone();
    q.destroy(); // Destroy parent Query first!

    assert.ok(wfChild.toPostgreString().includes('"total"'));
    assert.ok(hfChild.toString().includes('HAVING'));
    assert.ok(fltChild.limitString().includes('LIMIT 5'));
    assert.equal(cntChild.toArray(), ['id']);
    assert.ok(pqChild.sql.includes('$1'));
    assert.equal(pqChild.paramsAsJS(), [99, 1, 5]);
    assert.ok(qClone.queryString().includes('orders'));

    qClone.destroy();
    pqChild.destroy();
    cntChild.destroy();
    fltChild.destroy();
    hfChild.destroy();
    wfChild.destroy();

    // 3. Join & Transaction destroyed before extracted child queries
    const primary = new MariadbLazy('users', Query.SELECT);
    primary.addPropertyKey('id');
    const joined = new Joined(JoinRole.INNER, primary, 'user_id', 'id');
    const jm = new JoinMariadb();
    jm.setPrimary(primary);
    jm.add(joined);
    const tx = new TransactionMariadb([primary]);
    primary.destroy();
    joined.destroy();

    const pOut = jm.primary();
    const jEntry = jm.entryAt(0);
    jm.destroy();
    assert.is(pOut.tableName(), 'users');
    assert.is(jEntry.joinedQuery.tableName(), 'users');
    pOut.destroy();
    jEntry.joinedQuery.destroy();

    const txQuery = tx.queryAt(0);
    tx.destroy();
    assert.is(txQuery.tableName(), 'users');
    txQuery.destroy();
  });
});

test('Binary-safe strings with embedded NUL bytes and blobs preserve exact length and contents', () => {
  withNativeTracker(() => {
    const raw = '  Ab\u0000Cd  ';
    const v = new DbVariant(raw);
    assert.is(v.length(), 9);
    assert.is(v.toString(), '  Ab\u0000Cd  ');
    assert.is(v.toLowerString(), '  ab\u0000cd  ');
    assert.is(v.toUpperString(), '  AB\u0000CD  ');
    assert.is(v.trim(), 'Ab\u0000Cd');
    assert.is(v.setQuote(), "'  Ab\u0000Cd  '");
    assert.is(v.setBacktick(), '`Ab\u0000Cd`');
    assert.is(v.setDoubleQuote(), '"Ab\u0000Cd"');
    v.destroy();

    const vFunc = new DbVariant('[func]X\u0000Y');
    assert.is(vFunc.toCleanString(), 'X\u0000Y');
    vFunc.destroy();

    const emptyBlob = new DbVariant(new Uint8Array(0));
    assert.equal(emptyBlob.toBlob(), new Uint8Array(0));
    emptyBlob.destroy();

    const binBytes = new Uint8Array(4096);
    for (let i = 0; i < binBytes.length; i++) {
      binBytes[i] = i % 256;
    }
    const bigBlob = DbVariant.fromBlob(binBytes);
    const roundTrip = bigBlob.toBlob();
    assert.is(roundTrip.length, 4096);
    assert.equal(roundTrip, binBytes);
    bigBlob.destroy();
  });
});

test('RawQuery.scan, iterators, and 200-iteration creation/destruction stress cycle', () => {
  withNativeTracker(({ stats }) => {
    // Invalid dialect throws cleanly without leaking
    assert.throws(() => RawQuery.scan('SELECT 1', 999));

    // Detached callback does not touch native memory or crash
    const scan = RawQuery.scan('SELECT * FROM t WHERE a = ? AND b = ?', DBMS_TYPE.MariaDB);
    assert.is(scan.valid, true);
    assert.is(scan.tokens.length, 2);
    assert.is(scan.positionalContractSatisfied(2), true);
    const detached = scan.positionalContractSatisfied;
    assert.throws(() => detached(2), TypeError);
    scan.close();
    assert.throws(() => scan.positionalContractSatisfied(2), /destroyed/);

    // Iterator early break and mid-iteration parent destruction
    const list = new DbList([10, 20, 30]);
    const listIter = list[Symbol.iterator]();
    const firstItem = listIter.next().value;
    assert.is(firstItem.toJS(), 10);
    list.destroy();
    // Already-yielded item remains valid after parent DbList is destroyed
    assert.is(firstItem.toJS(), 10);
    firstItem.destroy();
    // Subsequent step on destroyed parent throws
    assert.throws(() => listIter.next(), /destroyed/);

    const res = new Result();
    const rr1 = new ResultRow();
    rr1.insert('k', 'v1');
    const rr2 = new ResultRow();
    rr2.insert('k', 'v2');
    res.pushRow(rr1);
    res.pushRow(rr2);
    rr1.destroy();
    rr2.destroy();

    const resIter = res[Symbol.iterator]();
    const yieldedRow = resIter.next().value;
    res.destroy();
    const cell = yieldedRow.value('k');
    assert.is(cell.toString(), 'v1');
    cell.destroy();
    yieldedRow.destroy();
    assert.throws(() => resIter.next(), /destroyed/);

    // 200 creation/destruction cycles across major categories
    for (let i = 0; i < 200; i++) {
      const q = new PostgreLazy('events', Query.SELECT);
      q.setProperties(['id', 'payload']);
      const wf = new WhereFilter([['id', '>', i], Where.AND, ['active', '=', true]]);
      q.setNestedWhere(wf);
      const pq = q.buildParameterized();
      assert.is(pq.paramsAsJS().length, 2);
      const tx = new TransactionPostgre([q]);
      assert.ok(tx.toSql().includes('BEGIN'));
      const sc = RawQuery.scan('SELECT $1, $2', DBMS_TYPE.Postgres);
      assert.is(sc.numberedContractSatisfied(2), true);

      sc.destroy();
      tx.destroy();
      pq.destroy();
      wf.destroy();
      q.destroy();
    }

    assert.is(stats.liveHandles, 0);
  });
});

test('FinalizationRegistry: GC finalization, Proxy unregister safety under GC, and finalizer exception containment', async () => {
  // Deterministic check without GC: NativeHandle holdings do not retain wrapper, and state prevents double-destroy
  let destroyCalls = 0;
  const rawPtr = c.variant_create_i32(777);
  const custom = new NativeHandle(
    rawPtr,
    (ptr) => {
      destroyCalls++;
      c.variant_destroy(ptr);
    },
    'CustomHandle'
  );
  const proxiedCustom = new Proxy(custom, {});
  proxiedCustom.destroy();
  proxiedCustom.destroy();
  custom.close();
  assert.is(destroyCalls, 1);

  if (typeof globalThis.gc === 'function') {
    let gcDestroyed = 0;
    let proxyDoubleDestroy = 0;

    (() => {
      // 1. Unreferenced object finalized by GC
      const p1 = c.variant_create_i32(111);
      new NativeHandle(
        p1,
        (ptr) => {
          gcDestroyed++;
          c.variant_destroy(ptr);
        },
        'GcTarget'
      );

      // 2. Proxy-destroyed object must NOT fire finalizer on subsequent GC
      const p2 = c.variant_create_i32(222);
      const h2 = new NativeHandle(
        p2,
        (ptr) => {
          proxyDoubleDestroy++;
          c.variant_destroy(ptr);
        },
        'ProxyGcTarget'
      );
      const proxy2 = new Proxy(h2, {});
      proxy2.destroy();

      // 3. Finalizer callback throwing an exception must be contained and never crash the process
      const p3 = c.variant_create_i32(333);
      new NativeHandle(
        p3,
        (ptr) => {
          c.variant_destroy(ptr);
          throw new Error('simulated finalizer callback error');
        },
        'ThrowingFinalizerTarget'
      );
    })();

    assert.is(proxyDoubleDestroy, 1);

    for (let attempt = 0; attempt < 10 && gcDestroyed === 0; attempt++) {
      globalThis.gc();
      await new Promise((resolve) => setTimeout(resolve, 10));
    }

    assert.is(gcDestroyed, 1, 'Expected unreferenced handle to be finalized by GC');
    assert.is(proxyDoubleDestroy, 1, 'Expected Proxy.destroy() to prevent finalizer double-free');
  }
});

test('Scalar error propagation: Transaction.count() and all guarded scalar/void getters', () => {
  function simulateScalarError(fnName, fallbackReturn, invoke, expectedMsg = 'Null query handle') {
    const orig = c[fnName];
    c[fnName] = () => {
      // Trigger a real native error in lazyorm_last_error() via C ABI
      c.query_to_sql(null);
      return fallbackReturn;
    };
    try {
      assert.throws(invoke, new RegExp(expectedMsg));
      // Error state must be cleared after throwing
      assert.is(c.last_error(), '');
    } finally {
      c[fnName] = orig;
      c.clear_error();
    }
  }

  withNativeTracker(() => {
    // 1. Transaction.count() & Transaction.queries() & Transaction.kind()
    const tx = new LazyTransaction();
    // Legitimate zero count succeeds when no error exists
    assert.is(tx.count(), 0);
    assert.equal(tx.queries(), []);
    assert.is(tx.kind(), 0);

    // Simulated transaction_count returning 0 while lazyorm_last_error() is set must throw
    simulateScalarError('transaction_count', 0, () => tx.count());
    simulateScalarError('transaction_count', 0, () => tx.queries());
    simulateScalarError('transaction_kind', 0, () => tx.kind());

    // Transaction.fromHandle cleans up handle if transaction_kind fails
    {
      const rawTx = c.transaction_create();
      simulateScalarError('transaction_kind', 0, () => Transaction.fromHandle(rawTx));
    }

    // 2. DbVariant & DbList & native row/batch scalar getters
    const vNull = new DbVariant(null);
    const vInt = new DbVariant(0);
    const vFalse = new DbVariant(false);
    const vEmptyList = new DbVariant([]);
    const list = new DbList();
    assert.is(vNull.isNull(), true);
    assert.is(vNull.isEmpty(), true);
    assert.is(vInt.length(), 1);
    assert.is(vInt.toInt64(), 0n);
    assert.is(vInt.toUInt64(), 0n);
    assert.is(vInt.toDouble(), 0);
    assert.is(vFalse.toBool(), false);
    assert.is(vEmptyList.listSize(), 0);
    assert.is(list.size(), 0);
    assert.is(list.empty(), true);

    simulateScalarError('variant_kind', 0, () => vInt.kind());
    simulateScalarError('variant_is_null', true, () => vInt.isNull());
    simulateScalarError('variant_is_blob', false, () => vInt.isBlob());
    simulateScalarError('variant_is_list', false, () => vInt.isList());
    simulateScalarError('variant_is_numeric', false, () => vInt.isNumeric());
    simulateScalarError('variant_is_empty', true, () => vInt.isEmpty());
    simulateScalarError('variant_is_update', false, () => vInt.isUpdate());
    simulateScalarError('variant_length', 0, () => vInt.length());
    simulateScalarError('variant_to_bool', false, () => vFalse.toBool());
    simulateScalarError('variant_to_i64', 0n, () => vInt.toInt64());
    simulateScalarError('variant_to_u64', 0n, () => vInt.toUInt64());
    simulateScalarError('variant_to_double', 0.0, () => vInt.toDouble());
    simulateScalarError('variant_list_size', 0, () => vEmptyList.listSize());
    simulateScalarError('variant_contains', false, () => vInt.contains('0'));
    simulateScalarError('variant_starts_with', false, () => vInt.startsWith('0'));
    simulateScalarError('variant_equals', false, () => vInt.equals(0));
    simulateScalarError('list_size', 0, () => list.size());

    const rowH = createNativeRow({});
    try {
      assert.equal(readNativeRow(rowH), {});
      simulateScalarError('row_size', 0, () => readNativeRow(rowH));
    } finally {
      c.row_destroy(rowH);
    }

    const batchH = createNativeBatch([]);
    try {
      assert.equal(readNativeBatch(batchH), []);
      simulateScalarError('batch_size', 0, () => readNativeBatch(batchH));
    } finally {
      c.batch_destroy(batchH);
    }

    // 3. WhereFilter & HavingFilter
    const wf = new WhereFilter(['a', '=', 1]);
    const hf = new HavingFilter(['COUNT(*)', '>', 1]);
    const emptyWf = new WhereFilter();
    const emptyHf = new HavingFilter();
    assert.is(emptyWf.empty(), true);
    assert.is(emptyHf.empty(), true);
    assert.is(wf.equals(emptyWf), false);
    assert.is(hf.equals(emptyHf), false);

    simulateScalarError('where_is_empty', true, () => wf.empty());
    simulateScalarError('where_equals', false, () => wf.equals(emptyWf));
    simulateScalarError('where_nested_count', 0, () => wf.nestedWhereFilters());
    simulateScalarError('where_token_group_count', 0, () => wf.nestedDbVariant());
    simulateScalarError('where_token_group_size', 0, () => wf.nestedDbVariant());
    simulateScalarError('having_is_empty', true, () => hf.empty());
    simulateScalarError('having_equals', false, () => hf.equals(emptyHf));

    // 4. FilteringAbstractLazy
    const flt = new FilteringLazy();
    assert.is(flt.kind(), 0);
    assert.is(flt.reservedFilter(), Filters.None);
    assert.equal(flt.limitConditions(), []);
    assert.equal(flt.orderConditions(), []);
    assert.equal(flt.groupConditions(), []);

    simulateScalarError('filter_kind', 0, () => flt.kind());
    simulateScalarError('filter_reserved', Filters.None, () => flt.reservedFilter());
    simulateScalarError('filter_limit_count', 0, () => flt.limitConditions());
    simulateScalarError('filter_order_count', 0, () => flt.orderConditions());
    simulateScalarError('filter_group_count', 0, () => flt.groupConditions());
    {
      const rawFlt = c.filter_create();
      simulateScalarError('filter_kind', 0, () => FilteringAbstractLazy.fromHandle(rawFlt));
    }

    // 5. Query, ParameterizedQuery, RawScanResult, RawQuery
    const q = new LazyOrm();
    assert.is(q.kind(), 0);
    assert.is(q.queryType(), Query.UNDEFINED);
    simulateScalarError('query_kind', 0, () => q.kind());
    simulateScalarError('query_type', Query.UNDEFINED, () => q.queryType());
    {
      const rawQ = c.query_create();
      simulateScalarError('query_kind', 0, () => AbstractLazy.fromHandle(rawQ));
    }

    const pgQ = new PostgreLazy('users', Query.SELECT);
    pgQ.addPropertyKey('id');
    const pq = pgQ.buildParameterized();
    assert.is(pq.paramCount(), 0);
    simulateScalarError('parameterized_query_sql', '', () => pq.sql);
    simulateScalarError('parameterized_query_param_count', 0, () => pq.paramCount());

    const scan = RawQuery.scan('SELECT 1', DBMS_TYPE.Postgres);
    assert.is(scan.numberedContractSatisfied(0), true);
    assert.is(scan.positionalContractSatisfied(1), false);
    simulateScalarError('raw_numbered_contract_satisfied', false, () => scan.numberedContractSatisfied(0));
    simulateScalarError('raw_positional_contract_satisfied', false, () => scan.positionalContractSatisfied(0));
    simulateScalarError('raw_scan_result_is_valid', false, () => RawQuery.scan('SELECT $1', DBMS_TYPE.Postgres));
    simulateScalarError('raw_scan_result_token_count', 0, () => RawQuery.scan('SELECT $1', DBMS_TYPE.Postgres));
    simulateScalarError('raw_resolved_list_size', 0, () => RawQuery.resolveParameters({ a: 1 }));
    simulateScalarError('raw_resolved_from_shorthand_at', false, () => RawQuery.resolveParameters({ a: 1 }));

    // 6. JoinAbstract
    const jm = new JoinMariadb();
    assert.is(jm.count(), 0);
    simulateScalarError('join_count', 0, () => jm.count());
    simulateScalarError('join_clear', undefined, () => jm.clear());

    // 7. ResultRow & Result
    const rr = new ResultRow();
    const res = new Result();
    assert.is(rr.size(), 0);
    assert.is(res.queryState(), QueryState.UNDEFINED);
    assert.is(res.hasError(), false);
    assert.is(res.affectedRows(), 0);
    assert.is(res.insertId(), 0n);
    assert.is(res.columnsSize(), 0);
    assert.is(res.rowCount(), 0);

    simulateScalarError('result_row_size', 0, () => rr.size());
    simulateScalarError('result_row_clear', undefined, () => rr.clear());
    simulateScalarError('result_query_state', QueryState.UNDEFINED, () => res.queryState());
    simulateScalarError('result_has_error', false, () => res.hasError());
    simulateScalarError('result_affected_rows', 0, () => res.affectedRows());
    simulateScalarError('result_insert_id', 0n, () => res.insertId());
    simulateScalarError('result_columns_size', 0, () => res.columnsSize());
    simulateScalarError('result_row_count', 0, () => res.rowCount());
    simulateScalarError('result_clear', undefined, () => res.clear());

    // 8. Stale error from a previous failed native call must NOT leak into subsequent successful scalar calls
    const staleChecks = [
      () => assert.is(tx.count(), 0),
      () => assert.is(tx.kind(), 0),
      () => assert.is(vNull.isNull(), true),
      () => assert.is(vNull.isEmpty(), true),
      () => assert.is(vInt.length(), 1),
      () => assert.is(vInt.toInt64(), 0n),
      () => assert.is(vInt.toUInt64(), 0n),
      () => assert.is(vInt.toDouble(), 0),
      () => assert.is(vFalse.toBool(), false),
      () => assert.is(vEmptyList.listSize(), 0),
      () => assert.is(list.size(), 0),
      () => assert.is(emptyWf.empty(), true),
      () => assert.is(emptyHf.empty(), true),
      () => assert.is(flt.kind(), 0),
      () => assert.is(flt.reservedFilter(), Filters.None),
      () => assert.equal(flt.limitConditions(), []),
      () => assert.is(q.kind(), 0),
      () => assert.is(q.queryType(), Query.UNDEFINED),
      () => assert.is(pq.paramCount(), 0),
      () => assert.ok(pq.sql.length > 0),
      () => assert.is(scan.numberedContractSatisfied(0), true),
      () => assert.is(jm.count(), 0),
      () => assert.is(rr.size(), 0),
      () => assert.is(res.rowCount(), 0),
      () => assert.is(res.affectedRows(), 0),
      () => assert.is(res.insertId(), 0n),
      () => assert.is(res.hasError(), false),
      () => assert.is(res.queryState(), QueryState.UNDEFINED),
      () => assert.is(res.columnsSize(), 0),
    ];

    for (const check of staleChecks) {
      // Populate thread-local native error directly without clearing it
      assert.is(c.query_to_sql(null), null);
      assert.ok(c.last_error().length > 0);
      // Real native call clears stale error via guard_val/guard_void and returns legitimately
      check();
      assert.is(c.last_error(), '');
    }

    res.destroy();
    rr.destroy();
    jm.destroy();
    scan.destroy();
    pq.destroy();
    pgQ.destroy();
    q.destroy();
    flt.destroy();
    emptyHf.destroy();
    emptyWf.destroy();
    hf.destroy();
    wf.destroy();
    list.destroy();
    vEmptyList.destroy();
    vFalse.destroy();
    vInt.destroy();
    vNull.destroy();
    tx.destroy();
  });
});

test.run();
