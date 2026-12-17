import {
  c,
  BuilderKind,
  DBMS_TYPE,
  Filters,
  NativeHandle,
  checkHandle,
  checkStatus,
  readOwnedString,
} from './native.mjs';
import { DbVariant, withTempVariants } from './DbVariant.mjs';

const VALID_FILTER_CLAUSES = new Set([
  Filters.None,
  Filters.ORDERBY,
  Filters.ORDERBY_DESC,
  Filters.ORDERBY_ASC,
  Filters.LIMIT,
  Filters.GROUPBY,
]);

export class FilteringAbstractLazy extends NativeHandle {
  constructor(handle, className = 'FilteringAbstractLazy') {
    super(handle, c.filter_destroy, className);
  }

  static fromHandle(handle, className = undefined) {
    const h = checkHandle(handle);
    switch (c.filter_kind(h)) {
      case BuilderKind.MariaDB:
        return new MariadbFilteringLazy(undefined, h);
      case BuilderKind.Postgres:
        return new PostgreFilteringLazy(undefined, h);
      case BuilderKind.Sqlite3:
        return new SqliteFilteringLazy(undefined, h);
      case BuilderKind.Generic:
        return new FilteringLazy(undefined, h);
      default:
        return new FilteringAbstractLazy(h, className ?? 'FilteringAbstractLazy');
    }
  }

  clone() {
    return FilteringAbstractLazy.fromHandle(c.filter_clone(this.handle), this._className);
  }

  convertTo(dbms) {
    return FilteringAbstractLazy.fromHandle(c.filter_convert(this.handle, dbms));
  }

  toGeneric() {
    return new FilteringLazy(undefined, c.filter_to_generic(this.handle));
  }

  assign(other) {
    checkStatus(c.filter_assign(this.handle, other.handle));
    return this;
  }

  kind() {
    return c.filter_kind(this.handle);
  }

  reservedFilter() {
    return c.filter_reserved(this.handle);
  }

  reserveFilter(clause) {
    checkStatus(c.filter_reserve(this.handle, clause));
    return this;
  }

  at(clause) {
    return this.reserveFilter(clause);
  }

  setFilterForReserved(valueOrPairs) {
    if (
      this.reservedFilter() === Filters.None &&
      Array.isArray(valueOrPairs) &&
      valueOrPairs.length > 0 &&
      valueOrPairs.every(
        (item) => Array.isArray(item) && item.length === 2 && VALID_FILTER_CLAUSES.has(item[0])
      )
    ) {
      for (const [clause, val] of valueOrPairs) {
        this.reserveFilter(clause);
        this.setFilterForReserved(val);
      }
      return this;
    }

    const values = Array.isArray(valueOrPairs) ? valueOrPairs : [valueOrPairs];
    withTempVariants(values, (ptrs) => {
      checkStatus(c.filter_set_for_reserved(this.handle, ptrs, ptrs.length));
    });
    return this;
  }

  setFilter(clauseOrTaggedList, values = undefined) {
    if (values === undefined && Array.isArray(clauseOrTaggedList)) {
      const flat = clauseOrTaggedList.flat();
      withTempVariants(flat, (ptrs) => {
        checkStatus(c.filter_set_tagged(this.handle, ptrs, ptrs.length));
      });
      return this;
    }
    if (Array.isArray(values)) {
      withTempVariants(values, (ptrs) => {
        checkStatus(c.filter_set_clause(this.handle, clauseOrTaggedList, ptrs, ptrs.length));
      });
    } else {
      withTempVariants([values], (ptrs) => {
        checkStatus(c.filter_set_scalar(this.handle, clauseOrTaggedList, ptrs[0]));
      });
    }
    return this;
  }

  clearFilter(clause) {
    checkStatus(c.filter_clear_clause(this.handle, clause));
    return this;
  }

  appendFilter(clause, value) {
    withTempVariants([value], (ptrs) => {
      checkStatus(c.filter_append(this.handle, clause, ptrs[0]));
    });
    return this;
  }

