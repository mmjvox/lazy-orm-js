import {
  c,
  NativeHandle,
  checkHandle,
  checkStatus,
  checkValue,
  readOwnedString,
} from './native.mjs';
import { DbVariant, withTempVariants } from './DbVariant.mjs';

const RAW_HANDLE = Symbol('rawHandle');

function isFilterArray(arr, FilterClass) {
  return (
    arr.some((item) => item instanceof FilterClass || item instanceof WhereFilter) ||
    (arr.length > 0 && Array.isArray(arr[0]))
  );
}

function withTempFilters(items, FilterClass, fn) {
  if (!Array.isArray(items)) {
    throw new TypeError('Expected an array of filters');
  }
  const temps = [];
  try {
    const ptrs = new Array(items.length);
    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      if (item instanceof FilterClass) {
        ptrs[i] = item.handle;
      } else {
        const f = new FilterClass(item);
        temps.push(f);
        ptrs[i] = f.handle;
      }
    }
    return fn(ptrs);
  } finally {
    for (const t of temps) {
      t.destroy();
    }
  }
}

export class WhereFilter extends NativeHandle {
  constructor(...args) {
    if (
      args.length === 1 &&
      args[0] &&
      typeof args[0] === 'object' &&
      (RAW_HANDLE in args[0] || '_rawHandle' in args[0])
    ) {
      const raw = RAW_HANDLE in args[0] ? args[0][RAW_HANDLE] : args[0]._rawHandle;
      super(checkHandle(raw), c.where_destroy, 'WhereFilter');
      return;
    }

    if (args.length === 0) {
      super(checkHandle(c.where_create()), c.where_destroy, 'WhereFilter');
      return;
    }

    if (args.length === 1) {
      const arg = args[0];
      if (arg === null) {
        super(checkHandle(c.where_create_raw(null)), c.where_destroy, 'WhereFilter');
        return;
      }
      if (arg instanceof WhereFilter) {
        super(checkHandle(c.where_clone(arg.handle)), c.where_destroy, 'WhereFilter');
        return;
      }
      if (arg instanceof HavingFilter) {
        super(checkHandle(c.having_to_where(arg.handle)), c.where_destroy, 'WhereFilter');
        return;
      }
      if (typeof arg === 'string') {
        super(checkHandle(c.where_create_raw(arg)), c.where_destroy, 'WhereFilter');
        return;
      }
      if (arg instanceof DbVariant) {
        super(checkHandle(c.where_create_variant(arg.handle)), c.where_destroy, 'WhereFilter');
        return;
      }
      if (Array.isArray(arg)) {
        const handle = WhereFilter._createFromArray(arg);
        super(handle, c.where_destroy, 'WhereFilter');
        return;
      }
      const v = new DbVariant(arg);
      try {
        super(checkHandle(c.where_create_variant(v.handle)), c.where_destroy, 'WhereFilter');
      } finally {
        v.destroy();
      }
      return;
    }

    // Multiple arguments: treat as token list or nested filter list
    const handle = WhereFilter._createFromArray(args);
    super(handle, c.where_destroy, 'WhereFilter');
  }

  static _createFromArray(items) {
    if (items.length === 0) {
      return checkHandle(c.where_create());
    }
    if (isFilterArray(items, WhereFilter)) {
      return withTempFilters(items, WhereFilter, (ptrs) =>
        checkHandle(c.where_create_nested(ptrs, ptrs.length))
      );
    }
    return withTempVariants(items, (ptrs) =>
      checkHandle(c.where_create_tokens(ptrs, ptrs.length))
    );
  }

  static fromHandle(handle) {
    return new WhereFilter({ [RAW_HANDLE]: checkHandle(handle) });
  }

  clone() {
    return WhereFilter.fromHandle(c.where_clone(this.handle));
  }

  assign(other) {
    const selfHandle = this.handle;
    const wf = other instanceof WhereFilter ? other : new WhereFilter(other);
    try {
      checkStatus(c.where_append_filter(selfHandle, wf.handle));
    } finally {
      if (!(other instanceof WhereFilter)) wf.destroy();
    }
    return this;
  }

