import {
  c,
  NativeHandle,
  checkHandle,
  checkStatus,
  readOwnedString,
} from './native.mjs';
import { DbVariant, withTempVariants } from './DbVariant.mjs';

function isFilterArray(arr, FilterClass) {
  return (
    arr.some((item) => item instanceof FilterClass || item instanceof WhereFilter) ||
    (arr.length > 0 && Array.isArray(arr[0]))
  );
}

export class WhereFilter extends NativeHandle {
  constructor(...args) {
    if (args.length === 1 && args[0] && typeof args[0] === 'object' && args[0]._rawHandle) {
      super(args[0]._rawHandle, c.where_destroy, 'WhereFilter');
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
        const wf = arg.toWhere();
        try {
          super(checkHandle(c.where_clone(wf.handle)), c.where_destroy, 'WhereFilter');
        } finally {
          wf.destroy();
        }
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
      const temps = [];
      const ptrs = items.map((item) => {
        if (item instanceof WhereFilter) return item.handle;
        const wf = new WhereFilter(item);
        temps.push(wf);
        return wf.handle;
      });
      try {
        return checkHandle(c.where_create_nested(ptrs, ptrs.length));
      } finally {
        for (const t of temps) t.destroy();
      }
    }
    return withTempVariants(items, (ptrs) =>
      checkHandle(c.where_create_tokens(ptrs, ptrs.length))
    );
  }

  static fromHandle(handle) {
    return new WhereFilter({ _rawHandle: checkHandle(handle) });
  }

  clone() {
    return WhereFilter.fromHandle(c.where_clone(this.handle));
  }

  assign(other) {
    const wf = other instanceof WhereFilter ? other : new WhereFilter(other);
    try {
      checkStatus(c.where_append_filter(this.handle, wf.handle));
    } finally {
      if (!(other instanceof WhereFilter)) wf.destroy();
    }
    return this;
  }

  append(...args) {
    const items = args.length === 1 && Array.isArray(args[0]) ? args[0] : args;
    if (items.length === 0) return this;
    if (items.length === 1 && items[0] instanceof WhereFilter) {
      checkStatus(c.where_append_filter(this.handle, items[0].handle));
      return this;
    }
    if (isFilterArray(items, WhereFilter)) {
      const temps = [];
      const ptrs = items.map((item) => {
        if (item instanceof WhereFilter) return item.handle;
        const wf = new WhereFilter(item);
        temps.push(wf);
        return wf.handle;
      });
      try {
        checkStatus(c.where_append_nested(this.handle, ptrs, ptrs.length));
      } finally {
        for (const t of temps) t.destroy();
      }
      return this;
    }
    withTempVariants(items, (ptrs) => {
      checkStatus(c.where_append_tokens(this.handle, ptrs, ptrs.length));
    });
    return this;
  }

  setWhereFilterVector(filters) {
    const temps = [];
    const ptrs = filters.map((f) => {
      if (f instanceof WhereFilter) return f.handle;
      const wf = new WhereFilter(f);
      temps.push(wf);
      return wf.handle;
    });
    try {
      checkStatus(c.where_set_nested(this.handle, ptrs, ptrs.length));
    } finally {
      for (const t of temps) t.destroy();
    }
    return this;
  }

  clear() {
    checkStatus(c.where_clear(this.handle));
    return this;
  }

  empty() {
    return c.where_is_empty(this.handle);
  }

  equals(other) {
    if (!(other instanceof WhereFilter)) return false;
    return c.where_equals(this.handle, other.handle);
  }

  toString() {
    return readOwnedString(c.where_to_string(this.handle));
  }

  toPostgreString() {
    return readOwnedString(c.where_to_postgre_string(this.handle));
  }

  nestedWhereFilters() {
    const n = Number(c.where_nested_count(this.handle));
    const out = new Array(n);
    for (let i = 0; i < n; i++) {
      out[i] = WhereFilter.fromHandle(c.where_nested_at(this.handle, i));
    }
    return out;
  }

