import {
  c,
  BuilderKind,
  DBMS_TYPE,
  Query,
  Filters,
  Where,
  NativeHandle,
  RawTokenStruct,
  assertDenseArray,
  checkHandle,
  checkStatus,
  checkValue,
  isNativePointer,
  readOwnedString,
  readOwnedStringArray,
  throwLastError,
  validateNonNegativeInt,
} from './native.mjs';
import {
  DbVariant,
  DbList,
  withTempVariants,
  createNativeRow,
  readNativeRow,
  createNativeBatch,
  readNativeBatch,
} from './DbVariant.mjs';
import { WhereFilter, HavingFilter } from './WhereFilter.mjs';
import { FilteringAbstractLazy } from './FilteringLazy.mjs';

export class ParameterizedQuery extends NativeHandle {
  constructor(handle) {
    super(checkHandle(handle), c.parameterized_query_destroy, 'ParameterizedQuery');
  }

  get sql() {
    return checkValue(c.parameterized_query_sql(this.handle)) ?? '';
  }

  paramCount() {
    return Number(checkValue(c.parameterized_query_param_count(this.handle)));
  }

  paramAt(index) {
    const selfHandle = this.handle;
    const idx = validateNonNegativeInt(index, 'index');
    return DbVariant.fromHandle(c.parameterized_query_param_at(selfHandle, idx));
  }

  get params() {
    const n = this.paramCount();
    const out = [];
    try {
      for (let i = 0; i < n; i++) {
        out.push(this.paramAt(i));
      }
      return out;
    } catch (err) {
      for (const item of out) item.destroy();
      throw err;
    }
  }

  paramsAsJS() {
    const n = this.paramCount();
    const out = new Array(n);
    for (let i = 0; i < n; i++) {
      const v = this.paramAt(i);
      try {
        out[i] = v.toJS();
      } finally {
        v.destroy();
      }
    }
    return out;
  }
}

export class RawScanResult extends NativeHandle {
  constructor(handle, valid, tokens) {
    super(checkHandle(handle), c.raw_scan_result_destroy, 'RawScanResult');
    this._valid = valid;
    this._tokens = tokens;
  }

  get valid() {
    void this.handle;
    return this._valid;
  }

  get tokens() {
    void this.handle;
    return this._tokens;
  }

  numberedContractSatisfied(paramCount) {
    const selfHandle = this.handle;
    const count = validateNonNegativeInt(paramCount, 'paramCount');
    return checkValue(c.raw_numbered_contract_satisfied(selfHandle, count));
  }

  positionalContractSatisfied(paramCount) {
    const selfHandle = this.handle;
    const count = validateNonNegativeInt(paramCount, 'paramCount');
    return checkValue(c.raw_positional_contract_satisfied(selfHandle, count));
  }
}

export class RawQuery {
  static scan(sql, dialect) {
    const scanHandle = checkHandle(c.raw_scan(sql, dialect));
    let valid;
    let tokens;
    try {
      valid = checkValue(c.raw_scan_result_is_valid(scanHandle));
      const count = Number(checkValue(c.raw_scan_result_token_count(scanHandle)));
      tokens = new Array(count);
      for (let i = 0; i < count; i++) {
        const out = {};
        if (!c.raw_scan_result_token_at(scanHandle, i, out)) {
          throwLastError('Failed to read raw query scan token');
        }
        tokens[i] = {
          position: Number(out.position),
          length: Number(out.length),
          numbered: Boolean(out.numbered),
          index: BigInt(out.index),
        };
      }
    } catch (err) {
      c.raw_scan_result_destroy(scanHandle);
      throw err;
    }
    return new RawScanResult(scanHandle, valid, tokens);
  }