  append(...args) {
    const selfHandle = this.handle;
    const items = args.length === 1 && Array.isArray(args[0]) ? args[0] : args;
    if (items.length === 0) return this;
    if (items.length === 1 && items[0] instanceof WhereFilter) {
      checkStatus(c.where_append_filter(selfHandle, items[0].handle));
      return this;
    }
    if (isFilterArray(items, WhereFilter)) {
      withTempFilters(items, WhereFilter, (ptrs) => {
        checkStatus(c.where_append_nested(selfHandle, ptrs, ptrs.length));
      });
      return this;
    }
    withTempVariants(items, (ptrs) => {
      checkStatus(c.where_append_tokens(selfHandle, ptrs, ptrs.length));
    });
    return this;
  }

  setWhereFilterVector(filters) {
    const selfHandle = this.handle;
    withTempFilters(filters, WhereFilter, (ptrs) => {
      checkStatus(c.where_set_nested(selfHandle, ptrs, ptrs.length));
    });
    return this;
  }

  clear() {
    checkStatus(c.where_clear(this.handle));
    return this;
  }

  empty() {
    return checkValue(c.where_is_empty(this.handle));
  }

  equals(other) {
    const selfHandle = this.handle;
    if (!(other instanceof WhereFilter)) return false;
    return checkValue(c.where_equals(selfHandle, other.handle));
  }

  toString() {
    return readOwnedString(checkHandle(c.where_to_string(this.handle)));
  }

  toPostgreString() {
    return readOwnedString(checkHandle(c.where_to_postgre_string(this.handle)));
  }

  nestedWhereFilters() {
    const selfHandle = this.handle;
    const n = Number(checkValue(c.where_nested_count(selfHandle)));
    const out = [];
    try {
      for (let i = 0; i < n; i++) {
        out.push(WhereFilter.fromHandle(c.where_nested_at(selfHandle, i)));
      }
      return out;
    } catch (err) {
      for (const item of out) item.destroy();
      throw err;
    }
  }

  nestedDbVariant() {
    const selfHandle = this.handle;
    const groups = Number(checkValue(c.where_token_group_count(selfHandle)));
    const out = [];
    let currentGroup = [];
    try {
      for (let g = 0; g < groups; g++) {
        const len = Number(checkValue(c.where_token_group_size(selfHandle, g)));
        currentGroup = [];
        for (let t = 0; t < len; t++) {
          currentGroup.push(DbVariant.fromHandle(c.where_token_at(selfHandle, g, t)));
        }
        out.push(currentGroup);
        currentGroup = [];
      }
      return out;
    } catch (err) {
      for (const v of currentGroup) v.destroy();
      for (const group of out) {
        for (const v of group) v.destroy();
      }
      throw err;
    }
  }
}

export class WhereFilterPostgre extends WhereFilter {
  constructor(...args) {
    super(...args);
    this._className = 'WhereFilterPostgre';
  }

  clone() {
    return new WhereFilterPostgre({ [RAW_HANDLE]: checkHandle(c.where_clone(this.handle)) });
  }

  toString() {
    return this.toPostgreString();
  }
}

export class HavingFilter extends NativeHandle {
  constructor(...args) {
    if (
      args.length === 1 &&
      args[0] &&
      typeof args[0] === 'object' &&
      (RAW_HANDLE in args[0] || '_rawHandle' in args[0])
    ) {
      const raw = RAW_HANDLE in args[0] ? args[0][RAW_HANDLE] : args[0]._rawHandle;
      super(checkHandle(raw), c.having_destroy, 'HavingFilter');
      return;
    }

    if (args.length === 0) {
      super(checkHandle(c.having_create()), c.having_destroy, 'HavingFilter');
      return;
    }

    if (args.length === 1) {
      const arg = args[0];
      if (arg === null) {
        super(checkHandle(c.having_create_raw(null)), c.having_destroy, 'HavingFilter');
        return;
      }
      if (arg instanceof HavingFilter) {
        super(checkHandle(c.having_clone(arg.handle)), c.having_destroy, 'HavingFilter');
        return;
      }
      if (arg instanceof WhereFilter) {
        super(checkHandle(c.having_from_where(arg.handle)), c.having_destroy, 'HavingFilter');
        return;
      }
      if (typeof arg === 'string') {
        super(checkHandle(c.having_create_raw(arg)), c.having_destroy, 'HavingFilter');
        return;
      }
      if (arg instanceof DbVariant) {
        super(checkHandle(c.having_create_variant(arg.handle)), c.having_destroy, 'HavingFilter');
        return;
      }
      if (Array.isArray(arg)) {
        const handle = HavingFilter._createFromArray(arg);
        super(handle, c.having_destroy, 'HavingFilter');
        return;
      }
      const v = new DbVariant(arg);
      try {
        super(checkHandle(c.having_create_variant(v.handle)), c.having_destroy, 'HavingFilter');
      } finally {
        v.destroy();
      }
      return;
    }

    const handle = HavingFilter._createFromArray(args);
    super(handle, c.having_destroy, 'HavingFilter');
  }

