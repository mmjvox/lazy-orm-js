import {
  c,
  BuilderKind,
  DBMS_TYPE,
  Filters,
  NativeHandle,
  checkHandle,
  checkStatus,
  checkValue,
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
    let kind;
    try {
      kind = checkValue(c.filter_kind(h));
    } catch (err) {
      c.filter_destroy(h);
      throw err;
    }
    switch (kind) {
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
    return new FilteringLazy(undefined, checkHandle(c.filter_to_generic(this.handle)));
  }

  assign(other) {
    const selfHandle = this.handle;
    if (!(other instanceof FilteringAbstractLazy)) {
      throw new TypeError('FilteringAbstractLazy.assign expects a FilteringAbstractLazy instance');
    }
    checkStatus(c.filter_assign(selfHandle, other.handle));
    return this;
  }

  kind() {
    return checkValue(c.filter_kind(this.handle));
  }

  reservedFilter() {
    return checkValue(c.filter_reserved(this.handle));
  }

  reserveFilter(clause) {
    checkStatus(c.filter_reserve(this.handle, clause));
    return this;
  }

  at(clause) {
    return this.reserveFilter(clause);
  }

  setFilterForReserved(valueOrPairs) {
    const selfHandle = this.handle;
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
      checkStatus(c.filter_set_for_reserved(selfHandle, ptrs, ptrs.length));
    });
    return this;
  }

  setFilter(clauseOrTaggedList, values = undefined) {
    const selfHandle = this.handle;
    if (values === undefined && Array.isArray(clauseOrTaggedList)) {
      const flat = clauseOrTaggedList.flat();
      withTempVariants(flat, (ptrs) => {
        checkStatus(c.filter_set_tagged(selfHandle, ptrs, ptrs.length));
      });
      return this;
    }
    if (Array.isArray(values)) {
      withTempVariants(values, (ptrs) => {
        checkStatus(c.filter_set_clause(selfHandle, clauseOrTaggedList, ptrs, ptrs.length));
      });
    } else {
      withTempVariants([values], (ptrs) => {
        checkStatus(c.filter_set_scalar(selfHandle, clauseOrTaggedList, ptrs[0]));
      });
    }
    return this;
  }

  clearFilter(clause) {
    checkStatus(c.filter_clear_clause(this.handle, clause));
    return this;
  }

  appendFilter(clause, value) {
    const selfHandle = this.handle;
    withTempVariants([value], (ptrs) => {
      checkStatus(c.filter_append(selfHandle, clause, ptrs[0]));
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
    return readOwnedString(checkHandle(c.filter_orderby_string(this.handle)));
  }

  orderbyString() {
    return this.orderByString();
  }

  limitString() {
    return readOwnedString(checkHandle(c.filter_limit_string(this.handle)));
  }

  groupByString() {
    return readOwnedString(checkHandle(c.filter_group_string(this.handle)));
  }

  groupString() {
    return this.groupByString();
  }

  filter_conditions() {
    return readOwnedString(checkHandle(c.filter_conditions_string(this.handle)));
  }

  filter_conditions_with_trim_consecutive_spaces() {
    return this.filter_conditions();
  }

  limitConditions() {
    const selfHandle = this.handle;
    const n = Number(checkValue(c.filter_limit_count(selfHandle)));
    const out = new Array(n);
    for (let i = 0; i < n; i++) {
      const v = DbVariant.fromHandle(c.filter_limit_at(selfHandle, i));
      try {
        out[i] = v.toJS();
      } finally {
        v.destroy();
      }
    }
    return out;
  }

  orderConditions() {
    const selfHandle = this.handle;
    const n = Number(checkValue(c.filter_order_count(selfHandle)));
    const out = new Array(n);
    for (let i = 0; i < n; i++) {
      const v = DbVariant.fromHandle(c.filter_order_at(selfHandle, i));
      try {
        out[i] = v.toJS();
      } finally {
        v.destroy();
      }
    }
    return out;
  }

  groupConditions() {
    const selfHandle = this.handle;
    const n = Number(checkValue(c.filter_group_count(selfHandle)));
    const out = new Array(n);
    for (let i = 0; i < n; i++) {
      const v = DbVariant.fromHandle(c.filter_group_at(selfHandle, i));
      try {
        out[i] = v.toJS();
      } finally {
        v.destroy();
      }
    }
    return out;
  }
}

export class FilteringLazy extends FilteringAbstractLazy {
  constructor(other = undefined, _rawHandle = undefined) {
    if (_rawHandle !== undefined) {
      super(checkHandle(_rawHandle), 'FilteringLazy');
      return;
    }
    if (other instanceof FilteringAbstractLazy) {
      super(checkHandle(c.filter_to_generic(other.handle)), 'FilteringLazy');
      return;
    }
    if (other !== undefined && other !== null) {
      throw new TypeError('FilteringLazy constructor expects a FilteringAbstractLazy instance or no arguments');
    }
    super(checkHandle(c.filter_create()), 'FilteringLazy');
  }
}

export class MariadbFilteringLazy extends FilteringAbstractLazy {
  constructor(other = undefined, _rawHandle = undefined) {
    if (_rawHandle !== undefined) {
      super(checkHandle(_rawHandle), 'MariadbFilteringLazy');
      return;
    }
    if (other instanceof FilteringAbstractLazy) {
      super(checkHandle(c.filter_convert(other.handle, DBMS_TYPE.MariaDB)), 'MariadbFilteringLazy');
      return;
    }
    if (other !== undefined && other !== null) {
      throw new TypeError('MariadbFilteringLazy constructor expects a FilteringAbstractLazy instance or no arguments');
    }
    super(checkHandle(c.filter_create_for_dbms(DBMS_TYPE.MariaDB)), 'MariadbFilteringLazy');
  }
}

export class PostgreFilteringLazy extends FilteringAbstractLazy {
  constructor(other = undefined, _rawHandle = undefined) {
    if (_rawHandle !== undefined) {
      super(checkHandle(_rawHandle), 'PostgreFilteringLazy');
      return;
    }
    if (other instanceof FilteringAbstractLazy) {
      super(checkHandle(c.filter_convert(other.handle, DBMS_TYPE.Postgres)), 'PostgreFilteringLazy');
      return;
    }
    if (other !== undefined && other !== null) {
      throw new TypeError('PostgreFilteringLazy constructor expects a FilteringAbstractLazy instance or no arguments');
    }
    super(checkHandle(c.filter_create_for_dbms(DBMS_TYPE.Postgres)), 'PostgreFilteringLazy');
  }
}

export class SqliteFilteringLazy extends FilteringAbstractLazy {
  constructor(other = undefined, _rawHandle = undefined) {
    if (_rawHandle !== undefined) {
      super(checkHandle(_rawHandle), 'SqliteFilteringLazy');
      return;
    }
    if (other instanceof FilteringAbstractLazy) {
      super(checkHandle(c.filter_convert(other.handle, DBMS_TYPE.Sqlite3)), 'SqliteFilteringLazy');
      return;
    }
    if (other !== undefined && other !== null) {
      throw new TypeError('SqliteFilteringLazy constructor expects a FilteringAbstractLazy instance or no arguments');
    }
    super(checkHandle(c.filter_create_for_dbms(DBMS_TYPE.Sqlite3)), 'SqliteFilteringLazy');
  }
}