  setDESC(desc = true) {
    checkStatus(c.filter_set_desc(this.handle, desc));
    return this;
  }

  setASC(asc = true) {
    checkStatus(c.filter_set_asc(this.handle, asc));
    return this;
  }

  orderByString() {
    return readOwnedString(c.filter_orderby_string(this.handle));
  }

  orderbyString() {
    return this.orderByString();
  }

  limitString() {
    return readOwnedString(c.filter_limit_string(this.handle));
  }

  groupByString() {
    return readOwnedString(c.filter_group_string(this.handle));
  }

  groupString() {
    return this.groupByString();
  }

  filter_conditions() {
    return readOwnedString(c.filter_conditions_string(this.handle));
  }

  filter_conditions_with_trim_consecutive_spaces() {
    return this.filter_conditions();
  }

  limitConditions() {
    const n = Number(c.filter_limit_count(this.handle));
    const out = new Array(n);
    for (let i = 0; i < n; i++) {
      const v = DbVariant.fromHandle(c.filter_limit_at(this.handle, i));
      out[i] = v.toJS();
      v.destroy();
    }
    return out;
  }

  orderConditions() {
    const n = Number(c.filter_order_count(this.handle));
    const out = new Array(n);
    for (let i = 0; i < n; i++) {
      const v = DbVariant.fromHandle(c.filter_order_at(this.handle, i));
      out[i] = v.toJS();
      v.destroy();
    }
    return out;
  }

  groupConditions() {
    const n = Number(c.filter_group_count(this.handle));
    const out = new Array(n);
    for (let i = 0; i < n; i++) {
      const v = DbVariant.fromHandle(c.filter_group_at(this.handle, i));
      out[i] = v.toJS();
      v.destroy();
    }
    return out;
  }
}

export class FilteringLazy extends FilteringAbstractLazy {
  constructor(other = undefined, _rawHandle = null) {
    if (_rawHandle) {
      super(checkHandle(_rawHandle), 'FilteringLazy');
      return;
    }
    if (other instanceof FilteringAbstractLazy) {
      super(checkHandle(c.filter_to_generic(other.handle)), 'FilteringLazy');
      return;
    }
    super(checkHandle(c.filter_create()), 'FilteringLazy');
  }
}

export class MariadbFilteringLazy extends FilteringAbstractLazy {
  constructor(other = undefined, _rawHandle = null) {
    if (_rawHandle) {
      super(checkHandle(_rawHandle), 'MariadbFilteringLazy');
      return;
    }
    if (other instanceof FilteringAbstractLazy) {
      super(checkHandle(c.filter_convert(other.handle, DBMS_TYPE.MariaDB)), 'MariadbFilteringLazy');
      return;
    }
    super(checkHandle(c.filter_create_for_dbms(DBMS_TYPE.MariaDB)), 'MariadbFilteringLazy');
  }
}

export class PostgreFilteringLazy extends FilteringAbstractLazy {
  constructor(other = undefined, _rawHandle = null) {
    if (_rawHandle) {
      super(checkHandle(_rawHandle), 'PostgreFilteringLazy');
      return;
    }
    if (other instanceof FilteringAbstractLazy) {
      super(checkHandle(c.filter_convert(other.handle, DBMS_TYPE.Postgres)), 'PostgreFilteringLazy');
      return;
    }
    super(checkHandle(c.filter_create_for_dbms(DBMS_TYPE.Postgres)), 'PostgreFilteringLazy');
  }
}

export class SqliteFilteringLazy extends FilteringAbstractLazy {
  constructor(other = undefined, _rawHandle = null) {
    if (_rawHandle) {
      super(checkHandle(_rawHandle), 'SqliteFilteringLazy');
      return;
    }
    if (other instanceof FilteringAbstractLazy) {
      super(checkHandle(c.filter_convert(other.handle, DBMS_TYPE.Sqlite3)), 'SqliteFilteringLazy');
      return;
    }
    super(checkHandle(c.filter_create_for_dbms(DBMS_TYPE.Sqlite3)), 'SqliteFilteringLazy');
  }
}