  static resolveParameters(properties, shorthandKeys = []) {
    assertDenseArray(shorthandKeys, 'shorthandKeys');
    for (const key of shorthandKeys) {
      if (typeof key !== 'string') {
        throw new TypeError('shorthandKeys elements must be strings');
      }
    }
    const rowHandle = createNativeRow(properties);
    try {
      const listHandle = checkHandle(
        c.raw_resolve_parameters(rowHandle, shorthandKeys, shorthandKeys.length)
      );
      try {
        const n = Number(checkValue(c.raw_resolved_list_size(listHandle)));
        const out = new Array(n);
        for (let i = 0; i < n; i++) {
          const val = DbVariant.fromHandle(c.raw_resolved_value_at(listHandle, i));
          try {
            const fromShorthand = checkValue(c.raw_resolved_from_shorthand_at(listHandle, i));
            const rendered = readOwnedString(checkHandle(c.raw_render_parameter(listHandle, i)));
            out[i] = {
              value: val.toJS(),
              fromShorthand,
              rendered,
            };
          } finally {
            val.destroy();
          }
        }
        return out;
      } finally {
        c.raw_resolved_list_destroy(listHandle);
      }
    } finally {
      c.row_destroy(rowHandle);
    }
  }
}

export const LazyOp = Object.freeze({
  // queries
  UNDEFINED: 'UNDEFINED',
  INIT: 'INIT',
  INSERT: 'INSERT',
  SELECT: 'SELECT',
  UPDATE: 'UPDATE',
  DELETE: 'DELETE',
  INSERT_UPDATE: 'INSERT_UPDATE',
  BULK_INSERT: 'BULK_INSERT',
  INSERT_IGNORE: 'INSERT_IGNORE',
  BULK_UPDATE: 'BULK_UPDATE',

  // filter
  FilterNone: 'None',
  ORDERBY: 'ORDERBY',
  LIMIT: 'LIMIT',
  HAVING: 'HAVING',
  GROUPBY: 'GROUPBY',

  // where
  WhereNone: 'NNone',
  WHERE: 'WHERE',
  AND: 'AND',
  OR: 'OR',
  NOT: 'NOT',

  // property
  PROPERTIES: 'properties',
});

const QUERY_OP_MAP = Object.freeze({
  UNDEFINED: Query.UNDEFINED,
  INIT: Query.INIT,
  INSERT: Query.INSERT,
  SELECT: Query.SELECT,
  UPDATE: Query.UPDATE,
  DELETE: Query.DELETE,
  INSERT_UPDATE: Query.INSERT_UPDATE,
  BULK_INSERT: Query.BULK_INSERT,
  INSERT_IGNORE: Query.INSERT_IGNORE,
  BULK_UPDATE: Query.BULK_UPDATE,
});

const FILTER_OP_MAP = Object.freeze({
  None: Filters.None,
  ORDERBY: Filters.ORDERBY,
  LIMIT: Filters.LIMIT,
  GROUPBY: Filters.GROUPBY,
});

const WHERE_OP_MAP = Object.freeze({
  NNone: Where.NNone,
  WHERE: Where.WHERE,
  AND: Where.AND,
  OR: Where.OR,
  NOT: Where.NOT,
});

function createQueryProxy(instance) {
  return new Proxy(instance, {
    get(target, prop, receiver) {
      if (typeof prop === 'symbol') {
        return Reflect.get(target, prop, receiver);
      }
      if (Object.hasOwn(QUERY_OP_MAP, prop)) {
        return target.tableName();
      }
      if (prop in target) {
        return Reflect.get(target, prop, receiver);
      }
      if (prop === 'then' || prop === 'toJSON') {
        return undefined;
      }
      return target.getProperty(prop);
    },
    set(target, prop, value, receiver) {
      if (typeof prop === 'symbol') {
        return Reflect.set(target, prop, value, receiver);
      }
      if (Object.hasOwn(QUERY_OP_MAP, prop)) {
        target.setQueryType(QUERY_OP_MAP[prop]);
        target.setTableName(value);
        return true;
      }
      if (prop === 'HAVING') {
        target.setNestedHaving(value);
        return true;
      }
      if (Object.hasOwn(FILTER_OP_MAP, prop)) {
        target.setFilter(FILTER_OP_MAP[prop], value);
        return true;
      }
      if (Object.hasOwn(WHERE_OP_MAP, prop)) {
        target.setNestedWhere(value);
        return true;
      }
      if (prop === '<<' || prop === LazyOp.PROPERTIES) {
        target.setProperties(value);
        return true;
      }
      if (prop in target) {
        return Reflect.set(target, prop, value, receiver);
      }
      if (typeof prop === 'string') {
        target.putPropertyDirect(prop, value);
        return true;
      }
      return Reflect.set(target, prop, value, receiver);
    },
  });
}

