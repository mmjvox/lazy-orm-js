import {
  c,
  DBMS_TYPE,
  NativeHandle,
  checkHandle,
  checkStatus,
  readOwnedString,
} from './native.mjs';
import { DbVariant, withTempVariants } from './DbVariant.mjs';

export class FilteringAbstractLazy extends NativeHandle {
  constructor(handle, className = 'FilteringAbstractLazy') {
    super(handle, c.filter_destroy, className);
  }

  static fromHandle(handle, className = 'FilteringAbstractLazy') {
    return new FilteringAbstractLazy(checkHandle(handle), className);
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

  setFilter(clause, values) {
    if (Array.isArray(values)) {
      withTempVariants(values, (ptrs) => {
        checkStatus(c.filter_set_clause(this.handle, clause, ptrs, ptrs.length));
      });
    } else {
      withTempVariants([values], (ptrs) => {
        checkStatus(c.filter_set_scalar(this.handle, clause, ptrs[0]));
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
  constructor(_unused = undefined, _rawHandle = null) {
    super(_rawHandle ? checkHandle(_rawHandle) : checkHandle(c.filter_create()), 'FilteringLazy');
  }
}

export class MariadbFilteringLazy extends FilteringAbstractLazy {
  constructor(_unused = undefined, _rawHandle = null) {
    super(
      _rawHandle ? checkHandle(_rawHandle) : checkHandle(c.filter_create_for_dbms(DBMS_TYPE.MariaDB)),
      'MariadbFilteringLazy'
    );
  }
}

export class PostgreFilteringLazy extends FilteringAbstractLazy {
  constructor(_unused = undefined, _rawHandle = null) {
    super(
      _rawHandle ? checkHandle(_rawHandle) : checkHandle(c.filter_create_for_dbms(DBMS_TYPE.Postgres)),
      'PostgreFilteringLazy'
    );
  }
}

export class SqliteFilteringLazy extends FilteringAbstractLazy {
  constructor(_unused = undefined, _rawHandle = null) {
    super(
      _rawHandle ? checkHandle(_rawHandle) : checkHandle(c.filter_create_for_dbms(DBMS_TYPE.Sqlite3)),
      'SqliteFilteringLazy'
    );
  }
}
