import {
  c,
  NativeHandle,
  checkHandle,
  checkStatus,
  readOwnedString,
  readOwnedStringArray,
} from './native.mjs';
import { DbVariant, toVariant } from './DbVariant.mjs';

export class ResultRow extends NativeHandle {
  constructor(otherOrHandle = null, _rawHandle = null) {
    if (_rawHandle) {
      super(checkHandle(_rawHandle), c.result_row_destroy, 'ResultRow');
      return;
    }
    if (otherOrHandle instanceof ResultRow) {
      super(checkHandle(c.result_row_clone(otherOrHandle.handle)), c.result_row_destroy, 'ResultRow');
      return;
    }
    super(
      otherOrHandle ? checkHandle(otherOrHandle) : checkHandle(c.result_row_create()),
      c.result_row_destroy,
      'ResultRow'
    );
  }

  static fromHandle(handle) {
    return new ResultRow(null, checkHandle(handle));
  }

  clone() {
    return ResultRow.fromHandle(c.result_row_clone(this.handle));
  }

  assign(other) {
    checkStatus(c.result_row_assign(this.handle, other.handle));
    return this;
  }

  swap(other) {
    checkStatus(c.result_row_swap(this.handle, other.handle));
    return this;
  }

  clear() {
    c.result_row_clear(this.handle);
    return this;
  }

  size() {
    return Number(c.result_row_size(this.handle));
  }

  empty() {
    return this.size() === 0;
  }

  insert(key, value) {
    const v = toVariant(value);
    try {
      checkStatus(c.result_row_insert(this.handle, key, v.handle));
    } finally {
      if (!(value instanceof DbVariant)) v.destroy();
    }
    return this;
  }

  value(keyOrIndex, fallback = null) {
    if (typeof keyOrIndex === 'number' || typeof keyOrIndex === 'bigint') {
      return this.valueByIndex(keyOrIndex);
    }
    const fb = fallback !== null && fallback !== undefined ? toVariant(fallback) : null;
    try {
      const h = c.result_row_value_by_name(this.handle, keyOrIndex, fb ? fb.handle : null);
      return DbVariant.fromHandle(h);
    } finally {
      if (fb && !(fallback instanceof DbVariant)) fb.destroy();
    }
  }

  valueByIndex(columnIndex) {
    return DbVariant.fromHandle(c.result_row_value_by_index(this.handle, BigInt(columnIndex)));
  }

  at(columnIndex) {
    return this.valueByIndex(columnIndex);
  }

  toString() {
    return readOwnedString(c.result_row_to_string(this.handle));
  }

  toIndentedString() {
    return readOwnedString(c.result_row_to_indented_string(this.handle));
  }
}

export class Result extends NativeHandle {
  constructor(arg1 = null, arg2 = undefined, _rawHandle = null) {
    if (_rawHandle) {
      super(checkHandle(_rawHandle), c.result_destroy, 'Result');
      return;
    }
    if (arg1 instanceof Result) {
      super(checkHandle(c.result_clone(arg1.handle)), c.result_destroy, 'Result');
      return;
    }
    if (Array.isArray(arg1)) {
      super(checkHandle(c.result_create()), c.result_destroy, 'Result');
      try {
        for (const row of arg1) {
          this.pushRow(row);
        }
      } catch (err) {
        this.destroy();
        throw err;
      }
      return;
    }
    if (typeof arg1 === 'number') {
      super(checkHandle(c.result_create()), c.result_destroy, 'Result');
      try {
        this.resize(arg1, arg2);
      } catch (err) {
        this.destroy();
        throw err;
      }
      return;
    }
    super(
      arg1 ? checkHandle(arg1) : checkHandle(c.result_create()),
      c.result_destroy,
      'Result'
    );
  }

  static fromHandle(handle) {
    return new Result(null, undefined, checkHandle(handle));
  }

  clone() {
    return Result.fromHandle(c.result_clone(this.handle));
  }