export class AbstractLazy extends NativeHandle {
  static ParameterDialect = Object.freeze({
    PostgreSQL: DBMS_TYPE.Postgres,
    MariaDB: DBMS_TYPE.MariaDB,
    SQLite: DBMS_TYPE.Sqlite3,
  });

  static get version() {
    return c.library_version();
  }

  constructor(handle, className = 'AbstractLazy') {
    super(handle, c.query_destroy, className);
    return createQueryProxy(this);
  }

  static fromHandle(handle) {
    const h = checkHandle(handle);
    let kind;
    try {
      kind = checkValue(c.query_kind(h));
    } catch (err) {
      c.query_destroy(h);
      throw err;
    }
    switch (kind) {
      case BuilderKind.MariaDB:
        return new MariadbLazy(undefined, undefined, h);
      case BuilderKind.Postgres:
        return new PostgreLazy(undefined, undefined, h);
      case BuilderKind.Sqlite3:
        return new SqliteLazy(undefined, undefined, h);
      default:
        return new LazyOrm(null, h);
    }
  }

  static trim_consecutive_spaces(sql) {
    return readOwnedString(checkHandle(c.trim_consecutive_spaces(sql)));
  }

  kind() {
    return checkValue(c.query_kind(this.handle));
  }

  clone() {
    return AbstractLazy.fromHandle(c.query_clone(this.handle));
  }

  convertTo(dbms) {
    const h = checkHandle(c.query_convert(this.handle, dbms));
    switch (dbms) {
      case DBMS_TYPE.MariaDB:
        return new MariadbLazy(undefined, undefined, h);
      case DBMS_TYPE.Postgres:
        return new PostgreLazy(undefined, undefined, h);
      case DBMS_TYPE.Sqlite3:
        return new SqliteLazy(undefined, undefined, h);
      default:
        return new LazyOrm(null, h);
    }
  }

  toGeneric() {
    return new LazyOrm(null, checkHandle(c.query_to_generic(this.handle)));
  }

  assign(other) {
    const selfHandle = this.handle;
    if (!(other instanceof AbstractLazy)) {
      throw new TypeError('AbstractLazy.assign expects an AbstractLazy instance');
    }
    checkStatus(c.query_assign(selfHandle, other.handle));
    return this;
  }

  // Table & Query Type
  setTableName(name) {
    checkStatus(c.query_set_table_name(this.handle, name));
    return this;
  }

  setTabeName(name) {
    return this.setTableName(name);
  }

  tableName() {
    return readOwnedString(checkHandle(c.query_table_name(this.handle)));
  }

  tabeName() {
    return this.tableName();
  }

  setQueryType(queryType) {
    checkStatus(c.query_set_query_type(this.handle, queryType));
    return this;
  }

  queryType() {
    return checkValue(c.query_type(this.handle));
  }

  // Properties & Batch Properties
  setProperty(key, value) {
    const selfHandle = this.handle;
    if (typeof key === 'string') {
      withTempVariants([value], (ptrs) => {
        checkStatus(c.query_set_property(selfHandle, key, ptrs[0]));
      });
    } else {
      withTempVariants([key, value], (ptrs) => {
        checkStatus(c.query_set_property_variant(selfHandle, ptrs[0], ptrs[1]));
      });
    }
    return this;
  }

  addPropertyKey(key) {
    checkStatus(c.query_add_property_key(this.handle, key));
    return this;
  }

  putPropertyDirect(key, value) {
    const selfHandle = this.handle;
    withTempVariants([value], (ptrs) => {
      checkStatus(c.query_subscript_set_property(selfHandle, key, ptrs[0]));
    });
    return this;
  }

  getProperty(key) {
    return DbVariant.fromHandle(c.query_subscript_get_property(this.handle, key));
  }

  setBatchProperties(rows) {
    const selfHandle = this.handle;
    const batchHandle = createNativeBatch(rows);
    try {
      checkStatus(c.query_set_batch_properties(selfHandle, batchHandle));
    } finally {
      c.batch_destroy(batchHandle);
    }
    return this;
  }