  static _createFromArray(items) {
    if (items.length === 0) {
      return checkHandle(c.having_create());
    }
    if (isFilterArray(items, HavingFilter)) {
      return withTempFilters(items, HavingFilter, (ptrs) =>
        checkHandle(c.having_create_nested(ptrs, ptrs.length))
      );
    }
    return withTempVariants(items, (ptrs) =>
      checkHandle(c.having_create_tokens(ptrs, ptrs.length))
    );
  }

  static fromHandle(handle) {
    return new HavingFilter({ [RAW_HANDLE]: checkHandle(handle) });
  }

  static fromWhere(wf) {
    if (!(wf instanceof WhereFilter)) {
      throw new TypeError('HavingFilter.fromWhere expects a WhereFilter instance');
    }
    return HavingFilter.fromHandle(c.having_from_where(wf.handle));
  }

  toWhere() {
    return WhereFilter.fromHandle(c.having_to_where(this.handle));
  }

  clone() {
    return HavingFilter.fromHandle(c.having_clone(this.handle));
  }

  assign(other) {
    const selfHandle = this.handle;
    const hf = other instanceof HavingFilter ? other : new HavingFilter(other);
    try {
      checkStatus(c.having_append_filter(selfHandle, hf.handle));
    } finally {
      if (!(other instanceof HavingFilter)) hf.destroy();
    }
    return this;
  }

  append(...args) {
    const selfHandle = this.handle;
    const items = args.length === 1 && Array.isArray(args[0]) ? args[0] : args;
    if (items.length === 0) return this;
    if (items.length === 1 && items[0] instanceof HavingFilter) {
      checkStatus(c.having_append_filter(selfHandle, items[0].handle));
      return this;
    }
    if (isFilterArray(items, HavingFilter)) {
      withTempFilters(items, HavingFilter, (ptrs) => {
        checkStatus(c.having_append_nested(selfHandle, ptrs, ptrs.length));
      });
      return this;
    }
    withTempVariants(items, (ptrs) => {
      checkStatus(c.having_append_tokens(selfHandle, ptrs, ptrs.length));
    });
    return this;
  }

  setWhereFilterVector(filters) {
    const selfHandle = this.handle;
    withTempFilters(filters, HavingFilter, (ptrs) => {
      checkStatus(c.having_set_nested(selfHandle, ptrs, ptrs.length));
    });
    return this;
  }

  clear() {
    checkStatus(c.having_clear(this.handle));
    return this;
  }

  empty() {
    return checkValue(c.having_is_empty(this.handle));
  }

  equals(other) {
    const selfHandle = this.handle;
    if (!(other instanceof HavingFilter)) return false;
    return checkValue(c.having_equals(selfHandle, other.handle));
  }

  toString() {
    return readOwnedString(checkHandle(c.having_to_string(this.handle)));
  }

  nestedWhereFilters() {
    const wf = this.toWhere();
    try {
      return wf.nestedWhereFilters();
    } finally {
      wf.destroy();
    }
  }

  nestedHavingFilters() {
    const wfs = this.nestedWhereFilters();
    const out = [];
    try {
      for (const child of wfs) {
        out.push(HavingFilter.fromWhere(child));
      }
      return out;
    } catch (err) {
      for (const item of out) item.destroy();
      throw err;
    } finally {
      for (const child of wfs) child.destroy();
    }
  }

  nestedDbVariant() {
    const wf = this.toWhere();
    try {
      return wf.nestedDbVariant();
    } finally {
      wf.destroy();
    }
  }
}