  nestedDbVariant() {
    const groups = Number(c.where_token_group_count(this.handle));
    const out = new Array(groups);
    for (let g = 0; g < groups; g++) {
      const len = Number(c.where_token_group_size(this.handle, g));
      const group = new Array(len);
      for (let t = 0; t < len; t++) {
        group[t] = DbVariant.fromHandle(c.where_token_at(this.handle, g, t));
      }
      out[g] = group;
    }
    return out;
  }
}

export class WhereFilterPostgre extends WhereFilter {
  constructor(...args) {
    super(...args);
    this._className = 'WhereFilterPostgre';
  }

  clone() {
    return new WhereFilterPostgre({ _rawHandle: checkHandle(c.where_clone(this.handle)) });
  }

  toString() {
    return this.toPostgreString();
  }
}

export class HavingFilter extends NativeHandle {
  constructor(...args) {
    if (args.length === 1 && args[0] && typeof args[0] === 'object' && args[0]._rawHandle) {
      super(args[0]._rawHandle, c.having_destroy, 'HavingFilter');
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
      const temps = [];
      const ptrs = items.map((item) => {
        if (item instanceof HavingFilter) return item.handle;
        const hf = new HavingFilter(item);
        temps.push(hf);
        return hf.handle;
      });
      try {
        return checkHandle(c.having_create_nested(ptrs, ptrs.length));
      } finally {
        for (const t of temps) t.destroy();
      }
    }
    return withTempVariants(items, (ptrs) =>
      checkHandle(c.having_create_tokens(ptrs, ptrs.length))
    );
  }

  static fromHandle(handle) {
    return new HavingFilter({ _rawHandle: checkHandle(handle) });
  }

  static fromWhere(wf) {
    return HavingFilter.fromHandle(c.having_from_where(wf.handle));
  }

  toWhere() {
    return WhereFilter.fromHandle(c.having_to_where(this.handle));
  }

  clone() {
    return HavingFilter.fromHandle(c.having_clone(this.handle));
  }

  assign(other) {
    const hf = other instanceof HavingFilter ? other : new HavingFilter(other);
    try {
      checkStatus(c.having_append_filter(this.handle, hf.handle));
    } finally {
      if (!(other instanceof HavingFilter)) hf.destroy();
    }
    return this;
  }

  append(...args) {
    const items = args.length === 1 && Array.isArray(args[0]) ? args[0] : args;
    if (items.length === 0) return this;
    if (items.length === 1 && items[0] instanceof HavingFilter) {
      checkStatus(c.having_append_filter(this.handle, items[0].handle));
      return this;
    }
    if (isFilterArray(items, HavingFilter)) {
      const temps = [];
      const ptrs = items.map((item) => {
        if (item instanceof HavingFilter) return item.handle;
        const hf = new HavingFilter(item);
        temps.push(hf);
        return hf.handle;
      });
      try {
        checkStatus(c.having_append_nested(this.handle, ptrs, ptrs.length));
      } finally {
        for (const t of temps) t.destroy();
      }
      return this;
    }
    withTempVariants(items, (ptrs) => {
      checkStatus(c.having_append_tokens(this.handle, ptrs, ptrs.length));
    });
    return this;
  }

  setWhereFilterVector(filters) {
    const temps = [];
    const ptrs = filters.map((f) => {
      if (f instanceof HavingFilter) return f.handle;
      const hf = new HavingFilter(f);
      temps.push(hf);
      return hf.handle;
    });
    try {
      checkStatus(c.having_set_nested(this.handle, ptrs, ptrs.length));
    } finally {
      for (const t of temps) t.destroy();
    }
    return this;
  }

  clear() {
    checkStatus(c.having_clear(this.handle));
    return this;
  }

  empty() {
    return c.having_is_empty(this.handle);
  }

  equals(other) {
    if (!(other instanceof HavingFilter)) return false;
    return c.having_equals(this.handle, other.handle);
  }

  toString() {
    return readOwnedString(c.having_to_string(this.handle));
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
    try {
      return wfs.map((child) => HavingFilter.fromWhere(child));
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