  setProperties(input) {
    const selfHandle = this.handle;
    if (Array.isArray(input)) {
      assertDenseArray(input, 'properties');
      if (input.length === 0) return this;
      if (typeof input[0] === 'string') {
        for (const k of input) {
          if (typeof k !== 'string') {
            throw new TypeError('Property key array elements must be strings');
          }
        }
        checkStatus(c.query_set_property_keys(selfHandle, input, input.length));
        return this;
      }
      if (Array.isArray(input[0]) && input[0].length === 2) {
        for (const entry of input) {
          if (!Array.isArray(entry) || entry.length !== 2) {
            throw new TypeError('Property pair entries must be 2-element arrays');
          }
        }
        for (const [k, v] of input) {
          this.setProperty(k, v);
        }
        return this;
      }
      if (typeof input[0] === 'object' && input[0] !== null) {
        const batchHandle = createNativeBatch(input);
        try {
          checkStatus(c.query_set_batch_properties(selfHandle, batchHandle));
        } finally {
          c.batch_destroy(batchHandle);
        }
        return this;
      }
      throw new TypeError('Unsupported array element type for setProperties');
    }
    if (typeof input === 'object' && input !== null) {
      const rowHandle = createNativeRow(input);
      try {
        checkStatus(c.query_set_properties_row(selfHandle, rowHandle));
      } finally {
        c.row_destroy(rowHandle);
      }
      return this;
    }
    throw new TypeError('Unsupported argument type for setProperties');
  }

  properties(options = {}) {
    const rowHandle = checkHandle(c.query_properties(this.handle));
    try {
      return readNativeRow(rowHandle, options);
    } finally {
      c.row_destroy(rowHandle);
    }
  }

  batchProperties(options = {}) {
    const batchHandle = checkHandle(c.query_batch_properties(this.handle));
    try {
      return readNativeBatch(batchHandle, options);
    } finally {
      c.batch_destroy(batchHandle);
    }
  }

  // Keys, Counts, Distinct
  setPrimaryKey(primaryKey) {
    checkStatus(c.query_set_primary_key(this.handle, primaryKey));
    return this;
  }

  primaryKey() {
    return readOwnedString(checkHandle(c.query_primary_key(this.handle)));
  }

  setUniqueKeys(keys) {
    const selfHandle = this.handle;
    assertDenseArray(keys, 'keys');
    for (const k of keys) {
      if (typeof k !== 'string') {
        throw new TypeError('Unique keys must be strings');
      }
    }
    checkStatus(c.query_set_unique_keys(selfHandle, keys, keys.length));
    return this;
  }

  uniqueKeys() {
    const outCount = [0];
    const ptr = c.query_unique_keys(this.handle, outCount);
    return readOwnedStringArray(ptr, Number(outCount[0]));
  }

  setCountType(countFields) {
    const selfHandle = this.handle;
    withTempVariants(countFields, (ptrs) => {
      checkStatus(c.query_set_count_props(selfHandle, ptrs, ptrs.length));
    });
    return this;
  }

  countProps() {
    const list = DbList.fromHandle(c.query_count_props(this.handle));
    try {
      return list.toArray();
    } finally {
      list.destroy();
    }
  }

  countPropsList() {
    return DbList.fromHandle(c.query_count_props(this.handle));
  }

  enableDistinctSelect(distinct = true) {
    checkStatus(c.query_enable_distinct_select(this.handle, distinct));
    return this;
  }

  // WHERE & HAVING
  setNestedWhere(whereFilter) {
    const selfHandle = this.handle;
    const wf = whereFilter instanceof WhereFilter ? whereFilter : new WhereFilter(whereFilter);
    try {
      checkStatus(c.query_set_where(selfHandle, wf.handle));
    } finally {
      if (!(whereFilter instanceof WhereFilter)) wf.destroy();
    }
    return this;
  }

  appendWhere(whereFilter) {
    const selfHandle = this.handle;
    const wf = whereFilter instanceof WhereFilter ? whereFilter : new WhereFilter(whereFilter);
    try {
      checkStatus(c.query_append_where(selfHandle, wf.handle));
    } finally {
      if (!(whereFilter instanceof WhereFilter)) wf.destroy();
    }
    return this;
  }