  assign(otherOrRowsOrCount, fillRow = undefined) {
    if (otherOrRowsOrCount instanceof Result) {
      checkStatus(c.result_assign(this.handle, otherOrRowsOrCount.handle));
      return this;
    }
    if (typeof otherOrRowsOrCount === 'number' && fillRow instanceof ResultRow) {
      checkStatus(c.result_assign_fill(this.handle, otherOrRowsOrCount, fillRow.handle));
      return this;
    }
    if (Array.isArray(otherOrRowsOrCount)) {
      this.clear();
      for (const row of otherOrRowsOrCount) {
        this.pushRow(row);
      }
      return this;
    }
    throw new TypeError('Invalid arguments to Result.assign');
  }

  swap(other) {
    checkStatus(c.result_swap(this.handle, other.handle));
    return this;
  }

  queryState() {
    return c.result_query_state(this.handle);
  }

  setQueryState(state) {
    checkStatus(c.result_set_query_state(this.handle, state));
    return this;
  }

  hasError() {
    return c.result_has_error(this.handle);
  }

  errorMessage() {
    return readOwnedString(c.result_error_message(this.handle));
  }

  setError(message) {
    checkStatus(c.result_set_error(this.handle, message));
    return this;
  }

  affectedRows() {
    return Number(c.result_affected_rows(this.handle));
  }

  setAffectedRows(count) {
    checkStatus(c.result_set_affected_rows(this.handle, count));
    return this;
  }

  insertId() {
    return BigInt(c.result_insert_id(this.handle));
  }

  setInsertId(insertId) {
    checkStatus(c.result_set_insert_id(this.handle, BigInt(insertId)));
    return this;
  }

  columnsSize() {
    return Number(c.result_columns_size(this.handle));
  }

  columnName(index) {
    const idx = Number(index);
    if (idx < 0 || idx >= this.columnsSize()) {
      return '';
    }
    return readOwnedString(c.result_column_name(this.handle, idx)) ?? '';
  }

  columnNames() {
    const outCount = [0];
    const ptr = c.result_column_names(this.handle, outCount);
    return readOwnedStringArray(ptr, Number(outCount[0]));
  }

  setColumnNames(names) {
    checkStatus(c.result_set_column_names(this.handle, names, names.length));
    return this;
  }

  rowCount() {
    return Number(c.result_row_count(this.handle));
  }

  size() {
    return this.rowCount();
  }

  empty() {
    return this.rowCount() === 0;
  }

  rowAt(index) {
    return ResultRow.fromHandle(c.result_row_at(this.handle, index));
  }

  at(index) {
    return this.rowAt(index);
  }

  value(index) {
    return ResultRow.fromHandle(c.result_value_at(this.handle, BigInt(index)));
  }

  setRowAt(index, row) {
    checkStatus(c.result_set_row_at(this.handle, index, row.handle));
    return this;
  }

  pushRow(row) {
    checkStatus(c.result_push_row(this.handle, row.handle));
    return this;
  }

  push_back(row) {
    return this.pushRow(row);
  }

  insert(index, rowOrRows) {
    if (Array.isArray(rowOrRows)) {
      let pos = Number(index);
      for (const row of rowOrRows) {
        checkStatus(c.result_insert_row(this.handle, pos++, row.handle));
      }
      return this;
    }
    checkStatus(c.result_insert_row(this.handle, index, rowOrRows.handle));
    return this;
  }

  clear() {
    c.result_clear(this.handle);
    return this;
  }

  resize(count, fillRow = undefined) {
    if (fillRow instanceof ResultRow) {
      checkStatus(c.result_resize_with(this.handle, count, fillRow.handle));
    } else {
      checkStatus(c.result_resize(this.handle, count));
    }
    return this;
  }

  *[Symbol.iterator]() {
    const n = this.rowCount();
    for (let i = 0; i < n; i++) {
      yield this.rowAt(i);
    }
  }

  toString() {
    return readOwnedString(c.result_to_string(this.handle));
  }

  toIndentedString() {
    return readOwnedString(c.result_to_indented_string(this.handle));
  }
}