  replaceWhere(whereFilter) {
    const selfHandle = this.handle;
    if (whereFilter === null || whereFilter === undefined) {
      checkStatus(c.query_replace_where(selfHandle, null));
      return this;
    }
    const wf = whereFilter instanceof WhereFilter ? whereFilter : new WhereFilter(whereFilter);
    try {
      checkStatus(c.query_replace_where(selfHandle, wf.handle));
    } finally {
      if (!(whereFilter instanceof WhereFilter)) wf.destroy();
    }
    return this;
  }

  clearWhere() {
    checkStatus(c.query_replace_where(this.handle, null));
    return this;
  }

  whereFilter() {
    return WhereFilter.fromHandle(c.query_where(this.handle));
  }

  setNestedHaving(havingFilter) {
    const selfHandle = this.handle;
    const hf = havingFilter instanceof HavingFilter ? havingFilter : new HavingFilter(havingFilter);
    try {
      checkStatus(c.query_set_having(selfHandle, hf.handle));
    } finally {
      if (!(havingFilter instanceof HavingFilter)) hf.destroy();
    }
    return this;
  }

  appendHaving(havingFilter) {
    const selfHandle = this.handle;
    const hf = havingFilter instanceof HavingFilter ? havingFilter : new HavingFilter(havingFilter);
    try {
      checkStatus(c.query_append_having(selfHandle, hf.handle));
    } finally {
      if (!(havingFilter instanceof HavingFilter)) hf.destroy();
    }
    return this;
  }

  replaceHaving(havingFilter) {
    const selfHandle = this.handle;
    if (havingFilter === null || havingFilter === undefined) {
      checkStatus(c.query_replace_having(selfHandle, null));
      return this;
    }
    const hf = havingFilter instanceof HavingFilter ? havingFilter : new HavingFilter(havingFilter);
    try {
      checkStatus(c.query_replace_having(selfHandle, hf.handle));
    } finally {
      if (!(havingFilter instanceof HavingFilter)) hf.destroy();
    }
    return this;
  }

  clearHaving() {
    checkStatus(c.query_replace_having(this.handle, null));
    return this;
  }

  havingFilter() {
    return HavingFilter.fromHandle(c.query_having(this.handle));
  }

  // Filters
  reserveFilter(filterType) {
    checkStatus(c.query_reserve_filter(this.handle, filterType));
    return this;
  }
  appendFilter(filterType, value) {
    const selfHandle = this.handle;
    withTempVariants([value], (ptrs) => {
      checkStatus(c.query_append_filter(selfHandle, filterType, ptrs[0]));
    });
    return this;
  }

  setFilter(filterOrType, valueOrValues) {
    const selfHandle = this.handle;
    if (filterOrType instanceof FilteringAbstractLazy) {
      checkStatus(c.query_set_filter(selfHandle, filterOrType.handle));
      return this;
    }
    const values = Array.isArray(valueOrValues) ? valueOrValues : [valueOrValues];
    withTempVariants(values, (ptrs) => {
      checkStatus(c.query_set_filter_clause(selfHandle, filterOrType, ptrs, ptrs.length));
    });
    return this;
  }

  getFilter() {
    return FilteringAbstractLazy.fromHandle(c.query_get_filter(this.handle));
  }

  setDESC(desc = true) {
    checkStatus(c.query_set_order_desc(this.handle, desc));
    return this;
  }

  setASC(asc = true) {
    checkStatus(c.query_set_order_asc(this.handle, asc));
    return this;
  }

  // SQL Rendering & Parameterized
  queryString(dbms = undefined) {
    if (dbms !== undefined) {
      return readOwnedString(checkHandle(c.query_to_sql_for_dbms(this.handle, dbms)));
    }
    return readOwnedString(checkHandle(c.query_to_sql(this.handle)));
  }

  query_with_trim_consecutive_spaces(dbms = undefined) {
    if (dbms !== undefined) {
      return readOwnedString(checkHandle(c.query_to_sql_trimmed_for_dbms(this.handle, dbms)));
    }
    return readOwnedString(checkHandle(c.query_to_sql_trimmed(this.handle)));
  }

  buildParameterized(dbms = undefined) {
    if (dbms !== undefined) {
      return new ParameterizedQuery(c.query_build_parameterized_for_dbms(this.handle, dbms));
    }
    return new ParameterizedQuery(c.query_build_parameterized(this.handle));
  }
}

export class LazyOrm extends AbstractLazy {
  static DBMS_TYPE = DBMS_TYPE;

  constructor(otherOrHandle = null, _rawHandle = undefined) {
    if (_rawHandle !== undefined) {
      super(checkHandle(_rawHandle), 'LazyOrm');
      return;
    }
    if (otherOrHandle instanceof AbstractLazy) {
      super(checkHandle(c.query_to_generic(otherOrHandle.handle)), 'LazyOrm');
      return;
    }
    if (otherOrHandle === null || otherOrHandle === undefined) {
      super(checkHandle(c.query_create()), 'LazyOrm');
      return;
    }
    if (isNativePointer(otherOrHandle)) {
      super(otherOrHandle, 'LazyOrm');
      return;
    }
    throw new TypeError('LazyOrm constructor expects an AbstractLazy instance or no arguments');
  }

  clone() {
    return new LazyOrm(null, checkHandle(c.query_clone(this.handle)));
  }
}

export class MariadbLazy extends AbstractLazy {
  constructor(tableOrOther = undefined, queryType = undefined, _rawHandle = undefined) {
    if (_rawHandle !== undefined) {
      super(checkHandle(_rawHandle), 'MariadbLazy');
      return;
    }
    if (tableOrOther instanceof AbstractLazy) {
      super(checkHandle(c.query_convert(tableOrOther.handle, DBMS_TYPE.MariaDB)), 'MariadbLazy');
      return;
    }
    if (tableOrOther !== undefined && queryType !== undefined) {
      super(checkHandle(c.query_create_with(DBMS_TYPE.MariaDB, tableOrOther, queryType)), 'MariadbLazy');
    } else {
      super(checkHandle(c.query_create_for_dbms(DBMS_TYPE.MariaDB)), 'MariadbLazy');
      try {
        if (tableOrOther !== undefined) this.setTableName(tableOrOther);
        if (queryType !== undefined) this.setQueryType(queryType);
      } catch (err) {
        this.destroy();
        throw err;
      }
    }
  }
}

export class PostgreLazy extends AbstractLazy {
  constructor(tableOrOther = undefined, queryType = undefined, _rawHandle = undefined) {
    if (_rawHandle !== undefined) {
      super(checkHandle(_rawHandle), 'PostgreLazy');
      return;
    }
    if (tableOrOther instanceof AbstractLazy) {
      super(checkHandle(c.query_convert(tableOrOther.handle, DBMS_TYPE.Postgres)), 'PostgreLazy');
      return;
    }
    if (tableOrOther !== undefined && queryType !== undefined) {
      super(checkHandle(c.query_create_with(DBMS_TYPE.Postgres, tableOrOther, queryType)), 'PostgreLazy');
    } else {
      super(checkHandle(c.query_create_for_dbms(DBMS_TYPE.Postgres)), 'PostgreLazy');
      try {
        if (tableOrOther !== undefined) this.setTableName(tableOrOther);
        if (queryType !== undefined) this.setQueryType(queryType);
      } catch (err) {
        this.destroy();
        throw err;
      }
    }
  }
}

export class SqliteLazy extends AbstractLazy {
  constructor(tableOrOther = undefined, queryType = undefined, _rawHandle = undefined) {
    if (_rawHandle !== undefined) {
      super(checkHandle(_rawHandle), 'SqliteLazy');
      return;
    }
    if (tableOrOther instanceof AbstractLazy) {
      super(checkHandle(c.query_convert(tableOrOther.handle, DBMS_TYPE.Sqlite3)), 'SqliteLazy');
      return;
    }
    if (tableOrOther !== undefined && queryType !== undefined) {
      super(checkHandle(c.query_create_with(DBMS_TYPE.Sqlite3, tableOrOther, queryType)), 'SqliteLazy');
    } else {
      super(checkHandle(c.query_create_for_dbms(DBMS_TYPE.Sqlite3)), 'SqliteLazy');
      try {
        if (tableOrOther !== undefined) this.setTableName(tableOrOther);
        if (queryType !== undefined) this.setQueryType(queryType);
      } catch (err) {
        this.destroy();
        throw err;
      }
    }
  }
}
